---
status: proposed
---

# A bundled NER Model, run in Rust, chosen by a fixed test

Rules miss names that have no title, label or honorific (ADR 0001). A local Model fills that gap and adds two
Detection types, Organization and Location. The Model ships inside the installer: the app keeps no network permission.
It runs in Rust with ONNX Runtime, not in the web view, and returns character spans. TypeScript turns them into
Detections, so ADR 0001's rule still holds: same `Detection` type, same overlap, threshold and same-person rules. This
replaces ADR 0001's "nothing runs in Rust".

The Model is **`urchade/gliner_multi-v2.1`** (Apache-2.0), ONNX from `onnx-community/gliner_multi-v2.1` with int8
weights (see Runtime), asked for the labels person, organization and location. One model covers English and Japanese.
Japanese text is split into words with **TinySegmenter** (a ~25 KB statistical splitter) before the Model sees it;
without a word split, Japanese name recall falls from 83% to 46%. TinySegmenter matches the IPADIC dictionary on names
(91% each at the converted floors) and costs about 48 MB less on disk.

Rules win every overlap. Live highlighting runs Rules only. The Model runs on "Mask text", on copy and on the clipboard
hotkey, and only in Profiles that turn it on (GDPR and HIPAA by default).

## Confidence

A Model score is converted before it meets the Threshold: 0.5 becomes 0.7 and 1.0 stays 1.0, linearly in between, and
scores below 0.5 scale down proportionally. Rules keep their hand-picked confidences, so lowering the Threshold to reach
weak Model results would also mask weak Rule matches such as card numbers that fail Luhn (0.55). With this conversion the
Minimum confidence is 0.7 for Name and 0.76 for Organization and Location (raw scores 0.5 and 0.6).

## How the Model was chosen

A candidate was out if it failed a hard limit: a licence that forbids bundling in a closed app (NC or ND; ShareAlike
needs a legal check), more than 400 MB with the runtime (the test used on-disk size, stricter than the download limit), needing another program such as Juman++, or more than 1 s for
2,000 characters. The rest ran with Rules on the same 150 sentences (`eval/`). A name counted only if covered whole.
English and Japanese were scored apart and a candidate ranked by its weaker language's Name recall, among those with
at least 80% precision. Within 3 points: fewer models, then the cleaner licence, then the smaller size.

Results at the original floors (raw 0.7 for names, 0.8 for places), and for the two leaders at the converted floors:

| Candidate | EN names | JA names | Org + place | Precision | Size | ms / 2,000 chars | Result |
|---|---|---|---|---|---|---|---|
| GLiNER multi, TinySegmenter word split | 100% | 81% | 76% | 99% | 400 MB | 506 | **chosen** |
| …at converted floors | 100% | 91% | 86% | 97% | | | |
| GLiNER multi, IPADIC word split | 97% | 83% | 78% | 99% | 448 MB | 541 | bigger, same names |
| …at converted floors | 100% | 91% | 89% | 98% | | | |
| GLiNER multi, one character per word | 97% | 46% | 49% | 99% | 391 MB | 593 | weaker |
| bert-base-NER + tsmatz xlm-roberta-ja | 95% | 91% | 89% | 98% | 430 MB | 274 | over size |
| …at converted floors | 95% | 96% | 90% | 97% | | | |
| distilbert-NER + tsmatz xlm-roberta-ja | 68% | 93% | 89% | 97% | 387 MB | 220 | weaker |
| distilbert-NER + Mizuiro deberta-v2-ja | 69% | 57% | 75% | 95% | 265 MB | 2,430 | too slow |
| Rules only (before) | 2% | 1% | 0% | 100% | | | |

Sizes are on disk for one architecture: model, tokenizer, ONNX Runtime (35 MB, measured) and any dictionary (IPADIC
48 MB, measured). The size limit is on the **download**, as agreed when it was set: the chosen setup compresses to about
270 MB (model 255, ONNX Runtime 9, tokenizer 3, gzip -9). Speeds are onnxruntime on an M4 Pro CPU.

