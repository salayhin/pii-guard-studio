# 02: "Mask text" finds a bare name with the bundled Model

**What to build:** the tracer bullet. In the desktop app with the GDPR Profile, typing "Please ask Tanaka to send the file." or "佐藤が来週大阪に行きます。" and pressing Mask text masks the name (and the place), offline, with the Model shipped inside the app and run in Rust. Live highlighting keeps running Rules only.

**Blocked by:** 01 (The chosen Model holds up on text it was not tuned on)

**Status:** ready-for-agent

- [ ] The int8 GLiNER multi model and its tokenizer are bundled with the app; nothing is downloaded at run time and the app still has no network permission
- [ ] Rust returns spans (start, end, type, raw score) in UTF-16 offsets of the scanned text, using TinySegmenter to split Japanese into words. Check first whether an existing GLiNER crate can take pre-split words; otherwise port the span decoding
- [ ] Model scores are converted before they meet the Threshold (raw 0.5 → 0.7, 1.0 → 1.0, linear; lower scores scaled down), and the default floors are 0.7 for Name and 0.76 for Organization and Location
- [ ] Rules still win every overlap, and a bare "Tanaka" later in the text joins the same Label token as "Kenji Tanaka" found by the Model
- [ ] Mask text shows a busy state while the Model runs and never freezes the window
- [ ] Running the 150 test sentences through the Rust path gives the same scores as the Python test (within 1 point), so the shipped build is the one that was measured
- [ ] Each Detection from the Model shows "Model" as its source in Review
- [ ] The app's minimum macOS version is 13.4, as ONNX Runtime requires
