import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelSpan } from '../engine';
import { pickFile, saveFile } from '../lib/platform';
import { __test, clearCurrent, deleteAllData, getState, maskCurrent, openFile, openScan, previewCurrent, saveMaskedFile, setText } from './store';

// The Model runs in Rust; here it is a stub that finds "Tanaka". Files come from a fake picker.
vi.mock('../lib/platform', async (orig) => ({
  ...(await orig<typeof import('../lib/platform')>()),
  findWithModel: vi.fn(async (text: string): Promise<ModelSpan[]> => {
    const start = text.indexOf('Tanaka');
    return start < 0 ? [] : [{ start, end: start + 6, type: 'NAME', score: 0.9 }];
  }),
  pickFile: vi.fn(async () => null),
  saveFile: vi.fn(async () => true),
  writeClipboard: vi.fn(async () => {}),
  wipeStore: vi.fn(async () => {}),
}));

const pick = (name: string, content: string | Uint8Array) =>
  vi.mocked(pickFile).mockResolvedValueOnce({ name, bytes: typeof content === 'string' ? new TextEncoder().encode(content) : content });

beforeEach(() => {
  const init = __test.initialPersisted();
  __test.set({ ...init, settings: { ...init.settings, uiLang: 'en' }, current: __test.emptyCurrent(), file: undefined, modelFailureAudited: false }, false);
  vi.mocked(saveFile).mockClear();
});

describe('opening a file (file-masking/01)', () => {
  it('loads a UTF-8 file into the Workspace and its Scan has source "file"', async () => {
    pick('tanaka_notes.txt', 'Mail ken@example.com about Tanaka');
    await openFile();
    expect(getState().current.text).toBe('Mail ken@example.com about Tanaka');
    previewCurrent();
    await maskCurrent();
    expect(getState().scans[0].source).toBe('file');
    expect(getState().audit.slice(-1)[0]?.detail).toMatch(/^File ·/);
  });

  it('Clear forgets the file: pasted text next is a Workspace Scan', async () => {
    pick('a.txt', 'Mail ken@example.com');
    await openFile();
    clearCurrent();
    setText('Mail amy@example.com');
    await maskCurrent();
    expect(getState().scans[0].source).toBe('workspace');
  });

  it('opening a History Scan forgets the file', async () => {
    await maskCurrent('Mail amy@example.com');
    pick('a.txt', 'Mail ken@example.com');
    await openFile();
    openScan(getState().scans[0].id);
    await maskCurrent('Mail bob@example.com');
    expect(getState().scans[0].source).toBe('workspace');
  });

  it('opens a Shift_JIS file (as Excel saves Japanese CSV) as the right text', async () => {
    pick('meibo.csv', new Uint8Array([0x93, 0x63, 0x92, 0x86, 0x2c, 0x31])); // "田中,1" in Shift_JIS
    await openFile();
    expect(getState().current.text).toBe('田中,1');
  });

  it('refuses a file over 1 MB and keeps the current text', async () => {
    setText('my draft');
    pick('big.log', new Uint8Array(1024 * 1024 + 1).fill(0x61));
    await openFile();
    expect(getState().current.text).toBe('my draft');
    expect(getState().toasts.slice(-1)[0]?.kind).toBe('err');
  });

  it('refuses a file that is neither UTF-8 nor Shift_JIS (UTF-16) instead of opening garbled text', async () => {
    setText('my draft');
    pick('u16.txt', new Uint8Array([0xff, 0xfe, 0x6b, 0x00, 0x65, 0x00]));
    await openFile();
    expect(getState().current.text).toBe('my draft');
    expect(getState().toasts.slice(-1)[0]?.kind).toBe('err');
  });

  it('a file opened while a Mask is running is not overwritten by that Mask', async () => {
    setText('Call Tanaka');
    pick('a.txt', 'Mail ken@example.com');
    const m = maskCurrent();
    await Promise.all([m, openFile()]);
    expect(getState().current.text).toBe('Mail ken@example.com');
  });

  it('Delete all data forgets the file', async () => {
    pick('tanaka_resume.txt', 'Mail ken@example.com');
    await openFile();
    await deleteAllData();
    setText('Mail amy@example.com');
    await maskCurrent();
    expect(getState().scans[0].source).toBe('workspace');
  });

  it('a cancelled pick changes nothing', async () => {
    setText('my draft');
    await openFile();
    expect(getState().current.text).toBe('my draft');
  });

  it('never stores the file name', async () => {
    pick('tanaka_resume.txt', 'Mail ken@example.com');
    await openFile();
    await maskCurrent();
    const { scans, audit, vault, settings } = getState();
    expect(JSON.stringify({ scans, audit, vault, settings })).not.toContain('tanaka_resume');
  });
});

describe('saving the masked file (file-masking/01)', () => {
  const saved = () => {
    const [name, data] = vi.mocked(saveFile).mock.lastCall!;
    return { name, data: data as string };
  };

  it('saves <name>.masked.<ext>, masked, with no BOM for a log', async () => {
    pick('notes.log', 'Mail ken@example.com\n');
    await openFile();
    previewCurrent();
    await saveMaskedFile();
    expect(saved()).toEqual({ name: 'notes.masked.log', data: 'Mail [EMAIL_1]\n' });
  });

  it('saves pasted text as masked.txt', async () => {
    setText('Mail ken@example.com');
    previewCurrent();
    await saveMaskedFile();
    expect(saved().name).toBe('masked.txt');
  });

  it('a CSV starts with a BOM so Excel reads Japanese', async () => {
    pick('list.csv', 'name,mail\nKen,ken@example.com');
    await openFile();
    previewCurrent();
    await saveMaskedFile();
    expect(saved().data).toBe('\uFEFFname,mail\nKen,[EMAIL_1]');
  });

  it('a CRLF file opens as LF and saves as CRLF, never \\r\\r\\n', async () => {
    pick('win.txt', 'a ken@example.com\r\nb\r\n');
    await openFile();
    expect(getState().current.text).toBe('a ken@example.com\nb\n');
    previewCurrent();
    await saveMaskedFile();
    expect(saved().data).toBe('a [EMAIL_1]\r\nb\r\n');
  });

  it('runs the full Mask on a live preview, so the Model finds the bare name', async () => {
    pick('n.txt', 'Call Tanaka');
    await openFile();
    previewCurrent();
    await saveMaskedFile();
    expect(saved().data).toBe('Call [NAME_1]');
  });

  it('writes one exported Audit entry without the file name; a cancelled save writes none', async () => {
    pick('tanaka_resume.txt', 'Mail ken@example.com');
    await openFile();
    previewCurrent();
    await saveMaskedFile();
    const exported = () => getState().audit.filter((e) => e.action === 'exported');
    expect(exported()).toHaveLength(1);
    expect(exported()[0].detail).not.toContain('tanaka');
    vi.mocked(saveFile).mockResolvedValueOnce(false);
    await saveMaskedFile();
    expect(exported()).toHaveLength(1);
  });
});
