// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { markSeen, newItemIds, readLastSeen, sourceLabel } from './cosmeticsNew';
import type { LibraryItem } from './cosmeticsLoadoutApi';

const item = (o: Partial<LibraryItem>): LibraryItem => ({ id: 'a', slot: 'avatar_decoration', name: 'A', src: 's', src_static: 't', equipped: false, ...o });

beforeEach(() => window.localStorage.clear());

describe('newItemIds', () => {
  const items = [
    item({ id: 'old', source: 'reward', unlocked_at: '2026-11-01T00:00:00.000Z' }),
    item({ id: 'fresh', source: 'reward', unlocked_at: '2026-11-20T00:00:00.000Z' }),
    item({ id: 'free', source: 'default' }),
    item({ id: 'legacy' }), // Worker without rewards: no fields
  ];
  it('flags items unlocked after the last visit only', () => {
    expect([...newItemIds(items, '2026-11-10T00:00:00.000Z')]).toEqual(['fresh']);
  });
  it('with nothing stored, every unlocked item is new once; defaults and unknowns never', () => {
    expect([...newItemIds(items, null)].sort()).toEqual(['fresh', 'old']);
  });
});

describe('last seen storage', () => {
  it('is per address, case-insensitive, and written on markSeen', () => {
    expect(readLastSeen('0xABC')).toBeNull();
    markSeen('0xABC', new Date('2026-11-25T10:00:00.000Z'));
    expect(readLastSeen('0xabc')).toBe('2026-11-25T10:00:00.000Z');
    expect(readLastSeen('0xdef')).toBeNull();
  });
  it('does nothing without an address', () => {
    markSeen(undefined);
    expect(readLastSeen(undefined)).toBeNull();
  });
});

describe('sourceLabel', () => {
  it('labels rewards and gifts only', () => {
    expect(sourceLabel({ source: 'reward' })).toBe('Mission reward');
    expect(sourceLabel({ source: 'grant' })).toBe('Gift');
    expect(sourceLabel({ source: 'purchase' })).toBeNull();
    expect(sourceLabel({ source: 'default' })).toBeNull();
    expect(sourceLabel({})).toBeNull();
  });
});
