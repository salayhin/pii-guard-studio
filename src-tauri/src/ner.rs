//! The bundled Model (ADR 0005): GLiNER multi v2.1, int8 ONNX, span mode.
//!
//! This follows the Python GLiNER the eval measured (`eval/run_models.py`, candidate `gliner-tiny`):
//! Japanese runs are split into words with TinySegmenter and other text with the same regex; each word is
//! tokenized on its own; every span of up to 12 words is scored per label; then greedy decoding keeps the
//! highest-scoring spans that don't overlap.
//! ONNX Runtime is Microsoft's official build, bundled next to the Model and loaded at run time. The Model's quality
//! depends on it: on arm64 its KleidiAI int8 kernels score "Please ask Tanaka…" 0.94; without them (the `ort`
//! crate's own build, ONNX Runtime before 1.24, or KleidiAI turned off) it's 0.14–0.24 and bare names are missed.
//! The eval was run with those kernels. gline-rs was ruled out for that reason: it pins ONNX Runtime 1.20.
//!
//! Offsets returned are UTF-16 code units of the original text, so they match JavaScript string offsets.

use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use regex::Regex;
use serde::Serialize;
use std::{path::Path, path::PathBuf, sync::LazyLock, sync::Mutex};
use tokenizers::Tokenizer;

const JA: &str = "\u{3040}-\u{30ff}\u{3400}-\u{9fff}\u{ff66}-\u{ff9f}";
static WORDS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!("[{JA}]+|[^\\W{JA}]+(?:[-_'][^\\W{JA}]+)*|\\S")).expect("valid regex"));
static JA_RUN: LazyLock<Regex> = LazyLock::new(|| Regex::new(&format!("^[{JA}]+$")).expect("valid regex"));

/// Labels asked of the Model, and the Detection type each becomes.
const LABELS: [(&str, &str); 3] = [("person", "NAME"), ("organization", "ORG"), ("location", "LOCATION")];
/// The eval ran Python GLiNER at 0.3. Lower raw scores never reach a floor after conversion (0.3 → 0.42).
const RAW_MIN: f32 = 0.3;
/// gliner_config.json: max_len 384 words, max_width 12 words.
const MAX_WORDS: usize = 384;
const MAX_WIDTH: usize = 12;
const ORT_LIB: &str = if cfg!(target_os = "macos") { "libonnxruntime.dylib" } else if cfg!(windows) { "onnxruntime.dll" } else { "libonnxruntime.so" };
const CLS: i64 = 1;
const SEP: i64 = 2;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct ModelSpan {
    pub start: usize,
    pub end: usize,
    #[serde(rename = "type")]
    pub kind: &'static str,
    /// Raw Model score; TypeScript converts it before it meets the Threshold.
    pub score: f32,
}

/// Word boundaries (byte offsets) the Model sees.
fn words(text: &str) -> Vec<(usize, usize)> {
    let mut out = Vec::new();
    for m in WORDS.find_iter(text) {
        if JA_RUN.is_match(m.as_str()) {
            let mut p = m.start();
            for w in crate::tinysegmenter::tokenize(m.as_str()) {
                out.push((p, p + w.len()));
                p += w.len();
            }
        } else {
            out.push((m.start(), m.end()));
        }
    }
    out
}

/// Python GLiNER's flat greedy search over (first word, last word, label, score): highest score first,
/// drop anything sharing a word with a kept span. Input order breaks ties, as Python's stable sort does.
fn greedy(mut spans: Vec<(usize, usize, usize, f32)>) -> Vec<(usize, usize, usize, f32)> {
    spans.sort_by(|a, b| b.3.total_cmp(&a.3));
    let mut kept: Vec<(usize, usize, usize, f32)> = Vec::new();
    for s in spans {
        if kept.iter().all(|k| s.1 < k.0 || k.1 < s.0) {
            kept.push(s);
        }
    }
    kept.sort_by_key(|s| (s.0, s.1));
    kept
}

fn utf16(text: &str, byte: usize) -> usize {
    text[..byte].encode_utf16().count()
}

/// ONNX Runtime's path: next to the Model, but in a macOS app in Contents/Frameworks, where Tauri signs it (ner-model/08).
/// `dir` is Contents/Resources/model there (lib.rs). Debug builds use scripts/fetch-model.sh's copy: macOS `tauri dev` copies none.
fn ort_lib(dir: &Path) -> PathBuf {
    let (framework, beside) = (dir.join("../../Frameworks").join(ORT_LIB), dir.join(ORT_LIB));
    if cfg!(target_os = "macos") && framework.exists() {
        framework
    } else if cfg!(debug_assertions) && !beside.exists() {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("model").join(ORT_LIB)
    } else {
        beside
    }
}

