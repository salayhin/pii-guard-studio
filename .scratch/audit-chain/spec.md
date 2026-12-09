# Spec: Audit log as an unkeyed SHA-256 hash chain (ADR 0003)

**Status:** ready-for-agent

**Source:** `docs/adr/0003-audit-hash-chain.md`

## Problem Statement

People who mask text before sharing it, often for GDPR, HIPAA or PCI DSS work, need a record of what they did: what was masked, copied, reviewed, restored and changed, by whom and when. They need to spot if someone has quietly edited or removed an entry. They also have the right to erase all their local data, and the record must not stop them.

## Solution

Every action writes an Audit log entry. Each entry holds the previous entry's hash and a SHA-256 hash of its own fields, so editing or removing any entry breaks the chain from that point on, and the Audit screen shows where. The chain has no secret and no outside anchor: it shows casual edits but can't stop someone from rebuilding the whole chain. "Delete all data" erases the log with everything else, and the new log starts with a `data_deleted` entry. Auto-delete never touches the log.

## User Stories

1. As a user, I want every Scan from the Workspace recorded, so that I can show what I masked and when.
2. As a user, I want every clipboard-hotkey Scan recorded, so that masking from outside the app is also on record.
3. As a user, I want every copy of masked text recorded with a hash of what was copied, so that I can prove which output I shared without storing the text itself.
4. As a user, I want every Review recorded with how many Detections I left as is and how many I added by hand, so that my manual choices are on record.
5. As a user, I want every Restore recorded, so that putting original values back is visible.
6. As a user, I want changes to Profiles, Rules and settings recorded, so that I can see when masking behaviour changed.
7. As a user, I want clearing History and auto-delete recorded, so that a missing Scan is explained.
8. As a user, I want unlocking the app recorded, so that access is on record.
9. As a user, I want each entry to show who, when, which Profile and how many Entities were masked, so that it answers the usual audit questions.
10. As a user, I want an entry never to change once written, so that the log is a trustworthy record (unlike a Scan, which Review can change).
11. As a user, I want the Audit screen to tell me the chain is intact, so that I can trust the log.
12. As a user, I want the Audit screen to point to the first broken entry when one was edited or removed, so that I know where tampering started.
13. As a user, I want the masked text's hash, not the text itself, in the log, so that the log never holds personal data.
14. As a user, I want auto-delete to remove old Scans and their Vault entries but never touch the log, so that retention settings don't erase my record.
15. As a user, I want "Delete all data" to erase the log as well, so that my right to erase my local data is honoured.
16. As a user, I want the new log after "Delete all data" to start with a `data_deleted` entry, so that the erasure itself is on record.
17. As a user, I want to export the log, so that I can hand it to an auditor.
18. As an auditor, I want to understand the log is tamper-evident, not tamper-proof, so that I give it the right weight.
19. As a maintainer, I want the hash to cover every field shown on screen, so that no visible field can be edited without breaking the chain.

## Implementation Decisions

- **Entry fields:** id, time, user, action, detail, Profile, Entity count (or none), output hash (or none), previous hash, hash.
- **Hash:** SHA-256 over all fields except the hash itself, joined with a separator in a fixed order. The first entry's previous hash is 64 zeros.
- **Verify** walks the chain from the start and returns the index of the first entry whose previous hash or own hash doesn't match, or "intact".
- **Actions:** masked, reviewed, copied, clipboard, rule, profile, settings, history_cleared, auto_deleted, restored, exported, data_deleted, unlock. Adding an action is a schema change: the list and the Audit screen's labels change together.
- **No key, no anchor.** HMAC with the store key was rejected (anyone who can read the store can read the key). An outside anchor was rejected (no network, no second system).
- **"Delete all data"** wipes the store file, resets all state except the UI language, unblocks saving, then writes `data_deleted` as the first entry of the new chain.
- **Auto-delete** filters Scans and Vault entries by age and writes an `auto_deleted` entry. It never filters the Audit log.
- **The log never holds the original or masked text.** Copy and Scan entries store a SHA-256 of the output only.

## Testing Decisions

- **Seam:** the store's audit, verify and delete-all-data functions, with the platform layer stubbed. Tests assert on the Audit log entries and on verify's result.
- **Prior art:** the store test suite already has "reports the first edited entry" (audit chain) and "removes old scans and their vault entries" (auto-delete).
- **Tests to add:**
  - Removing an entry from the middle is reported at that index.
  - Editing each field shown on screen (user, detail, Profile, Entity count, output hash) breaks verification.
  - Auto-delete leaves the Audit log unchanged apart from adding its own entry, and the chain still verifies.
  - "Delete all data" leaves exactly one entry, `data_deleted`, whose previous hash is the genesis value, and the chain verifies.
  - No Audit log entry's detail contains the scanned text (a Scan of a known email address leaves no trace of it in the log).

## Out of Scope

- Making the log tamper-proof (keyed hashes, signatures, outside anchoring).
- Keeping the log after "Delete all data".
- Append-only storage. The existing `shortcut:` note covers the move past ~10k entries.
- Syncing or shipping the log to a central system.

## Further Notes

- Anyone who can write the store can rebuild the whole chain. The Audit screen and any export should call the log "tamper-evident", not "tamper-proof".
- The log lives inside the encrypted store (ADR 0002), so at rest it is protected only by the store key.
