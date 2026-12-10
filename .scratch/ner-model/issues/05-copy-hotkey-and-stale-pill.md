# 05: Copy and the clipboard hotkey use the Model, and stale results are marked

**What to build:** copying masked text and pressing ⌘⇧M both run the Model when the active Profile has it on, so copied text is never checked by Rules alone. After an edit, the result card shows a "Model not run since last edit" pill until Mask, copy or the hotkey runs it again.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** done (store tests; 2026-12-11: the pill showed on a typed text and cleared after Mask text in a debug build. Copy-without-Mask with the Model working was not clicked through)

- [x] Typing a bare name and pressing Copy masked (without Mask text) puts the masked name on the clipboard
- [x] ⌘⇧M on clipboard text containing a bare name returns it masked; the toast appears only after the Model has finished _(done in 04)_
- [x] Editing the text after a Model run shows the pill; Mask text clears it _(also shown for a History scan or a Profile switch with no Model run; Copy re-masks those first)_
- [x] Profiles with the Model off never show the pill and never wait for the Model
