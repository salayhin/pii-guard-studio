import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_REGIONS, defaultProfiles, detect, type ModelSpan } from '../src/engine';

/**
 * Scores Rules + each Model candidate on ner-sentences.txt with the rule fixed in ADR 0005.
 * Run `python eval/run_models.py <dir>` first; without its output this file skips.
 * MISSES=<combo name prefix> lists that combo's misses and false alarms. NAME_MIN / PLACE_MIN try other floors.
 */
const dir = new URL('./', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
const JA = /[぀-ヿ㐀-鿿]/;

const sentences = read('ner-sentences.txt').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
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
const MODELS: Record<string, { licence: number; lang: 'all' | 'en' | 'ja' }> = {
  'gliner-char': { licence: 0, lang: 'all' }, 'gliner-janome': { licence: 0, lang: 'all' }, 'gliner-tiny': { licence: 0, lang: 'all' },
  'bert-base-ner': { licence: 1, lang: 'en' }, 'distilbert-ner': { licence: 1, lang: 'en' },
  'tsmatz-ja': { licence: 2, lang: 'ja' }, 'mizuiro-ja': { licence: 2, lang: 'ja' },
};
const COMBOS: Record<string, string[]> = {
  'Rules only': [],
  'A  gliner (per character)': ['gliner-char'],
  'A2 gliner (Janome words)': ['gliner-janome'],
  'A3 gliner (TinySegmenter)': ['gliner-tiny'],
  'B  distilbert + tsmatz': ['distilbert-ner', 'tsmatz-ja'],
  'B2 bert-base + tsmatz': ['bert-base-ner', 'tsmatz-ja'],
  'C  distilbert + mizuiro': ['distilbert-ner', 'mizuiro-ja'],
};
const RUNTIME_MB = 25; // shortcut: estimate for statically linked ONNX Runtime, measure once the Rust build exists

type Out = { sizeMB: number; msPer2000: number; spans: [number, number, ModelSpan['type'], number][][] };
const outputs: Record<string, Out> = {};
for (const m of Object.keys(MODELS)) if (existsSync(new URL(`out/${m}.json`, dir))) outputs[m] = JSON.parse(read(`out/${m}.json`));

describe.skipIf(!Object.keys(outputs).length)('Model selection (ADR 0005)', () => {
  it('scores every candidate', () => {
    // NAME_MIN / PLACE_MIN override the floors for Model types, to try tuning. Rule confidences are all >= 0.72.
    const profile = defaultProfiles()[0];
    const nameMin = Number(process.env.NAME_MIN ?? 0.7), placeMin = Number(process.env.PLACE_MIN ?? 0.8);
    profile.types.NAME.minConfidence = nameMin;
    profile.types.ORG.minConfidence = profile.types.LOCATION.minConfidence = placeMin;
    const threshold = Math.min(0.7, nameMin, placeMin);
    const rows = Object.entries(COMBOS).filter(([, ms]) => ms.every((m) => outputs[m])).map(([name, ms]) => {
      const hit = { en: [0, 0], ja: [0, 0], orgloc: [0, 0] };
      let correct = 0, flagged = 0;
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
          else if (process.env.MISSES && name.startsWith(process.env.MISSES)) console.log('missed', g.kind, text.slice(g.start, g.end), '·', text);
        }
        for (const d of kept.filter((k) => ['NAME', 'ORG', 'LOCATION'].includes(k.type))) {
          flagged++;
          if (gold.some((g) => d.start < g.end && d.end > g.start)) correct++;
          else if (process.env.MISSES && name.startsWith(process.env.MISSES)) console.log('false alarm', d.type, d.text, '·', text);
        }
      });
      const pct = ([a, b]: number[]) => Math.round((100 * a) / b);
      const sizeMB = ms.length ? Math.round(ms.reduce((n, m) => n + outputs[m].sizeMB, 0) + RUNTIME_MB) : 0;
      const ms2000 = ms.reduce((n, m) => n + outputs[m].msPer2000, 0);
      return {
        name, 'name EN %': pct(hit.en), 'name JA %': pct(hit.ja), 'weaker %': Math.min(pct(hit.en), pct(hit.ja)),
        'org+loc %': pct(hit.orgloc), 'precision %': pct([correct, flagged]), MB: sizeMB, 'ms/2000': ms2000,
        licence: Math.max(0, ...ms.map((m) => MODELS[m].licence)), models: ms.length,
        pass: sizeMB <= 400 && ms2000 <= 1000 && pct([correct, flagged]) >= 80,
      };
    });
    console.table(rows);
    const ranked = rows.filter((r) => r.pass && r.models)
      .sort((a, b) => b['weaker %'] - a['weaker %']);
    const top = ranked[0];
    const close = ranked.filter((r) => top['weaker %'] - r['weaker %'] <= 3)
      .sort((a, b) => a.models - b.models || a.licence - b.licence || a.MB - b.MB);
    console.log('Winner:', close[0]?.name ?? 'none qualifies');
    expect(rows.length).toBeGreaterThan(0);
  });
});
