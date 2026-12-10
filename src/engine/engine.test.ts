import { describe, expect, it } from 'vitest';
import {
  applyMask, defaultProfiles, detect, detectLanguage, ibanValid, isProfile, luhnValid, myNumberValid,
  restore, SAMPLE_EN, SAMPLE_JA, SAMPLE_MIX, upgradeProfile, type Detection, type ModelSpan, type Profile,
} from './index';

const gdpr = defaultProfiles()[0];
const regions = ['JP', 'US', 'EU', 'UK'] as const;
const scan = (text: string, profile: Profile = gdpr) => detect(text, { profile, regions: [...regions], threshold: 0.7 });
const kept = (ds: Detection[]) => ds.filter((d) => d.kept);
const types = (ds: Detection[]) => kept(ds).map((d) => `${d.type}:${d.text}`);
const maskEn = (text: string) => applyMask(text, scan(text), { mode: 'label', uiLang: 'en', profile: gdpr, fake: false });

describe('validators', () => {
  it('luhn', () => {
    expect(luhnValid('4111 1111 1111 1111')).toBe(true);
    expect(luhnValid('4111 1111 1111 1112')).toBe(false);
  });
  it('my number check digit', () => {
    expect(myNumberValid('1234 5678 9018')).toBe(true);
    expect(myNumberValid('1234 5678 9012')).toBe(false);
  });
  it('iban', () => {
    expect(ibanValid('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(ibanValid('DE89 3704 0044 0532 0130 01')).toBe(false);
  });
});

describe('language detection', () => {
  it('detects en / ja / mix', () => {
    expect(detectLanguage(SAMPLE_EN)).toBe('en');
    expect(detectLanguage(SAMPLE_JA)).toBe('ja');
    expect(detectLanguage(SAMPLE_MIX)).toBe('mix');
  });
});

describe('English sample', () => {
  const ds = scan(SAMPLE_EN);
  const t = types(ds);
  it('finds every item', () => {
    expect(t).toContain('NAME:Mr. John Doe');
    expect(t).toContain('EMAIL:john.doe@example.com');
    expect(t).toContain('PHONE:+1 415-555-0123');
    expect(t).toContain('DATE:03/14/2026');
    expect(t).toContain('CARD:4111 1111 1111 1111');
    expect(t).toContain('SSN:123-45-6789');
    expect(t).toContain('DATE:1985-04-12');
    expect(t).toContain('IP:192.168.10.24');
    expect(t).toContain('NAME:Ms. Jane Smith');
    expect(t).toContain('CUSTOM:Project Falcon');
  });
  it('links "John" to the same person and keeps Support Team', () => {
    const john = kept(ds).find((d) => d.text === 'John');
    const full = kept(ds).find((d) => d.text === 'Mr. John Doe');
    expect(john?.group).toBe(full?.group);
    expect(t.some((x) => x.includes('Support Team'))).toBe(false);
  });
  it('date of birth scores higher than a plain date', () => {
    const dob = ds.find((d) => d.text === '1985-04-12')!;
    const plain = ds.find((d) => d.text === '03/14/2026')!;
    expect(dob.confidence).toBeGreaterThan(plain.confidence);
  });
  it('masks with consistent tokens', () => {
    const r = maskEn(SAMPLE_EN);
    expect(r.masked).toContain('[NAME_1] ([EMAIL_1])');
    expect(r.masked).toContain('[NAME_1] will confirm');
    expect(r.masked).toContain('[NAME_2]');
    expect(r.masked).not.toContain('John');
  });
  it('cards become label tokens, so no digits reach an AI', () => {
    const r = maskEn(SAMPLE_EN);
    expect(r.masked).toContain('[CARD_1]');
    expect(r.masked).not.toContain('1111');
  });
});

describe('Japanese sample', () => {
  const ds = scan(SAMPLE_JA);
  const t = types(ds);
  it('finds every item', () => {
    expect(t).toContain('NAME:田中 太郎');
    expect(t).toContain('NAME:山田 花子');
    expect(t).toContain('EMAIL:hanako.yamada@example.com');
    expect(t).toContain('PHONE:０９０-１２３４-５６７８');
    expect(t).toContain('POSTAL:〒150-0001');
    expect(t).toContain('ADDRESS:東京都渋谷区神宮前1-2-3');
    expect(t).toContain('MYNUM:1234 5678 9018');
    expect(t).toContain('DATE:1990年4月1日');
    expect(t).toContain('NAME:佐藤 次郎');
  });
  it('links 山田 to 山田 花子', () => {
    const later = kept(ds).find((d) => d.text === '山田');
    expect(later?.group).toBe(kept(ds).find((d) => d.text === '山田 花子')?.group);
  });
  it('uses Japanese tokens', () => {
    const r = applyMask(SAMPLE_JA, ds, { mode: 'label', uiLang: 'ja', profile: gdpr, fake: false });
    expect(r.masked).toContain('［氏名_1］様');
    expect(r.masked).toContain('［マイナンバー_1］');
    expect(r.masked).toContain('担当：［氏名_3］');
    expect(r.masked).toContain('［氏名_2］様には明日');
  });
});

describe('mixed sample', () => {
  const t = types(scan(SAMPLE_MIX));
  it('finds JP and UK items', () => {
    expect(t).toContain('NAME:鈴木 太郎');
    expect(t).toContain('PHONE:03-1234-5678');
    expect(t).toContain('ADDRESS:大阪府大阪市北区梅田3-1-1');
    expect(t).toContain('NAME:Mr. David Lee');
    expect(t).toContain('PHONE:+44 7700 900123');
    expect(t).toContain('POSTAL:SW1A 1AA');
    expect(t).toContain('NAME:鈴木');
  });
});

describe('profiles and regions', () => {
  it('internal profile keeps names and emails', () => {
    const internal = defaultProfiles()[3];
    const t = types(scan(SAMPLE_EN, internal));
    expect(t.some((x) => x.startsWith('NAME'))).toBe(false);
    expect(t.some((x) => x.startsWith('EMAIL'))).toBe(false);
    expect(t).toContain('SSN:123-45-6789');
  });
  it('turning off JP skips My Number', () => {
    const ds = detect(SAMPLE_JA, { profile: gdpr, regions: ['US', 'EU', 'UK'], threshold: 0.7 });
    expect(types(ds).some((x) => x.startsWith('MYNUM'))).toBe(false);
  });
  it('custom patterns and secrets', () => {
    const t = types(scan('Escalated by EMP-204518 on CS-88412. api_key = "sk_live_51HxQe8LkP0aZtY3n"'));
    expect(t).toContain('CUSTOM:EMP-204518');
    expect(t).toContain('CUSTOM:CS-88412');
    expect(t.some((x) => x.startsWith('SECRET'))).toBe(true);
  });
  it('IBAN and NI number', () => {
    const t = types(scan('IBAN DE89 3704 0044 0532 0130 00, NI number AB 12 34 56 C'));
    expect(t).toContain('IBAN:DE89 3704 0044 0532 0130 00');
    expect(t).toContain('NINO:AB 12 34 56 C');
  });
});

describe('profile import validation', () => {
  it('accepts a built-in profile and rejects broken files', () => {
    expect(isProfile(JSON.parse(JSON.stringify(gdpr)))).toBe(true);
    expect(isProfile({ ...gdpr, allow: [1] })).toBe(false);
    expect(isProfile({ ...gdpr, types: { ...gdpr.types, NAME: null } })).toBe(false);
    expect(isProfile({ ...gdpr, customPatterns: [{ id: 'x', name: 'x', token: 'X', regex: '(' }] })).toBe(false);
    expect(isProfile(null)).toBe(false);
  });
});

describe('restore', () => {
  it('round-trips the token map', () => {
    const r = maskEn(SAMPLE_EN);
    expect(restore(r.masked, r.restoreList)).toBe(SAMPLE_EN);
    expect(r.total).toBeGreaterThan(10);
  });
  it('restores an AI reply with tokens reordered, repeated and re-bracketed', () => {
    const text = 'Mr. John Doe (john.doe@example.com) asked about a refund. John is upset.';
    const r = maskEn(text);
    expect(r.masked).toBe('[NAME_1] ([EMAIL_1]) asked about a refund. [NAME_1] is upset.');
    const reply = 'To [EMAIL_1]: Dear [NAME_1], sorry. [NAME_1], your refund is on its way. Thanks, [NAME_1].';
    expect(restore(reply, r.restoreList)).toBe(
      'To john.doe@example.com: Dear Mr. John Doe, sorry. John, your refund is on its way. Thanks, Mr. John Doe.');
    const ja = applyMask(SAMPLE_JA, scan(SAMPLE_JA), { mode: 'label', uiLang: 'ja', profile: gdpr, fake: false });
    expect(restore('[氏名_1]様へ', ja.restoreList)).toBe('田中 太郎様へ');
  });
  it('leaves text with no replacements unchanged', () => {
    expect(restore('nothing here [x]', [])).toBe('nothing here [x]');
  });
  it('fake data is deterministic', () => {
    const a = applyMask(SAMPLE_EN, scan(SAMPLE_EN), { mode: 'label', uiLang: 'en', profile: gdpr, fake: true });
    const b = applyMask(SAMPLE_EN, scan(SAMPLE_EN), { mode: 'label', uiLang: 'en', profile: gdpr, fake: true });
    expect(a.masked).toBe(b.masked);
    expect(a.masked).not.toContain('john.doe');
  });
});

describe('everyday input', () => {
  it('finds unhyphenated Japanese mobiles and names in plain phrases', () => {
    const found = types(scan('My name is John Smith. Contact Sarah Connor. Phone 09012345678, 090 1234 5678, +81 90 1234 5678.'));
    expect(found).toEqual([
      'NAME:John Smith', 'NAME:Sarah Connor', 'PHONE:09012345678', 'PHONE:090 1234 5678', 'PHONE:+81 90 1234 5678',
    ]);
  });
  it('needs two capitalised words after a greeting', () => {
    expect(types(scan('Hi team, Hello World is a demo.'))).toEqual([]);
  });
});

describe('Model spans (ADR 0005)', () => {
  const withModel = (text: string, model: ModelSpan[], profile: Profile = gdpr) => detect(text, { profile, regions: [...regions], threshold: 0.7, model });
  const span = (text: string, part: string, type: ModelSpan['type'], score: number, from = 0): ModelSpan => {
    const start = text.indexOf(part, from);
    return { start, end: start + part.length, type, score };
  };

  it('masks a bare name the Model found, with source "Model" and the converted score', () => {
    const text = 'Please ask Tanaka to send the file.';
    const ds = withModel(text, [span(text, 'Tanaka', 'NAME', 0.5)]);
    expect(ds.map((d) => [d.text, d.type, d.source, d.confidence, d.kept])).toEqual([['Tanaka', 'NAME', 'Model', 0.7, true]]);
    expect(applyMask(text, ds, { mode: 'label', uiLang: 'en', profile: gdpr, fake: false }).masked).toBe('Please ask [NAME_1] to send the file.');
  });

  it('converts raw scores before the Threshold: 0.5 → 0.7, 0.6 → 0.76, 1.0 → 1.0, 0.4 → 0.56', () => {
    const text = 'Ana met Bo and Cy and Di.';
    const ds = withModel(text, [span(text, 'Ana', 'NAME', 0.5), span(text, 'Bo', 'NAME', 0.6), span(text, 'Cy', 'NAME', 1), span(text, 'Di', 'NAME', 0.4)]);
    expect(ds.map((d) => d.confidence)).toEqual([0.7, 0.76, 1, 0.56]);
  });

  it('keeps a raw 0.55 Organization as is and masks a raw 0.6 one at the default floors', () => {
    for (const p of defaultProfiles()) {
      expect([p.types.NAME.minConfidence, p.types.ORG.minConfidence, p.types.LOCATION.minConfidence], p.name).toEqual([0.7, 0.76, 0.76]);
    }
    const text = 'Sent by Acme Corp to Globex.';
    const ds = withModel(text, [span(text, 'Acme Corp', 'ORG', 0.55), span(text, 'Globex', 'ORG', 0.6)]);
    expect(ds.map((d) => [d.text, d.kept])).toEqual([['Acme Corp', false], ['Globex', true]]);
  });

  it('drops a Model span that overlaps a Rule match: the Rule wins', () => {
    const text = 'Write to kenji.tanaka@example.com today.';
    const ds = withModel(text, [span(text, 'kenji.tanaka@example.com', 'NAME', 0.9)]);
    expect(ds.map((d) => [d.type, d.source])).toEqual([['EMAIL', expect.not.stringMatching(/^Model$/)]]);
  });

  it('ignores a Model span for a type the Profile turns off', () => {
    const pci = defaultProfiles().find((p) => p.id === 'pci')!;
    const text = 'Order from Acme Corp.';
    expect(withModel(text, [span(text, 'Acme Corp', 'ORG', 0.95)], pci)).toEqual([]);
  });

  it('gives a later bare "Tanaka" the Label token of "Kenji Tanaka" found by the Model', () => {
    const text = 'Kenji Tanaka called. Tanaka wants a refund.';
    const ds = withModel(text, [span(text, 'Kenji Tanaka', 'NAME', 0.9)]);
    expect(applyMask(text, ds, { mode: 'label', uiLang: 'en', profile: gdpr, fake: false }).masked).toBe('[NAME_1] called. [NAME_1] wants a refund.');
    // Also when the Model finds the bare mention itself.
    const both = withModel(text, [span(text, 'Kenji Tanaka', 'NAME', 0.9), span(text, 'Tanaka', 'NAME', 0.6, 13)]);
    expect(applyMask(text, both, { mode: 'label', uiLang: 'en', profile: gdpr, fake: false }).masked).toBe('[NAME_1] called. [NAME_1] wants a refund.');
  });
});

describe('Use Model switch per Profile (ner-model/06)', () => {
  const withModel = (text: string, model: ModelSpan[], profile: Profile = gdpr) => detect(text, { profile, regions: [...regions], threshold: 0.7, model });
  const at = (text: string, part: string, type: ModelSpan['type']): ModelSpan => ({ start: text.indexOf(part), end: text.indexOf(part) + part.length, type, score: 0.9 });

  it('GDPR and HIPAA use the Model; PCI DSS and Internal sharing do not', () => {
    expect(defaultProfiles().map((p) => [p.id, !!p.model])).toEqual([['gdpr', true], ['hipaa', true], ['pci', false], ['internal', false]]);
  });

  it('a Profile saved before Organization and Location existed still loads and scans, with them off', () => {
    const { ORG, LOCATION, ...oldTypes } = gdpr.types;
    const old = upgradeProfile(JSON.parse(JSON.stringify({ ...gdpr, types: oldTypes, model: undefined })));
    expect([old.types.ORG.enabled, old.types.LOCATION.enabled, !!old.model]).toEqual([false, false, false]);
    expect(isProfile(old)).toBe(true);
    const text = 'Sent by Acme Corp to Osaka.';
    expect(withModel(text, [at(text, 'Acme Corp', 'ORG')], old)).toEqual([]);
    expect(types(scan('Email john@gmail.com', old))).toEqual(['EMAIL:john@gmail.com']);
  });

  it('an imported Profile may leave the switch out, but not set it to something other than true or false', () => {
    const { model, ...noSwitch } = gdpr;
    expect(isProfile(JSON.parse(JSON.stringify(noSwitch)))).toBe(true);
    expect(upgradeProfile(noSwitch).model).toBe(false);
    expect(isProfile({ ...gdpr, model: 'yes' })).toBe(false);
  });

  it('Organization and Location replacement styles change the output', () => {
    const text = 'Sent by Acme Corp to Osaka.';
    const ds = withModel(text, [at(text, 'Acme Corp', 'ORG'), at(text, 'Osaka', 'LOCATION')]);
    const profile = { ...gdpr, types: { ...gdpr.types, LOCATION: { ...gdpr.types.LOCATION, replacement: 'full' as const } } };
    expect(applyMask(text, ds, { mode: 'label', uiLang: 'en', profile, fake: false }).masked).toBe('Sent by [ORG_1] to •••••.');
  });

  it('Fake replacement makes up an organization and a place in the text\'s language', () => {
    const text = '株式会社山田商事の佐藤が大阪に行きます。';
    const ds = withModel(text, [at(text, '株式会社山田商事', 'ORG'), at(text, '大阪', 'LOCATION')]);
    const out = applyMask(text, ds, { mode: 'label', uiLang: 'ja', profile: gdpr, fake: true });
    const made = out.parts.filter((x) => x.det).map((x) => x.masked!);
    expect(made).toHaveLength(2);
    for (const m of made) expect(m).toMatch(/^[\u3040-\u30ff\u3400-\u9fff]+$/);
    expect(made).not.toContain('株式会社山田商事');
    expect(made).not.toContain('大阪');
  });
});

describe('priority and floor (ADR 0001, rule-detection/01)', () => {
  const ids = (ds: Detection[]) => ds.map((d) => `${d.text}|${d.source}`);
  const mask = (text: string, profile: Profile, threshold = 0.7, model?: ModelSpan[]) => {
    const ds = detect(text, { profile, regions: [...regions], threshold, model });
    return { ds, masked: applyMask(text, ds, { mode: 'label', uiLang: 'en', profile, fake: false }).masked };
  };

  it('an always-mask word beats an overlapping custom pattern, and a custom pattern beats the Email Rule', () => {
    const deny = mask('See Project EMP-204518 now', { ...gdpr, deny: ['Project EMP'] });
    expect(ids(deny.ds)).toEqual(['Project EMP|Always-mask list']);

    const custom = { ...gdpr, deny: [], customPatterns: [{ id: 't', name: 'Ticket', regex: 'ticket-\\d+', token: 'TICKET' }] };
    const mail = mask('Reply to ticket-42@example.com', custom);
    expect(ids(mail.ds)).toEqual(['ticket-42|Custom: Ticket']);
    expect(mail.ds.some((d) => d.type === 'EMAIL')).toBe(false);
  });

  it('holds a type to the Threshold when its Minimum confidence is lower', () => {
    const lax = { ...gdpr, types: { ...gdpr.types, NAME: { ...gdpr.types.NAME, minConfidence: 0.5 } } };
    const { ds, masked } = mask('Please ask Tanaka today', lax, 0.9, [{ start: 11, end: 17, type: 'NAME', score: 0.6 }]);
    expect(ds.map((d) => [d.text, d.confidence, d.kept])).toEqual([['Tanaka', 0.76, false]]); // 0.5 < 0.76 < 0.9
    expect(masked).toBe('Please ask Tanaka today');
  });

  it('a broken custom pattern regex does not stop the rest of the Scan', () => {
    const broken = { ...gdpr, deny: [], customPatterns: [{ id: 'x', name: 'Broken', regex: '(', token: 'X' }, ...gdpr.customPatterns] };
    const { masked } = mask('Mail john.doe@example.com about EMP-204518', broken);
    expect(masked).not.toContain('john.doe@example.com');
    expect(masked).not.toContain('EMP-204518');
  });

  it('the never-mask list removes a Detection fully inside an allowed phrase, not one that only overlaps it', () => {
    const allow = { ...gdpr, allow: ['support@yourcompany.com', 'mail bob'] };
    const { ds } = mask('Write to support@yourcompany.com or mail bob@example.com', allow);
    expect(ds.filter((d) => d.type === 'EMAIL').map((d) => d.text)).toEqual(['bob@example.com']);
  });
});
