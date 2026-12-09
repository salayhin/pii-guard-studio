# Audit log is an unkeyed SHA-256 hash chain that "Delete all data" can erase

Each audit entry stores the previous entry's hash and a SHA-256 of its own fields. Editing or removing any entry breaks the chain from that point on, and the app shows this. The chain has no secret key and no external anchor, so it is *tamper-evident* against casual edits. It does not stop someone from rebuilding the whole chain.

"Delete all data" erases the log along with everything else. We decided the user's right to erase their local data outweighs keeping the trail, and the fresh log starts with a `data_deleted` entry. Auto-delete never touches the log.

## Considered options

- HMAC with the store key: this would stop a rebuild without the key, but anyone who can read the store can read the key too, so it adds little on one machine.
- Exporting or anchoring the chain head outside the app: needs a network or another system, and the app deliberately has neither.
