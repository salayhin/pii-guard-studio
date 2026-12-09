# Spec: Every release is signed (ADR 0004)

**Status:** ready-for-agent

**Source:** `docs/adr/0004-signed-releases-developer-id.md` (status: proposed, accepted once the first signed and notarized release ships)

**Tickets:** `.scratch/signed-releases/issues/01`–`05`

## Problem Statement

People download the app to protect personal data, so they have to trust the installer they run. Right now a tagged release produces unsigned builds. On macOS 15 and later, Gatekeeper blocks an unsigned app with no right-click way around it, so the app looks broken. Every unsigned or ad-hoc build also gets a new identity, so the Keychain that holds the store key (ADR 0002) prompts after every update. Linux users can't check that a download came from this repository. Windows builds are unsigned and set off SmartScreen.

## Solution

No unsigned installer is ever published. Pushing a `v*` tag runs GitHub Actions. They build a universal macOS `.dmg`, signed with an Individual Apple Developer ID and notarized with an App Store Connect API key, plus Linux builds that carry a GitHub artifact attestation and a `SHA256SUMS` file. The results go to a draft GitHub Release. If any signing secret is missing, the macOS job fails before building and names the missing secrets. Windows isn't released until a separate ADR decides how to sign it.

## User Stories

1. As a macOS user, I want to open the downloaded app without Gatekeeper blocking it, so that installing is a double-click.
2. As a macOS user, I want updates to keep access to my saved data without a Keychain prompt, so that updating is painless.
3. As a macOS user, I want the `.dmg` to carry a stapled notarization ticket, so that it opens even when I'm offline.
4. As a macOS user on Apple silicon or Intel, I want one universal download, so that I don't have to pick an architecture.
5. As a Linux user, I want a `SHA256SUMS` file with each release, so that I can check my download wasn't corrupted.
6. As a Linux user, I want a GitHub artifact attestation for each build, so that I can verify with `gh attestation verify` that it was built from this repository.
7. As a Linux user, I want the README to show the exact verify commands, so that checking takes one copy-paste.
8. As a Windows user, I want the README to say plainly that Windows builds are waiting on a signing decision, so that I'm not left looking for a download that doesn't exist.
9. As a user, I want every published installer to be signed or attested, so that I never run an unverified build of a privacy tool.
10. As the maintainer, I want a tag run with missing signing secrets to fail before building and list the missing names, so that an unsigned app can never slip out.
11. As the maintainer, I want the workflow to verify the signature (deep, strict), the Gatekeeper result ("Notarized Developer ID") and the stapled ticket, and fail otherwise, so that a broken signing step is caught in CI, not by users.
12. As the maintainer, I want the API key file and the temporary signing keychain removed at the end of the job, even on failure, so that secrets don't linger on the runner.
13. As the maintainer, I want manual (non-tag) runs never to create or update a GitHub Release, so that test builds can't be mistaken for releases.
14. As the maintainer, I want releases created as drafts, so that I can check them before publishing.
15. As the maintainer, I want signing secrets to live only in GitHub repository secrets, so that the `.p12` and `.p8` files are never committed.
16. As the maintainer, I want notarization to use a revocable API key, not my Apple ID, so that a leak can be cut off without touching my personal login.
17. As the maintainer, I want the bundle identifier never to change, so that the Keychain keeps recognising the app.
18. As the maintainer, I want the repository public, so that Linux attestations work without GitHub Enterprise or a GPG key.
19. As the maintainer, I want ADR 0004 marked accepted once the first signed release ships, so that the decision record matches reality.

## Implementation Decisions

- **Trigger:** only `v*` tags publish. Manual runs build and upload workflow artifacts but pass no tag, so no Release is created.
- **macOS job:**
  - A first step checks that every required secret is present (certificate, its password, signing identity, API key, key ID, issuer ID) and fails with the missing names. It runs before any build step.
  - Signing and notarization go through the existing release action, using the env vars it expects. The certificate is imported into a temporary keychain.
  - After the build, a verify step checks the signature (deep, strict), asks Gatekeeper for the "Notarized Developer ID" source, and validates the stapled ticket. Any failure fails the job.
  - A cleanup step that always runs deletes the API key file and the temporary keychain.
- **Linux job:** builds the AppImage and `.deb`, writes `SHA256SUMS` over them, creates a GitHub artifact attestation for each, and attaches all of it to the draft Release. Needs the `id-token: write` and `attestations: write` permissions.
- **Windows** is removed from the release matrix.
- **The bundle identifier stays unchanged.** The Keychain matches on Team ID plus identifier.
- **Changing the signing team** (including a later move to an Organization account) is treated as a breaking change and needs its own ADR, because every user gets a Keychain prompt.
- **Rejected options:** unsigned or ad-hoc preview builds, the Mac App Store (sandbox moves the data file and needs entitlements for the Keychain and the global hotkey), notarization through an Apple ID, an Organization account (needs a D-U-N-S number), and GPG keys for Linux.

## Testing Decisions

- **Seam:** the release workflow run itself. There are no unit tests for CI. Each behaviour is checked by a real run whose outcome is visible in GitHub.
- A good check asserts on what a user or maintainer sees: the job failed with named secrets, the Release has these files, `gh attestation verify` passes, Gatekeeper accepts the app.
- **Checks:**
  - A tag pushed to a fork or test repo with no secrets: the macOS job fails at the secrets check, lists the names, and nothing is uploaded.
  - A manual run: workflow artifacts exist, no Release is created or changed.
  - A tag with secrets: the verify step passes, and the downloaded `.dmg` opens on a clean macOS 15 machine with no prompt.
  - Linux: `sha256sum -c SHA256SUMS` passes and `gh attestation verify <file> --repo <owner>/<repo>` passes on the downloaded files.
  - Update path: installing version N+1 over version N opens the existing store with no Keychain prompt.
- **Prior art:** the existing build workflow already runs `npm test` before the release action. The checks above add to it.

## Out of Scope

- Windows signing. That needs a separate ADR.
- Auto-update.
- Mac App Store distribution.
- An Organization developer account.
- Reproducible builds.

## Further Notes

- The workflow change has to land before the first real `v*` tag. Until then, the existing workflow would publish unsigned Windows and macOS builds.
- When ADR 0005 lands, the release carries the Model (ner-model ticket 08), and the download limit check (400 MB) runs in the same jobs. The two specs share the release workflow, so their changes need to be sequenced, not done in parallel.
- Making the repository private later would break Linux attestations.
