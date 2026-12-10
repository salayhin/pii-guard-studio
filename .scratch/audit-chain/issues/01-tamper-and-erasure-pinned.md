# 01: Audit log tampering and erasure rules are pinned by tests

**What to build:** the promises ADR 0003 makes about the Audit log are checked by store tests: any edit or removal is reported at the first broken entry, auto-delete never touches the log, "Delete all data" starts a fresh chain, and the log never holds scanned text. Tests only. If a test fails, that's a bug to report, not something to rewrite the test around.

**Blocked by:** None (can start immediately)

**Status:** done (`src/store/store.test.ts`; field-edit loop checked: it fails when a field is dropped from the hash)

- [x] Removing an entry from the middle of the chain is reported at that entry
- [x] One looped test edits each field shown on the Audit screen (time, user, action, detail, Profile, Entity count, output hash) and checks that each edit breaks verification
- [x] Auto-delete removes old Scans but leaves every earlier Audit log entry unchanged, adds its own entry, and the chain still verifies
- [x] After "Delete all data", the log holds exactly one `data_deleted` entry chained from the genesis hash, and it verifies
- [x] After masking and copying a text containing a known email address, no Audit log entry contains that address

The existing tests "reports the first edited entry" and "removes old scans and their vault entries" stay; new cases go next to them.
