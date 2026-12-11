import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_REGIONS, defaultProfiles, detect, type ModelSpan } from '../src/engine';

/**
 * Scores Rules + each Model candidate on each sentence set with the rule fixed in ADR 0005.
 * Run `python eval/run_models.py <dir>` first; a set without its output skips. The shipped Rust path writes gliner-rust:
 * `cargo run --release --example ner_eval --manifest-path src-tauri/Cargo.toml`.
 * MISSES=<combo name prefix> lists that combo's misses and false alarms (never for the private set).
 * NAME_MIN / PLACE_MIN try other floors (converted scale); the defaults are the Profiles' 0.7 / 0.76 (raw 0.5 / 0.6).
 */
const dir = new URL('./', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
const JA = /[぀-ヿ㐀-鿿]/;

// Set name -> [sentence file, output folder]. tuning picked the Model and floors; holdout never did; private is git-ignored.
const SETS = { tuning: ['ner-sentences.txt', 'out/'], holdout: ['ner-holdout.txt', 'out/holdout/'], private: ['private/ner-sentences.txt', 'private/out/'] };

const parse = (file: string) => read(file).split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
  let text = '';
  const gold: { start: number; end: number; kind: string }[] = [];
  const body = l.slice(l.indexOf('|') + 1);
  let last = 0;
  for (const m of body.matchAll(/\{([POL]):([^}]*)\}/g)) {
    text += body.slice(last, m.index);
    gold.push({ start: text.length, end: text.length + m[2].length, kind: m[1] });
    text += m[2];
    last = m.index! + m[0].length;
  }
  return { text: text + body.slice(last), gold };
});

// licence: 0 = permissive throughout, 1 = training-data terms unclear, 2 = ShareAlike training data (legal check)
// extraMB: files the runner doesn't count, here Janome's IPADIC dictionary (measured, ADR 0005)
const MODELS: Record<string, { licence: number; lang: 'all' | 'en' | 'ja'; extraMB?: number }> = {
  'gliner-char': { licence: 0, lang: 'all' }, 'gliner-janome': { licence: 0, lang: 'all', extraMB: 48 }, 'gliner-tiny': { licence: 0, lang: 'all' },
  'gliner-rust': { licence: 0, lang: 'all' },
  'bert-base-ner': { licence: 1, lang: 'en' }, 'distilbert-ner': { licence: 1, lang: 'en' },
  'tsmatz-ja': { licence: 2, lang: 'ja' }, 'mizuiro-ja': { licence: 2, lang: 'ja' },
};
const COMBOS: Record<string, string[]> = {
  'Rules only': [],
  'A  gliner (per character)': ['gliner-char'],
  'A2 gliner (Janome words)': ['gliner-janome'],
  'A3 gliner (TinySegmenter)': ['gliner-tiny'],
  'A4 gliner in Rust (shipped)': ['gliner-rust'],
  'B  distilbert + tsmatz': ['distilbert-ner', 'tsmatz-ja'],
  'B2 bert-base + tsmatz': ['bert-base-ner', 'tsmatz-ja'],
  'C  distilbert + mizuiro': ['distilbert-ner', 'mizuiro-ja'],
};
const RUNTIME_MB = 25; // shortcut: estimate for statically linked ONNX Runtime, measure once the Rust build exists