## Considered options

- **bert-base-NER + tsmatz (two models):** about 5 points better on Japanese names at the converted floors, but over
  400 MB, two models to ship, and training data with unclear (CoNLL-2003, Reuters) or ShareAlike (Stockmark, CC-BY-SA)
  terms.
- **Mizuiro deberta-v2-japanese:** the most trustworthy published Japanese score, but it needs Juman++ word
  segmentation, its base model is CC-BY-SA, and it is over twice the speed limit.
- **onnxruntime-web in the web view:** rejected. Single-threaded in WKWebView (no cross-origin isolation on
  `tauri://`), an estimated 10× slower, and the wasm heap is too small for a 350 MB model.
- **Downloading the Model on first use:** rejected. It ends the no-network promise.
- **Using the raw Model score as confidence:** rejected after the test. Most Japanese misses were found at 0.4–0.7 and
  dropped by the floors.
- **Model results win overlaps:** rejected. Rules are exact and more specific (an email is an Email, not a Name).

## Conditions before this is accepted

- On about 60 new sentences that were not used to pick the floors, and on the owner's own texts, Japanese name recall
  stays at or above about 85%. The 150 sentences tuned the floors, so their numbers are optimistic.

**Hold-out result (met).** `eval/ner-holdout.txt`: 60 sentences (20 English, 20 Japanese, 20 mixed) written like
support emails and chat, with names not in the tuning set, scored once at the converted floors:

| Set | EN names | JA names | Org + place | Precision |
|---|---|---|---|---|
| Tuning (150 sentences) | 100% | 91% | 86% | 97% |
| Hold-out (60 sentences) | 96% (22/23) | **91% (21/23)** | 97% | 93% |
| Rules only, hold-out | 9% | 65% | 0% | 100% |

The misses were 野村 after a company name, 谷口 inside an English sentence, "Kaito" after "Hi", and "Zendesk". Precision
fell because chat text gave more false alarms: "I", "Our courier", "Thursday" as a place, 店舗, "QA" and "MTG". The
false alarms are a cost to watch, not a blocker: a false alarm masks a harmless word, a miss leaks a name. Rules alone
reach 65% on Japanese names here because support text carries さん and 様.

The owner's own texts are still to be scored: put them in `eval/private/` (see the README there).

## Tokenizer warning

On load, GLiNER prints transformers' "incorrect regex pattern … set `fix_mistral_regex=True`" warning. It is a false
alarm. transformers 5 treats any local tokenizer whose `config.json` has no `transformers_version` as a possible
Mistral tokenizer, and GLiNER's config has none. The tokenizer is mDeBERTa's SentencePiece (Unigram, Metaspace),
which has no such regex, and with the flag unset transformers leaves it untouched. Re-running the eval with
transformers 5.22.2 gave the same spans and scores on all 150 tuning sentences as the committed output. Setting the
flag would be wrong: it would put a Mistral split pattern in front of Metaspace. The Rust build loads
`tokenizer.json` with the `tokenizers` crate, which has no such check.

## Runtime (found building ner-model/02)

The Model's quality depends on which ONNX Runtime runs it. On arm64, Microsoft's official ONNX Runtime 1.24 and later
runs the int8 matrix products with KleidiAI kernels and scores "Please ask Tanaka to send the file." 0.94 for Tanaka.
Without them it scores 0.14–0.24 and the bare name is missed: ONNX Runtime 1.20–1.23, the `ort` crate's own prebuilt
1.31, KleidiAI turned off, and x86-64 (measured under Rosetta). The eval numbers above were measured with KleidiAI.

So the app bundles Microsoft's official ONNX Runtime 1.32 next to the Model (on macOS, in `Contents/Frameworks`) and loads it at run time, and the
Rust path scores exactly like the Python run on both sets (`A4` in `eval/score.test.ts`). gline-rs was not used: it
pins ONNX Runtime 1.20 through `ort` rc.9; loading the official library into it was not tried, because its greedy
decoding (spans in text order) also differs from Python's and the port is about 100 lines. What follows:

