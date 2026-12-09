export type PiiType =
  | 'NAME' | 'ORG' | 'LOCATION' | 'EMAIL' | 'PHONE' | 'ADDRESS' | 'POSTAL'
  | 'MYNUM' | 'SSN' | 'NINO' | 'CARD' | 'IBAN'
  | 'IP' | 'MAC' | 'SECRET' | 'DATE' | 'CUSTOM';

export type Region = 'JP' | 'US' | 'EU' | 'UK';
export type UiLang = 'en' | 'ja';
export type TextLang = 'en' | 'ja' | 'mix';
export type MaskMode = 'label' | 'full' | 'partial';
export type Replacement = 'default' | 'label' | 'full' | 'partial' | 'fake';

export interface Detection {
  id: string;
  start: number;
  end: number;
  text: string;
  type: PiiType;
  confidence: number; // 0..1
  source: string;     // human readable: Pattern, Pattern + Luhn check, Same person, Manual selection…
  group: string;      // values in the same group share one token
  kept: boolean;      // true = will be masked
  manual?: boolean;
}

export interface TypeRule {
  enabled: boolean;
  minConfidence: number; // 0..1
  replacement: Replacement;
}

export interface CustomPattern {
  id: string;
  name: string;
  regex: string;
  token: string; // e.g. EMP
}

export interface Profile {
  id: string;
  name: string;
  description: { en: string; ja: string };
  types: Record<PiiType, TypeRule>;
  customPatterns: CustomPattern[];
  allow: string[];
  deny: string[];
  builtIn?: boolean;
  /** Run the bundled Model as well as Rules (ADR 0005). Missing = off. */
  model?: boolean;
}

/** A span found by the Model, in UTF-16 offsets of the scanned text. */
export interface ModelSpan {
  start: number;
  end: number;
  type: 'NAME' | 'ORG' | 'LOCATION';
  score: number; // 0..1
}

export interface ScanOptions {
  profile: Profile;
  regions: Region[];
  threshold: number; // 0..1, global floor
  model?: ModelSpan[];
}

export interface MaskOptions {
  mode: MaskMode;
  uiLang: UiLang;
  profile: Profile;
  fake: boolean; // realistic fake data instead of tokens
}

export interface Part {
  text: string;
  masked?: string;
  det?: Detection;
}

export interface MaskResult {
  parts: Part[];
  masked: string;
  /** [replacement, original] in text order, used by the restore vault */
  restoreList: [string, string][];
  counts: Partial<Record<PiiType, number>>;
  total: number;
  chars: number;
  maskedChars: number;
}

export const ALL_TYPES: PiiType[] = [
  'NAME', 'ORG', 'LOCATION', 'EMAIL', 'PHONE', 'ADDRESS', 'POSTAL', 'MYNUM', 'SSN', 'NINO',
  'CARD', 'IBAN', 'IP', 'MAC', 'SECRET', 'DATE', 'CUSTOM',
];

export const ALL_REGIONS: Region[] = ['JP', 'US', 'EU', 'UK'];
