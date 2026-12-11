# 04: The Linux release can be verified

**What to build:** a `v*` tag release ships the Linux AppImage and `.deb` with a GitHub artifact attestation for each, plus a `SHA256SUMS` file. A user can check both from the README without any key to import (ADR 0004 chose attestations over GPG).

**Blocked by:** 01 (Repo is on GitHub as a public repo)

**Status:** done (v0.1.0-rc.2, run 48841094758, 2026-12-12)

- [x] The tag release lists the AppImage, the `.deb` and `SHA256SUMS` _(x64 and arm64 each, plus `.rpm`)_
- [x] Each Linux artifact has a build-provenance attestation, and `gh attestation verify <file> --repo <owner>/<repo>` passes for a downloaded copy _(checked on the downloaded aarch64 `.rpm`; its `SHA256SUMS` line says OK)_
- [x] `sha256sum -c SHA256SUMS` passes on unchanged downloads and fails on a modified file _(tested locally with the README's `--ignore-missing` form)_
- [x] The extra permissions attestations need are granted only to the Linux job, not the whole workflow _(`linux-verify` job; the workflow default is `contents: read`)_
- [x] The README has a short "Verify your download" section with both commands

**Also:** the `.rpm` from `targets: "all"` is checksummed and attested too, and the job fails unless both architectures (x64 and arm64) have all three installers.
