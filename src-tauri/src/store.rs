//! Encrypted local store.
//!
//! File: `<app data dir>/store.bin`
//! - Encrypted:  b"VT1" + 12-byte nonce + AES-256-GCM ciphertext of the JSON.
//! - Plain:      the JSON itself (only when the user turns encryption off).
//!
//! The 256-bit key lives in the OS keychain (macOS Keychain, Windows Credential
//! Manager, Linux Secret Service). If no keychain is available, it falls back to a
//! key file next to the store. On Unix the key file and the store are owner-only (0600);
//! on Windows they rely on the per-user app data folder's permissions.

use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rand::RngCore;
use keyring::Entry;
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

const MAGIC: &[u8] = b"VT1";
const SERVICE: &str = "app.piiguardstudio.desktop";
const ACCOUNT: &str = "store-key";

type Res<T> = Result<T, Box<dyn std::error::Error>>;
/// The keychain entry for the store key, or why it couldn't be opened.
type Keychain<'a> = Result<&'a Entry, &'a keyring::Error>;

fn data_dir(app: &AppHandle) -> Res<PathBuf> {
    let dir = app.path().app_data_dir()?;
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn store_path(dir: &Path) -> PathBuf {
    dir.join("store.bin")
}

fn key_file(dir: &Path) -> PathBuf {
    dir.join(".store-key")
}

fn new_key() -> [u8; 32] {
    let mut k = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut k);
    k
}

fn decode_key(s: &str) -> Option<[u8; 32]> {
    let v = B64.decode(s.trim()).ok()?;
    v.try_into().ok()
}

/// Reads the fallback key file, creating it if needed. A key file that is damaged is only replaced while
/// nothing has been saved (`fresh`): once a store exists, replacing it would make the store unreadable for good.
fn key_from_file(dir: &Path, fresh: bool) -> Res<[u8; 32]> {
    let path = key_file(dir);
    match fs::read_to_string(&path) {
        Ok(s) => match decode_key(&s) {
            Some(k) => return Ok(k),
            None if !fresh => return Err("the key file is damaged, so the saved data can't be decrypted".into()),
            None => {}
        },
        Err(e) if e.kind() != io::ErrorKind::NotFound && !fresh => {
            return Err(format!("could not read the key file: {e}").into())
        }
        Err(_) => {}
    }
    let k = new_key();
    write_private(&path, B64.encode(k).as_bytes())?;
    Ok(k)
}

/// Writes a file only the owner can read (on Unix) and flushes it to disk, so a crash right after
/// can't leave an empty key file next to a store that needs it.
fn write_private(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600); // owner-only from the moment it exists
    let mut file = opts.open(path)?;
    #[cfg(unix)]
    {
        // `mode` only applies to new files: narrow a replaced one too, before anything is written.
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(fs::Permissions::from_mode(0o600))?;
    }
    io::Write::write_all(&mut file, bytes)?;
    file.sync_all()
}

/// True when no encrypted store exists, so no saved data depends on the current key.
fn nothing_encrypted(dir: &Path) -> bool {
    match fs::read(store_path(dir)) {
        Ok(bytes) => !bytes.starts_with(MAGIC),
        Err(e) => e.kind() == io::ErrorKind::NotFound,
    }
}

/// Returns the store key, creating it on first use.
fn get_key(dir: &Path, keychain: Keychain) -> Res<[u8; 32]> {
    // Making a new key is only safe while no encrypted store exists: once one does, a keychain error
    // (for example the user clicking "Deny") or a missing entry must not replace the key that encrypted it.
    let fresh = nothing_encrypted(dir);
    // A key file from an earlier fallback keeps working.
    if key_file(dir).exists() {
        return key_from_file(dir, fresh);
    }
    match keychain {
        Ok(entry) => match entry.get_password() {
            Ok(s) => decode_key(&s).ok_or_else(|| "corrupt key in keychain".into()),
            Err(keyring::Error::NoEntry) if !fresh => {
                Err("the encryption key is missing from the keychain, so the saved data can't be decrypted".into())
            }
            Err(keyring::Error::NoEntry) => {
                let k = new_key();
                match entry.set_password(&B64.encode(k)) {
                    Ok(()) => Ok(k),
                    Err(_) if fresh => key_from_file(dir, fresh),
                    Err(e) => Err(e.into()),
                }
            }
            Err(_) if fresh => key_from_file(dir, fresh),
            Err(e) => Err(format!("could not read the encryption key from the keychain: {e}").into()),
        },
        Err(_) if fresh => key_from_file(dir, fresh),
        Err(e) => Err(format!("could not open the keychain: {e}").into()),
    }
}

