# 01: Engine priority and floor rules are pinned by tests

**What to build:** the order that settles overlaps, and the Threshold floor, are checked by engine tests, so a reordered Rule or a loosened floor fails CI instead of silently changing what gets masked (ADR 0001: "Rule order is behaviour"). Tests only: no engine change is expected. If a test fails, that's a bug to report, not something to rewrite the test around.

**Blocked by:** None (can start immediately)

**Status:** done (`src/engine/engine.test.ts`; each test checked: it fails when the floor is loosened, the never-mask list drops partial overlaps, or Email runs before custom patterns)

- [x] An always-mask word overlapping a custom-pattern match is masked as the always-mask Detection, and a custom pattern overlapping an email wins over the Email Rule
- [x] A type whose Minimum confidence is below the Threshold is still held to the Threshold (a Detection between the two is left as is)
- [x] A Profile with a broken custom pattern regex still masks everything else in the Scan
- [x] The never-mask list removes a Detection fully inside an allowed phrase, and keeps one that only partly overlaps it
- [x] All tests go through the engine's detect-and-mask entry and assert on Detections or masked text, never on individual Rules

The "Model span loses an overlap to a Rule" case belongs to ner-model ticket 02, not here.
