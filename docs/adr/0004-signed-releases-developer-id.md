---
status: proposed
---

# Every release is signed: macOS through Developer ID and notarization

No unsigned installer is ever published. macOS builds are signed with an Individual Apple Developer ID, notarized with
an App Store Connect API key, and distributed through GitHub Releases, not the Mac App Store. Linux builds carry a
GitHub artifact attestation and a `SHA256SUMS` file. Windows is not released until it can be signed, which will be a
separate ADR. Signing happens only in GitHub Actions on `v*` tags, using repository secrets. Local signing is for
testing only.

The status becomes **accepted** once the first signed and notarized release ships.

## Why

- **Gatekeeper.** macOS blocks downloaded apps that aren't signed and notarized. Since macOS 15, right-click → Open no
  longer gets around this, so an unsigned app looks broken to most users.
- **The Keychain trusts the signature.** The store's encryption key lives in the Keychain, which recognises the app by
  its signing Team ID. A stable Developer ID means updates never trigger a Keychain prompt. Unsigned and ad-hoc builds
  get a new identity on every build, so every update would ask again.

## Considered options

- **Unsigned or ad-hoc preview builds:** rejected. Gatekeeper blocks them, and the Keychain prompts after every update.
- **Mac App Store:** rejected. It requires the App Sandbox, which moves the data file into a container and needs
  entitlements for the Keychain and the global ⌘⇧M hotkey. It also adds a review for every release.
- **Apple ID with an app-specific password for notarization:** rejected. It's tied to a personal login. An API key can be
  revoked on its own, which suits CI.
- **Organization developer account:** not needed yet. It requires a registered company and a D-U-N-S number.
- **GPG keys for Linux:** rejected while the repo is public. Artifact attestations need no key to manage or protect.

## Consequences

- **Changing the signing team is costly.** Switching to another team, including a later move to an Organization account,
  gives every user a Keychain prompt. Anyone who clicks Deny can't read their saved data until they allow access.
- **Signing secrets live only in GitHub** (certificate, its password, signing identity, and the API key and its IDs).
  The `.p12` and `.p8` files are never committed. `scripts/setup-signing-secrets.sh` walks through creating them and sets
  the secrets; run it again when the certificate expires or the API key is rotated.
- **The macOS release job must fail when signing secrets are missing**, because `tauri-action` otherwise builds an
  unsigned app without warning.
- **The repo must stay public** for Linux attestations. Making it private would mean GitHub Enterprise or a GPG key.
- **Windows users get no build** until Windows signing is decided.
