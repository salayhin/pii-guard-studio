import type { PiiType } from './types';

const EN_NAMES = ['Elena Park', 'Sam Ortiz', 'Maya Chen', 'Jonas Weber', 'Ava Brooks', 'Leo Martin', 'Nora Quinn', 'Owen Hale'];
const JA_NAMES = ['高橋 美咲', '伊藤 翔', '中村 結衣', '小林 大輔', '加藤 さくら', '吉田 蓮', '山本 葵', '松本 陸'];
const EN_STREETS = ['221 Maple Street', '48 Harbor Road', '1700 Lakeview Avenue', '12 Elm Close'];
const JA_ADDR = ['東京都港区芝公園4-2-8', '大阪府大阪市中央区本町2-1-6', '神奈川県横浜市西区みなとみらい3-5-1', '福岡県福岡市博多区博多駅前1-1-1'];
const EN_ORGS = ['Northbridge Ltd', 'Bluefin Systems', 'Harbor & Co'];
const JA_ORGS = ['青葉商事', '富士見工業', '桜川システム'];
const EN_PLACES = ['Riverton', 'Lakeside', 'Westbury'];
const JA_PLACES = ['青葉市', '富士見町', '桜川'];
const CARDS = ['4242 4242 4242 4242', '5555 5555 5555 4444', '3782 822463 10005', '6011 1111 1111 1117'];

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const pick = <T,>(list: T[], key: string) => list[hash(key) % list.length];

/** Replace every digit with a deterministic one, keeping the format. */
function digits(value: string, key: string): string {
  let h = hash(key);
  return value.replace(/\d/g, () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    return String(h % 10);
  });
}

/** Realistic, deterministic fake value of the same type (same input → same output). */
export function fakeValue(type: PiiType, value: string, group: string): string {
  const ja = /[぀-ヿ一-龯]/.test(value);
  switch (type) {
    case 'NAME': {
      const title = /^(Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.?\s+/.exec(value)?.[0] ?? '';
      const full = ja ? pick(JA_NAMES, group) : pick(EN_NAMES, group);
      const bare = value.slice(title.length);
      // A single-word mention (e.g. "Priya") gets the matching first word of the fake name.
      if (!/[\s　]/.test(bare) && group.includes(' ')) {
        const realParts = group.slice(5).split(' ');
        const idx = realParts.indexOf(bare.toLowerCase());
        const fakeParts = full.split(/[\s　]/);
        return fakeParts[Math.max(0, Math.min(idx, fakeParts.length - 1))];
      }
      return title + full;
    }
    case 'EMAIL': {
      const name = pick(EN_NAMES, group).toLowerCase().replace(' ', '.');
      return `${name}@example.test`;
    }
    case 'ORG':
      return ja ? pick(JA_ORGS, group) : pick(EN_ORGS, group);
    case 'LOCATION':
      return ja ? pick(JA_PLACES, group) : pick(EN_PLACES, group);
    case 'ADDRESS':
      return ja ? pick(JA_ADDR, group) : pick(EN_STREETS, group);
    case 'CARD':
      return pick(CARDS, group);
    case 'IP':
      return `10.${hash(group) % 250}.${hash(group + 'b') % 250}.${(hash(group + 'c') % 250) + 1}`;
    case 'SECRET':
      return 'sk_test_' + 'x'.repeat(Math.max(8, Math.min(24, value.length - 8)));
    case 'IBAN':
      return 'GB33BUKB20201555555555';
    case 'CUSTOM':
      return value.replace(/[A-Za-z]/g, 'X').replace(/\d/g, '0').replace(/[一-龯ぁ-んァ-ヶ]/g, '〇');
    default:
      return digits(value, group);
  }
}
