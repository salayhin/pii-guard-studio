import { afterAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../lib/i18n';
import { saveStore, wipeStore } from '../lib/platform';
import { deleteAllData, getState, init, maskCurrent, updateSettings } from './store';

// Its own file: init() keeps module state (the save block) and starts timers.
vi.mock('../lib/platform', async (orig) => ({
  ...(await orig<typeof import('../lib/platform')>()),
  loadStore: vi.fn(async () => { throw new Error('keychain denied'); }),
  saveStore: vi.fn(async () => {}),
  wipeStore: vi.fn(async () => {}),
}));

vi.useFakeTimers();
afterAll(() => { vi.useRealTimers(); });

describe('a store that cannot be read (store-key/02)', () => {
  it('is never saved over until "Delete all data", and saving works after it', async () => {
    await init();
    expect(getState().toasts.map((t) => t.text)).toContain(translate(getState().settings.uiLang, 't_load_failed'));

    await maskCurrent('Mail bob@example.com');
    updateSettings({ threshold: 0.5 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().scans.length).toBe(1); // the Scan happened, it just wasn't saved
    expect(saveStore).not.toHaveBeenCalled();

    await deleteAllData();
    expect(wipeStore).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    vi.mocked(saveStore).mockClear(); // deleteAllData saves by itself; the next change must save too
    updateSettings({ threshold: 0.6 });
    await vi.advanceTimersByTimeAsync(1000);
    const saved = JSON.parse(vi.mocked(saveStore).mock.lastCall![0]);
    expect(saved.settings.threshold).toBe(0.6);
    expect(saved.audit.map((e: { action: string }) => e.action)).toContain('data_deleted');
  });
});
