# 07: People can see which Model the app uses

**What to build:** the README has a "Detection models" table and Settings has an "About detection" row, both giving the Model's name, source link, licence, size and languages, plus the word splitter and ONNX Runtime. The licence texts ship inside the app.

**Blocked by:** 01 (The chosen Model holds up on text it was not tuned on)

**Status:** done (all four licence texts confirmed inside the app installed on 2026-12-10: `licenses/` and `model/`)

- [x] README table: GLiNER multi v2.1 (Apache-2.0), TinySegmenter (MIT), ONNX Runtime (MIT), with links, sizes, languages and the test results from ADR 0005
- [x] Settings shows the same facts in English and Japanese, readable offline
- [x] The installed app contains the licence text of each bundled component _(`src-tauri/licenses/` for GLiNER (Apache-2.0) and TinySegmenter (original BSD-3-Clause plus the MIT Rust port); ONNX Runtime's LICENSE and ThirdPartyNotices are copied into `model/` by `fetch-model.sh`)_
- [x] The README states the installer size and that macOS 14.0 or later is required
