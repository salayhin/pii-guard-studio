import type { PiiType } from './types';

export interface TypeInfo {
  en: string;
  ja: string;
  token: { en: string; ja: string };
  bg: string;
  fg: string;
  /** Used for the risk score: 3 = high, 2 = medium, 1 = low. */
  risk: 1 | 2 | 3;
  method: { en: string; ja: string };
}

export const TYPE_INFO: Record<PiiType, TypeInfo> = {
  NAME:    { en: 'Person name', ja: '氏名', token: { en: 'NAME', ja: '氏名' }, bg: '#FCE7F3', fg: '#9D174D', risk: 2, method: { en: 'Title, label & honorific rules · Model · same-person linking', ja: '敬称・ラベル規則・モデル・同一人物リンク' } },
  ORG:     { en: 'Organization', ja: '組織名', token: { en: 'ORG', ja: '組織' }, bg: '#E0E7FF', fg: '#3730A3', risk: 1, method: { en: 'Model', ja: 'モデル' } },
  LOCATION: { en: 'Location', ja: '地名', token: { en: 'LOCATION', ja: '地名' }, bg: '#D1FAE5', fg: '#065F46', risk: 1, method: { en: 'Model', ja: 'モデル' } },
  EMAIL:   { en: 'Email', ja: 'メール', token: { en: 'EMAIL', ja: 'メール' }, bg: '#DBEAFE', fg: '#1E40AF', risk: 1, method: { en: 'Pattern', ja: 'パターン' } },
  PHONE:   { en: 'Phone', ja: '電話番号', token: { en: 'PHONE', ja: '電話番号' }, bg: '#FEF3C7', fg: '#92400E', risk: 1, method: { en: 'Pattern · JP, US, UK, EU formats', ja: 'パターン（日本・米国・英国・EU）' } },
  ADDRESS: { en: 'Street address', ja: '住所', token: { en: 'ADDRESS', ja: '住所' }, bg: '#DCFCE7', fg: '#166534', risk: 2, method: { en: 'Prefecture & street rules', ja: '都道府県・番地の規則' } },
  POSTAL:  { en: 'Postal code', ja: '郵便番号', token: { en: 'POSTAL', ja: '郵便番号' }, bg: '#ECFCCB', fg: '#3F6212', risk: 1, method: { en: '〒, US ZIP, UK postcode', ja: '〒・米国ZIP・英国郵便番号' } },
  MYNUM:   { en: 'My Number (JP)', ja: 'マイナンバー', token: { en: 'MY_NUMBER', ja: 'マイナンバー' }, bg: '#FFE4E6', fg: '#9F1239', risk: 3, method: { en: 'Pattern + check digit', ja: 'パターン＋チェックデジット' } },
  SSN:     { en: 'SSN (US)', ja: '社会保障番号（米国）', token: { en: 'SSN', ja: 'SSN' }, bg: '#FEE2E2', fg: '#991B1B', risk: 3, method: { en: 'Pattern + validity rules', ja: 'パターン＋妥当性チェック' } },
  NINO:    { en: 'NI number (UK)', ja: '国民保険番号（英国）', token: { en: 'NI_NUMBER', ja: '国民保険番号' }, bg: '#FFE4E6', fg: '#9F1239', risk: 3, method: { en: 'Pattern', ja: 'パターン' } },
  CARD:    { en: 'Card number', ja: 'カード番号', token: { en: 'CARD', ja: 'カード番号' }, bg: '#EDE9FE', fg: '#5B21B6', risk: 3, method: { en: 'Pattern + Luhn check', ja: 'パターン＋Luhnチェック' } },
  IBAN:    { en: 'IBAN', ja: 'IBAN', token: { en: 'IBAN', ja: 'IBAN' }, bg: '#E0F2FE', fg: '#075985', risk: 3, method: { en: 'Pattern + checksum', ja: 'パターン＋チェックサム' } },
  IP:      { en: 'IP address', ja: 'IPアドレス', token: { en: 'IP', ja: 'IP' }, bg: '#CCFBF1', fg: '#115E59', risk: 1, method: { en: 'Pattern + range check', ja: 'パターン＋範囲チェック' } },
  MAC:     { en: 'MAC address', ja: 'MACアドレス', token: { en: 'MAC', ja: 'MAC' }, bg: '#CCFBF1', fg: '#115E59', risk: 1, method: { en: 'Pattern', ja: 'パターン' } },
  SECRET:  { en: 'API key / token', ja: 'APIキー・トークン', token: { en: 'SECRET', ja: '秘密情報' }, bg: '#F1F5F9', fg: '#334155', risk: 3, method: { en: 'Known key formats + entropy check', ja: '既知の形式＋エントロピー' } },
  DATE:    { en: 'Date / birth date', ja: '日付・生年月日', token: { en: 'DATE', ja: '日付' }, bg: '#E2E8F0', fg: '#334155', risk: 1, method: { en: 'Pattern · higher score near "born", 生年月日', ja: 'パターン（生年月日の近くは高スコア）' } },
  CUSTOM:  { en: 'Custom', ja: 'カスタム', token: { en: 'CUSTOM', ja: 'カスタム' }, bg: '#FFEDD5', fg: '#9A3412', risk: 2, method: { en: 'Your patterns, always-mask list, manual selection', ja: '独自パターン・常にマスク・手動選択' } },
};
