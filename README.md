# PII Guard Studio

**Share with AI. Keep the personal data.**

PII Guard Studio masks personal info before you paste it into an AI tool. Nothing leaves your computer.

Before you paste an email, a support ticket or a log into ChatGPT, Claude or another LLM, PII Guard Studio finds the names,
emails, phone numbers, card numbers, IDs and secrets in it (in **English and Japanese**) and replaces them with tokens
the AI can still work with:

```
Before:  Mr. John Doe (john.doe@example.com) called from +1 415-555-0123.
After:   [NAME_1] ([EMAIL_1]) called from [PHONE_1].
```

The masking itself runs on your computer. The app has no network permission, so the original text never leaves the machine.

Built with Tauri 2 (Rust), React 18, TypeScript and Vite. It runs on macOS 14.0 or later, Windows and Linux. The macOS
installer is about 270 MB, and the installed app about 400 MB, because it carries its own name-finding Model (see
[Detection models](#detection-models)).

---

## Quick start

### Install a release

Download the installer for your computer from the [latest release](https://github.com/salayhin/pii-guard-studio/releases/latest)
or the [website](https://salayhin.github.io/pii-guard-studio/#download). On a Mac, open the `.dmg` and drag the app into
Applications.

#### First open on a Mac

The app isn't signed by Apple yet, so the first time you open it macOS says Apple "could not verify" it is free of
malware.

1. Click **Done**, not **Move to Trash**.
2. Open **System Settings → Privacy & Security**, scroll down to the message about "PII Guard Studio", and click
   **Open Anyway**.
3. Confirm with your password or Touch ID. After that, it opens normally.

Or, in Terminal, which works straight away:

```bash
xattr -dr com.apple.quarantine "/Applications/PII Guard Studio.app"
```

It may also ask for Keychain access, which it needs for the encryption key.

### Try it in the browser (2 minutes)

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/salayhin/pii-guard-studio.git
cd pii-guard-studio
npm install
npm run dev
```

Open http://localhost:1420. The browser version works fully, but it has no encryption, no tray icon and no global hotkey.
Its data is kept in the browser's `localStorage`.

### Run the desktop app

On macOS you also need the Xcode command-line tools and Rust:

```bash
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Then:

```bash
npm install
pip install -r scripts/model-requirements.txt   # fetch-model.sh makes the Model with these
sh scripts/fetch-model.sh   # once: the Model and ONNX Runtime (downloads ~1.2 GB), pinned by sha256
npm run tauri dev
```

### Build an installable app

```bash
npm run tauri build
```

On macOS this creates `PII Guard Studio.app` in `src-tauri/target/release/bundle/macos/` and a `.dmg` in
`src-tauri/target/release/bundle/dmg/`. To open it from the terminal:

```bash
open "src-tauri/target/release/bundle/macos/PII Guard Studio.app"
```

For one build that runs on both Apple Silicon and Intel Macs (it carries ONNX Runtime for both):

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin
```

The app is not code-signed, so the first open needs the steps in [First open on a Mac](#first-open-on-a-mac).

The GitHub workflow in `.github/workflows/build.yml` builds for macOS, Windows and Linux when a release is published on GitHub.

### Release a new version

1. Push your changes to `main`. There's no version to edit: the release tag sets it.
2. Optional dry run: `gh workflow run build.yml`, then `gh run watch`. It builds and tests every platform but releases
   nothing.
3. On GitHub, **Releases → Draft a new release**: create a new tag such as `v1.3.0`, target `main`, write the notes,
   tick **Set as a pre-release**, and click **Publish release**.
4. That starts the build (about 30–60 minutes). The tag becomes the app's version: the installers and Settings → About
   say 1.3.0. A suffix is dropped, so `v1.3.0-rc.1` builds as 1.3.0 (the Windows `.msi` takes numbers only). It adds
   every installer, `SHA256SUMS` and the Linux attestations to the pre-release.
5. Download and try it. When you're happy, edit the release: untick **Set as a pre-release**, tick **Set as the latest
   release**, and click **Update release**. The website's download buttons switch to it within a minute; they only
   ever follow the latest full release.
6. If a build job fails, the website keeps the previous release. Fix it, then re-run the failed jobs
   (`gh run rerun <run id> --failed`), or delete the pre-release and its tag and start again.

The macOS build is unsigned until signing is set up (`.scratch/signed-releases/`).

### Verify your download (Linux)

Each release has a `SHA256SUMS` file, and each Linux installer (`.AppImage`, `.deb`, `.rpm`) has a GitHub attestation:
proof that it came from this repository's release workflow. Download `SHA256SUMS` next to the installer, then:

```bash
sha256sum -c SHA256SUMS --ignore-missing   # the file you downloaded must say OK
gh attestation verify <the installer> --repo salayhin/pii-guard-studio   # needs the GitHub CLI, logged in
```

Either check failing means the file isn't the one the release built: don't install it.

---

## How to use it

1. **Mask.** Paste text in **Workspace** and press **Mask text** (⌘↵). You get two views: the original with the
   personal data highlighted, and the masked result.
2. **Check.** Open **Review** to see each item it found and how confident it is. Unmask anything that isn't really
   personal data, or select text it missed and mask it by hand. Then press **Apply**.
3. **Copy.** Press **Copy masked** (⌘⇧C) and paste it into your AI chat.
4. **Restore (optional).** To see the AI's answer with the real values back in, turn on **Reversible masking** in
   Settings before you mask. Then paste the answer into **Settings → Restore text**.

**Quicker option:** copy text in any app, press **⌘⇧M**, then paste it into the AI. The clipboard now holds the masked
version. The same command is also in the tray (menu bar) menu.

Use **label tokens** (the default) when sending to an AI. The model can reason about `[NAME_1]`, and only label tokens
can be restored. Restore accepts the AI's reply even when it reorders or repeats tokens. Check the scan time it shows.

### How values are replaced

Pick the style from **Mask style** on the Workspace or in Review. A type can override it in **Rules → Replacement**.

| Style | Example | Notes |
|---|---|---|
| Label token (default) | `[NAME_1]`, `［氏名_1］` | Every mention of the same value gets the same token. This is the only style that can be reliably restored. |
| Full | `•••••@•••••.com` | |
| Partial | `•••• •••• •••• 1111` | The last few characters stay visible. |
| Fake data | `Elena Park` | Realistic made-up values. The same input always gets the same fake value. |

Tokens use the app's language: English gives `[NAME_1]` and Japanese gives `［氏名_1］`.

### Profiles

A profile decides which types are masked and how. Four come built in:

| Profile | Use it for |
|---|---|
| **GDPR** (default) | EU customer data: names, contact details, IDs, IBAN, addresses |
| **HIPAA** | Health records: every identifier, including dates and record numbers |
| **PCI DSS** | Payment data: cards, IBAN, secrets |
| **Internal sharing** | Sharing with colleagues: keeps names and hides IDs and secrets |

Under **Rules** you can turn types on and off, choose each type's replacement style and minimum confidence, add your own
regex patterns (with a live tester), and keep **always-mask** and **never-mask** word lists. Profiles can be exported and
imported as JSON.

---

## What it finds

| Type | Examples |
|---|---|
| Names | `Mr. John Doe`, `Name: Jane Smith`, `山田 花子様`, `担当：佐藤 次郎`. Later mentions such as "John" or "山田" are linked to the same person. With the Model (GDPR and HIPAA Profiles), also bare names: "Please ask Tanaka", "佐藤が来週". |
| Organizations and places | Found by the Model only: `Acme Corp`, `株式会社山田商事`, `Osaka`, `大阪`. |
| Email | `name@example.com` |
| Phone | Japan, US, UK and EU formats |
| Address and postcode | Japanese prefecture addresses, `〒150-0001`, US street + ZIP, UK street + postcode |
| National IDs | My Number (check digit verified), US SSN, UK National Insurance number |
| Financial | Card numbers (Luhn checked), IBAN (mod-97 checked) |
| Technical | IPv4/IPv6, MAC addresses, API keys and tokens (Stripe, AWS, GitHub, Slack, and `key=…` values with high entropy) |
| Dates | Any date, scored higher when it looks like a date of birth |
| Custom | Your own regex patterns and always-mask words |

Full-width characters such as `０９０-１２３４-５６７８` are handled. Each scan checks for both languages.

**Regions** (Settings) turn country-specific rules on and off: JP, US, EU and UK.

---

## Screens

| Screen | What it's for |
|---|---|
| **Workspace** | Paste, mask, copy. Shows counts by type, processing time and recent scans. |
| **Dashboard** | Scans over time, the most common types, and the highest-risk scans. |
| **Review** | Check every detection, change the confidence threshold, mask or unmask items, mask a selection by hand. |
| **History** | Search, filter and reopen past scans. It stores masked output only, unless you turn on "Store original text". |
| **Rules** | Edit profiles, custom patterns and word lists. |
| **Audit log** | Every action, in a hash chain that shows tampering. Export to CSV or a PDF compliance report. |
| **Settings** | Security checklist, storage and encryption, auto-delete, app lock, reversible masking, tray, language, theme, regions. |

### Keyboard shortcuts

| Keys | Action |
|---|---|
| ⌘⇧M | Mask the clipboard from any app |
| ⌘↵ | Mask text |
| ⌘⇧C | Copy masked text |
| ⌘K | Command palette |
| ⌘⇧L | Switch English ⇄ 日本語 |

On Windows and Linux, use Ctrl instead of ⌘.

---

## Privacy and security

| Feature | What it protects | What it does **not** protect |
|---|---|---|
| **No network** | Text can't be sent anywhere. The app has no HTTP permission, and its content security policy only allows the app's own internal connection. | — |
| **Encrypt** (on by default, desktop only) | The data file on disk: AES-256-GCM, with the key in the OS keychain (or in a key file with 0600 permissions if there is no keychain) | Anyone who can run the app as you |
| **App lock** | The screen: it asks for a password at launch and after a set idle time, and blurs the window when it's hidden | The data itself. Only **Encrypt** protects that. |
| **Don't store original text** (default) | Your original text is not saved in History | Text that was stored before you turned this on |
| **Reversible masking (vault)** | Lets you restore masked text later, with a separate password | The restore keys are inside the data file, so they are only as safe as **Encrypt** |
| **Audit log** | Shows if any entry was edited or deleted. It saves a hash of the output, never the original text. | Someone with the data file rebuilding the whole chain. **Delete all data** also erases the log. |

Passwords are stored only as PBKDF2-SHA256 hashes (210,000 rounds, random salt).

All data is kept in one file:
- macOS: `~/Library/Application Support/app.piiguardstudio.desktop/store.bin`
- Windows and Linux: the app data folder for `app.piiguardstudio.desktop`

---

## Detection models

Everything runs on your computer; the app never downloads a model. Licence texts ship inside the app (`licenses/` and
`model/` in its resources). Why this Model was chosen: [ADR 0005](docs/adr/0005-local-ner-model-in-rust.md).

| Component | Licence | Size | Languages | Role |
|---|---|---|---|---|
| [GLiNER multi v2.1](https://huggingface.co/urchade/gliner_multi-v2.1), [ONNX](https://huggingface.co/onnx-community/gliner_multi-v2.1) with [int8 weights](scripts/quantize-model.py) | Apache-2.0 | 284 MB + 16 MB tokenizer | Multilingual; tested on English and Japanese | Finds names, organizations and places |
| [TinySegmenter](http://chasen.org/~taku/software/TinySegmenter/) ([Rust port](https://github.com/woxtu/rust-tinysegmenter)) | BSD-3-Clause (port: MIT) | in the app | Japanese | Splits Japanese into words before the Model reads it |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) 1.32 (1.23 on Intel Macs) | MIT | 45 MB (macOS: 83 MB, both) | – | Runs the Model |

Test results (ADR 0005; a name counts only if covered whole):

| Test set | English names | Japanese names | Organizations + places | Precision |
|---|---|---|---|---|
| 150 tuning sentences | 100% | 93% | 96% | 97% |
| 60 hold-out sentences | 96% | 100% | 97% | 92% |
| Rules only, hold-out | 9% | 65% | 0% | 100% |

The same on every processor. Speed: about 0.7 s per 2,000 characters on an M4 Pro.

---

## Limitations

- **The Model misses some names** (about 1 in 14 Japanese names in the tuning set).
  When it misses, and in Profiles with "Use Model" off, a name with no title, label or honorific ("John will
  call") can be missed. Check the result in Review, or add the name to the always-mask list.
- **Always review before sharing.** Confidence scores are fixed values set per rule, not probabilities.
- **Restore** works only for scans made while reversible masking was on, and only reliably with label tokens.
- **PDF reports** use built-in Latin fonts, so Japanese text appears as `?`.

Exact behaviour, edge cases and the known limits are in **[docs/FUNCTIONALITY.md](docs/FUNCTIONALITY.md)**.

---

## For developers

```bash
npm test               # detection engine, validators, masking and restore (Vitest)
npx tsc --noEmit       # type check
npm run build          # type check + production web build
```

```
src/engine/      detection rules, validators, masking, fake data, profiles (+ tests)
src/store/       app state, saving, audit chain, all user actions
src/screens/     the seven screens
src/components/  sidebar, lock screen, command palette, toasts, shared UI
src/lib/         English/Japanese text, Tauri/browser bridge, crypto helpers
src-tauri/       Rust side: encrypted store, keychain, tray, plugins
```

| Document | What's in it |
|---|---|
| [GLOSSARY.md](GLOSSARY.md) | The words used in this project (Detection, Entity, Scan, Vault…) and what each means |
| [docs/FUNCTIONALITY.md](docs/FUNCTIONALITY.md) | How each feature really behaves, plus known limits |
| [docs/adr/](docs/adr/) | Why key decisions were made: rule-based detection, how the key is stored, the audit hash chain |

To add a detection rule, add an entry to `RULES` in `src/engine/rules.ts`. Order matters: when two rules match
overlapping text, the earlier one wins. Add a test case to `src/engine/engine.test.ts`.

Before changing the Model, ONNX Runtime, the word splitter (TinySegmenter) or the Model types' Minimum confidence, score the shipped
Rust path and compare it with the numbers in ADR 0005. The eval sentences are the
regression gate:

```bash
sh scripts/fetch-model.sh
cargo run --release --example ner_eval --manifest-path src-tauri/Cargo.toml   # writes eval/out*/gliner-rust.json
npx vitest run eval/score.test.ts                                             # prints the A4 (shipped) row per set
```
