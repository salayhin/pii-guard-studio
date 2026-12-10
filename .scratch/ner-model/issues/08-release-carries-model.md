# 08: Release builds carry the Model and stay within size

**What to build:** release builds for macOS (universal) and Linux include the Model, run it from the installed location, and fail the build if the download grows past 400 MB.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model). Works alongside signed-releases ticket 03, which owns signing.

**Status:** needs-human (installed-app check on macOS; notarization needs signed-releases 02 and 03)

**Decided by the owner (2026-12-10):** processors without i8mm (Apple M1, Intel Macs, Linux x64, Windows) get Rules only with 04's warning: `Ner::load` refuses to run there. A Model that works everywhere is ner-model/10.

- [ ] An installed release build (not a dev build) masks a bare name on macOS (M2 or later)
- [x] The release workflow fails when an installer is larger than 400 MB _(step in `build.yml`, tested locally with a 401 MB file)_
- [ ] The Model and ONNX Runtime are signed as part of the macOS app, so notarization still passes _(done on our side: ONNX Runtime moved to `Contents/Frameworks` (`tauri.macos.conf.json`), which Tauri signs; an ad-hoc local build shows it signed and no Mach-O left in Resources. Notarization itself is checked in signed-releases 05)_
- [x] The Model file is not committed to the repository; the build fetches it from a pinned revision and checks its SHA-256 (`scripts/fetch-model.sh`, done in 02)

**Found in 02 (decide before building this)**

- The int8 Model only reaches the measured quality on arm64, where ONNX Runtime uses KleidiAI kernels. On x86-64 it scored "Tanaka" 0.23 instead of 0.94 (ADR 0005, "Runtime"). A Linux x64 release would miss bare names; Linux aarch64 and Apple Silicon are fine.
- Official ONNX Runtime has no Intel Mac build since 1.24. A universal macOS build bundles the arm64 library only, so on an Intel Mac the Model fails to load and masking uses Rules only.
- ONNX Runtime is `src-tauri/model/libonnxruntime.dylib`. Tauri left it unsigned in Resources, so the macOS app now carries it in `Contents/Frameworks`, which Tauri signs (decided 2026-12-11).
- Linux x64 is Rules only, so the release matrix also builds arm64 Linux (decided 2026-12-11).
- arm64 Linux turned out Rules only too: on `ubuntu-22.04-arm` (which has i8mm) the Model found no name in the v0.1.0-rc.1 build, so `fast_int8` now allows macOS only (decided 2026-12-11). The arm64 Linux release stays, Rules only.

