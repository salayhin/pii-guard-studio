# 05: First signed release ships, and ADR 0004 is accepted

**What to build:** the first public signed release, checked on real machines the way a user meets it. Then ADR 0004 moves from proposed to accepted.

**Blocked by:** 02 (Signing credentials are in GitHub secrets), 03 (A tagged macOS release is signed and notarized, or it fails), 04 (The Linux release can be verified)

**Status:** needs-human (publishing a release and testing on a clean Mac)

- [ ] A `v*` tag builds, and the draft release is reviewed and published
- [ ] On a Mac running macOS 15 or later that has never had the app, the downloaded `.dmg` installs and the app opens with no Gatekeeper warning
- [ ] A second signed build installed over the first opens existing data with no Keychain prompt
- [ ] The release notes warn that people who ran an earlier unsigned or ad-hoc build get one Keychain prompt, and must click Allow (Deny leaves their saved data unreadable)
- [ ] The Linux verify commands from the README pass on the published files
- [ ] ADR 0004's status is `accepted`
