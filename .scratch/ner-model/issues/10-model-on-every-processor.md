# 10: The Model finds names on every Mac and PC, not only Apple M2 or later

**What to build:** a Model file that scores the same on every processor, so Apple M1, Intel Macs, Linux (x64 and arm64) and Windows find bare names too. Today they get Rules only (08): the bundled `model_int8.onnx` quantizes activations at run time, and only ONNX Runtime's KleidiAI i8mm kernels on Apple M2 or later keep that accurate enough. The most likely fix is a weight-only int8 copy of GLiNER multi v2.1 (int8 weights, float maths), about the same size, made once with ONNX Runtime's quantization tools and pinned like today's file. The published alternatives are all over 400 MB (fp16 553 MB, q4f16 450 MB, q4 853 MB).

**Blocked by:** 08 (Release builds carry the Model and stay within size)

**Status:** needs-human (timing on a real Apple M1)

**Decided by owner (2026-12-12):** the build makes the Model from onnx-community's pinned fp32 file (`scripts/quantize-model.py`, run by `scripts/fetch-model.sh`) and checks its sha256, instead of a hosted file.

- [x] The new file scores like the eval (ADR 0005 floors) on the 150 tuning and 60 hold-out sentences, run on a machine without i8mm (CI's Linux x64 or M1 runner) _(CI run 48816831472, 2026-12-12: Linux x64 and arm64 score the same as locally on both sets, and both built the Model with the pinned sha256)_
- [ ] Still under 400 MB per installer and under 1 s per 2,000 characters on the owner's Mac and on a real Apple M1 _(owner's Mac: 0.72 s. Linux installers 288–367 MB (run 48816831472). CI's macOS runner, a 3-core M1 VM, took 2.92 s, then 4.07 s on a re-run, so the owner decided (2026-12-12) to time a real M1 by hand: `cargo test --release -- --ignored model_reads --nocapture`. On CI the timing is report-only. Windows installers 280–284 MB (run 48822237655). Run 48828721541: universal `.dmg` 291 MiB, macOS eval the same as Linux and Windows, M1 VM timing 5.6 s (report only))_
- [x] The i8mm check in `src-tauri/src/ner.rs` (`fast_int8`) is removed, and the Model tests run on every CI runner
- [x] Intel Macs: the universal build also bundles an x86-64 ONNX Runtime (Microsoft's last Intel Mac build is 1.23) and loads the right one _(one universal `libonnxruntime.dylib` from `lipo`; Rust Model tests pass as x86-64 under Rosetta)_
- [x] Windows: `scripts/fetch-model.sh` fetches ONNX Runtime for Windows _(CI run 48822237655: falls back to Python's zipfile when Git Bash has no `unzip`; Rust Model tests pass and the eval scores the same as Linux)_
- [x] ADR 0005 records the new file and its results; README and Settings "About detection" no longer say Apple M2 or later _(the website, `web/index.html`, too: updated 2026-12-12, all downloads show the built-in Model)_
