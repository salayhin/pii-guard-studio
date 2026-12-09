# Store key in the OS keychain, with a key-file fallback and optional encryption

All persisted state (settings, profiles, history, audit log, vault) is written as one JSON blob, encrypted with AES-256-GCM using a random 256-bit key. The key is kept in the OS keychain. When the keychain can't be used before the first save, the key falls back to a `.store-key` file with 0600 permissions, and once that file exists it is always used. Encryption can be turned off, and then the file is plain JSON.

We chose availability over the strongest protection: the app must always start, even where there's no keychain (headless Linux, a locked keychain). There is no password-derived key, so the user never has to type a password just to open the app.

## Consequences

- If the key is lost (keychain reset, key file deleted), the store can't be read. The app then stops saving so the file is never overwritten, and once a store exists a keychain error is reported instead of creating a new key.
- The App lock and the Vault password don't protect data at rest. Only this key does.
