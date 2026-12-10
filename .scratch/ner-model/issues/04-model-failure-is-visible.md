# 04: When the Model can't run, masking still works and says so

**What to build:** if the Model file is missing or damaged, or inference fails, Mask text still masks with Rules and the result clearly says names, organizations and places may be missed. A silent fallback would let someone share text they believe is covered.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** done (clicked through 2026-12-11 with the Model file removed: Rules still masked the email, the warning showed on the result and in the Copy and ⌘⇧M toasts, and the Audit log got one `model_failed` entry over two Scans, a Copy and the hotkey)

- [x] With the Model file removed, Mask text completes with Rules-only Detections and a visible warning on the result _(`Ner::load` with no Model files returns an error, checked by hand; the result card shows the warning)_
- [x] The warning is written to the Audit log once per session, not on every Scan _(new Audit action `model_failed`)_
- [x] Copy and the clipboard hotkey show the same warning in their toast _(⌘⇧M now runs the Model, see 05)_
- [x] No crash and no lost text in any failure case
