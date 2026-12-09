import { fakeValue } from './fake';
import { TYPE_INFO } from './labels';
import type { Detection, MaskOptions, MaskResult, Part, PiiType } from './types';

const KEEP = /[\s@.\-]/;

function full(value: string): string {
  return [...value].map((c) => (KEEP.test(c) ? c : '•')).join('');
}

function partial(value: string): string {
  const chars = [...value];
  const keep = chars.length > 8 ? 4 : Math.floor(chars.length / 3);
  return chars.map((c, i) => (i >= chars.length - keep || KEEP.test(c) ? c : '•')).join('');
}

function customToken(d: Detection): string | null {
  const m = /^CUSTOM:([^|]+)\|/.exec(d.group);
  return m ? m[1] : null;
}

/** Builds the masked text from the detections marked `kept`. */
export function applyMask(text: string, detections: Detection[], opts: MaskOptions): MaskResult {
  const kept = detections.filter((d) => d.kept).sort((a, b) => a.start - b.start);
  const parts: Part[] = [];
  const counts: Partial<Record<PiiType, number>> = {};
  const restoreList: [string, string][] = [];
  const groupNum: Record<string, number> = {};
  const typeNum: Record<string, number> = {};
  let pos = 0, masked = '', maskedChars = 0;

  for (const d of kept) {
    if (d.start < pos) continue;
    if (d.start > pos) {
      const plain = text.slice(pos, d.start);
      parts.push({ text: plain });
      masked += plain;
    }
    const value = text.slice(d.start, d.end);
    const rule = opts.profile.types[d.type];
    const how = rule.replacement === 'default' ? (opts.fake ? 'fake' : opts.mode) : rule.replacement;
    let rep: string;
    if (how === 'full') rep = full(value);
    else if (how === 'partial') rep = partial(value);
    else if (how === 'fake') rep = fakeValue(d.type, value, d.group);
    else {
      const tokenName = customToken(d) ?? TYPE_INFO[d.type].token[opts.uiLang];
      const counterKey = d.type + ':' + tokenName;
      if (!groupNum[d.group]) {
        typeNum[counterKey] = (typeNum[counterKey] || 0) + 1;
        groupNum[d.group] = typeNum[counterKey];
      }
      rep = opts.uiLang === 'ja' ? `［${tokenName}_${groupNum[d.group]}］` : `[${tokenName}_${groupNum[d.group]}]`;
    }
    restoreList.push([rep, value]);
    parts.push({ text: value, masked: rep, det: d });
    masked += rep;
    maskedChars += value.length;
    counts[d.type] = (counts[d.type] || 0) + 1;
    pos = d.end;
  }
  if (pos < text.length) {
    parts.push({ text: text.slice(pos) });
    masked += text.slice(pos);
  }
  return { parts, masked, restoreList, counts, total: kept.length, chars: text.length, maskedChars };
}

/** AI tools often rewrite the full-width brackets of Japanese tokens (［氏名_1］) as ASCII ones. */
export const halfWidth = (s: string) => s.replace(/［/g, '[').replace(/］/g, ']');

/**
 * Restores original values (reversible masking). Works on text an AI rewrote: replacements may appear in any
 * order, any number of times, and with ASCII or full-width brackets. The n-th copy of a replacement gets the
 * n-th original it stood for; extra copies get the first.
 */
export function restore(masked: string, restoreList: [string, string][]): string {
  const values = new Map<string, string[]>();
  for (const [rep, value] of restoreList) values.set(halfWidth(rep), [...(values.get(halfWidth(rep)) ?? []), value]);
  if (!values.size) return masked;
  const pattern = [...values.keys()]
    .sort((a, b) => b.length - a.length) // longest first, so "•••••" wins over "•••"
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\[/g, '[［\\[]').replace(/\\\]/g, '[］\\]]'))
    .join('|');
  const seen = new Map<string, number>();
  return masked.replace(new RegExp(pattern, 'g'), (m) => {
    const key = halfWidth(m), list = values.get(key)!, n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return list[n] ?? list[0];
  });
}

/** 0–100 risk score from what was masked. */
export function riskScore(counts: Partial<Record<PiiType, number>>): number {
  let score = 0;
  for (const [t, c] of Object.entries(counts)) score += TYPE_INFO[t as PiiType].risk ** 2 * (c ?? 0) * 3;
  return Math.min(100, score);
}

export function riskLevel(score: number): 'high' | 'medium' | 'low' {
  return score >= 40 ? 'high' : score >= 15 ? 'medium' : 'low';
}