pub fn load(app: &AppHandle) -> Res<Option<String>> {
    let entry = Entry::new(SERVICE, ACCOUNT);
    load_in(&data_dir(app)?, entry.as_ref())
}

pub fn save(app: &AppHandle, data: &str, encrypt: bool) -> Res<()> {
    let entry = Entry::new(SERVICE, ACCOUNT);
    save_in(&data_dir(app)?, entry.as_ref(), data, encrypt)
}

pub fn wipe(app: &AppHandle) -> Res<()> {
    wipe_in(&data_dir(app)?)
}

fn load_in(dir: &Path, keychain: Keychain) -> Res<Option<String>> {
    let path = store_path(dir);
    let bytes = match fs::read(&path) {
        Ok(b) => b,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.into()),
    };
    if bytes.starts_with(MAGIC) && bytes.len() > MAGIC.len() + 12 {
        let key = get_key(dir, keychain)?;
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "invalid encryption key length")?;
        let nonce = Nonce::try_from(&bytes[MAGIC.len()..MAGIC.len() + 12]).map_err(|_| "invalid nonce")?;
        let plain = cipher
            .decrypt(&nonce, &bytes[MAGIC.len() + 12..])
            .map_err(|_| "could not decrypt the store (wrong key?)")?;
        Ok(Some(String::from_utf8(plain)?))
    } else {
        Ok(Some(String::from_utf8(bytes)?))
    }
}

fn save_in(dir: &Path, keychain: Keychain, data: &str, encrypt: bool) -> Res<()> {
    let path = store_path(dir);
    let tmp = path.with_extension("tmp");
    let out = if encrypt {
        let key = get_key(dir, keychain)?;
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| "invalid encryption key length")?;
        let mut nonce = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce);
        let ct = cipher
            .encrypt(&Nonce::from(nonce), data.as_bytes())
            .map_err(|_| "encryption failed")?;
        let mut v = Vec::with_capacity(MAGIC.len() + 12 + ct.len());
        v.extend_from_slice(MAGIC);
        v.extend_from_slice(&nonce);
        v.extend_from_slice(&ct);
        v
    } else {
        data.as_bytes().to_vec()
    };
    write_private(&tmp, &out)?;
    fs::rename(&tmp, &path)?; // atomic replace
    Ok(())
}

