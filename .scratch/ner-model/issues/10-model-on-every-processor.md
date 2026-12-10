# 10: The Model finds names on every Mac and PC, not only Apple M2 or later

**What to build:** a Model file that scores the same on every processor, so Apple M1, Intel Macs, Linux x64 and Windows find bare names too. Today they get Rules only (08): the bundled `model_int8.onnx` quantizes activations at run time, and only ONNX Runtime's KleidiAI i8mm kernels (Apple M2 or later, arm64 Linux) keep that accurate enough. The most likely fix is a weight-only int8 copy of GLiNER multi v2.1 (int8 weights, float maths), about the same size, made once with ONNX Runtime's quantization tools and pinned like today's file. The published alternatives are all over 400 MB (fp16 553 MB, q4f16 450 MB, q4 853 MB).

**Blocked by:** 08 (Release builds carry the Model and stay within size)

**Status:** ready-for-agent

- [ ] The new file scores like the eval (ADR 0005 floors) on the 150 tuning and 60 hold-out sentences, run on a machine without i8mm (CI's Linux x64 or M1 runner)
- [ ] Still under 400 MB per installer and under 1 s per 2,000 characters on the owner's Mac and on CI's M1 runner
- [ ] The i8mm check in `src-tauri/src/ner.rs` (`fast_int8`) is removed, and the Model tests run on every CI runner
- [ ] Intel Macs: the universal build also bundles an x86-64 ONNX Runtime (Microsoft's last Intel Mac build is 1.23) and loads the right one
- [ ] Windows: `scripts/fetch-model.sh` fetches ONNX Runtime for Windows
- [ ] ADR 0005 records the new file and its results; README and Settings "About detection" no longer say Apple M2 or later
