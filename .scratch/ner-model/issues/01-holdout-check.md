# 01: The chosen Model holds up on text it was not tuned on

**What to build:** confidence that GLiNER multi with TinySegmenter, at the converted floors, is still good enough on sentences that played no part in choosing it, before any Rust work starts. ADR 0005 makes this a condition of acceptance; doing it first avoids building on a choice that falls apart.

**Blocked by:** None (can start immediately)

**Status:** done (hold-out Japanese name recall 91%; the owner's private texts are an optional extra step, see `eval/private/README.md`)

- [x] About 60 new sentences (20 English, 20 Japanese, 20 mixed), written like support emails and chat, in the same marked format and kept apart from the 150 tuning sentences
- [x] The scorer reports the tuning set and the new set separately, at the converted floors
- [x] Japanese name recall on the new set is at or above about 85%, or the result is written into ADR 0005 and the owner decides what happens next
- [x] The tokenizer warning GLiNER prints on load ("incorrect regex pattern") is explained, and either fixed or shown not to change results
- [x] A git-ignored folder for the owner's own texts exists and the scorer can run on it, printing numbers only, never the texts
