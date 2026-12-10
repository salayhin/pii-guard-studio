import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelSpan } from '../engine';
import { findWithModel, readClipboard, writeClipboard } from '../lib/platform';
import {
  __test, audit, copyMasked, deleteAllData, getState, maskClipboard, maskCurrent, modelStale, openScan, setMaskStyle, previewCurrent, restoreFromVault, setActiveProfile, setText, runAutoDelete, tryUnlock,
  updateSettings, verifyAudit, type AuditEntry, type ScanRecord, type VaultEntry,
} from './store';

// The Model runs in Rust; here it is a stub that finds "Tanaka".
vi.mock('../lib/platform', async (orig) => ({
  ...(await orig<typeof import('../lib/platform')>()),
  findWithModel: vi.fn(async (text: string): Promise<ModelSpan[]> => {
    const start = text.indexOf('Tanaka');
    return start < 0 ? [] : [{ start, end: start + 6, type: 'NAME', score: 0.9 }];
  }),
  writeClipboard: vi.fn(async () => {}),
  readClipboard: vi.fn(async () => ''),
  wipeStore: vi.fn(async () => {}),
}));

const scan = (id: string, at: number, original?: string): ScanRecord => ({
  id, at, lang: 'en', profileId: 'gdpr', profileName: 'GDPR', mode: 'label', fake: false, chars: 0, maskedChars: 0,
  total: 0, counts: {}, ms: 0, masked: '', original, risk: 0, source: 'workspace',
});
const entry = (scanId: string, masked: string, restoreList: [string, string][]): VaultEntry => ({ scanId, masked, restoreList });

beforeEach(() => __test.set({ ...__test.initialPersisted(), current: __test.emptyCurrent(), modelFailureAudited: false }, false));

describe('audit chain', () => {
  it('reports the first edited entry', () => {
    audit('settings', 'a'); audit('settings', 'b'); audit('settings', 'c');
    expect(verifyAudit()).toBe(-1);
    const log = getState().audit.map((e, i) => (i === 1 ? { ...e, detail: 'edited' } : e));
    expect(verifyAudit(log)).toBe(1);
  });

  it('reports a removed middle entry at that position', () => {
    audit('settings', 'a'); audit('settings', 'b'); audit('settings', 'c');
    const [a, , c] = getState().audit;
    expect(verifyAudit([a, c])).toBe(1);
  });

  it('breaks on an edit to any field shown on the Audit screen', () => {
    audit('settings', 'a'); audit('copied', 'b', { entities: 2, outputHash: 'a'.repeat(64) }); audit('settings', 'c');
    const edits: Partial<AuditEntry>[] = [
      { at: 1 }, { user: 'someone else' }, { action: 'exported' }, { detail: 'edited' },
      { profile: 'Other' }, { entities: 3 }, { outputHash: 'b'.repeat(64) },
    ];
    for (const edit of edits) {
      const log = getState().audit.map((e, i) => (i === 1 ? { ...e, ...edit } : e));
      expect(verifyAudit(log), JSON.stringify(edit)).toBe(1);
    }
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

  it('leaves earlier Audit log entries unchanged, adds its own, and the chain verifies', () => {
    audit('settings', 'a'); audit('settings', 'b');
    const before = getState().audit;
    __test.set({ scans: [scan('new', Date.now()), scan('old', Date.now() - 40 * 864e5)] }, false);
    runAutoDelete();
    const after = getState().audit;
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).map((e) => e.action)).toEqual(['auto_deleted']);
    expect(verifyAudit()).toBe(-1);
  });
});

describe('Delete all data (ADR 0003)', () => {
  it('starts a fresh chain with one data_deleted entry from the genesis hash', async () => {
    audit('settings', 'a'); audit('settings', 'b');
    await deleteAllData();
    const log = getState().audit;
    expect(log.map((e) => e.action)).toEqual(['data_deleted']);
    expect(log[0].prevHash).toBe('0'.repeat(64));
    expect(verifyAudit()).toBe(-1);
  });
});

