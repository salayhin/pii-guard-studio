# 03: Long texts are fully checked by the Model

**What to build:** a long email or document (10,000+ characters, Japanese or English) gets the Model on all of it, not just the start. GLiNER reads a limited number of words at a time, so text has to be checked in overlapping windows without losing or doubling names at the joins.

**Blocked by:** 02 ("Mask text" finds a bare name with the bundled Model)

**Status:** done (still valid for GLiNER multi v2.1: it reads 384 words at a time and `find` checked only the first window)

- [x] A name placed only in the last paragraph of a 10,000-character text is masked _(`model_checks_the_end_of_a_long_text`; tested at the Model, not by clicking through the app)_
- [x] A name that straddles a window boundary is found once, whole _(English and Japanese, at the first window's cut and where the next window takes over)_
- [x] Time per 2,000 characters stays under 1 s on the owner's Mac for a 20,000-character text _(0.61–0.79 s on this Mac; the test is `#[ignore]`d because it is only fair alone: `cargo test --release -- --ignored model_reads`)_

Found on the way: the Model's Japanese name scores swing a lot with the words before the name, windows or not (佐藤花子さん after one filler sentence scores 0.30–0.67 depending on position, and is missed at some). That is the Model, not the windowing; the hold-out check (01) is the measure of it.
