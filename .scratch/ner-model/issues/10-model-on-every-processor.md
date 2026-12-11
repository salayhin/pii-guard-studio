# 10: The Model finds names on every Mac and PC, not only Apple M2 or later

**What to build:** a Model file that scores the same on every processor, so Apple M1, Intel Macs, Linux (x64 and arm64) and Windows find bare names too. Today they get Rules only (08): the bundled `model_int8.onnx` quantizes activations at run time, and only ONNX Runtime's KleidiAI i8mm kernels on Apple M2 or later keep that accurate enough. The most likely fix is a weight-only int8 copy of GLiNER multi v2.1 (int8 weights, float maths), about the same size, made once with ONNX Runtime's quantization tools and pinned like today's file. The published alternatives are all over 400 MB (fp16 553 MB, q4f16 450 MB, q4 853 MB).

**Blocked by:** 08 (Release builds carry the Model and stay within size)

**Status:** needs-human (a CI run: the M1 timing, the Model tests on Linux and Windows, the installer sizes)

**Decided by owner (2026-12-12):** the build makes the Model from onnx-community's pinned fp32 file (`scripts/quantize-model.py`, run by `scripts/fetch-model.sh`) and checks its sha256, instead of a hosted file.

- [ ] The new file scores like the eval (ADR 0005 floors) on the 150 tuning and 60 hold-out sentences, run on a machine without i8mm (CI's Linux x64 or M1 runner) _(locally: at or above the eval on both sets; identical spans on arm64 and on x86-64 under Rosetta; Python with KleidiAI off gives the same scores. Not yet run on CI: `build.yml` now runs the eval on every runner)_
- [ ] Still under 400 MB per installer and under 1 s per 2,000 characters on the owner's Mac and on CI's M1 runner _(owner's Mac: 0.72 s. The M1 timing is a new `build.yml` step; the size check was already there. Estimated macOS installer about 300 MB: Model 269 MB and universal ONNX Runtime 24 MB gzipped)_
- [x] The i8mm check in `src-tauri/src/ner.rs` (`fast_int8`) is removed, and the Model tests run on every CI runner
- [x] Intel Macs: the universal build also bundles an x86-64 ONNX Runtime (Microsoft's last Intel Mac build is 1.23) and loads the right one _(one universal `libonnxruntime.dylib` from `lipo`; Rust Model tests pass as x86-64 under Rosetta)_
- [x] Windows: `scripts/fetch-model.sh` fetches ONNX Runtime for Windows _(not run on Windows yet: CI's first run)_
- [x] ADR 0005 records the new file and its results; README and Settings "About detection" no longer say Apple M2 or later _(the website, `web/index.html`, still does: it describes the released version)_