- **Until ner-model/10 only arm64 with i8mm reached the measured quality.** The KleidiAI int8 kernels need i8mm, and
  GitHub's M1 runner (no i8mm) missed "Tanaka". The owner decided (2026-12-10, 2026-12-11) that the Model would load only
  on macOS arm64 with i8mm, and that everything else (Apple M1, Intel Macs, Linux, Windows) would mask with Rules only.

**A Model that scores the same on every processor (ner-model/10).** The bundled file is no longer onnx-community's
`model_int8.onnx`, which quantizes activations at run time. `scripts/quantize-model.py` makes it from onnx-community's
fp32 `model.onnx`: each MatMul weight is int8 per column behind a Cast and a Mul that ONNX Runtime folds back into float
weights at load, and the word embedding keeps int8 rows that become float per token. So the maths is float, and only
the weights are rounded. The file is 284 MB (onnx-community's int8 was 333 MB). `scripts/fetch-model.sh` makes it at
build time from the pinned fp32 file and checks it against the sha256 of the file measured here. The owner chose that
over hosting the file (2026-12-12); it needs Python with onnx and numpy at build time.

| Set | EN names | JA names | Org + place | Precision |
|---|---|---|---|---|
| Tuning (150 sentences) | 100% | 93% | 96% | 97% |
| Hold-out (60 sentences) | 96% (22/23) | 100% (23/23) | 97% | 92% |

The shipped Rust path at the converted floors (`A4` in `eval/score.test.ts`, which now checks that no score is more than
1 point below the Python run in the tables above). The spans were identical on all 210 sentences on arm64 (M4 Pro, ONNX
Runtime 1.32) and on x86-64 (the same Mac under Rosetta, ONNX Runtime 1.23). The Python probe gave "Tanaka" the same 0.965
with KleidiAI on, with it off, and on x86-64. Speed in Rust: 0.72 s per 2,000 characters on the M4 Pro (onnx-community's
int8 file: 0.69 s). Other weight-only builds were slower: ONNX Runtime's 8-bit `MatMulNBits` with float compute unpacks
every weight on every call (about 70 ms each, so about 10 s per 2,000 characters of short sentences).

- **Intel Macs** get Microsoft's last x86-64 Mac build, ONNX Runtime 1.23.2 (macOS 13.4 or later). `fetch-model.sh` joins
  it with the arm64 1.32 into one universal `libonnxruntime.dylib`, so each Mac loads its own half under the same name.
- **Windows** gets the official win-x64 1.32 (`onnxruntime.dll`).
- **Checked on GitHub's runners, not on real hardware:** Linux x64, Linux arm64 and Windows pass the Model tests and
  score the same as the eval. The M1 runner, a shared 3-core VM, took 2.9–4.1 s per 2,000 characters, so CI only
  reports that time; the 1 s limit is timed on a real M1 by hand. Intel Macs were checked under Rosetta only.
- **In the macOS app, ONNX Runtime is in `Contents/Frameworks`**, not next to the Model in Resources. Tauri signs
  frameworks with the app and leaves Resources unsigned, and notarization rejects an unsigned library (ner-model/08).
  So `tauri.macos.conf.json` lists the macOS resources file by file: a new file in `model/` must be added there too.
- **macOS 14.0 or later**, not 13.4: the arm64 ONNX Runtime 1.32 is built for macOS 14.0.

## Consequences

- The installer grows by roughly 400 MB, and the Model's name, source, licence and size are listed in the README and in
  Settings.
- The Model is not deterministic across versions: upgrading it changes output, so the test set is a regression gate
  (the steps are in the README, "For developers").
- The Model's Detections depend on the word split: changing or replacing TinySegmenter is a Model change and needs the
  test.
- **macOS 14.0 or later** (see Runtime). The app's minimum rises from 11.0.
  Building ONNX Runtime ourselves for 11.0 was not worth it.
- The installed app is about 400 MB. A universal macOS build carries ONNX Runtime for arm64 and x86-64 (see Runtime).
