import { ALL_TYPES, type PiiType, type Profile, type Replacement, type TypeRule } from './types';

export const REPLACEMENTS: Replacement[] = ['default', 'label', 'full', 'partial', 'fake'];
const strings = (a: unknown) => Array.isArray(a) && a.every((w) => typeof w === 'string');
const validRegex = (s: unknown) => { try { return typeof s === 'string' && !!new RegExp(s); } catch { return false; } };

/**
 * Checks an imported profile file (untrusted input) deeply enough that it cannot break scanning.
 * shortcut: a slow regex such as (a+)+$ still passes and can freeze a scan, upgrade to running patterns in a worker with a timeout.
 */
export function isProfile(x: unknown): x is Profile {
  const p = x as Profile;
  return !!p && typeof p.name === 'string' && !!p.types && typeof p.types === 'object' && (p.model === undefined || typeof p.model === 'boolean')
    && Object.values(p.types).every((r) => !!r && typeof r.enabled === 'boolean' && typeof r.minConfidence === 'number' && REPLACEMENTS.includes(r.replacement))
    && strings(p.allow) && strings(p.deny) && Array.isArray(p.customPatterns)
    && p.customPatterns.every((cp) => !!cp && typeof cp.id === 'string' && typeof cp.name === 'string' && typeof cp.token === 'string' && validRegex(cp.regex));
}

/** A Profile saved or exported before a type existed gets that type off, and no Model unless it says so. */
export function upgradeProfile(p: Profile): Profile {
  return { ...p, model: p.model === true, types: { ...types([]), ...p.types } };
}

function types(on: PiiType[], overrides: Partial<Record<PiiType, Partial<TypeRule>>> = {}): Record<PiiType, TypeRule> {
  const out = {} as Record<PiiType, TypeRule>;
  for (const t of ALL_TYPES) {
    // Model-only types: 0.76 is raw Model score 0.6 after conversion (ADR 0005).
    out[t] = { enabled: on.includes(t), minConfidence: t === 'ORG' || t === 'LOCATION' ? 0.76 : 0.7, replacement: 'default', ...overrides[t] };
  }
  return out;
}

export function defaultProfiles(): Profile[] {
  return [
    {
      id: 'gdpr', builtIn: true, name: 'GDPR',
      description: { en: 'EU customer data. Names, contact details, IDs, IBAN, addresses.', ja: 'EUの顧客データ。氏名・連絡先・ID・IBAN・住所。' },
      types: types(['NAME', 'ORG', 'LOCATION', 'EMAIL', 'PHONE', 'ADDRESS', 'POSTAL', 'MYNUM', 'SSN', 'NINO', 'CARD', 'IBAN', 'IP', 'MAC', 'SECRET', 'DATE', 'CUSTOM'], {
        PHONE: { minConfidence: 0.8 }, CARD: { minConfidence: 0.9 },
      }),
      model: true,
      customPatterns: [
        { id: 'emp', name: 'Employee ID', regex: '\\bEMP-\\d{6}\\b', token: 'EMP' },
        { id: 'tkt', name: 'Ticket reference', regex: '\\bCS-\\d{4,7}\\b', token: 'TICKET' },
      ],
      allow: ['Support Team', 'support@yourcompany.com'],
      deny: ['Project Falcon'],
    },
    {
      id: 'hipaa', builtIn: true, name: 'HIPAA',
      description: { en: 'Health records. Every identifier including dates and record numbers.', ja: '医療記録。日付やカルテ番号を含むすべての識別子。' },
      types: types(['NAME', 'ORG', 'LOCATION', 'EMAIL', 'PHONE', 'ADDRESS', 'POSTAL', 'MYNUM', 'SSN', 'NINO', 'CARD', 'IBAN', 'IP', 'MAC', 'SECRET', 'DATE', 'CUSTOM'], {
        DATE: { minConfidence: 0.6 },
      }),
      model: true,
      customPatterns: [{ id: 'mrn', name: 'Medical record number', regex: '\\bMRN[-: ]?\\d{6,10}\\b', token: 'MRN' }],
      allow: [], deny: [],
    },
    {
      id: 'pci', builtIn: true, name: 'PCI DSS',
      description: { en: 'Payment data. Card numbers (Luhn checked), IBAN, secrets.', ja: '決済データ。カード番号（Luhn検証）・IBAN・秘密情報。' },
      types: types(['CARD', 'IBAN', 'SECRET', 'NAME', 'CUSTOM']),
      customPatterns: [{ id: 'cvv', name: 'CVV', regex: '(?<=\\bCVV2?[:\\s]*)\\d{3,4}\\b', token: 'CVV' }],
      allow: [], deny: [],
    },
    {
      id: 'internal', builtIn: true, name: 'Internal sharing',
      description: { en: 'Light masking for colleagues. Keeps names, hides IDs and secrets.', ja: '社内共有向けの軽いマスク。氏名は残し、IDと秘密情報を隠す。' },
      types: types(['MYNUM', 'SSN', 'NINO', 'CARD', 'IBAN', 'SECRET', 'CUSTOM']),
      customPatterns: [], allow: [], deny: [],
    },
  ];
}
