import type { PiiType, Region } from './types';
import { entropy, ibanValid, ipv4Valid, luhnValid, myNumberValid, ssnValid } from './validators';

export interface RuleHit {
  confidence: number;
  source: string;
}

export interface Rule {
  type: PiiType;
  /** Rule runs when any of these regions is on. Omit = always runs. */
  regions?: Region[];
  re: RegExp;
  /** Return null to reject the match. `before` is up to 24 characters of text before it. */
  check: (match: string, before: string) => RuleHit | null;
}

const K = '[一-龯々〆ヵヶ]';
const KN = '[一-龯々〆ヵヶぁ-んァ-ヶー]';
const PREF = '(?:東京都|北海道|(?:京都|大阪)府|[一-龯]{2,3}県)';
const MONTHS = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DOB_HINT = /(born|birth|dob|d\.o\.b|生年月日|誕生日|生まれ)/i;

const fixed = (confidence: number, source = 'Pattern') => () => ({ confidence, source });

/**
 * Rules in priority order. When two matches overlap, the earlier rule wins.
 * All patterns run on normalised text (full-width digits → ASCII), see normalise().
 */
export const RULES: Rule[] = [
  { type: 'EMAIL', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, check: fixed(0.99) },

  // Secrets / API keys
  { type: 'SECRET', re: /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g, check: fixed(0.98, 'Pattern · API key') },
  { type: 'SECRET', re: /\bAKIA[0-9A-Z]{16}\b/g, check: fixed(0.98, 'Pattern · AWS key') },
  { type: 'SECRET', re: /\bgh[pousr]_[A-Za-z0-9]{36}\b/g, check: fixed(0.98, 'Pattern · GitHub token') },
  { type: 'SECRET', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, check: fixed(0.97, 'Pattern · Slack token') },
  {
    type: 'SECRET',
    re: /(?<=(?:api[_-]?key|token|secret|password|passwd|pwd)\s*[:=]\s*["']?)[A-Za-z0-9_\-.+/]{12,}/gi,
    check: (m) => (entropy(m) >= 3.2 ? { confidence: 0.9, source: 'Pattern + entropy check' } : null),
  },

  // National identifiers
  {
    type: 'SSN', regions: ['US'], re: /\b\d{3}-\d{2}-\d{4}\b/g,
    check: (m) => (ssnValid(m) ? { confidence: 0.96, source: 'Pattern · US SSN' } : { confidence: 0.6, source: 'Pattern · SSN format' }),
  },
  {
    type: 'NINO', regions: ['UK'], re: /\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g,
    check: fixed(0.95, 'Pattern · UK NI number'),
  },
  {
    type: 'IBAN', regions: ['EU', 'UK'], re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g,
    check: (m) => (ibanValid(m) ? { confidence: 0.98, source: 'Pattern + IBAN checksum' } : null),
  },
  {
    type: 'CARD', re: /\b(?:\d{4}[ -]?){3}\d{4}\b|\b\d{4}[ -]?\d{6}[ -]?\d{5}\b/g,
    check: (m) => (luhnValid(m) ? { confidence: 0.99, source: 'Pattern + Luhn check' } : { confidence: 0.55, source: 'Pattern · fails Luhn' }),
  },
  {
    type: 'MYNUM', regions: ['JP'], re: /\b\d{4}[ -]?\d{4}[ -]?\d{4}\b/g,
    check: (m, before) => {
      if (myNumberValid(m)) return { confidence: 0.97, source: 'Pattern + check digit' };
      return /マイナンバー|個人番号|my ?number/i.test(before) ? { confidence: 0.8, source: 'Pattern · labelled' } : { confidence: 0.5, source: 'Pattern · fails check digit' };
    },
  },

  // Network
  { type: 'IP', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, check: (m) => (ipv4Valid(m) ? { confidence: 0.9, source: 'Pattern' } : null) },
  { type: 'IP', re: /\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, check: fixed(0.9, 'Pattern · IPv6') },
  { type: 'MAC', re: /\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/gi, check: fixed(0.9) },

  // Postal codes and addresses
  { type: 'POSTAL', regions: ['JP'], re: /〒\s?\d{3}-?\d{4}/g, check: fixed(0.97, 'Pattern · 〒') },
  {
    type: 'POSTAL', regions: ['UK'], re: /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g,
    check: fixed(0.85, 'Pattern · UK postcode'),
  },
  {
    type: 'POSTAL', regions: ['US'],
    re: /\b(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]) \d{5}(?:-\d{4})?\b/g,
    check: fixed(0.9, 'Pattern · US ZIP'),
  },
  {
    type: 'ADDRESS', regions: ['JP'], re: new RegExp(PREF + KN + '+?\\d+(?:-\\d+)*(?:号)?', 'g'),
    check: fixed(0.9, 'Pattern · prefecture'),
  },
  {
    type: 'ADDRESS', regions: ['US', 'UK'],
    re: /\b\d{1,5} (?:[A-Z][a-z]+ ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Close|Crescent)\b\.?(?:,? (?:Apt|Suite|Flat|Unit) ?#?\w+)?/g,
    check: fixed(0.85, 'Pattern · street'),
  },

  // Phone numbers
  {
    type: 'PHONE', regions: ['JP'], re: /(?:\+81[ -]?\d{1,4}|\b0\d{1,4})-\d{1,4}-\d{4}\b/g,
    check: fixed(0.93, 'Pattern · Japan'),
  },
  { // mobiles are often written without hyphens: 09012345678, 090 1234 5678, +81 90 1234 5678
    type: 'PHONE', regions: ['JP'], re: /(?:\+81[ -]?|\b0)[789]0[ -]?\d{4}[ -]?\d{4}\b/g,
    check: fixed(0.9, 'Pattern · Japan mobile'),
  },
  {
    type: 'PHONE', regions: ['UK'], re: /(?:\+44 ?\(?0?\)? ?|\b0)(?:7\d{3} ?\d{3} ?\d{3}|(?:20|1\d{2,3}) ?\d{3,4} ?\d{4})\b/g,
    check: fixed(0.9, 'Pattern · UK'),
  },
  {
    type: 'PHONE', regions: ['EU'], re: /\+(?:3[0-9]|4[0-35-9])(?:[ .-]?\d){8,12}\b/g,
    check: fixed(0.88, 'Pattern · EU'),
  },
  {
    type: 'PHONE', regions: ['US'], re: /(?:\+1[ .-]?)?(?:\(\d{3}\)|\b\d{3})[ .-]?\d{3}[ .-]\d{4}\b/g,
    check: fixed(0.9, 'Pattern · US'),
  },

  // Dates (more sensitive when they look like a date of birth)
  {
    type: 'DATE',
    re: new RegExp(
      '\\d{4}年\\d{1,2}月\\d{1,2}日|(?:令和|平成|昭和)\\d{1,2}年\\d{1,2}月\\d{1,2}日|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b' +
        MONTHS + '\\.? \\d{1,2},? \\d{4}\\b|\\b\\d{1,2} ' + MONTHS + '\\.? \\d{4}\\b',
      'g',
    ),
    check: (_m, before) => (DOB_HINT.test(before) ? { confidence: 0.96, source: 'Pattern · date of birth' } : { confidence: 0.72, source: 'Pattern' }),
  },

  // Person names
  {
    type: 'NAME', re: /\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.? [A-Z][a-z]+(?:[ -][A-Z][a-z]+){0,2}/g,
    check: fixed(0.93, 'Pattern · title'),
  },
  {
    type: 'NAME',
    re: /(?<=\b(?:Name|Full name|Customer|Client|Contact|Patient|Employee|From|To|Sender|Signed by)\s*:\s*)[A-Z][a-z]+(?: [A-Z][a-z']+){1,2}/g,
    check: fixed(0.88, 'Pattern · label'),
  },
  { // phrases without a colon; two capitalised words needed except after "name is"
    type: 'NAME',
    re: /(?<=\b[Nn]ame is )[A-Z][a-z]+(?: [A-Z][a-z']+){0,2}|(?<=\b(?:I am|I'm|Contact|Dear|Hi|Hello) )[A-Z][a-z]+(?: [A-Z][a-z']+){1,2}/g,
    check: fixed(0.85, 'Pattern · phrase'),
  },
  {
    type: 'NAME', regions: ['JP'], re: new RegExp(K + '{1,4}[ 　]?' + KN + '{1,4}(?=様|さん|氏|殿|くん|君|先生)', 'g'),
    check: fixed(0.9, 'Pattern · 敬称'),
  },
  {
    type: 'NAME', regions: ['JP'],
    re: new RegExp('(?<=(?:担当|担当者|氏名|名前|差出人|宛先|お名前)[:：]\\s?)' + K + '{1,4}[ 　]?' + KN + '{1,4}', 'g'),
    check: fixed(0.88, 'Pattern · ラベル'),
  },
];

/** Full-width digits/symbols → ASCII, keeping every character's position. */
export function normalise(text: string): string {
  return text
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[－‐‑–—ー](?=\d)/g, (c, i, s) => (/\d/.test(s[i - 1] ?? '') ? '-' : c))
    .replace(/＠/g, '@')
    .replace(/．/g, '.')
    .replace(/＋/g, '+');
}
