# 02: Signing credentials are in GitHub secrets

**What to build:** the repository holds everything CI needs to sign and notarize macOS builds, under the names ticket 03 reads. The credential files themselves exist only on the owner's machine and in GitHub secrets.

**Blocked by:** 01 (Repo is on GitHub as a public repo)

**Status:** needs-human (requires the owner's Apple Developer account)

**To do it:** run `./scripts/setup-signing-secrets.sh` from the repository root on your Mac. It opens each Apple page, checks the certificate is in your keychain and the `.p12` password is right, and sets the six secrets with `gh`. The secrets never pass through an agent.

- [ ] Apple Developer Program membership (Individual) is active
- [ ] A **Developer ID Application** certificate is created and exported as a password-protected `.p12`
- [ ] An App Store Connect API key with the Developer role is created, and its `.p8` downloaded
- [ ] These repository secrets exist: `APPLE_CERTIFICATE` (the `.p12`, base64), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (for example `Developer ID Application: Name (TEAMID)`), `APPLE_API_KEY` (key ID), `APPLE_API_ISSUER` (issuer ID), `APPLE_API_PRIVATE_KEY` (the `.p8` contents)
- [ ] The `.p12` and `.p8` are stored somewhere safe outside the repository, and neither file is in git history
- [ ] The Team ID is written down: changing it later gives every user a Keychain prompt (ADR 0004)
