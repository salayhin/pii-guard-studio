# 04: The Linux release can be verified

**What to build:** a `v*` tag release ships the Linux AppImage and `.deb` with a GitHub artifact attestation for each, plus a `SHA256SUMS` file. A user can check both from the README without any key to import (ADR 0004 chose attestations over GPG).

**Blocked by:** 01 (Repo is on GitHub as a public repo)

**Status:** ready-for-agent

- [ ] The tag release lists the AppImage, the `.deb` and `SHA256SUMS`
- [ ] Each Linux artifact has a build-provenance attestation, and `gh attestation verify <file> --repo <owner>/<repo>` passes for a downloaded copy
- [ ] `sha256sum -c SHA256SUMS` passes on unchanged downloads and fails on a modified file
- [ ] The extra permissions attestations need are granted only to the Linux job, not the whole workflow
- [ ] The README has a short "Verify your download" section with both commands