type Out = { sizeMB: number; msPer2000: number; spans: [number, number, ModelSpan['type'], number][][] };
for (const [set, [file, out]] of Object.entries(SETS)) {
const outputs: Record<string, Out> = {};
if (existsSync(new URL(file, dir))) for (const m of Object.keys(MODELS)) if (existsSync(new URL(`${out}${m}.json`, dir))) outputs[m] = JSON.parse(read(`${out}${m}.json`));

describe.skipIf(!Object.keys(outputs).length)(`Model scores on the ${set} set (ADR 0005)`, () => {
  it('scores every candidate', () => {
    const sentences = parse(file);
    // Counts only, so a private sentence never shows up in a failure message.
    expect(sentences.filter((s) => /[{}]/.test(s.text)).length, 'lines with a broken {P:…} mark').toBe(0);
    for (const m in outputs) expect(outputs[m].spans.length, `${out}${m}.json is stale, re-run run_models.py`).toBe(sentences.length);
    // detect() converts Model scores, so the floors are on the Rules' scale. Rule confidences are all >= 0.72.
    const profile = defaultProfiles()[0];
    const nameMin = Number(process.env.NAME_MIN ?? 0.7), placeMin = Number(process.env.PLACE_MIN ?? 0.76);
    profile.types.NAME.minConfidence = nameMin;
    profile.types.ORG.minConfidence = profile.types.LOCATION.minConfidence = placeMin;
    const threshold = Math.min(0.7, nameMin, placeMin);
    const rows = Object.entries(COMBOS).filter(([, ms]) => ms.every((m) => outputs[m])).map(([name, ms]) => {
      const hit = { en: [0, 0], ja: [0, 0], orgloc: [0, 0] };
      let correct = 0, flagged = 0;
      const showMisses = set !== 'private' && process.env.MISSES && name.startsWith(process.env.MISSES);
      sentences.forEach(({ text, gold }, i) => {
        // An English-only model keeps spans without Japanese characters, a Japanese-only model the opposite.
        const model: ModelSpan[] = ms.flatMap((m) => outputs[m].spans[i]
          .filter(([s, e]) => MODELS[m].lang === 'all' || JA.test(text.slice(s, e)) === (MODELS[m].lang === 'ja'))
          .map(([start, end, type, score]) => ({ start, end, type, score })));
        const kept = detect(text, { profile, regions: [...ALL_REGIONS], threshold, model }).filter((d) => d.kept);
        const covered = (s: number, e: number) => {
          for (let p = s; p < e; p++) if (!/\s/.test(text[p]) && !kept.some((d) => d.start <= p && p < d.end)) return false;
          return true;
        };
        for (const g of gold) {
          const bucket = g.kind !== 'P' ? hit.orgloc : JA.test(text.slice(g.start, g.end)) ? hit.ja : hit.en;
          bucket[1]++;
          if (covered(g.start, g.end)) bucket[0]++;
          else if (showMisses) console.log('missed', g.kind, text.slice(g.start, g.end), '·', text);
        }
        for (const d of kept.filter((k) => ['NAME', 'ORG', 'LOCATION'].includes(k.type))) {
          flagged++;
          if (gold.some((g) => d.start < g.end && d.end > g.start)) correct++;
          else if (showMisses) console.log('false alarm', d.type, d.text, '·', text);
        }
      });
      const pct = ([a, b]: number[]) => Math.round((100 * a) / b);
      const sizeMB = ms.length ? Math.round(ms.reduce((n, m) => n + outputs[m].sizeMB + (MODELS[m].extraMB ?? 0), 0) + RUNTIME_MB) : 0;
      const ms2000 = ms.reduce((n, m) => n + outputs[m].msPer2000, 0);
      return {
        name, 'name EN %': pct(hit.en), 'name JA %': pct(hit.ja), 'weaker %': Math.min(pct(hit.en), pct(hit.ja)),
        'org+loc %': pct(hit.orgloc), 'precision %': pct([correct, flagged]), MB: sizeMB, 'ms/2000': ms2000,
        licence: Math.max(0, ...ms.map((m) => MODELS[m].licence)), models: ms.length,
        pass: sizeMB <= 400 && ms2000 <= 1000 && pct([correct, flagged]) >= 80,
      };
    });
    console.table(rows);
    expect(rows.length).toBeGreaterThan(0);
    // The shipped build scores like the eval: no score more than 1 point below the Python run. The shipped file has
    // float maths where the Python run quantized activations too (ADR 0005, Runtime), so it may score higher.
    const py = rows.find((r) => r.name.startsWith('A3')), rust = rows.find((r) => r.name.startsWith('A4'));
    if (py && rust) for (const k of ['name EN %', 'name JA %', 'org+loc %', 'precision %'] as const) expect(py[k] - rust[k], `Rust vs Python ${k}`).toBeLessThanOrEqual(1);
    if (set !== 'tuning') return; // only the tuning set picks a winner
    const ranked = rows.filter((r) => r.pass && r.models)
      .sort((a, b) => b['weaker %'] - a['weaker %']);
    const top = ranked[0];
    const close = ranked.filter((r) => top['weaker %'] - r['weaker %'] <= 3)
      .sort((a, b) => a.models - b.models || a.licence - b.licence || a.MB - b.MB);
    console.log('Winner:', close[0]?.name ?? 'none qualifies');
  });
});
}