/// The int8 Model only scores like the eval with KleidiAI's i8mm kernels on macOS (Apple M2 or later).
/// Elsewhere it runs but misses bare names, so it isn't run at all and masking says Rules only (ADR 0005, Runtime).
/// arm64 Linux has i8mm but still missed every name on GitHub's ubuntu-22.04-arm runner (v0.1.0-rc.1), so it's out too.
// shortcut: Rules only off Apple M2+, ner-model/10 makes a Model that scores the same on every processor.
fn fast_int8() -> bool {
    #[cfg(all(target_arch = "aarch64", target_os = "macos"))]
    return std::arch::is_aarch64_feature_detected!("i8mm");
    #[cfg(not(all(target_arch = "aarch64", target_os = "macos")))]
    false
}

pub struct Ner {
    _env: ort::environment::Environment,
    session: Mutex<Session>,
    tokenizer: Tokenizer,
    /// `<<ENT>> person <<ENT>> organization <<ENT>> location <<SEP>>`, tokenized once.
    prompt: Vec<i64>,
}

impl Ner {
    /// Loads ONNX Runtime, `model_int8.onnx` and `tokenizer.json` from `dir`. Once per process: ONNX Runtime can't be reloaded.
    pub fn load(dir: &Path) -> Result<Self, String> {
        let err = |e: &dyn std::fmt::Display| format!("could not load the Model: {e}");
        if !fast_int8() {
            return Err(err(&"the Model only finds names reliably on a Mac with Apple M2 or later (i8mm)"));
        }
        let threads = std::thread::available_parallelism().map_or(4, |n| n.get());
        let env = ort::init_from(ort_lib(dir)).map_err(|e| err(&e))?.with_telemetry(false).build().map_err(|e| err(&e))?;
        let session = Session::builder(&env)
            .and_then(|b| b.with_intra_threads(threads).map_err(Into::into))
            .and_then(|b| b.with_optimization_level(GraphOptimizationLevel::Level3).map_err(Into::into))
            .and_then(|mut b| b.commit_from_file(dir.join("model_int8.onnx")))
            .map_err(|e| err(&e))?;
        let tokenizer = Tokenizer::from_file(dir.join("tokenizer.json")).map_err(|e| err(&e))?;
        let mut ner = Self { _env: env, session: Mutex::new(session), tokenizer, prompt: Vec::new() };
        let prompt: Vec<&str> = LABELS.iter().flat_map(|(l, _)| ["<<ENT>>", l]).chain(["<<SEP>>"]).collect();
        for w in prompt {
            let ids = ner.ids(w)?;
            ner.prompt.extend(ids);
        }
        Ok(ner)
    }

    fn ids(&self, word: &str) -> Result<Vec<i64>, String> {
        let enc = self.tokenizer.encode(word, false).map_err(|e| e.to_string())?;
        Ok(enc.get_ids().iter().map(|&i| i as i64).collect())
    }

    /// Long texts are read in windows of MAX_WORDS overlapping by 2 × EDGE words. Each window keeps only spans
    /// starting in the part it owns, at least EDGE words from a cut, so a kept span sits whole inside its window
    /// with context on both sides, and no span comes from two windows.
    pub fn find(&self, text: &str) -> Result<Vec<ModelSpan>, String> {
        const EDGE: usize = 32;
        const _: () = assert!(EDGE >= MAX_WIDTH && MAX_WORDS > 2 * EDGE);
        let words = words(text);
        let mut spans = Vec::new();
        let mut start = 0;
        while start < words.len() {
            let end = (start + MAX_WORDS).min(words.len());
            let own = if start == 0 { 0 } else { start + EDGE }..if end == words.len() { end } else { end - EDGE };
            for (a, b, l, p) in self.window(text, &words[start..end])? {
                if own.contains(&(start + a)) {
                    spans.push((start + a, start + b, l, p));
                }
            }
            if end == words.len() {
                break;
            }
            start = end - 2 * EDGE;
        }
        Ok(greedy(spans)
            .into_iter()
            .map(|(a, b, l, p)| ModelSpan { start: utf16(text, words[a].0), end: utf16(text, words[b].1), kind: LABELS[l].1, score: p })
            .collect())
    }

