import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelSpan } from '../engine';
import { pickFile, saveFile } from '../lib/platform';
import { __test, clearCurrent, deleteAllData, getState, go, maskCurrent, openFile, openScan, previewCurrent, reviewApply, saveMaskedFile, setActiveProfile, setText, updateSettings } from './store';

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
/** What the Files page does: be on it, pick a file, open it. */
const openOnFiles = (name: string, content: string | Uint8Array) => { go('files'); pick(name, content); return openFile(); };

beforeEach(() => {
  const init = __test.initialPersisted();
  __test.set({
    ...init, settings: { ...init.settings, uiLang: 'en' }, screen: 'workspace', owner: 'workspace',
    current: __test.emptyCurrent(), parked: __test.emptyCurrent(), parkedUnder: undefined, file: undefined, modelFailureAudited: false,
  }, false);
  vi.mocked(saveFile).mockClear();
  vi.mocked(pickFile).mockClear();
});

describe('opening a file (files-page/01)', () => {
  it('asks the picker for exactly the five plain-text types', async () => {
    go('files');
    await openFile();
    expect(vi.mocked(pickFile).mock.lastCall![0]).toEqual(['txt', 'csv', 'log', 'md', 'tsv']);
  });

  it('opens a UTF-8 file already previewed, and its Scan has source "file"', async () => {
    expect(await openOnFiles('tanaka_notes.txt', 'Mail ken@example.com about Tanaka')).toBeNull();
    const c = getState().current;
    expect(c.text).toBe('Mail ken@example.com about Tanaka');
    expect(c.result?.counts.EMAIL).toBe(1); // previewed without pressing Mask
    await maskCurrent();
    expect(getState().scans[0].source).toBe('file');
    expect(getState().audit.slice(-1)[0]?.detail).toMatch(/^File ·/);
  });

  it('records size and encoding for the file card', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    expect(getState().file).toMatchObject({ name: 'a', ext: 'txt', size: 20, encoding: 'UTF-8' });
  });

  it('opens a Shift_JIS file (as Excel saves Japanese CSV) as the right text', async () => {
    await openOnFiles('meibo.csv', new Uint8Array([0x93, 0x63, 0x92, 0x86, 0x2c, 0x31])); // "田中,1" in Shift_JIS
    expect(getState().current.text).toBe('田中,1');
    expect(getState().file?.encoding).toBe('Shift_JIS');
  });

  it('refuses a type outside the list even if the picker let it through, saying why', async () => {
    const reason = await openOnFiles('notes.pdf', 'Mail ken@example.com');
    expect(reason).toMatch(/notes\.pdf/);
    expect(reason).toMatch(/\.txt \.csv \.log \.md \.tsv/);
    expect(getState().current.text).toBe('');
    expect(getState().file).toBeUndefined();
  });

  it('refuses a file over 1 MB with its size in the reason, not a toast', async () => {
    const reason = await openOnFiles('big.log', new Uint8Array(1024 * 1024 + 1).fill(0x61));
    expect(reason).toMatch(/big\.log/);
    expect(reason).toMatch(/1 MB/);
    expect(getState().current.text).toBe('');
    expect(getState().toasts).toHaveLength(0);
  });

  it('refuses a file that is neither UTF-8 nor Shift_JIS (UTF-16) instead of opening garbled text', async () => {
    const reason = await openOnFiles('u16.txt', new Uint8Array([0xff, 0xfe, 0x6b, 0x00, 0x65, 0x00]));
    expect(reason).toMatch(/u16\.txt/);
    expect(reason).toMatch(/UTF-8/);
    expect(getState().current.text).toBe('');
  });

  it('a cancelled pick changes nothing and gives no reason', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    go('files');
    expect(await openFile()).toBeNull();
    expect(getState().current.text).toBe('Mail ken@example.com');
  });

  it('a file opened while a Mask is running is not overwritten by that Mask', async () => {
    go('files');
    setText('Call Tanaka');
    pick('a.txt', 'Mail ken@example.com');
    await Promise.all([maskCurrent(), openFile()]);
    expect(getState().current.text).toBe('Mail ken@example.com');
  });

  it('never stores the file name', async () => {
    await openOnFiles('tanaka_resume.txt', 'Mail ken@example.com');
    await maskCurrent();
    const { scans, audit, vault, settings } = getState();
    expect(JSON.stringify({ scans, audit, vault, settings })).not.toContain('tanaka_resume');
  });
});

