# How PII Guard Studio behaves

This document describes what the code actually does. Where the code and the README disagree, the code is what's described here.
Terms are defined in [GLOSSARY.md](../GLOSSARY.md). For what each screen shows, see the README.

## Known limits

| Limit | Where | What to do |
|---|---|---|
| **Restore can still pick the wrong Scan.** Token numbers restart in every Scan, so an AI reply that only contains `[NAME_1]` matches many Scans. Restore takes the newest one and shows its time. | `restoreFromVault` | Restore soon after masking, and check the time shown. |
| **A Minimum confidence below the Threshold does nothing.** The Threshold is a floor. A card number that fails the Luhn check (0.55) is only masked if you lower the Threshold to 50% in Review. | `shouldMask` | Lower the Threshold for payment data. |
| **A slow custom regex can freeze a scan.** Imported profiles are checked for shape and valid regexes, but not for speed. | `isProfile` | Import profiles only from people you trust. |
| **A CSV is masked as plain text.** Columns aren't parsed, so a Detection can run across a comma, for example an address followed by a city in the next column (ADR 0006). | `openFile` | Check CSV results in Review. |
| **Only plain-text files up to 1 MB, in UTF-8 or Shift_JIS.** Other files are refused, with the reason shown on the Files page. The saved file is always UTF-8. | `openFile` | Split large logs. Save other encodings as UTF-8 first. |
| **The whole store is rewritten on every change.** Fine for years of normal use, but slow past roughly 10,000 audit entries. | `set` in `store.ts` | — |

## When the saved data can't be read

If the store can't be read at startup (Keychain access denied, lost key, damaged file), the app starts empty **and stops
saving**, so the unreadable file is never overwritten. Every action shows an error until you restart the app or use
**Delete all data**. Once a store exists, a Keychain error is reported instead of quietly creating a new key. Failed
saves are shown as errors too.

## The masking pipeline

1. **Normalise.** Full-width digits and letters, `＠`, `．` and `＋` become ASCII, and dashes between digits become `-`. Every character stays at the same position, so offsets match the original text.
2. **Detect** (`src/engine/detect.ts`). Steps run in order. A span already claimed by an earlier step is skipped, so **earlier steps win when spans overlap**:
   1. Always-mask list: type CUSTOM, confidence 1.0.
   2. The profile's custom patterns: CUSTOM, 0.99, with the pattern's own token. An invalid regex is skipped without a warning.
   3. Built-in rules in `src/engine/rules.ts`, in file order: email → secrets → SSN → NINO → IBAN → card → My Number → IP → MAC → postal → address → phone → date → name. A rule with `regions` runs only when one of those regions is turned on in Settings.
   4. Same-person linking: each part of a detected name (3 or more Latin letters, or 2 or more Japanese characters) is found elsewhere in the text as a NAME at 0.82, in the same group.
   5. Never-mask list: removes any Detection that falls entirely inside an allowed phrase.
3. **Decide.** A Detection is masked if its type is on **and** `confidence ≥ max(Threshold, Minimum confidence for the type)`. The Threshold can only make masking stricter.
4. **Replace** (`src/engine/mask.ts`). The replacement style comes from the profile's per-type setting. When that is **Default**, the global Mask style is used: label, full, partial or fake data. Picking label, full or partial turns fake data off. Label tokens are numbered per type, in text order, and a group (the same value, or the same person) shares one number. Tokens are written in the UI language: `[NAME_1]` or `［氏名_1］`.
5. **Record.** A Scan is added to History, the audit log gets a `masked` or `clipboard` entry with a SHA-256 of the output, and if reversible masking is on, the restore list is added to the Vault.

Confidence values that matter: checksum-validated IDs (Luhn, IBAN mod-97, My Number, SSN) are 0.96–0.99. Values that fail their check drop to 0.5–0.6, or are rejected outright for IBAN and IPv4. A date is 0.72, or 0.96 when "born", "DOB" or 生年月日 appears in the 24 characters before it.

## Scans

