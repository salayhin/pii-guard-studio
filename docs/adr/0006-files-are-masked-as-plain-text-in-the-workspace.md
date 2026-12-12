---
status: accepted
---

# Files are masked as plain text in the Workspace

Opening a file (`.txt`, `.csv`, `.log`, `.md`, `.tsv`) loads its text into the Workspace, and the masked result is saved back under the same extension. Masking runs on the text alone: the engine never learns it came from a file, CSV is not split into columns, and the file name is never stored, because names like `tanaka_resume.csv` are personal data themselves. This keeps a single masking path, so Rules, the Model, Review and the Vault behave the same for files as for pasted text.

## Considered Options

- **Column-aware CSV** (headers as hints, no Detection across a comma): rejected for now. It needs a parser and per-column rules. Cost: a detected address can run across a column boundary.
- **`.docx` round trip**: rejected. Word splits text into runs, so masking in place without breaking formatting needs run merging. Planned instead: text in, masked `.txt` out.
- **Legacy `.doc`**: rejected outright. It is a binary format that needs a parser this app should not carry.

## Consequences

- Files over 1 MB are refused. The live preview and the Model's windowed pass would stall the UI on large logs.
- Files are read as UTF-8 with a Shift_JIS fallback and always saved as UTF-8 (with a BOM for CSV so Excel reads Japanese). CRLF line endings are restored on save if the source had them.
