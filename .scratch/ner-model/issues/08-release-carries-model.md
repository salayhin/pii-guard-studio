# 08: Release builds carry the Model and stay within size

**What to build:** release builds for macOS (universal) and Linux include the Model, run it from the installed location, and fail the build if the download grows past 400 MB.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model). Works alongside signed-releases ticket 03, which owns signing.

**Status:** ready-for-agent

**Open question for the owner (found 2026-12-10):** the Model probably misses bare names on Apple M1 too, not only on Intel (CI's M1 runner fails the tests an M4 Pro passes; likely no i8mm, unconfirmed). Decide whether M1 gets Rules only like Intel Macs, after confirming on a real M1 or in CI.

- [ ] An installed release build (not a dev build) masks a bare name on both macOS and Linux
- [ ] The release workflow fails when an installer is larger than 400 MB
- [ ] The Model and ONNX Runtime are signed as part of the macOS app, so notarization still passes
- [x] The Model file is not committed to the repository; the build fetches it from a pinned revision and checks its SHA-256 (`scripts/fetch-model.sh`, done in 02)

**Found in 02 (decide before building this)**

- The int8 Model only reaches the measured quality on arm64, where ONNX Runtime uses KleidiAI kernels. On x86-64 it scored "Tanaka" 0.23 instead of 0.94 (ADR 0005, "Runtime"). A Linux x64 release would miss bare names; Linux aarch64 and Apple Silicon are fine.
- Official ONNX Runtime has no Intel Mac build since 1.24. A universal macOS build bundles the arm64 library only, so on an Intel Mac the Model fails to load and masking uses Rules only.
- ONNX Runtime is `src-tauri/model/libonnxruntime.dylib`, bundled in Resources with the Model. It must be signed for notarization (signed-releases 03).

