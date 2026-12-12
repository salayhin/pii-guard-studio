# 01: Files page, independent of the Workspace, with stated rules and inline refusals

**What to build:** a Files screen (ファイル) under Workspace in the sidebar's Mask group and in the command palette. It tells the user up front which files are allowed (types, 1 MB, UTF-8 or Shift_JIS, what isn't supported yet, CSV as plain text, output name, never leaves the device), opens one file from a large Open area, explains a refusal inline, then shows a file card, the Workspace's result card (shared component, not copied), counts by type, Profile and Mask style selectors, and Mask / Review detections / Save masked file / Clear. The Files page and the Workspace are fully independent: each keeps its own in-progress Scan, so neither overwrites the other. The Workspace loses its file buttons. See the spec (`.scratch/files-page/spec.md`) and ADR 0006.

**Blocked by:** None (can start immediately)

**Status:** done (`src/store/file.test.ts`; layout checked in the browser build, opening a file there not clicked through)

- [x] A Files screen exists in the sidebar's Mask group directly under Workspace and in the command palette, labelled in English and Japanese, never using the word "upload".
- [x] One shared constant holds the allowed extensions (`txt`, `csv`, `log`, `md`, `tsv`) and the 1 MB limit; the picker filter, the checks on open and the rules box all read it.
- [x] The page header has the same Profile and Mask style selectors as the Workspace.
- [x] Before a file is opened the page shows the rules box (types, size, encodings, not-yet-supported formats, CSV note, output name, "read on this device and never leaves it") and one large Open file area.
- [x] A file with a disallowed extension is refused even if the picker let it through; nothing changes.
- [x] Refusals (type, size, encoding) come back as a reason naming the file and the rule, shown inline under the Open area instead of a toast, one generic message per rule; the reason clears on the next successful open or Clear; a cancelled pick shows nothing.
- [x] The file context also records byte size and the encoding found; it is never saved and the name is still never stored.
- [x] Opening a file runs the Rules preview itself, so Detections show straight away.
- [x] While a file is open, the page shows a file card (name, size, line count, encoding), the result card and the by-type chips, both moved out of the Workspace into shared components (not copied).
- [x] Each page has its own in-progress Scan: the store parks the inactive one and swaps when going between Workspace and Files; other screens swap nothing, so Review, ⌘↵ and ⌘⇧C act on the page shown last.
- [x] A Mask (direct, or started by Copy, Save or Review) and a file open that waits for a running Mask write their result to the page that started them, even if the user switched page meanwhile.
- [x] Opening a History Scan replaces only the Workspace's Scan and leaves the open file; Workspace Clear leaves the open file; Delete all data clears both.
- [x] Review's header names which page's Scan it shows; its empty-state button and the palette's Mask item go to that page instead of always the Workspace.
- [x] The Workspace no longer has Open file or Save masked file.
- [x] Unchanged: Scan source `file` for Files and `workspace` for the Workspace, Audit entries, CSV BOM, CRLF restore, Shift_JIS fallback, output naming.
- [x] Store tests (platform faked, in the existing file tests) cover: the extension refusal; the three refusal reasons; the silent cancel; recorded size and encoding; the preview on open; the picker's list checked against the literal `['txt', 'csv', 'log', 'md', 'tsv']`; pasted text surviving a file open and the file surviving Workspace Clear and a History open; switching back and forth; a running Mask landing on the page that started it; Delete all data clearing both. The two old tests that asserted the shared Scan are flipped. All tests, type-check and build pass.
