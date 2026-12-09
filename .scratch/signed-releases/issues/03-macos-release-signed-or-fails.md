# 03: A tagged macOS release is signed and notarized, or it fails

**What to build:** pushing a `v*` tag produces a draft GitHub Release whose universal macOS `.dmg` is signed with the Developer ID and notarized. If any signing secret is missing, the macOS job fails before building and names what is missing, because the release action otherwise produces an unsigned app without warning (ADR 0004). Windows is no longer built for releases until it can be signed.

**Blocked by:** 01 (Repo is on GitHub as a public repo). Credentials from 02 are only needed to see the signed path pass; the failure path can be checked without them.

**Status:** ready-for-agent

- [ ] A tag run with no signing secrets fails in the macOS job before the build, listing the missing secret names, and no `.dmg` is uploaded anywhere
- [ ] With the secrets from 02, the workflow checks the built app and fails the job unless: the signature verifies (deep, strict), Gatekeeper reports "Notarized Developer ID", and the `.dmg` carries a stapled ticket
- [ ] The API key file and the temporary signing keychain exist only during the job and are removed at the end, even if the job fails
- [ ] Manual (non-tag) runs never create or update a GitHub Release
- [ ] The Windows build is removed from the release matrix, and the README's download section says macOS and Linux only, with Windows waiting on a signing decision
- [ ] The app's bundle identifier is unchanged, since the Keychain recognises the app by Team ID plus identifier
