# 03: Long texts are fully checked by the Model

**What to build:** a long email or document (10,000+ characters, Japanese or English) gets the Model on all of it, not just the start. GLiNER reads a limited number of words at a time, so text has to be checked in overlapping windows without losing or doubling names at the joins.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** ready-for-agent

- [ ] A name placed only in the last paragraph of a 10,000-character text is masked
- [ ] A name that straddles a window boundary is found once, whole
- [ ] Time per 2,000 characters stays under 1 s on the owner's Mac for a 20,000-character text
