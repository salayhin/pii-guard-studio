# Spec: Store key in the OS keychain with a key-file fallback (ADR 0002)

**Status:** ready-for-agent

**Source:** `docs/adr/0002-store-key-in-keychain-with-file-fallback.md`

## Problem Statement

The app keeps settings, Profiles, History, the Audit log and the Vault on disk. All of that can hold personal data or hints about it. The user wants it unreadable to anyone who copies the file. They also need the app to start every time, including on a headless Linux box or with a locked keychain, without typing a password just to open it. Most of all, they must never lose their saved data because the app replaced a key it couldn't read.

## Solution

All persisted state is one JSON blob encrypted with AES-256-GCM under a random 256-bit key. The key lives in the OS keychain. If the keychain can't be used before anything has been saved, the key goes into a `.store-key` file with owner-only permissions, and once that file exists it is always used. Once a store exists, a keychain error is reported, never answered with a new key, and the app stops saving so the unreadable file is never overwritten. The user can turn encryption off, and then the file is plain JSON.

## User Stories

1. As a user, I want my saved data encrypted on disk by default, so that someone who copies the file can't read it.
2. As a user, I want the app to open without asking me for a password, so that masking text stays quick.
3. As a macOS user, I want the key kept in the Keychain, so that it is protected by my login.
4. As a Linux user without a Secret Service, I want the app to still start and save, so that I can use it on a headless or minimal system.
5. As a Linux user on the fallback, I want the key file readable only by me, so that other local accounts can't read it.
6. As a user who started on the key-file fallback, I want the app to keep using that file after the keychain becomes available, so that my data stays readable.
7. As a user, I want a keychain error after I already have saved data to be reported, not silently replaced by a new key, so that my data is never orphaned.
8. As a user who clicked "Deny" on a keychain prompt, I want the app to say it couldn't read the key, so that I know to allow access and restart.
9. As a user whose store can't be read, I want the app to stop saving, so that the unreadable file isn't overwritten with an empty store.
10. As a user whose store can't be read, I want to see a clear message on start, so that I know my data is not lost yet.
11. As a user whose store can't be read, I want "Delete all data" to clear the unreadable file and let me start fresh, so that I am never stuck.
12. As a user, I want to turn encryption off, so that I can inspect or back up the file as plain JSON.
13. As a user who turns encryption back on, I want the next save to be encrypted, so that switching is safe in both directions.
14. As a user, I want each save to replace the file atomically, so that a crash mid-save never leaves a half-written store.
15. As a user, I want each save to use a fresh nonce, so that encryption stays sound over many saves.
16. As a user, I want a damaged key-file to be reported, not replaced, when a store already exists, so that one corrupt file doesn't destroy my data.
17. As a user, I want to understand that the App lock and the Vault password don't encrypt my data, so that I don't rely on them for protection at rest.
18. As a maintainer, I want the key logic tested without a real keychain, so that the never-replace-an-existing-key rule is checked in CI.
19. As a maintainer, I want the file format versioned with a magic prefix, so that encrypted and plain stores are told apart and a future format can be added.

## Implementation Decisions

- **File format:** encrypted files start with a 3-byte magic prefix, then a 12-byte random nonce, then the AES-256-GCM ciphertext of the JSON. Anything else is read as plain JSON.
- **Key lookup order:**
  1. If the key file exists, use it.
  2. Otherwise ask the keychain. Found → use it. Not found → create a key and store it in the keychain, but only while no **encrypted** store exists; otherwise report the key as missing.
  3. Only while **no encrypted store exists** (none at all, or a plain one), any keychain failure falls back to creating the key file.
  4. When a store exists, any keychain failure is returned as an error. No new key is ever created.
- **Fix needed:** today, a key file that exists but can't be decoded is silently replaced with a new key, which orphans an existing store. It must follow the same rule as the keychain: replace only when no store exists, otherwise report an error.
- **Fix needed:** the key file should be created with owner-only permissions from the start, not written first and restricted afterwards.
- **The front end blocks saving** when the load fails and shows the load-failed message on start and on each save attempt. "Delete all data" wipes the store file and unblocks saving.
- **Saves are atomic:** write to a temporary file, then rename over the store.
- **New seam:** the store's load, save and wipe logic takes the data directory and the keychain entry as inputs, and thin wrappers pass the real app data directory and OS keychain entry. Tests pass `keyring`'s built-in mock entry, which can be set to fail, so no custom keychain interface is needed. This is the only new seam.

## Testing Decisions

- **Seam:** the store core (load/save/wipe) against a temporary data directory, with a fake keychain. Tests assert on outcomes: data round-trips, an error is returned, which files exist. They don't assert on internal calls.
- **Tests to add (Rust):**
  - Round-trip: save encrypted, load gives the same JSON; the file starts with the magic prefix and doesn't contain the plaintext.
  - Plain mode: save with encryption off, the file is the JSON as-is, and load reads it.
  - Fresh install + keychain unavailable → the key file is created with 0600 permissions and save succeeds.
  - Existing store + keychain denied → load returns an error and no key file is created.
  - Existing key file → used even when the keychain has a different key.
  - Existing store + corrupt key file → error, and the key file is not overwritten.
  - Wrong key → load fails with the "wrong key?" error, not garbage.
  - Wipe removes the store; wiping a missing store is not an error.
- **Front-end test to add:** when loading fails, no save reaches the platform layer until "Delete all data" runs. Prior art: the store test suite (privacy settings, live preview) already stubs the platform layer.
- **Prior art:** none for Rust yet; these are the first Rust unit tests. Add `cargo test` to CI next to `npm test`.

## Out of Scope

- A password-derived key, which ADR 0002 rejects so the user never types a password to open the app.
- Key rotation or re-encryption with a new key.
- Recovering data after a lost key. By design, it can't be recovered.
- Encrypting individual fields separately, or the Vault under its own password.

## Further Notes

- On macOS, the Keychain identifies the app by its signing Team ID and bundle identifier. ADR 0004 depends on this: a stable Developer ID means updates never prompt. Changing the identifier or Team ID makes every user see a prompt, and anyone who clicks Deny can't read their data.
- The whole store, Audit log included, is rewritten on every change. There is already a `shortcut:` note about moving to append-only files past ~10k audit entries.
