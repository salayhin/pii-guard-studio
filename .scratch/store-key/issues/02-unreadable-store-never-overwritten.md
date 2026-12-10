# 02: An unreadable store is never overwritten

**What to build:** when the app starts and can't read the saved store (key lost, keychain denied), it shows the load-failed message and never saves over that file, so the data can still be recovered once access is restored. "Delete all data" is the only way out, and after it saving works again. The behaviour already exists; this ticket pins it with a store test, since a regression here destroys user data.

**Blocked by:** None (can start immediately)

**Status:** done (`src/store/load-failed.test.ts`; checked that it fails when the save block is removed from `init` or from `set`)

- [x] With the platform's load stubbed to fail, starting the store shows the load-failed toast, and no save reaches the platform after any later change (a Scan, a settings change)
- [x] After "Delete all data", the store is wiped, the next change is saved, and the Audit log holds the `data_deleted` entry
- [x] The test uses the store's existing test hooks and stubs only the platform layer
