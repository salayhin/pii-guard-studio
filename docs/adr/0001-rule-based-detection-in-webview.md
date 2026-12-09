# Rule-based detection, in TypeScript, in the web view

Detection uses only regex rules, checksums, context words and honorifics, all in `src/engine/` and running in the web view. Nothing runs in Rust, and there is no ML model. This keeps the app offline, small, deterministic and testable with Vitest. The cost is recall: a bare name with no title, label or honorific is missed.

A future local NER model (GLiNER or a BERT-based ONNX model) must add Detections through the same `Detection` type and the same overlap and threshold rules. It should not get a parallel pipeline.

## Consequences

- Rule order in `RULES` is behaviour: when two rules match overlapping text, the earlier one wins. Reordering rules changes the output.
- Confidence values are hand-picked constants, not calibrated probabilities. The Threshold and the per-type minimums only mean something relative to those constants.
