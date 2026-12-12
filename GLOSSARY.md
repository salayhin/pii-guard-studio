# PII Guard Studio

PII Guard Studio finds personal data in English and Japanese text and replaces it before the text is shared. It works entirely on the user's own machine.

## Finding personal data

**Detection**:
A stretch of text that the engine, or the user by hand, has flagged as possible personal data. Each one has a type and a confidence. A Detection may end up masked or left as is.
_Avoid_: match, hit, finding

**Entity**:
A Detection that is masked in the output. Entity counts, the risk score and the dashboard count Entities only.
_Avoid_: PII item, detection count

**Masked** / **Left as is**:
What happens to a Detection: it is either replaced in the output or left unchanged.
_Avoid_: kept (in the code it means "masked", in the UI and audit log it means "left as is")

**Rule** / **Model**:
The two ways the engine finds Detections. A Rule matches a pattern: a format, a checksum, a label word or an honorific. The Model is a language model shipped inside the app that recognises people, organizations and places from context, so it can find a name that has no title, label or honorific. The Model is used only in Profiles that turn it on.
_Avoid_: AI, NER, engine (the engine is both together)

**Organization** / **Location**:
Detection types that only the Model finds: a company or institution name, and a place name such as a city or region. A full postal address is still an **Address**, found by Rules.
_Avoid_: company, place, geo

**Threshold**:
The global minimum confidence. It is a floor: a Detection is masked only if it meets both the Threshold and its type's Minimum confidence.
_Avoid_: sensitivity, cutoff

**Minimum confidence**:
A per-type floor set in a Profile. It can make a type stricter than the Threshold, never looser.

**Profile**:
A named set of rules for one sharing context (GDPR, HIPAA, PCI DSS, Internal sharing, or the user's own). It says which types are on, each type's Minimum confidence and Replacement style, custom patterns, and the always-mask and never-mask lists.
_Avoid_: preset, policy

## Replacing

**Replacement style**:
How a masked value is written in the output: **Label token** (`[NAME_1]`), **Full** (`••••`), **Partial** (the last characters stay visible) or **Fake** (a realistic made-up value). A profile type set to **Default** follows the global style.
_Avoid_: mode, style, replace-with

**Label token**:
A numbered placeholder such as `[NAME_1]` / `［氏名_1］`. All mentions of the same value share one token. Numbering restarts in every Scan.
_Avoid_: tag, placeholder

## Work and records

**Scan**:
One run of masking over one text, from the Workspace, the clipboard or a File, kept in History. Its output can change later (Review, a different replacement style or UI language), so History shows the latest version.
_Avoid_: job, run, history item

**File**:
A plain-text file the user opens on the Files page to mask. It is read on the device and never leaves it; only the masked copy is saved, next to wherever the user chooses. The file's name is never stored.
_Avoid_: upload, attachment, document

**Audit log**:
The hash-chained record of every action. Unlike a Scan, an entry never changes after it is written. Only "Delete all data" erases it.
_Avoid_: history, activity log

## Protection

**App lock**:
A password that hides the app's screen while it is locked or idle. It does not encrypt anything.
_Avoid_: encryption, vault password

**Vault**:
The stored mapping from replacements back to the original values, which makes reversible masking possible. It is opened with its own password.
_Avoid_: key store, restore list

**Restore**:
Putting the original values back into masked text using the Vault. It is reliable only for label tokens such as `[NAME_1]`.
_Avoid_: unmask (that word is for Review)
