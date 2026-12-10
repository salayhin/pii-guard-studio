# 07: People can see which Model the app uses

**What to build:** the README has a "Detection models" table and Settings has an "About detection" row, both giving the Model's name, source link, licence, size and languages, plus the word splitter and ONNX Runtime. The licence texts ship inside the app.

**Blocked by:** 01 (The chosen Model holds up on text it was not tuned on)

**Status:** ready-for-agent

- [ ] README table: GLiNER multi v2.1 (Apache-2.0), TinySegmenter (MIT), ONNX Runtime (MIT), with links, sizes, languages and the test results from ADR 0005
- [ ] Settings shows the same facts in English and Japanese, readable offline
- [ ] The installed app contains the licence text of each bundled component
- [ ] The README states the installer size and that macOS 14.0 or later is required
