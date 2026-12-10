# 02: "Mask text" finds a bare name with the bundled Model

**What to build:** the tracer bullet. In the desktop app with the GDPR Profile, typing "Please ask Tanaka to send the file." or "佐藤が来週大阪に行きます。" and pressing Mask text masks the name (and the place), offline, with the Model shipped inside the app and run in Rust. Live highlighting keeps running Rules only.

**Blocked by:** 01 (The chosen Model holds up on text it was not tuned on)

**Status:** done (clicked through 2026-12-11 in a debug build: both bare names masked, busy state shown, Review shows "Model". 大阪 was missed because Location is off in the owner's own GDPR Profile; the Model returns it at 0.91)

- [x] The int8 GLiNER multi model and its tokenizer are bundled with the app; nothing is downloaded at run time and the app still has no network permission
- [x] Rust returns spans (start, end, type, raw score) in UTF-16 offsets of the scanned text, using TinySegmenter to split Japanese into words. Check first whether an existing GLiNER crate can take pre-split words; otherwise port the span decoding
- [x] Model scores are converted before they meet the Threshold (raw 0.5 → 0.7, 1.0 → 1.0, linear; lower scores scaled down), and the default floors are 0.7 for Name and 0.76 for Organization and Location
- [x] Rules still win every overlap, and a bare "Tanaka" later in the text joins the same Label token as "Kenji Tanaka" found by the Model
- [x] Mask text shows a busy state while the Model runs and never freezes the window
- [x] Running the 150 test sentences through the Rust path gives the same scores as the Python test (within 1 point), so the shipped build is the one that was measured
- [x] Each Detection from the Model shows "Model" as its source in Review
- [x] The app's minimum macOS version is ~~13.4~~ 14.0, as ONNX Runtime requires (the official build the Model needs is built for 14.0)

**Notes**

- gline-rs takes pre-split words (its `Splitter` trait) but pins ONNX Runtime 1.20, which scores this int8 Model wrongly, so `src-tauri/src/ner.rs` ports the pipeline (about 100 lines) on `ort` 2.0.0-rc.15 with Microsoft's ONNX Runtime 1.32 loaded at run time. See ADR 0005, "Runtime".
- The `tinysegmenter` crate is unsound (invalid chars as boundary markers, panics), so it is vendored in `src-tauri/src/tinysegmenter/` with valid markers and the JavaScript original's boundary rule.
- Rust vs Python: identical scores on the tuning set (100 / 91 / 86 / 97) and the hold-out (96 / 91 / 97 / 93). Regenerate with `cargo run --release --example ner_eval --manifest-path src-tauri/Cargo.toml`.
- The Model reaches these scores only on arm64. Handed to 08.

