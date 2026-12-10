import { normalise, RULES } from './rules';
import type { Detection, PiiType, Profile, ScanOptions, TextLang } from './types';

const TITLE_RE = /^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?\s+/;
const JA_CHAR = /[぀-ヿ一-龯]/;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function detectLanguage(text: string): TextLang {
  const ja = (text.match(/[぀-ヿ一-龯]/g) || []).length;
  const en = (text.match(/[A-Za-z]/g) || []).length;
  if (!ja) return 'en';
  if (!en || ja > en * 3) return 'ja';
  return 'mix';
}

function groupKey(type: PiiType, value: string): string {
  if (type === 'NAME') return 'NAME|' + value.replace(TITLE_RE, '').replace(/[\s　]+/g, ' ').trim().toLowerCase();
  return type + '|' + value.replace(/[\s\-.()]/g, '').toLowerCase();
}

function overlaps(list: Detection[], s: number, e: number): boolean {
  return list.some((d) => s < d.end && e > d.start);
}

/**
 * Puts a raw Model score on the Rules' confidence scale (ADR 0005): 0.5 → 0.7 and 1.0 → 1.0, linear in between;
 * lower scores scale down (× 1.4). So lowering the Threshold reaches weak Model results without weak Rule matches.
 */
export function modelConfidence(raw: number): number {
  const c = raw >= 0.5 ? 0.4 + 0.6 * raw : raw * 1.4;
  return Math.round(c * 1e4) / 1e4; // 0.4 × 1.4 must be 0.56, not 0.5599999
}

/**
 * Finds personal data in `text`. Returns detections sorted by position.
 * `kept` is set from the profile's per-type minimum and the global threshold.
 */
export function detect(text: string, opts: ScanOptions): Detection[] {
  const { profile, regions } = opts;
  const n = normalise(text);
  const found: Detection[] = [];
  const push = (d: Omit<Detection, 'id' | 'kept' | 'text'>) => {
    found.push({ ...d, id: `${d.start}-${d.end}-${d.type}`, text: text.slice(d.start, d.end), kept: false });
  };

  // 1. Always-mask list (highest priority).
  for (const word of profile.deny) {
    const w = word.trim();
    if (!w) continue;
    const re = new RegExp(escapeRe(normalise(w)), 'gi');
    for (let m; (m = re.exec(n)); ) {
      const s = m.index, e = s + m[0].length;
      if (!overlaps(found, s, e)) push({ start: s, end: e, type: 'CUSTOM', confidence: 1, source: 'Always-mask list', group: 'CUSTOM|' + w.toLowerCase() });
    }
  }

  // 2. The user's own patterns.
  if (profile.types.CUSTOM.enabled) {
    for (const cp of profile.customPatterns) {
      let re: RegExp;
      try { re = new RegExp(cp.regex, 'g'); } catch { continue; }
      for (let m; (m = re.exec(n)); ) {
        if (!m[0]) { re.lastIndex++; continue; }
        const s = m.index, e = s + m[0].length;
        if (!overlaps(found, s, e)) push({ start: s, end: e, type: 'CUSTOM', confidence: 0.99, source: 'Custom: ' + cp.name, group: 'CUSTOM:' + cp.token + '|' + m[0].toLowerCase() });
      }
    }
  }

  // 3. Built-in rules, in priority order.
  for (const rule of RULES) {
    if (!profile.types[rule.type].enabled) continue;
    if (rule.regions && !rule.regions.some((r) => regions.includes(r))) continue;
    const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : rule.re.flags + 'g');
    for (let m; (m = re.exec(n)); ) {
      if (!m[0]) { re.lastIndex++; continue; }
      const s = m.index, e = s + m[0].length;
      if (overlaps(found, s, e)) continue;
      const hit = rule.check(m[0], n.slice(Math.max(0, s - 24), s));
      if (!hit) continue;
      push({ start: s, end: e, type: rule.type, confidence: hit.confidence, source: hit.source, group: groupKey(rule.type, m[0]) });
    }
  }

  // 3b. The Model's spans fill gaps only: Rules win every overlap (ADR 0005).
  for (const m of opts.model ?? []) {
    if (!profile.types[m.type]?.enabled || overlaps(found, m.start, m.end)) continue;
    push({ start: m.start, end: m.end, type: m.type, confidence: modelConfidence(m.score), source: 'Model', group: groupKey(m.type, text.slice(m.start, m.end)) });
  }

  // 4. Same-person linking: other mentions of a detected name's parts ("Priya", "山田").
  if (profile.types.NAME.enabled) {
    const names = found.filter((d) => d.type === 'NAME');
    // A short name that is part of a longer one ("山田様" after "山田 花子さん") joins its group.
    for (const short of names) {
      const bare = short.text.replace(TITLE_RE, '');
      if (/[\s　]/.test(bare)) continue;
      const owner = names.find((o) => o !== short && o.text.replace(TITLE_RE, '').split(/[\s　]+/).includes(bare));
      if (owner) { short.group = owner.group; short.source = 'Same person as “' + owner.text.replace(TITLE_RE, '') + '”'; }
    }
    for (const nm of names) {
      const bare = nm.text.replace(TITLE_RE, '');
      const parts = bare.split(/[\s　]+/).filter((p) => (JA_CHAR.test(p) ? p.length >= 2 : p.length >= 3));
      for (const p of parts) {
        const re = JA_CHAR.test(p) ? new RegExp(escapeRe(p), 'g') : new RegExp('\\b' + escapeRe(p) + '\\b', 'g');
        for (let m; (m = re.exec(n)); ) {
          const s = m.index, e = s + m[0].length;
          if (overlaps(found, s, e)) continue;
          push({ start: s, end: e, type: 'NAME', confidence: 0.82, source: 'Same person as “' + bare + '”', group: nm.group });
        }
      }
    }
  }

  // 5. Never-mask list removes anything inside an allowed phrase.
  let result = found;
  for (const word of profile.allow) {
    const w = word.trim();
    if (!w) continue;
    const re = new RegExp(escapeRe(normalise(w)), 'gi');
    const spans: [number, number][] = [];
    for (let m; (m = re.exec(n)); ) spans.push([m.index, m.index + m[0].length]);
    result = result.filter((d) => !spans.some(([s, e]) => d.start >= s && d.end <= e));
  }

  // 6. Decide what will be masked.
  for (const d of result) d.kept = shouldMask(d, profile, opts.threshold);
  return result.sort((a, b) => a.start - b.start);
}

/** The global threshold is a floor: a type's minimum can only make masking stricter. */
export function shouldMask(d: Detection, profile: Profile, threshold: number): boolean {
  const rule = profile.types[d.type];
  return !!rule?.enabled && d.confidence >= Math.max(threshold, rule.minConfidence);
}

/** Adds a manual detection for the selected range (used by Review). */
export function manualDetection(text: string, start: number, end: number): Detection {
  const value = text.slice(start, end);
  return {
    id: `${start}-${end}-CUSTOM-m`,
    start, end, text: value, type: 'CUSTOM', confidence: 1,
    source: 'Manual selection', group: 'CUSTOM|' + value.toLowerCase(), kept: true, manual: true,
  };
}
