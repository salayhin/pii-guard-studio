import { beforeEach, describe, expect, it } from 'vitest';
import {
  __test, audit, copyMasked, getState, previewCurrent, restoreFromVault, setText, runAutoDelete, tryUnlock, updateSettings, verifyAudit,
  type ScanRecord, type VaultEntry,
} from './store';

const scan = (id: string, at: number, original?: string): ScanRecord => ({
  id, at, lang: 'en', profileId: 'gdpr', profileName: 'GDPR', mode: 'label', fake: false, chars: 0, maskedChars: 0,
  total: 0, counts: {}, ms: 0, masked: '', original, risk: 0, source: 'workspace',
});
const entry = (scanId: string, masked: string, restoreList: [string, string][]): VaultEntry => ({ scanId, masked, restoreList });

beforeEach(() => __test.set({ ...__test.initialPersisted(), current: __test.emptyCurrent() }, false));

describe('audit chain', () => {
  it('reports the first edited entry', () => {
    audit('settings', 'a'); audit('settings', 'b'); audit('settings', 'c');
    expect(verifyAudit()).toBe(-1);
    const log = getState().audit.map((e, i) => (i === 1 ? { ...e, detail: 'edited' } : e));
    expect(verifyAudit(log)).toBe(1);
  });
});

describe('auto-delete', () => {
  it('removes old scans and their vault entries', () => {
    const old = Date.now() - 40 * 864e5;
    __test.set({ scans: [scan('new', Date.now()), scan('old', old)], vault: [entry('old', '', []), entry('new', '', [])] }, false);
    runAutoDelete();
    expect(getState().scans.map((s) => s.id)).toEqual(['new']);
    expect(getState().vault.map((v) => v.scanId)).toEqual(['new']);
  });
});

describe('restore from vault', () => {
  const older = entry('a', '[NAME_1] called', [['[NAME_1]', 'Alice']]);
  const newer = entry('b', '[NAME_1] wrote', [['[NAME_1]', 'Bob']]);
  it('prefers the scan whose output was pasted', () => {
    expect(restoreFromVault('[NAME_1] called', [older, newer])?.text).toBe('Alice called');
  });
  it('uses the newest scan when token counts tie', () => {
    expect(restoreFromVault('Reply to [NAME_1]', [older, newer])?.text).toBe('Reply to Bob');
  });
  it('returns null when no token matches', () => {
    expect(restoreFromVault('no tokens', [older, newer])).toBeNull();
  });
});

describe('privacy settings', () => {
  it('turning settings off removes what they stored', () => {
    __test.set({ scans: [scan('s', Date.now(), 'secret original')], vault: [entry('s', '', [['[NAME_1]', 'Alice']])] }, false);
    updateSettings({ storeOriginal: false, vault: { enabled: false } });
    expect(getState().scans[0].original).toBeUndefined();
    expect(getState().vault).toEqual([]);
  });
});

describe('app lock', () => {
  it('never unlocks when no password hash is stored', async () => {
    expect(await tryUnlock('anything')).toBe(false);
  });
});

describe('live preview', () => {
  it('highlights typed text without writing history, and copying records it', async () => {
    setText('Email john@gmail.com');
    previewCurrent();
    expect(getState().current.result?.masked).not.toContain('john@gmail.com');
    expect(getState().scans).toHaveLength(0);
    await copyMasked().catch(() => {}); // no clipboard in the test env; the scan is recorded before the write
    expect(getState().scans).toHaveLength(1);
  });
});
