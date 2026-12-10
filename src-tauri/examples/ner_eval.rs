//! Runs the shipped Rust Model path over the eval sentence sets and writes `<out>/gliner-rust.json`, in the same
//! format as `eval/run_models.py`, for `eval/score.test.ts` to compare with the Python run (ADR 0005).
//! Usage: `cargo run --release --example ner_eval --manifest-path src-tauri/Cargo.toml` (after scripts/fetch-model.sh)

use pii_guard_studio_lib::ner::Ner;
use regex::Regex;
use std::{fs, path::Path, time::Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let model = root.join("model");
    let eval = root.join("../eval");
    let ner = Ner::load(&model)?;
    let size = ["model_int8.onnx", "tokenizer.json"].iter().map(|f| fs::metadata(model.join(f)).map(|m| m.len())).sum::<Result<u64, _>>()?;
    let mark = Regex::new(r"\{([POL]):([^}]*)\}")?;
    // Sentence file -> output folder, as SETS in run_models.py. The private set is git-ignored.
    for (file, out) in [("ner-sentences.txt", "out"), ("ner-holdout.txt", "out/holdout"), ("private/ner-sentences.txt", "private/out")] {
        let Ok(body) = fs::read_to_string(eval.join(file)) else { continue };
        let texts: Vec<String> = body
            .lines()
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .map(|l| mark.replace_all(l.split_once('|').map_or(l, |(_, t)| t), "$2").into_owned())
            .collect();
        if texts.is_empty() {
            continue;
        }
        ner.find(&texts[0])?; // warm-up
        let t = Instant::now();
        let spans = texts
            .iter()
            .map(|x| Ok(ner.find(x)?.into_iter().map(|s| (s.start, s.end, s.kind, (s.score * 1e4).round() / 1e4)).collect::<Vec<_>>()))
            .collect::<Result<Vec<_>, String>>()?;
        let ms = t.elapsed().as_secs_f64() * 1000.0;
        let chars: usize = texts.iter().map(|x| x.chars().count()).sum();
        let json = serde_json::json!({ "sizeMB": (size as f64 / 1e5).round() / 10.0, "msPer2000": (ms * 2000.0 / chars as f64).round(), "spans": spans });
        fs::create_dir_all(eval.join(out))?;
        fs::write(eval.join(out).join("gliner-rust.json"), json.to_string())?;
        println!("gliner-rust on {file}: {:.0} ms per 2,000 chars", ms * 2000.0 / chars as f64);
    }
    Ok(())
}
