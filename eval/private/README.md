# Your own test texts (git-ignored)

Everything in this folder except this README is ignored by git. Use it to check the Model on real text without it
ever leaving your machine.

1. Write `ner-sentences.txt` here in the same format as `eval/ner-sentences.txt`: one sentence per line,
   `<set>|<text>`, with `{P:person}`, `{O:organization}` and `{L:location}` marking what should be found.
2. Run the Model: `python eval/run_models.py <download-dir> gliner-tiny` (writes `private/out/gliner-tiny.json`).
3. Score it: `npx vitest run eval/score.test.ts -t private`.

The scorer prints numbers only. It never prints a sentence from this set, even with `MISSES` set.
