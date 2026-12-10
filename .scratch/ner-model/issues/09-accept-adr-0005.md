# 09: ADR 0005 is accepted

**What to build:** the decision record matches what shipped. ADR 0005 becomes accepted, ADR 0001 is marked as superseded in part, and the test set is kept as a regression gate.

**Blocked by:** 01, 03, 04, 05, 06, 07, 08

**Status:** needs-human (the owner accepts the decision)

- [ ] ADR 0005's conditions are met and its numbers are updated from the shipped build _(the Rust path `ner_eval` re-scored 2026-12-11 on an M4 Pro: same spans and numbers as the ADR on both sets. Still open: the owner's private texts, and a check against an installed release build)_
- [ ] ADR 0001 gets `status: superseded in part by 0005`
- [x] Running the scorer against the shipped build is a documented step before any Model or word-splitter change _(README, "For developers"; ADR 0005 Consequences links it)_
- [x] The glossary's Rule, Model, Organization and Location entries still match the app _(checked 2026-12-11: Organization and Location come only from `ModelSpan`; the Model runs only in Profiles that turn it on)_
