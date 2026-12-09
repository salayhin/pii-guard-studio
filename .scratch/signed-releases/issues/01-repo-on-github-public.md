# 01: Repo is on GitHub as a public repo

**What to build:** the project lives in a public GitHub repository, so release workflows can run and Linux artifact attestations work (ADR 0004 requires a public repo for them). Today the folder is not a git repository and has no remote.

**Blocked by:** None (can start immediately)

**Status:** done (https://github.com/salayhin/pii-guard-studio, public)

- [x] The folder is a git repository with an initial commit
- [x] Ignored and never committed: dependencies, build output (web and Rust), local Claude settings, the tokensave index, Model downloads and test output, and any private test texts
- [x] Nothing in the first commit is a secret or personal data (no `.p12`, `.p8`, key files, store files, or real customer text)
- [x] The repository is public on GitHub and the existing build workflow shows up under Actions
- [x] The README's links point to the real repository

Note: `eval/out/*.json` stays committed on purpose. It is the Model output `eval/score.test.ts` scores for ADR 0005, not throwaway test output.
