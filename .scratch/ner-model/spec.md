# Spec: A bundled NER Model, run in Rust (ADR 0005)

**Status:** ready-for-agent

**Source:** `docs/adr/0005-local-ner-model-in-rust.md` (status: proposed; replaces ADR 0001's "nothing runs in Rust")

**Tickets:** `.scratch/ner-model/issues/01`–`09`

## Problem Statement

Rules only find a name when it has a title, a label or an honorific. In real support emails and chats, people write "Please ask Tanaka to send the file." or "佐藤が来週大阪に行きます。", and those names go out unmasked. On the eval set, Rules alone catch 2% of English names and 1% of Japanese names, and no company or place names at all. A user who masks text before sharing it with an AI or a vendor is leaking the very data they are trying to protect, without knowing it.

## Solution

A local Model, `urchade/gliner_multi-v2.1` as int8 ONNX, ships inside the installer and runs in Rust with ONNX Runtime. It finds people, Organizations and Locations from context in English and Japanese. Japanese text is split into words with TinySegmenter first. The Model returns character spans, and TypeScript turns them into Detections through the same pipeline as Rules. Rules win every overlap, and same-person linking and the Threshold apply as before. Model scores are converted before they meet the Threshold, so weak Rule matches don't start being masked. The Model runs on "Mask text", on copy and on the clipboard hotkey, only in Profiles that turn it on (GDPR and HIPAA by default). Live highlighting stays Rules only. The app keeps no network permission.

## User Stories

1. As a user, I want a bare name with no title or honorific masked when I press Mask text, so that "Please ask Tanaka…" doesn't leak Tanaka.
2. As a Japanese user, I want bare Japanese names masked (佐藤が…), so that names in casual Japanese text are protected.
3. As a user, I want company and institution names found as Organization, so that I can mask who a message is about.
4. As a user, I want city and region names found as Location, so that I can mask where people are.
5. As a user, I want a full postal address still found as Address by Rules, so that addresses keep their own Label token and Replacement style.
6. As a user, I want the Model to run entirely on my machine with no download, so that my text never leaves it and the app keeps its no-network promise.
7. As a user, I want Rules to win when a Rule and the Model overlap, so that an email address is masked as Email, not as Name.
8. As a user, I want a bare "Tanaka" later in the text to share the Label token of "Kenji Tanaka" found by the Model, so that one person gets one token.
9. As a user, I want live highlighting while I type to stay fast, so that typing never lags. It runs Rules only.
10. As a user, I want Mask text to show a busy state while the Model runs, so that I know it is working.
11. As a user, I want the window never to freeze while the Model runs, so that the app stays usable.
12. As a user, I want long texts checked in full by the Model, so that a name on page 3 is not missed. (ticket 03)
13. As a user, I want copy and the clipboard hotkey to run the Model too when my Profile uses it, so that every path out of the app gets the same protection. (ticket 05)
14. As a user, I want the result to show when highlighting is stale because the Model hasn't run on the current text yet, so that I don't copy text I think is fully checked. (ticket 05)
15. As a user, I want to turn the Model on or off per Profile, so that I can trade recall for speed in each sharing context. (ticket 06)
16. As a user, I want GDPR and HIPAA to use the Model by default, so that the strict Profiles get the best recall out of the box.
17. As a user, I want Model-found Detections to show "Model" as their source in Review, so that I can tell them from Rule matches.
18. As a user, I want to leave a Model Detection as is in Review, so that a false hit doesn't spoil the output.
19. As a user, I want Model confidence to fit the same Threshold slider as Rules, so that one setting controls both.
20. As a user, I want lowering the Threshold to reach weak Model results without also masking weak Rule matches such as failed-Luhn cards, so that the slider behaves predictably.
21. As a user, I want the Minimum confidence for Name (0.7) and for Organization and Location (0.76) set to sensible defaults, so that I get good results without tuning.
22. As a user, I want masking to still finish with Rules if the Model can't load, and to see a clear warning, so that I'm never silently unprotected. (ticket 04)
23. As a user, I want that warning written to the Audit log once per session, not on every Scan, so that the log stays readable. (ticket 04)
24. As a user, I want copy and the hotkey toast to show the same warning, so that I see it on every path. (ticket 04)
25. As a user, I want the Model's name, source, licence and size shown in Settings and the README, so that I know what runs on my data. (ticket 07)
26. As a macOS user, I want to know the app needs macOS 14.0 or later, so that I'm not surprised when it won't install on an older Mac.
27. As a user, I want the download to stay under 400 MB, so that installing is still practical. (ticket 08)
28. As the owner, I want the Model checked on about 60 new sentences and on my own texts before any Rust work, so that we don't build on numbers that were tuned to the test set. (ticket 01)
29. As the owner, I want my own texts kept out of git and the scorer to print only numbers, so that my private data never ends up in the repository. (ticket 01)
30. As a maintainer, I want the Rust path to score within 1 point of the Python eval on the same 150 sentences, so that the shipped build is the one that was measured.
31. As a maintainer, I want the eval set to act as a regression gate, so that a Model or TinySegmenter upgrade that lowers recall is caught.
32. As a maintainer, I want a release build that fails if the download grows past 400 MB, so that the size limit is enforced, not remembered. (ticket 08)
33. As a maintainer, I want ADR 0005 marked accepted and ADR 0001 marked superseded in part once the conditions are met, so that the decision record matches the code. (ticket 09)

## Implementation Decisions

- **Model:** `urchade/gliner_multi-v2.1` (Apache-2.0), int8 ONNX from `onnx-community/gliner_multi-v2.1`, asked for the labels person, organization and location. It's bundled as an app resource, never downloaded.
- **Word split:** English splits on whitespace and punctuation. Japanese uses TinySegmenter. Changing or replacing TinySegmenter counts as a Model change and needs the eval re-run.
- **Rust side:** a new desktop command takes the text and returns spans `{start, end, type, score}`, with offsets in **UTF-16 code units of the original text** (to match JavaScript string offsets) and type one of Name, Organization, Location. It loads the Model once, lazily, and keeps it in memory. Inference runs off the main thread so the window never freezes. Before porting the span decoding, check whether an existing GLiNER Rust crate can take pre-split words.
- **Long texts:** text past the Model's token window is split into overlapping chunks, and spans are merged, so the whole text is covered (ticket 03).
- **Score conversion** happens before the spans reach detection: raw 0.5 → 0.7, raw 1.0 → 1.0, linear in between; raw scores below 0.5 scale down proportionally (raw × 1.4). Default Minimum confidence: Name 0.7, Organization 0.76, Location 0.76.
- **TypeScript side:** the scan options already accept a list of Model spans. Detection adds them after all Rules, only where nothing overlaps and only for enabled types, with source "Model". Same-person linking then runs over Rule and Model names together.
- **Types:** Organization and Location are new Detection types, found only by the Model. Both need labels in both UI languages, a Label token, a fake-value generator and a Minimum confidence in every built-in Profile.
- **Profile switch:** an optional per-Profile flag, off when missing. It's on by default for GDPR and HIPAA and off for PCI DSS and Internal sharing. Imported Profiles without the flag get the Model off.
- **When it runs:** Mask text, copy and the clipboard hotkey run the Model when the active Profile uses it. Live highlighting never does. If the Model hasn't run on the current text yet, the result shows it as stale.
- **Failure:** if the Model can't load or run, the Scan finishes with Rules only, the result shows a warning, the copy/hotkey toast shows it too, and one Audit log entry is written per session.
- **Platform:** the minimum macOS version rises from 11.0 to 14.0 because of the official ONNX Runtime (ADR 0005, "Runtime"). A universal macOS build carries the arm64 ONNX Runtime only: there is no official Intel Mac build, so Intel Macs mask with Rules only.
- **Releases** bundle the Model for macOS (universal) and Linux and fail if the download is over 400 MB. This shares the release workflow with ADR 0004.
- **Rejected options:** two models (bert-base-NER + tsmatz), Mizuiro deberta (needs Juman++, too slow, CC-BY-SA base), onnxruntime-web in the web view, downloading on first use, raw scores as confidence, and the Model winning overlaps.

## Testing Decisions

- **Seam 1, the engine (TypeScript):** detection and masking with Model spans passed in as plain data in the scan options. No ONNX is needed, so it runs in Vitest. Tests assert on Detections and masked output:
  - A Model Name span over a bare name is Masked with source "Model".
  - A Model span overlapping a Rule match (an email) is dropped, and the Rule wins.
  - A Model span for a type turned off in the Profile is ignored.
  - "Kenji Tanaka" from the Model and a later bare "Tanaka" share one Label token.
  - Score conversion: raw 0.5 → 0.7, raw 0.6 → 0.76, raw 1.0 → 1.0, raw 0.4 → 0.56. At default floors a raw 0.55 Organization is left as is and a raw 0.6 is Masked.
  - A Profile without the Model flag never asks for Model spans.
  - When the Model call fails, the Scan still returns Rule Detections plus a warning, and only one Audit log entry is written across two Scans.
- **Seam 2, the eval scorer:** the existing eval scores each candidate's output against the marked sentences. It gets a Rust-path output file, and the test fails if Rust's recall or precision differs from the Python run by more than 1 point. It also reports the tuning set and the new hold-out set separately (ticket 01).
- **Rust unit tests:** UTF-16 offsets for text with emoji and full-width characters (a span over 山田 after an emoji lines up with the JavaScript slice), chunk merging on a text longer than one window, and TinySegmenter output on a few fixed Japanese sentences.
- **Prior art:** the engine test suite (Same-person linking, Profiles and regions), the store test suite's stubbed platform layer for the clipboard and copy paths, and the eval scorer test.
- A good test checks what reaches the user (masked text, Detection source, warnings), not the Model's internals.

## Out of Scope

- Detection types beyond person, organization and location.
- Running the Model during live highlighting.
- Downloading or updating the Model separately from the app.
- GPU acceleration.
- Fine-tuning the Model.
- Windows builds (blocked on ADR 0004's Windows signing decision).
- Languages other than English and Japanese.

## Further Notes

- **Acceptance condition:** on about 60 new sentences not used to pick the floors, and on the owner's own texts, Japanese name recall stays at or above about 85%. Ticket 01 does this first. If it fails, the result goes into ADR 0005 and the owner decides before any Rust work.
- Part of the TypeScript side already exists: the scan options take Model spans, detection merges them after Rules, Profiles have the Model flag, and Organization and Location are in the type list. The Rust command, the score conversion, the busy state and the failure path don't exist yet.
- The Model doesn't give the same output across versions. Upgrading it or TinySegmenter is a behaviour change and must pass the eval gate.
- GLiNER prints a tokenizer warning on load ("incorrect regex pattern"). Ticket 01 has to explain it, and either fix it or show it doesn't change results.
