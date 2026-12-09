# 01: The store key never orphans saved data, and is tested without a real keychain

**What to build:** a user's saved data is never made unreadable by the app itself. Today a `.store-key` file that exists but can't be decoded is silently replaced with a new key, even when a store already exists. The original key is then gone for good. The key file is also written readable first and restricted afterwards. Fix both, following the rule the keychain path already follows (ADR 0002: once a store exists, report an error, never make a new key), and add the project's first Rust tests to prove the whole key lookup.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The store's load, save and wipe logic takes the data folder and the keychain entry as inputs. The app passes the real ones; tests pass a temp folder and `keyring`'s built-in mock (no custom keychain interface)
- [x] An existing store plus a corrupt key file gives an error, and the key file is left untouched
- [x] A new key file is created owner-only (0600) from the start, never readable by others even briefly
- [x] Tests cover: encrypted round trip (the file starts with the magic prefix and has no plaintext), plain mode, wrong key gives the "wrong key?" error, wipe (including a missing store), a fresh install with the keychain failing falls back to a 0600 key file, an existing store with the keychain denied gives an error and creates no key file, and an existing key file is used even when the keychain holds a different key
- [x] CI runs the Rust tests next to `npm test`, after the front end is built (Tauri's context needs the built front end to compile) _(passed on Linux and Windows in run 48322198110; the macOS job never got a GitHub runner in two attempts, and the same 13 tests pass locally on macOS)_

The release workflow is also changed by signed-releases ticket 03. Whichever ticket lands second rebases onto the other.
