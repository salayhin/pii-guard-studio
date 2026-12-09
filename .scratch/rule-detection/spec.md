# Spec: Rule-based detection in the web view (ADR 0001)

**Status:** ready-for-agent

**Source:** `docs/adr/0001-rule-based-detection-in-webview.md` (superseded in part by ADR 0005: "nothing runs in Rust" no longer holds, but every other rule here still does)

## Problem Statement

People paste support emails, chat logs and documents in English and Japanese into the app before sharing them with a colleague, a vendor or an AI. They need every piece of personal data in that text found and replaced, the same way every time, without the text leaving their machine. If the same text gives different output on two runs, or a change to one Rule quietly changes what another Rule finds, they can't trust what they are about to share.

## Solution

The engine finds Detections with Rules only: format patterns, checksums (Luhn, My Number check digit, IBAN), label words and honorifics, all running in the web view. The output is deterministic and offline. Overlaps are settled by a fixed priority order, confidences are fixed constants, and a Detection is Masked only when it meets both the Threshold and its type's Minimum confidence. Any later source of Detections (the Model, ADR 0005) plugs into the same Detection type and the same overlap, threshold and same-person rules instead of a second pipeline.

## User Stories

1. As a user, I want the same text and the same Profile to always give the same masked output, so that I can predict what I am about to share.
2. As a user, I want masking to work with no network connection, so that my text never leaves my machine.
3. As a user, I want email addresses, phone numbers, postal codes and addresses found by their format, so that common contact details are always caught.
4. As a user, I want card numbers checked with Luhn, so that random 16-digit numbers are not treated as cards with full confidence.
5. As a user, I want a card number that fails Luhn to still be found with low confidence, so that I can choose to mask it by lowering the Threshold.
6. As a Japanese user, I want My Number found and checked with its check digit, so that real My Numbers are masked and look-alikes are scored lower.
7. As a European user, I want IBANs checked with their checksum, so that bank accounts are masked reliably.
8. As a UK user, I want National Insurance numbers found, so that UK identifiers are masked.
9. As a US user, I want Social Security numbers found, so that US identifiers are masked.
10. As a user, I want region-specific Rules to run only for the regions I turned on, so that a Japanese-only workflow does not get false hits from UK formats.
11. As a user, I want a name after a title ("Dr. Priya Shah") found, so that titled names are masked.
12. As a Japanese user, I want a name followed by an honorific (山田 花子さん, 山田様) found, so that Japanese names are masked.
13. As a user, I want a name after a label word ("Name:", "氏名：") found, so that form-style text is masked.
14. As a user, I want a later bare mention of a detected name's part ("Priya", "山田") to join the same Label token, so that the masked text stays readable and consistent.
15. As a user, I want all mentions of the same value to share one Label token, so that a reader can follow who is who without seeing the real value.
16. As a user, I want Label token numbering to restart in every Scan, so that tokens don't leak how many people I have masked before.
17. As a user, I want a date of birth scored higher than a plain date, so that birthdays are masked while ordinary dates can be left as is.
18. As a user, I want IP addresses, MAC addresses and secrets such as API keys found, so that technical identifiers are masked too.
19. As a user, I want my always-mask list to win over every other Rule, so that words I always want hidden are always hidden.
20. As a user, I want my own custom patterns to run before the built-in Rules, so that my organisation's identifiers (employee IDs) get my token, not a generic one.
21. As a user, I want a broken custom pattern to be skipped rather than crash masking, so that one bad regex doesn't stop me working.
22. As a user, I want my never-mask list to remove any Detection inside an allowed phrase, so that "Support Team" or my company name is left as is.
23. As a user, I want the Threshold to be a floor that a type's Minimum confidence can only make stricter, so that one Profile setting can't silently loosen masking.
24. As a user, I want to see the source of each Detection in Review ("Pattern + Luhn check", "Same person as …"), so that I understand why something was flagged.
25. As a user, I want to add a Detection by hand in Review, so that I can mask something no Rule found.
26. As a user, I want full-width and half-width characters treated the same, so that Japanese text typed with either is masked the same way.
27. As a user, I want a greeting followed by a single capitalised word not to be taken as a name, so that "Hi Team" is left as is.
28. As a maintainer, I want Rule order to be the only thing that settles overlaps, so that I can reason about which Rule wins.
29. As a maintainer, I want any new Detection source to use the same Detection type and the same overlap and threshold rules, so that there is one pipeline to test.
30. As a maintainer, I want the whole engine testable with Vitest without a desktop shell, so that tests are fast and run in CI.
31. As a maintainer, I want confidences documented as hand-picked constants, so that nobody reads them as calibrated probabilities.

## Implementation Decisions

- **One entry point.** Detection takes the text and scan options (Profile, regions, Threshold, optional Model spans) and returns Detections sorted by position. Masking takes those Detections and mask options and returns the parts, masked text, restore list and Entity counts. These two are the engine's whole public surface.
- **Fixed priority order:** always-mask list → custom patterns → built-in Rules in their listed order → Model spans (gap-filling only, ADR 0005) → same-person linking → never-mask list removal → masked/left-as-is decision. An earlier stage wins any overlap.
- **Rule order in the Rule list is behaviour.** Reordering Rules is a behaviour change and must come with a test change.
- **Confidences are constants** per Rule and per check outcome (e.g. a card failing Luhn gets a lower constant). The Threshold and Minimum confidence values only have meaning relative to these constants.
- **Masked decision:** a Detection is Masked when its type is on in the Profile and its confidence ≥ max(Threshold, the type's Minimum confidence).
- **Grouping:** names group by their text with titles and spacing removed, case-folded; other types group by their value with separators removed. One group = one Label token.
- **Same-person linking** runs after all sources, so it links Model-found names too.
- **Text normalisation** (full-width to half-width) happens before matching; offsets stay in the original text.
- **The engine has no I/O.** It does not read the store, the clipboard or the network.

## Testing Decisions

- **Seam:** the engine's detect-and-mask entry point. Tests pass text and options in and assert on Detections (type, text, Masked or left as is, group) and on the masked string. They never reach into individual Rules or regexes.
- A good test names a user-visible outcome ("cards become Label tokens, so no digits reach an AI"), not an implementation detail.
- **Prior art:** the engine test suite already covers validators, language detection, the English, Japanese and mixed samples, same-person linking, Profiles and regions, custom patterns, profile import validation, Restore, fake data and everyday input. New behaviour extends those groups.
- **Tests to add:**
  - Overlap priority: an always-mask word that overlaps a built-in Rule match wins; a custom pattern that overlaps an email wins; a Model span that overlaps a Rule match is dropped.
  - The Threshold floor: a type Minimum confidence below the Threshold doesn't loosen masking.
  - A broken custom pattern is skipped and the rest of the Scan still works.
  - The never-mask list removes Detections fully inside an allowed phrase only, not ones that just touch it.
  - Determinism: the same input run twice gives identical output.

## Out of Scope

- Any ML model. That is ADR 0005 and its own spec.
- Calibrating confidences into probabilities.
- Languages other than English and Japanese.
- Moving the Rules into Rust.

## Further Notes

- The known cost is recall: a bare name with no title, label or honorific is missed by Rules. The eval set shows 2% English and 1% Japanese name recall for Rules alone. ADR 0005 exists to close that gap.
- When ADR 0005 is accepted, mark ADR 0001 `status: superseded in part by 0005` (ner-model ticket 09).
