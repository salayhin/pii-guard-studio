import { afterAll, describe, expect, it, vi } from 'vitest';
import { defaultProfiles } from '../engine';
import { getState, init } from './store';

// A GDPR Profile as saved before the Model existed: no `model` switch, no ORG or LOCATION types.
const { ORG: _o, LOCATION: _l, ...oldTypes } = defaultProfiles()[0].types;
const oldGdpr = { ...defaultProfiles()[0], types: oldTypes, model: undefined };

// Its own file: init() keeps module state and starts timers.
vi.mock('../lib/platform', async (orig) => ({
  ...(await orig<typeof import('../lib/platform')>()),
  loadStore: vi.fn(async () => JSON.stringify({ version: 1, profiles: [oldGdpr], settings: {} })),
  saveStore: vi.fn(async () => {}),
}));

vi.useFakeTimers();
afterAll(() => { vi.useRealTimers(); });

describe('a built-in Profile saved before the Model (ner-model/06)', () => {
  it('gets the Model and its Organization and Location types on, as a fresh install does', async () => {
    await init();
    const gdpr = getState().profiles.find((p) => p.id === 'gdpr')!;
    expect(gdpr.model).toBe(true);
    expect([gdpr.types.ORG.enabled, gdpr.types.LOCATION.enabled]).toEqual([true, true]);
  });
});