describe('Audit log privacy', () => {
  it('never holds scanned text after masking and copying', async () => {
    await maskCurrent('Write to bob.secret@example.com today');
    await copyMasked();
    const log = getState().audit;
    expect(log.map((e) => e.action)).toEqual(expect.arrayContaining(['masked', 'copied']));
    expect(JSON.stringify(log)).not.toContain('bob.secret@example.com');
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

describe('Mask text with the Model (ADR 0005)', () => {
  const text = 'Please ask Tanaka to send the file.';
  beforeEach(() => {
    vi.mocked(findWithModel).mockClear();
    updateSettings({ uiLang: 'en' });
  });

  it('masks a bare name the Model found when the Profile uses the Model', async () => {
    await maskCurrent(text);
    expect(findWithModel).toHaveBeenCalledWith(text);
    expect(getState().current.result?.masked).toBe('Please ask [NAME_1] to send the file.');
    expect(getState().current.detections.map((d) => d.source)).toEqual(['Model']);
    expect(getState().scans[0].masked).toBe('Please ask [NAME_1] to send the file.');
  });

  it('never asks the Model when the Profile does not use it', async () => {
    setActiveProfile('pci');
    await maskCurrent(text);
    expect(findWithModel).not.toHaveBeenCalled();
    expect(getState().current.result?.masked).toBe(text);
  });

  it('copying while the Model runs waits for it, so the bare name never reaches the clipboard', async () => {
    let release = () => {};
    vi.mocked(findWithModel).mockImplementationOnce(() => new Promise((r) => { release = () => r([{ start: 11, end: 17, type: 'NAME', score: 0.9 }]); }));
    setText(text);
    previewCurrent(); // Rules only: Tanaka is not found yet
    const run = maskCurrent();
    const copy = copyMasked();
    await new Promise((r) => setTimeout(r, 0)); // the Model is still running
    release();
    await Promise.all([run, copy]);
    expect(writeClipboard).toHaveBeenLastCalledWith('Please ask [NAME_1] to send the file.');
  });

  describe('when the Model cannot run (ner-model/04)', () => {
    const failOnce = () => vi.mocked(findWithModel).mockRejectedValueOnce('could not load the Model: no such file');
    const withEmail = 'Please ask Tanaka to email john@gmail.com.';

    it('Mask text still masks with Rules, keeps the text, and the result carries the warning', async () => {
      failOnce();
      setText(withEmail);
      await maskCurrent();
      const c = getState().current;
      expect(c.text).toBe(withEmail);
      expect(c.result?.masked).toBe('Please ask Tanaka to email [EMAIL_1].');
      expect(c.modelFailed).toContain('no such file');
      expect(getState().scans).toHaveLength(1);
    });

    it('writes the warning to the Audit log once per session, not on every Scan', async () => {
      failOnce(); failOnce();
      await maskCurrent(text);
      await maskCurrent(text);
      const warnings = getState().audit.filter((e) => e.action === 'model_failed');
      expect(warnings).toHaveLength(1);
      expect(warnings[0].detail).toContain('no such file');
      expect(getState().audit.filter((e) => e.action === 'masked')).toHaveLength(2);
    });

    const lastToast = () => getState().toasts[getState().toasts.length - 1];

    it('Copy shows the warning in its toast', async () => {
      failOnce();
      await maskCurrent(withEmail);
      await copyMasked();
      expect(writeClipboard).toHaveBeenLastCalledWith('Please ask Tanaka to email [EMAIL_1].');
      expect(lastToast()?.kind).toBe('err');
      expect(lastToast()?.text).toContain('Only Rules were used');
    });

    it('the clipboard hotkey runs the Model, and shows the warning in its toast when it fails', async () => {
      vi.mocked(readClipboard).mockResolvedValueOnce(text);
      await maskClipboard();
      expect(writeClipboard).toHaveBeenLastCalledWith('Please ask [NAME_1] to send the file.');
      expect(lastToast()?.kind).toBe('ok');

      failOnce();
      vi.mocked(readClipboard).mockResolvedValueOnce(withEmail);
      await maskClipboard();
      expect(writeClipboard).toHaveBeenLastCalledWith('Please ask Tanaka to email [EMAIL_1].');
      expect(lastToast()?.kind).toBe('err');
      expect(lastToast()?.text).toContain('Only Rules were used');
    });
  });

  describe('Copy and stale results (ner-model/05)', () => {
    it('Copy masked without Mask text runs the Model, so the bare name is masked on the clipboard', async () => {
      setText(text);
      previewCurrent();
      await copyMasked();
      expect(findWithModel).toHaveBeenCalledWith(text);
      expect(writeClipboard).toHaveBeenLastCalledWith('Please ask [NAME_1] to send the file.');
    });

    it('editing after a Model run marks the result stale; Mask text clears it', async () => {
      await maskCurrent(text);
      expect(modelStale()).toBe(false);
      setText(text + ' Thanks.');
      previewCurrent();
      expect(modelStale()).toBe(true);
      await maskCurrent();
      expect(modelStale()).toBe(false);
    });

    it('a History scan opened without a Model run is stale, and Copy runs the Model on it', async () => {
      updateSettings({ storeOriginal: true });
      await maskCurrent(text);
      openScan(getState().scans[0].id);
      expect(modelStale()).toBe(true);
      await copyMasked();
      expect(writeClipboard).toHaveBeenLastCalledWith('Please ask [NAME_1] to send the file.');
      expect(modelStale()).toBe(false);
    });

    it('Profiles with the Model off are never stale and never ask the Model', async () => {
      setActiveProfile('pci');
      setText(text);
      previewCurrent();
      expect(modelStale()).toBe(false);
      await copyMasked();
      expect(findWithModel).not.toHaveBeenCalled();
    });

    it('a failed Model run shows its warning, not the stale pill', async () => {
      vi.mocked(findWithModel).mockRejectedValueOnce('boom');
      await maskCurrent(text);
      expect(modelStale()).toBe(false);
    });
  });

  it('shows a busy state while the Model runs', async () => {
    const run = maskCurrent(text);
    expect(getState().modelBusy).toBe(true);
    await run;
    expect(getState().modelBusy).toBe(false);
  });
});

describe('Mask style menu includes Fake data', () => {
  const text = 'Email john@gmail.com';
  it('every choice re-masks the result, and picking a style after Fake data turns fake off', async () => {
    updateSettings({ uiLang: 'en' });
    await maskCurrent(text);
    setMaskStyle('fake');
    expect(getState().current.result?.masked).toMatch(/^Email [a-z]+\.[a-z]+@example\.test$/);
    setMaskStyle('label');
    expect(getState().settings.fake).toBe(false);
    expect(getState().current.result?.masked).toBe('Email [EMAIL_1]');
    setMaskStyle('full');
    expect(getState().current.result?.masked).not.toContain('john');
    expect(getState().current.result?.masked).not.toContain('[EMAIL_1]');
  });
});

describe('switching Profile', () => {
  it('re-masks text that was already masked', async () => {
    await maskCurrent('Mail bob@example.com card 4111 1111 1111 1111');
    setActiveProfile('internal'); // keeps emails, hides cards
    expect(getState().current.result?.masked).toMatch(/^Mail bob@example\.com card \S/);
    expect(getState().current.result?.masked).not.toContain('4111');
  });
});

describe('opening a scan saved without its original', () => {
  it('keeps showing the masked text when the live preview runs', () => {
    __test.set({ scans: [{ ...scan('s1', Date.now()), masked: 'Hi [NAME_1]' }] }, false);
    openScan('s1');
    previewCurrent();
    expect(getState().current.maskedOnly).toBe('Hi [NAME_1]');
  });
});
