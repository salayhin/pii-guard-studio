---
status: accepted
---

# Files are masked as plain text

Opening a file (`.txt`, `.csv`, `.log`, `.md`, `.tsv`) on the Files page loads its text as that page's Scan, and the masked result is saved back under the same extension. Masking runs on the text alone: the engine never learns it came from a file, CSV is not split into columns, and the file name is never stored, because names like `tanaka_resume.csv` are personal data themselves. This keeps a single masking path, so Rules, the Model, Review and the Vault behave the same for files as for pasted text.

Files have their own page so file features (more formats, several files at once) can grow without crowding the Workspace. The two pages are independent: each keeps its own in-progress Scan, so opening a file never replaces pasted text and the other way round. The store still acts on one Scan at a time, the one of whichever of the two pages was shown last, and parks the other; Mask, Review, Copy and the shortcuts need no second copy.

## Considered Options

- **Column-aware CSV** (headers as hints, no Detection across a comma): rejected for now. It needs a parser and per-column rules. Cost: a detected address can run across a column boundary.
- **`.docx` round trip**: rejected. Word splits text into runs, so masking in place without breaking formatting needs run merging. Planned instead: text in, masked `.txt` out.
- **Legacy `.doc`**: rejected outright. It is a binary format that needs a parser this app should not carry.
- **One Scan shared by both pages**: rejected. Smaller, but opening a file would replace unmasked pasted text and a file's text would show up in the Workspace.
- **Two fully separate Scans with every action taking a target**: rejected. Mask, preview, Copy, Save and Review would all need a "which Scan" argument; parking the inactive Scan gets the same behaviour with the existing functions.

## Consequences

- Files over 1 MB are refused. The live preview and the Model's windowed pass would stall the UI on large logs.
- Files are read as UTF-8 with a Shift_JIS fallback and always saved as UTF-8 (with a BOM for CSV so Excel reads Japanese). CRLF line endings are restored on save if the source had them.
- Review works on the Scan of the page shown last. A Mask still running when the user switches page must write its result back to the page that started it.
- A file's text cannot be edited before masking; Review is the place to fix Detections.
