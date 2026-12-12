# Spec: Files are masked as plain text in the Workspace (ADR 0006)

**Status:** ready-for-agent

**Source:** `docs/adr/0006-files-are-masked-as-plain-text-in-the-workspace.md`

## Problem Statement

Today the user can only mask text they paste into the Workspace or copy to the clipboard. Much of the personal data they need to share lives in files: CSV exports, application logs, notes. To mask one, they open it in another app, copy everything, paste it, mask it, copy the result, and paste it back into a new file. That is slow, and it goes wrong easily: a Japanese CSV saved by Excel in Shift_JIS turns into garbled characters, Windows line endings get lost, and Excel shows the masked CSV as garbled text because it has no BOM.

## Solution

An **Open file** button on the Original card loads a `.txt`, `.csv`, `.log`, `.md` or `.tsv` file into the Workspace. From there everything works as it does for pasted text: live highlights, Mask, Review, the Masked tab, Copy. A **Save masked file** button beside Copy writes the masked text to `<name>.masked.<ext>`, or `masked.txt` when no file was opened. The file is read as UTF-8, or as Shift_JIS if it isn't valid UTF-8. Files over 1 MB are refused. Saved files are UTF-8, CSV files get a BOM, and Windows line endings (CRLF) are kept. The Scan is recorded with source "file", and the file name is never stored anywhere.

## User Stories

1. As a user, I want to open a text file into the Workspace, so that I don't have to copy and paste its contents.
2. As a user, I want the file picker to show only the file types the app can mask, so that I don't pick something it can't read.
3. As a user, I want the opened file's text to appear in the Original editor, so that I can see what will be masked.
4. As a user, I want live highlights on an opened file just like on pasted text, so that I can check the Detections before masking.
5. As a user, I want to edit the opened text before masking, so that I can remove parts I don't need.
6. As a user, I want Mask, Review, the replacement style and Profile switching to work on an opened file exactly as on pasted text, so that I don't have to learn anything new.
7. As a user, I want to save the masked result as a file, so that I can share it without copying and pasting.
8. As a user, I want the saved file to keep the original's extension, so that it opens in the same app (Excel for CSV, an editor for logs).
9. As a user, I want the saved file named `<name>.masked.<ext>`, so that I can tell it apart from the original and never overwrite it by accident.
10. As a user who pasted text, I want to save the masked result as `masked.txt`, so that file output isn't limited to opened files.
11. As a user, I want Save to wait for a running Mask and to run the Model if only the live preview exists, so that the saved file never misses what the Model finds.
12. As a user, I want to be told when the Model failed while saving, so that I know the file may contain unmasked names.
13. As a Japanese user, I want a Shift_JIS CSV from Excel to open correctly, so that I don't see garbled characters.
14. As a Japanese user, I want the masked CSV to open in Excel without garbled characters, so that I can check and share it.
15. As a Windows user, I want the saved file to keep CRLF line endings when the original had them, so that other tools read it the same way.
16. As a user, I want a file over 1 MB refused with a clear message, so that the app doesn't freeze.
17. As a user, I want a refused or cancelled open to leave my current text unchanged, so that I don't lose work.
18. As a user, I want History to show that a Scan came from a file, so that I can tell where it came from.
19. As a privacy-minded user, I want the file name never stored in History, the Audit log or the Vault, so that a name like `tanaka_resume.csv` doesn't leak.
20. As an auditor, I want saving a masked file to write an `exported` entry to the Audit log, so that every outgoing copy of the data is recorded.
21. As a user, I want Clear to forget the opened file, so that text I paste next is a normal Workspace Scan saved under `masked.txt`.
22. As a user, I want opening a second file to replace the first, so that I always know which file Save refers to.
23. As a user in the browser build, I want Open and Save to use the browser's file picker and download, so that the feature works outside the desktop app too.
24. As a keyboard and screen-reader user, I want both buttons to be ordinary labelled buttons in both UI languages, so that I can use them without a mouse.
25. As an existing user, I want pasting, the clipboard hotkey, Copy, Review and History to behave exactly as before, so that the new feature breaks nothing.

## Implementation Decisions

