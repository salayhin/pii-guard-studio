# 09: ADR 0005 is accepted

**What to build:** the decision record matches what shipped. ADR 0005 becomes accepted, ADR 0001 is marked as superseded in part, and the test set is kept as a regression gate.

**Blocked by:** 01, 03, 04, 05, 06, 07, 08

**Status:** needs-human (the owner accepts the decision)

- [ ] ADR 0005's conditions are met and its numbers are updated from the shipped build
- [ ] ADR 0001 gets `status: superseded in part by 0005`
- [ ] Running the scorer against the shipped build is a documented step before any Model or word-splitter change
- [ ] The glossary's Rule, Model, Organization and Location entries still match the app