describe('Files and Workspace are independent (files-page/01)', () => {
  it('opening a file leaves the pasted Workspace text, and each page comes back as it was', async () => {
    setText('my draft amy@example.com');
    await openOnFiles('a.txt', 'Mail ken@example.com');
    go('workspace');
    expect(getState().current.text).toBe('my draft amy@example.com');
    go('files');
    expect(getState().current.text).toBe('Mail ken@example.com');
  });

  it('Workspace Clear leaves the open file; Files Clear forgets it', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    go('workspace');
    setText('my draft');
    clearCurrent();
    go('files');
    expect(getState().current.text).toBe('Mail ken@example.com');
    expect(getState().file?.name).toBe('a');
    clearCurrent();
    expect(getState().file).toBeUndefined();
  });

  it('screens other than the two pages keep the page shown last, so Review sees the file', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    go('review');
    expect(getState().current.text).toBe('Mail ken@example.com');
    go('history');
    go('files');
    expect(getState().current.text).toBe('Mail ken@example.com');
  });

  it('a Mask started on Files lands on Files even if the user goes to the Workspace meanwhile', async () => {
    await openOnFiles('n.txt', 'Call Tanaka');
    const m = maskCurrent();
    go('workspace');
    await m;
    expect(getState().current.text).toBe('');
    expect(getState().current.result).toBeNull();
    expect(getState().scans[0].source).toBe('file');
    go('files');
    expect(getState().current.result?.masked).toBe('Call [NAME_1]');
  });

  it('a Save started on Files saves the file even if the user goes to the Workspace meanwhile', async () => {
    setText('my draft amy@example.com');
    await openOnFiles('n.txt', 'Call Tanaka');
    const s = saveMaskedFile();
    go('workspace');
    await s;
    expect(vi.mocked(saveFile).mock.lastCall!.slice(0, 2)).toEqual(['n.masked.txt', 'Call [NAME_1]']);
  });

  it('opening a History Scan goes to the Workspace and leaves the open file', async () => {
    updateSettings({ storeOriginal: true });
    await maskCurrent('Mail amy@example.com');
    await openOnFiles('a.txt', 'Mail ken@example.com');
    openScan(getState().scans[0].id);
    expect(getState().screen).toBe('workspace');
    expect(getState().current.text).toBe('Mail amy@example.com');
    await maskCurrent();
    expect(getState().scans[0].source).toBe('workspace');
    go('files');
    expect(getState().current.text).toBe('Mail ken@example.com');
    expect(getState().file?.name).toBe('a');
  });

  it('applying a Review of the file goes back to Files, with the file still there', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    go('review');
    reviewApply();
    expect(getState().screen).toBe('files');
    expect(getState().current.text).toBe('Mail ken@example.com');
    go('workspace');
    expect(getState().current.text).toBe('');
  });

  it('a Mask style change made on the Workspace reaches the file when the user goes back', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    await maskCurrent();
    go('workspace');
    updateSettings({ mode: 'full' });
    go('files');
    expect(getState().current.result?.masked).not.toContain('[EMAIL_1]');
  });

  it('a Profile change made on the Workspace reaches the file when the user goes back', async () => {
    await openOnFiles('a.txt', 'Mail ken@example.com');
    expect(getState().current.result?.total).toBe(1);
    go('workspace');
    setActiveProfile('pci'); // PCI DSS leaves emails alone
    go('files');
    expect(getState().current.result?.total).toBe(0);
  });

  it('Delete all data clears both pages and the file', async () => {
    setText('my draft');
    await openOnFiles('tanaka_resume.txt', 'Mail ken@example.com');
    await deleteAllData();
    expect(getState().file).toBeUndefined();
    expect(getState().current.text).toBe('');
    go(getState().owner === 'files' ? 'workspace' : 'files');
    expect(getState().current.text).toBe('');
  });
});

describe('saving the masked file (file-masking/01)', () => {
  const saved = () => {
    const [name, data] = vi.mocked(saveFile).mock.lastCall!;
    return { name, data: data as string };
  };

  it('saves <name>.masked.<ext>, masked, with no BOM for a log', async () => {
    await openOnFiles('notes.log', 'Mail ken@example.com\n');
    await saveMaskedFile();
    expect(saved()).toEqual({ name: 'notes.masked.log', data: 'Mail [EMAIL_1]\n' });
  });

  it('saves Workspace text as masked.txt', async () => {
    setText('Mail ken@example.com');
    previewCurrent();
    await saveMaskedFile();
    expect(saved().name).toBe('masked.txt');
  });

  it('a CSV starts with a BOM so Excel reads Japanese', async () => {
    await openOnFiles('list.csv', 'name,mail\nKen,ken@example.com');
    await saveMaskedFile();
    expect(saved().data).toBe('\uFEFFname,mail\nKen,[EMAIL_1]');
  });

  it('a CRLF file opens as LF and saves as CRLF, never \\r\\r\\n', async () => {
    await openOnFiles('win.txt', 'a ken@example.com\r\nb\r\n');
    expect(getState().current.text).toBe('a ken@example.com\nb\n');
    await saveMaskedFile();
    expect(saved().data).toBe('a [EMAIL_1]\r\nb\r\n');
  });

  it('runs the full Mask on a live preview, so the Model finds the bare name', async () => {
    await openOnFiles('n.txt', 'Call Tanaka');
    await saveMaskedFile();
    expect(saved().data).toBe('Call [NAME_1]');
  });

  it('writes one exported Audit entry without the file name; a cancelled save writes none', async () => {
    await openOnFiles('tanaka_resume.txt', 'Mail ken@example.com');
    await saveMaskedFile();
    const exported = () => getState().audit.filter((e) => e.action === 'exported');
    expect(exported()).toHaveLength(1);
    expect(exported()[0].detail).not.toContain('tanaka');
    vi.mocked(saveFile).mockResolvedValueOnce(false);
    await saveMaskedFile();
    expect(exported()).toHaveLength(1);
  });
});