fn wipe_in(dir: &Path) -> Res<()> {
    let path = store_path(dir);
    // store.tmp is left behind if a save crashed before its rename; it can hold the whole store.
    for p in [path.with_extension("tmp"), path] {
        match fs::remove_file(p) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use keyring::{mock::MockCredential, Entry};

    const DATA: &str = r#"{"settings":{"user":"alice@example.com"}}"#;

    /// A fresh, empty folder per test.
    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pii-guard-store-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn mock_keychain() -> Entry {
        Entry::new_with_credential(Box::new(MockCredential::default()))
    }

    #[test]
    fn encrypted_store_round_trips_and_hides_the_text() {
        let dir = temp_dir("round-trip");
        let kc = mock_keychain();
        save_in(&dir, Ok(&kc), DATA, true).unwrap();
        let bytes = fs::read(dir.join("store.bin")).unwrap();
        assert!(bytes.starts_with(MAGIC));
        assert!(!String::from_utf8_lossy(&bytes).contains("alice@example.com"));
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    /// Makes the next keychain call fail, as when the user clicks "Deny" or the keychain is locked.
    fn deny_next(kc: &Entry) {
        let mock: &MockCredential = kc.get_credential().downcast_ref().unwrap();
        mock.set_error(keyring::Error::NoStorageAccess("denied".into()));
    }

    #[test]
    fn plain_store_is_the_json_as_is() {
        let dir = temp_dir("plain");
        let kc = mock_keychain();
        save_in(&dir, Ok(&kc), DATA, false).unwrap();
        assert_eq!(fs::read_to_string(dir.join("store.bin")).unwrap(), DATA);
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    #[test]
    fn wrong_key_is_reported_not_returned_as_garbage() {
        let dir = temp_dir("wrong-key");
        save_in(&dir, Ok(&mock_keychain()), DATA, true).unwrap();
        let other = mock_keychain();
        other.set_password(&B64.encode(new_key())).unwrap();
        let err = load_in(&dir, Ok(&other)).unwrap_err();
        assert!(err.to_string().contains("wrong key?"), "{err}");
    }

    #[test]
    fn key_missing_from_keychain_with_saved_data_is_an_error_and_no_key_is_made() {
        let dir = temp_dir("key-missing");
        save_in(&dir, Ok(&mock_keychain()), DATA, true).unwrap();
        let reset = mock_keychain(); // keychain reset: the entry is gone
        assert!(load_in(&dir, Ok(&reset)).is_err());
        assert!(reset.get_password().is_err(), "a new key was written to the keychain");
        assert!(!dir.join(".store-key").exists());
    }

    #[test]
    fn turning_encryption_on_works_without_a_keychain() {
        let dir = temp_dir("plain-then-encrypt");
        let kc = mock_keychain();
        save_in(&dir, Ok(&kc), DATA, false).unwrap();
        deny_next(&kc);
        save_in(&dir, Ok(&kc), DATA, true).unwrap(); // a plain store holds no key to protect
        assert!(fs::read(dir.join("store.bin")).unwrap().starts_with(MAGIC));
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    #[cfg(unix)]
    #[test]
    fn plain_store_is_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("plain-perms");
        save_in(&dir, Ok(&mock_keychain()), DATA, false).unwrap();
        assert_eq!(fs::metadata(dir.join("store.bin")).unwrap().permissions().mode() & 0o777, 0o600);
    }

    #[test]
    fn wipe_removes_the_store_and_a_missing_store_is_fine() {
        let dir = temp_dir("wipe");
        save_in(&dir, Ok(&mock_keychain()), DATA, false).unwrap();
        fs::write(dir.join("store.tmp"), DATA).unwrap(); // left by a save that crashed before its rename
        wipe_in(&dir).unwrap();
        assert!(!dir.join("store.bin").exists());
        assert!(!dir.join("store.tmp").exists());
        wipe_in(&dir).unwrap();
    }

    #[test]
    fn fresh_install_without_keychain_falls_back_to_an_owner_only_key_file() {
        let dir = temp_dir("fallback");
        let kc = mock_keychain();
        deny_next(&kc);
        save_in(&dir, Ok(&kc), DATA, true).unwrap();
        let key = dir.join(".store-key");
        assert!(key.exists());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&key).unwrap().permissions().mode() & 0o777, 0o600);
        }
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    #[test]
    fn keychain_that_cannot_be_opened_falls_back_only_before_anything_is_saved() {
        let dir = temp_dir("no-keychain");
        let unavailable = keyring::Error::NoStorageAccess("no secret service".into());
        save_in(&dir, Err(&unavailable), DATA, true).unwrap();
        assert!(dir.join(".store-key").exists());

        let dir = temp_dir("no-keychain-existing-store");
        save_in(&dir, Ok(&mock_keychain()), DATA, true).unwrap();
        assert!(load_in(&dir, Err(&unavailable)).is_err());
        assert!(!dir.join(".store-key").exists());
    }

    #[test]
    fn denied_keychain_with_saved_data_is_an_error_and_makes_no_key_file() {
        let dir = temp_dir("denied");
        let kc = mock_keychain();
        save_in(&dir, Ok(&kc), DATA, true).unwrap();
        deny_next(&kc);
        assert!(load_in(&dir, Ok(&kc)).is_err());
        assert!(!dir.join(".store-key").exists());
        // Once access is allowed again, the data is still there.
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    #[test]
    fn existing_key_file_wins_over_a_different_keychain_key() {
        let dir = temp_dir("key-file-wins");
        let kc = mock_keychain();
        deny_next(&kc);
        save_in(&dir, Ok(&kc), DATA, true).unwrap(); // falls back to the key file
        kc.set_password(&B64.encode(new_key())).unwrap();
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }

    #[test]
    fn corrupt_key_file_with_saved_data_is_an_error_and_nothing_is_overwritten() {
        let dir = temp_dir("corrupt-key");
        let kc = mock_keychain();
        deny_next(&kc);
        save_in(&dir, Ok(&kc), DATA, true).unwrap(); // falls back to the key file
        let store_before = fs::read(dir.join("store.bin")).unwrap();
        fs::write(dir.join(".store-key"), "not a key").unwrap();

        let err = load_in(&dir, Ok(&kc)).unwrap_err();
        assert!(err.to_string().contains("key file"), "{err}");
        assert!(save_in(&dir, Ok(&kc), "{}", true).is_err());
        assert_eq!(fs::read_to_string(dir.join(".store-key")).unwrap(), "not a key");
        assert_eq!(fs::read(dir.join("store.bin")).unwrap(), store_before);
    }

    #[test]
    fn corrupt_key_file_before_anything_is_saved_is_replaced() {
        let dir = temp_dir("corrupt-key-fresh");
        fs::write(dir.join(".store-key"), "not a key").unwrap();
        let kc = mock_keychain();
        save_in(&dir, Ok(&kc), DATA, true).unwrap();
        assert_eq!(load_in(&dir, Ok(&kc)).unwrap().as_deref(), Some(DATA));
    }
}