- **One masking path.** An opened file becomes the Workspace text. The engine, Rules, the Model, Review and the Vault don't know a file exists. CSV and TSV are plain text, with no column parsing.
- **Platform layer:** the existing "open a text file" helper becomes **pick a file**: it takes a list of extensions and returns `{ name, bytes }`, or nothing if cancelled. Desktop: the native dialog plus reading the raw bytes. Browser: an `<input type="file">` reading an ArrayBuffer. Decoding moves out of the platform layer so it can be tested. Its one current caller (Profile import, JSON) decodes the bytes as UTF-8 itself. The existing **save a file** helper is reused unchanged.
- **Permission:** the desktop app gains the fs permission to read binary files. Nothing else changes, and still no HTTP or shell access.
- **Store state:** the app state gains an optional **file context**: base name, extension, and whether the original used CRLF. It sits **next to** the Workspace's current state, not inside it, because the live preview, Mask and opening a History Scan all rebuild the current state from scratch and would drop it. Opening a file sets it. Clear, opening another file and opening a History Scan reset it. Editing the text keeps it. It is not one of the saved keys, so the file name never reaches the saved store.
- **Store functions:**
  - **Open file**: pick a file, refuse it if over 1 MB (a toast; the current text stays), decode it strictly as UTF-8 and fall back to Shift_JIS, turn every CRLF into LF (so the store's text matches what the textarea shows and edits), set the text and the file context.
  - **Save masked file**: get the masked text the same way Copy does (wait for a running Mask; run a full Mask if only a preview or a stale result exists), turn LF into CRLF if the file context says so (the text holds only LF, so this can never produce a doubled CR), add a BOM if the extension is CSV, then save as `<name>.masked.<ext>` or `masked.txt`. Write an `exported` Audit entry with the character count and output hash, never the file name. A cancelled save writes nothing.
- **Scan source:** gets a third value, `file`, used when a file context is present at Mask time. The `masked` Audit entry says `File` instead of `Workspace`, with no file name. History shows it next to Workspace and Clipboard. Old saved Scans keep their source.
- **UI:** Open file sits next to Clear on the Original card. Save masked file sits next to Copy and is enabled exactly when Copy is. New strings are added in English and Japanese.
- **Size limit:** 1 MB of raw bytes, checked after reading and before decoding. The desktop reads the whole file first. That's acceptable here, since the check is about keeping the UI responsive, not about memory.

## Testing Decisions

- **Seam:** the store's public functions with the platform layer faked, the same way the store tests already fake the clipboard and the Model. Pick a file returns fixed bytes, and save a file records the name and data it gets. Tests check outcomes (text, Scans, Audit entries, saved name and bytes), not internal calls. No new seam.
- **Tests to add:**
  - A UTF-8 file opens into the current text.
  - A Shift_JIS file (e.g. `田中` encoded as Shift_JIS) opens as the right Japanese text.
  - A file over 1 MB is refused and the current text is unchanged. A cancelled pick changes nothing.
  - Opening a file and masking gives a Scan with source `file`, and the file name appears nowhere in the state, History or the Audit log.
  - Save after opening `notes.log` saves `notes.masked.log`. With no file, it saves `masked.txt`.
  - A `.csv` save starts with a BOM, and a `.log` save doesn't.
  - A file with CRLF opens with LF only in the text, and saves with CRLF and no `\r\r\n`. A file with LF saves with LF.
  - The file context survives the live preview and Mask (source is still `file` after both), and opening a History Scan resets it.
  - Save on a live preview runs the full Mask first, so the Model's name is masked in the saved data.
  - Save writes one `exported` Audit entry. A cancelled save writes none.
  - Clear after opening a file, then masking pasted text, gives source `workspace` and saves as `masked.txt`.
  - Profile import still works after the platform helper change.
- **Prior art:** the store test suite (Copy runs the Model on a preview, clipboard Scans, privacy settings) and the load-failed test, both of which fake the platform layer.
- The Workspace buttons only call store functions and get no tests of their own, the same as the other screens.

## Out of Scope

- `.docx` (planned next: text in, masked `.txt` out, formatting lost) and legacy `.doc` (never).
- Column-aware CSV masking.
- Masking several files at once.
- Dragging files onto the Workspace.
- Files over 1 MB, and streaming large logs.
- Encodings other than UTF-8 and Shift_JIS (EUC-JP, UTF-16).
- Saving in the original encoding.

## Further Notes

- Known risk (ADR 0006): because CSV is read as plain text, a detected address can run across a column boundary, e.g. `12 Main St,Springfield`.
- Values the masking writes (Label tokens, Fake values) contain no commas or quotes today, so masked CSV stays valid. A new Fake value list with commas would break that.
- Text from a file goes into the store as-is, but the textarea turns CRLF into LF as soon as the user edits. Without normalizing on open, an unedited file would keep CR and an edited one wouldn't, so adding CRLF back on save would produce `\r\r\n`. Normalizing to LF on open and recording CRLF in the file context avoids this.
- Already the case before this change: in the browser build, cancelling the file picker never resolves the open call. Nothing breaks (no state changes), so it's left as it is.
