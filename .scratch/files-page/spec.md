# Spec: A Files page for opening, masking and saving files (ADR 0006)

**Status:** ready-for-agent

**Source:** `docs/adr/0006-files-are-masked-as-plain-text.md`, grilling session 2026-12-12. Builds on `.scratch/file-masking/` (done).

## Problem Statement

Opening and saving a File currently lives as two extra buttons in the Workspace. Users are not told which files are allowed until one is refused, and only by a toast. The type rule is enforced only by the picker filter, so the browser build (or "All files" in the picker) accepts any extension. With file features squeezed into the Workspace there is no room to grow them (Word files, several files at once).

## Solution

A new **Files** screen (ファイル) in the sidebar's Mask group, directly under Workspace, and in the command palette. It owns the whole file flow:

0. A header with the same Profile and Mask style selectors as the Workspace, so the user sees which Profile will mask the file.
1. A rules box that states exactly what is allowed: `.txt .csv .log .md .tsv`, up to 1 MB, UTF-8 or Shift_JIS; not supported yet: Word (`.docx`), PDF, Excel; CSV is masked as plain text, so check addresses that run across columns in Review; the masked copy is saved as `<name>.masked.<ext>`. Plus: "Files are read on this device and never leave it."
2. One large **Open file** area that opens the picker. No drag-and-drop.
3. When a file is refused, the reason appears inline under the Open area, naming the file and the rule that failed, with one message per rule: type ("notes.pdf: this file type isn't supported. Allowed: .txt .csv .log .md .tsv"), size (with the file's size and the 1 MB limit) or encoding. No toast.
4. While a file is open: a file card (name, size, line count, encoding found), the result card the Workspace uses (Highlighted tab showing the original with Detections highlighted, Masked tab, Model warnings), and counts of what was found by type.
5. Buttons: **Mask**, **Review detections** (goes to the Review screen), **Save masked file**, **Clear**.

The Workspace loses Open file and Save masked file and goes back to paste, Mask, Copy. The two pages are fully independent: each keeps its own in-progress Scan. Opening a file never touches pasted Workspace text, pasting or clearing in the Workspace never touches the open file, and switching between the pages shows each one exactly as it was left. Profile and Mask style are settings, so they stay shared.

## User Stories

1. As a user, I want a Files page in the sidebar, so that I know where to go to mask a file.
2. As a user, I want to read which file types are allowed before I pick one, so that I don't waste time on files that will be refused.
3. As a user, I want to read the size limit before I pick a file, so that I can split large logs first.
4. As a Japanese user, I want to know Shift_JIS files are accepted, so that I don't convert exports from Japanese systems by hand.
5. As a user, I want to know Word, PDF and Excel aren't supported yet, so that I don't expect them to work.
6. As a user masking a CSV, I want to be told it is masked as plain text, so that I check addresses that run across columns in Review.
7. As a user, I want to know what the masked file will be named, so that I can find it after saving.
8. As a privacy-conscious user, I want the page to say the file never leaves my device, so that I trust it with personal data.
9. As a user, I want one large Open file area, so that the main action is obvious.
10. As a user, I want a refused file explained right on the page, with the rule it broke, so that I know what to fix.
11. As a browser-build user, I want a `.pdf` or `.exe` refused even if the picker let it through, so that the stated rules are true.
12. As a user, I want a file card with name, size, line count and encoding, so that I can confirm I opened the right file and it was read correctly.
13. As a user, I want to see the original with Detections highlighted and the masked version, so that I can check the result before saving.
13a. As a user, I want to see and change the Profile on the Files page, so that I know which rules mask my file.
14. As a user, I want counts of what was found by type, so that I can judge the risk at a glance.
15. As a user, I want a Mask button on the Files page, so that I can run the full Mask (with the Model) without leaving it.
16. As a user, I want Review detections to take me to Review, so that I can unmask or add Detections the engine got wrong.
17. As a user, I want Save masked file on the Files page, so that I get a masked copy with the same extension.
18. As a user, I want Clear on the Files page, so that I can start over with another file.
19. As a Workspace user, I want the Workspace back to paste, Mask and Copy, so that it stays simple.
20. As a user, I want my pasted Workspace text to survive opening a file, and my open file to survive pasting or clearing in the Workspace, so that the two jobs don't overwrite each other.
20a. As a user, I want Review to work on the page I came from, so that I review the file when I came from Files and the pasted text when I came from the Workspace.
20b. As a user, I want a Mask that is still running when I switch page to land on the page that started it, so that a file's result never appears in the Workspace.
21. As a user, I want History to keep opening past Scans in the Workspace without closing my open file, so that nothing about History changes for the Workspace.
22. As a privacy-conscious user, I want the file name still never stored, so that names like `tanaka_resume.csv` don't end up in History or the Audit log.

## Implementation Decisions

- **New screen.** `files` joins the Screen union, the sidebar's Mask group (after Workspace) and the command palette's screen list, with new English and Japanese strings.
- **One source for the rules.** A single exported constant holds the allowed extensions and the 1 MB limit. The picker filter, the checks on open, and the rules box all read it, so the page can never claim what the code doesn't enforce.
- **Extension check on open.** Opening refuses an extension not in the list, after the picker returns and before reading further, whatever the picker allowed.
- **Refusals are returned, not toasted.** Opening reports a refusal reason (type, size or encoding, with the file name and the relevant numbers) to the caller instead of showing a toast. The Files page shows it inline and clears it on the next successful open or Clear. The existing too-big and unreadable toasts are replaced by these inline messages. A cancelled pick is not a refusal and shows nothing.
- **Opening previews.** Opening a file runs the Rules preview itself (the Workspace's preview is triggered by its own screen, which may never be visited), so the Files page shows Detections straight away. The full Mask with the Model still runs on Mask, Save or Review as today.
- **File context grows.** The file context (still outside `current`, still never saved) also records the byte size and the encoding found (UTF-8 or Shift_JIS) for the file card. Line count is derived from the text. The name stays in memory only, as today.
- **Independent Scans by parking.** The store keeps one active in-progress Scan, which every existing function (preview, Mask, Copy, Save, Clear, Review, the ⌘↵ and ⌘⇧C shortcuts) keeps acting on, plus one parked Scan and a marker of which page (Workspace or Files) owns the active one. Going to the Workspace or Files when the other page owns the active Scan swaps active and parked. Going to any other screen (Review, History, Rules…) swaps nothing, so Review reviews the page shown last. The file context belongs to the Files page's Scan and moves with it. Neither Scan is ever saved.
- **Async actions keep their page.** Mask (and the Mask that Copy, Save and Review start), and opening a file (which waits for a running Mask) note which page started them. When they finish, they write to that page's Scan, active or parked, never to whichever page is shown at the time.
- **Scan source** comes from the owning page: `file` for the Files page, `workspace` for the Workspace, as do the `File ·` / `Workspace ·` masked Audit entries.
- **History and Review.** Opening a History Scan makes the Workspace own the active Scan (swapping if needed) and replaces only the Workspace's Scan; the Files page's file stays open. Review's "nothing to review" button and the command palette's Mask item go to the page that owns the active Scan instead of always the Workspace. Review's header names which page's Scan it shows (Workspace or File).
- **Files page view.** The Workspace's result card (tabs, Model-failed and Model-stale notices, highlighted and masked rendering) and its by-type chips move into shared components used by both screens, so the Files page does not fork them. Header: Profile and Mask style selectors, as in the Workspace. Buttons Mask, Review detections, Save masked file, Clear, enabled the way their Workspace counterparts are today. The file card and result show only while a file is open; otherwise only the rules box and the Open area show.
- **Workspace.** Open file and Save masked file buttons are removed. Clear in the Workspace clears only the Workspace's Scan. Delete all data clears both Scans and the file context.
- **Unchanged.** Scan source `file`, the `File ·` masked Audit entry, the `exported` Audit entry without the name, CSV BOM, CRLF restore, Shift_JIS fallback, output naming.

## Testing Decisions

- Test external behaviour at the store seam, as the existing file tests do (platform layer faked): what a user would observe in state and in the saved output, never how it is computed.
- Extend the existing file store tests: a disallowed extension is refused with a type reason and leaves the Scan unchanged; too-big and undecodable files return size and encoding reasons instead of toasting; a cancelled pick returns no reason; the file context records size and encoding (UTF-8 vs Shift_JIS); the picker is asked for exactly `['txt', 'csv', 'log', 'md', 'tsv']` (a literal, not the constant, so the test can fail); opening a file leaves Detections in the result without pressing Mask.
- New store tests for independence: opening a file leaves pasted Workspace text intact when switching back; Workspace Clear leaves the open file; switching back and forth restores each page's Scan; a Mask started on Files and still running when the user goes to the Workspace lands in the Files Scan (and its History source is `file`); opening a History Scan leaves the open file; Review (via the active Scan) shows the page shown last; Delete all data clears both.
- Existing file tests keep passing except the two that asserted the shared Scan (a History Scan or Workspace Clear forgetting the file), which flip to assert the file stays open.
- UI layout (rules box text, inline reason, Review's page label, sidebar entry) is checked by type-check, build and a manual run of the desktop app; the repo has no component tests.

## Out of Scope

- Drag-and-drop (dropped paths fall outside the file permission the picker grants).
- `.docx` text extraction, PDF, Excel, several files at once: future additions to this page.
- A "which Scan" argument on every store action (rejected in ADR 0006 in favour of parking).
- Editing a file's text before masking; Review is the place to fix Detections.
- Opening a past file Scan from History on the Files page (the name is never stored, so it opens in the Workspace as before).

## Further Notes

- Avoid "upload" in all strings: nothing leaves the device (see GLOSSARY: File).
- Retaking website and README screenshots is a separate task.
