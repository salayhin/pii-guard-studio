# 01: Open a text file, mask it, and save the masked file

**What to build:** the user opens a `.txt`, `.csv`, `.log`, `.md` or `.tsv` file from the Workspace. Its text appears in the Original editor, and everything works as it does for pasted text: live highlights, Mask, Review, the Masked tab, Copy. **Save masked file** writes the masked text to `<name>.masked.<ext>`, or `masked.txt` when no file was opened. The file is read as UTF-8, or as Shift_JIS if it isn't valid UTF-8. Files over 1 MB are refused. Saved files are UTF-8, CSV files get a BOM, and Windows line endings (CRLF) are kept. The Scan is recorded with source "file", and the file name is never stored. See the spec (`.scratch/file-masking/spec.md`) and ADR 0006.

**Blocked by:** None (can start immediately)

**Status:** done (`src/store/file.test.ts`; Profile import checked by type-check only, it has no test)

- [x] The platform's file-open helper returns the picked file's name and raw bytes (or nothing on cancel), in both the desktop and browser builds. Profile import still works after decoding those bytes as UTF-8 itself.
- [x] The desktop app is allowed to read binary files (fs read-file permission). No other permission changes.
- [x] **Open file** sits next to Clear on the Original card. The picker shows only the five extensions.
- [x] A file over 1 MB is refused with a toast, and the current text is unchanged. A cancelled pick changes nothing.
- [x] Strict UTF-8 decoding falls back to Shift_JIS (a Shift_JIS `田中` opens as `田中`).
- [x] CRLF becomes LF in the text when the file is opened. The file context records base name, extension and whether the file had CRLF.
- [x] The file context sits next to the Workspace's current state, not inside it. It survives the live preview, Mask and edits. Clear, opening another file and opening a History Scan reset it. It is never part of the saved store.
- [x] Masking with a file context gives a Scan with source `file`. History shows it next to Workspace and Clipboard. The `masked` Audit entry says `File`. The file name appears nowhere in the state that gets saved, History or the Audit log.
- [x] **Save masked file** sits next to Copy and is enabled exactly when Copy is. It gets the masked text the same way Copy does: it waits for a running Mask, and runs a full Mask on a preview or a stale result.
- [x] Save uses `<name>.masked.<ext>`, or `masked.txt` with no file context. `.csv` output starts with a BOM and other files don't. Output has CRLF (never `\r\r\n`) when the file had CRLF, and LF otherwise.
- [x] A save writes one `exported` Audit entry with the character count and output hash, never the file name. A cancelled save writes none.
- [x] New strings exist in English and Japanese.
- [x] Store tests (platform layer faked, as in the existing store tests) cover each item above. The existing test suites and the type-check build pass unchanged.