    /// Scores every span of up to MAX_WIDTH words in one window of at most MAX_WORDS words.
    fn window(&self, text: &str, words: &[(usize, usize)]) -> Result<Vec<(usize, usize, usize, f32)>, String> {
        let mut ids = vec![CLS];
        ids.extend(&self.prompt);
        let mut word_mask = vec![0i64; ids.len()];
        for (i, &(s, e)) in words.iter().enumerate() {
            let w = self.ids(&text[s..e])?;
            word_mask.extend((0..w.len()).map(|j| if j == 0 { i as i64 + 1 } else { 0 }));
            ids.extend(w);
        }
        ids.push(SEP);
        word_mask.push(0);

        let (n, k, c) = (words.len(), MAX_WIDTH, LABELS.len());
        let mut span_idx = vec![0i64; n * k * 2];
        let mut span_mask = vec![false; n * k];
        for a in 0..n {
            for w in 0..k.min(n - a) {
                span_idx[(a * k + w) * 2] = a as i64;
                span_idx[(a * k + w) * 2 + 1] = (a + w) as i64;
                span_mask[a * k + w] = true;
            }
        }
        let len = ids.len();
        let t = |e: ort::Error| e.to_string();
        let inputs = ort::inputs! {
            "input_ids" => Tensor::from_array(([1, len], ids)).map_err(t)?,
            "attention_mask" => Tensor::from_array(([1, len], vec![1i64; len])).map_err(t)?,
            "words_mask" => Tensor::from_array(([1, len], word_mask)).map_err(t)?,
            "text_lengths" => Tensor::from_array(([1, 1], vec![n as i64])).map_err(t)?,
            "span_idx" => Tensor::from_array(([1, n * k, 2], span_idx)).map_err(t)?,
            "span_mask" => Tensor::from_array(([1, n * k], span_mask)).map_err(t)?,
        };
        let mut session = self.session.lock().map_err(|e| e.to_string())?;
        let outputs = session.run(inputs).map_err(t)?;
        let (shape, logits) = outputs["logits"].try_extract_tensor::<f32>().map_err(t)?;
        if **shape != [1, n as i64, k as i64, c as i64] {
            return Err(format!("unexpected Model output shape {shape:?}"));
        }

        let mut spans = Vec::new();
        for a in 0..n {
            for w in 0..k.min(n - a) {
                for l in 0..c {
                    let p = 1.0 / (1.0 + (-logits[(a * k + w) * c + l]).exp());
                    if p > RAW_MIN {
                        spans.push((a, a + w, l, p));
                    }
                }
            }
        }
        Ok(spans)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn split(text: &str) -> Vec<&str> {
        words(text).into_iter().map(|(s, e)| &text[s..e]).collect()
    }

    #[test]
    fn english_words_follow_the_python_regex() {
        assert_eq!(split("Ask O'Neil, re: e-mail_v2!"), ["Ask", "O'Neil", ",", "re", ":", "e-mail_v2", "!"]);
    }

    #[test]
    fn japanese_runs_are_split_with_tinysegmenter() {
        assert_eq!(split("佐藤が来週大阪に行きます。"), ["佐藤", "が", "来週", "大阪", "に", "行き", "ます", "。"]);
        assert_eq!(split("Tanakaさんと山田花子"), ["Tanaka", "さん", "と", "山田", "花子"]);
    }

    #[test]
    fn offsets_are_utf16_like_javascript() {
        let text = "👋 Ｈｉ 山田さん";
        let (s, e) = words(text)[2];
        assert_eq!(&text[s..e], "山田");
        // JavaScript: "👋 Ｈｉ 山田さん".slice(6, 8) === "山田" (the emoji is 2 code units)
        assert_eq!((utf16(text, s), utf16(text, e)), (6, 8));
    }

    #[test]
    fn greedy_keeps_the_best_of_overlapping_spans() {
        // "Kenji Tanaka" (0-1) beats "Tanaka" (1-1); "Osaka" (3-3) doesn't overlap and stays.
        let kept = greedy(vec![(1, 1, 0, 0.6), (0, 1, 0, 0.9), (3, 3, 2, 0.8), (0, 0, 0, 0.7)]);
        assert_eq!(kept, [(0, 1, 0, 0.9), (3, 3, 2, 0.8)]);
    }

    // Needs the Model: run scripts/fetch-model.sh first (the app bundle needs it too).
    // Off a Mac with i8mm the Model refuses to load (ADR 0005, "Runtime"), so these skip there.
    static NER: LazyLock<Ner> = LazyLock::new(|| Ner::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("model")).expect("Model in src-tauri/model"));
    fn found(text: &str) -> Vec<(String, &'static str)> {
        let utf: Vec<u16> = text.encode_utf16().collect();
        NER.find(text).unwrap().into_iter().filter(|s| s.score >= 0.5).map(|s| (String::from_utf16(&utf[s.start..s.end]).unwrap(), s.kind)).collect()
    }