- **Two sources.** *Workspace* (Mask text, ⌘↵) and *Clipboard* (⌘⇧M or the tray menu). A clipboard scan uses the active profile, writes the result straight back to the clipboard, and never goes through Review. Its message says so, so you can check the text before sending it to an AI.
- **Files.** *Open file* on the Files page loads a `.txt`, `.csv`, `.log`, `.md` or `.tsv` file as that page's own Scan, independent of the Workspace's (ADR 0006): the extension is checked even if the picker let another through, the size must be at most 1 MB, and the text is read as UTF-8 or else Shift_JIS, with CRLF turned into LF. A refused file gets its reason shown on the page. Going to the Workspace or Files parks the other page's Scan; Review, Copy and the shortcuts act on the page shown last. The Scan's source is *File*, and the file name is never stored (ADR 0006). *Save masked file* gets the masked text the same way Copy does, then writes `<name>.masked.<ext>` as UTF-8, with a BOM for CSV and CRLF restored if the file had it. It writes an `exported` audit entry.
- **The output can change after the Scan.** Changing the Mask style or the UI language re-masks the current Scan, and so does applying Review. Each of these rewrites that Scan's output in History and its Vault entry. The audit log keeps the hash of each version as it happened (Review adds a `reviewed` entry, but re-masking adds none).
- **Reopening a Scan re-runs detection.** If the original text was stored, opening the Scan from History detects again with *today's* regions and Threshold. Manual selections and mask/unmask decisions from Review are lost. Without the original, only the masked output is shown, and it can only be copied.
- **History search** matches masked output only, never the original.
- **Auto-delete** runs at launch and every hour. It removes Scans and their Vault entries. The audit log is never auto-deleted.

## Review

Review works only on the current Workspace Scan, and only while the text hasn't been edited since that Scan.

- **Threshold slider** (50–99%): changes the *global* Threshold, saves it, and resets your mask/unmask choices.
- **Mask / Unmask** on a Detection: overrides the rule for that Detection in this Scan only.
- **Select text → Mask selection**: adds a manual CUSTOM Detection and removes any Detection it overlaps.
- **Mask style**: the same menu as on the Workspace (label, full, partial or fake data).
- **Apply**: rewrites the Scan's output, updates the Vault, and logs `reviewed` with the number of Detections left as is and the number of manual ones.

## Profiles

Four built-in profiles (GDPR, HIPAA, PCI DSS, Internal sharing) can be edited but not deleted. "New profile" copies the active one. Import accepts JSON with `name`, `types`, `customPatterns`, `allow` and `deny`. Every field is checked, and every regex must compile. Any type missing from the file is taken from the active profile. Deleting the active profile switches to GDPR. Every edit is logged as a `rule` audit entry.

## Audit log

- Every action appends one entry. Each entry's hash covers the previous entry's hash, its own fields, and the output hash. The original text is never written to the log.
- **Verified** on the Audit and Settings screens: the first entry whose hash doesn't match is reported.
- It detects editing or removing individual entries. It does **not** stop someone who has the store file from rebuilding the whole chain, because there is no secret or external anchor. See [ADR 0003](adr/0003-audit-hash-chain.md).
- **"Delete all data" erases the log.** The new log starts with a single `data_deleted` entry.
- PDF reports print only Latin characters, so Japanese text appears as `?`.

## Protection

| Feature | Protects | Does not protect |
|---|---|---|
| **Encrypt** (desktop only) | The store file at rest: AES-256-GCM, key in the OS keychain or a key file with 0600 permissions | Anyone who can run the app as you. In browser mode, data sits unencrypted in `localStorage`. |
| **App lock** | The screen: it locks at launch and after the idle time, and blurs the window when it's hidden. While locked, the rest of the app isn't rendered, so it can't be reached with the keyboard. | The data. The store is decrypted at launch whether or not the app is locked. |
| **Vault password** | Restoring and exporting the Vault through the UI | The restore keys themselves. They sit inside the store and are only as safe as **Encrypt**. |
| **Never-store original** (default) | Original text stays out of History. Turning storage off also deletes the originals already stored. | — |
| **Reversible masking off** | Turning it off deletes every saved restore key, after asking you | — |

Passwords are hashed with PBKDF2-SHA256 (210,000 rounds) and need at least 6 characters. "Delete all data" also resets the App lock and Vault settings. The only setting it keeps is the UI language.

## Restore

The Restore dialog takes masked text, usually an AI's reply, and the Vault password.

1. **Pick the Scan.** If the pasted text is exactly a Scan's output, that Scan is used. Otherwise it's the Scan with the most of its tokens in the text, and the newest one on a tie. The dialog shows the chosen Scan's time.
2. **Replace.** Tokens can appear in any order, any number of times, and with `[ ]` or `［ ］` brackets. The n-th copy of a token gets the n-th value it stood for (`[NAME_1]` → "Mr. John Doe", then "John"). Extra copies get the first value.

This works reliably only with **label tokens**. Full and Partial output and Fake values can match in the wrong place. Every restore is logged.
