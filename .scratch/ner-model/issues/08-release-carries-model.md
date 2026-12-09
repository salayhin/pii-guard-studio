# 08: Release builds carry the Model and stay within size

**What to build:** release builds for macOS (universal) and Linux include the Model, run it from the installed location, and fail the build if the download grows past 400 MB.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model). Works alongside signed-releases ticket 03, which owns signing.

**Status:** ready-for-agent

- [ ] An installed release build (not a dev build) masks a bare name on both macOS and Linux
- [ ] The release workflow fails when an installer is larger than 400 MB
- [ ] The Model and ONNX Runtime are signed as part of the macOS app, so notarization still passes
- [ ] The Model file is not committed to the repository; the build fetches it from a pinned revision and checks its SHA-256