    fn scores_like_the_eval() -> bool {
        if !fast_int8() {
            eprintln!("skipped: not a Mac with i8mm, so the Model refuses to load (ADR 0005, Runtime)");
        }
        fast_int8()
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn macos_app_loads_onnx_runtime_from_frameworks() {
        let root = std::env::temp_dir().join(format!("ner-bundle-{}", std::process::id()));
        let (model, frameworks) = (root.join("X.app/Contents/Resources/model"), root.join("X.app/Contents/Frameworks"));
        std::fs::create_dir_all(&model).unwrap();
        std::fs::create_dir_all(&frameworks).unwrap();
        std::fs::write(frameworks.join(ORT_LIB), b"").unwrap();
        let (found, want) = (ort_lib(&model).canonicalize(), frameworks.join(ORT_LIB).canonicalize().unwrap());
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(found.ok(), Some(want));
    }

    #[test]
    fn load_refuses_processors_without_i8mm() {
        if fast_int8() {
            return;
        }
        let e = Ner::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("model")).err().expect("refused");
        assert!(e.contains("i8mm"), "{e}");
    }

    #[test]
    fn model_finds_bare_names_and_places() {
        if !scores_like_the_eval() { return; }
        assert_eq!(found("Please ask Tanaka to send the file."), [("Tanaka".into(), "NAME")]);
        let ja = found("👋 佐藤が来週大阪に行きます。");
        assert!(ja.contains(&("佐藤".into(), "NAME")), "{ja:?}");
        assert!(ja.contains(&("大阪".into(), "LOCATION")), "{ja:?}");
    }

    /// About `chars` characters of plain text with no names, places or organizations in it.
    fn filler(chars: usize) -> String {
        "The quarterly report covers shipping costs and storage fees for the year. ".repeat(chars / 74)
    }

    #[test]
    fn model_checks_the_end_of_a_long_text() {
        if !scores_like_the_eval() { return; }
        let text = filler(10_000) + "\n\nPlease ask Tanaka to send the file.";
        assert!(text.len() > 10_000);
        let got = found(&text);
        assert!(got.contains(&("Tanaka".into(), "NAME")), "{got:?}");
    }

    #[test]
    fn model_finds_a_name_across_a_window_boundary_once_and_whole() {
        if !scores_like_the_eval() { return; }
        // The Model's Japanese scores swing with the words before a name, windows or not; this sentence scores steadily.
        let ja = "いつもご利用いただきありがとうございます。".repeat(300);
        let cases = [(filler(4_000), "Kenji Tanaka", " will call you tomorrow."), (ja, "担当の佐藤花子", "が対応します。")];
        // Word 383/384 is the first window's cut; word 351/352 is where the next window takes over.
        for at in [383, 351] {
            for (f, name, tail) in &cases {
                let text = format!("{}{name}{tail}", &f[..words(f)[at].0]);
                assert!(text[words(&text)[at].0..].starts_with(name));
                let name = name.trim_start_matches("担当の");
                let names: Vec<_> = found(&text).into_iter().filter(|s| s.1 == "NAME").collect();
                assert_eq!(names, [(name.into(), "NAME")], "{name} at word {at}");
            }
        }
    }

    // Timing is only fair alone: the other Model tests share the CPU when run in parallel.
    #[test]
    #[ignore = "timing; run alone on an arm64 Mac: cargo test --release -- --ignored model_reads"]
    fn model_reads_20000_characters_in_under_a_second_per_2000() {
        let text = filler(10_100) + &"いつもご利用いただきありがとうございます。".repeat(10_000 / 21);
        assert!(text.chars().count() >= 20_000);
        NER.find("warm up").unwrap();
        let t = std::time::Instant::now();
        NER.find(&text).unwrap();
        let per_2000 = t.elapsed().as_secs_f64() * 2_000.0 / text.chars().count() as f64;
        eprintln!("{per_2000:.3} s per 2,000 characters");
        assert!(per_2000 < 1.0, "{per_2000:.3} s per 2,000 characters");
    }

    #[test]
    fn model_returns_nothing_for_blank_text() {
        if !scores_like_the_eval() { return; }
        assert_eq!(NER.find("  \n").unwrap(), []);
    }
}
