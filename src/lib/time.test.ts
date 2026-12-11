import { describe, expect, it } from 'vitest';
import { zoneAbbr } from './time';

describe('zoneAbbr', () => {
  const winter = new Date('2026-01-15T12:00:00Z');
  const summer = new Date('2026-07-15T12:00:00Z');
  it('finds each zone its usual short name', () => {
    expect(zoneAbbr('Asia/Tokyo', winter)).toBe('JST');
    expect(zoneAbbr('America/New_York', winter)).toBe('EST');
    expect(zoneAbbr('America/New_York', summer)).toBe('EDT');
    expect(zoneAbbr('Europe/London', summer)).toBe('BST');
    expect(zoneAbbr('Asia/Kolkata', winter)).toBe('IST');
    expect(zoneAbbr('UTC', winter)).toBe('UTC');
  });
  it('falls back to a GMT offset', () => {
    expect(zoneAbbr('Asia/Dhaka', winter)).toBe('GMT+6');
  });
});
