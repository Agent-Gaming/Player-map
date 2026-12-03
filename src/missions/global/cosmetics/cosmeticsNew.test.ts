// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { markItemsSeen, markSeen, newItemIds, readLastSeen, readSeenIds, sourceLabel } from './cosmeticsNew';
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
  it('first visit (nothing stored): only items unlocked in the last 7 days are new, older ones count as seen', () => {
    const now = new Date('2026-11-25T12:00:00.000Z');
    const first = [
      item({ id: 'today', source: 'reward', unlocked_at: '2026-11-25T08:00:00.000Z' }),
      item({ id: 'sixDays', source: 'grant', unlocked_at: '2026-11-19T13:00:00.000Z' }),
      item({ id: 'eightDays', source: 'reward', unlocked_at: '2026-11-17T11:00:00.000Z' }),
      item({ id: 'ancient', source: 'purchase', unlocked_at: '2026-01-01T00:00:00.000Z' }),
      item({ id: 'free', source: 'default' }),
      item({ id: 'legacy' }),
    ];
    expect([...newItemIds(first, null, now)].sort()).toEqual(['sixDays', 'today']);
  });
  it('existing store: the stored time wins, whatever the 7-day window', () => {
    const now = new Date('2026-11-25T12:00:00.000Z');
    const stored = '2026-11-01T00:00:00.000Z'; // a month ago: items from 3 weeks ago are still new
    const list = [
      item({ id: 'threeWeeks', source: 'reward', unlocked_at: '2026-11-04T00:00:00.000Z' }),
      item({ id: 'beforeVisit', source: 'reward', unlocked_at: '2026-10-20T00:00:00.000Z' }),
    ];
    expect([...newItemIds(list, stored, now)]).toEqual(['threeWeeks']);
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

describe('items already shown by the reward reveal', () => {
  const NOW = new Date('2026-12-01T12:00:00.000Z');
  const items = [
    item({ id: 'shown', source: 'reward', unlocked_at: '2026-12-01T11:00:00.000Z' }),
    item({ id: 'other', source: 'reward', unlocked_at: '2026-12-01T11:30:00.000Z' }),
  ];
  it('are not "New", the others still are', () => {
    markItemsSeen('0xABC', ['shown']);
    expect([...newItemIds(items, null, NOW, readSeenIds('0xabc'))]).toEqual(['other']);
  });
  it('accumulate per wallet and survive garbage in storage', () => {
    markItemsSeen('0xabc', ['a']);
    markItemsSeen('0xABC', ['b']);
    expect([...readSeenIds('0xabc')].sort()).toEqual(['a', 'b']);
    window.localStorage.setItem('playermap:cosmetics:seenIds:0xabc', 'not json');
    expect(readSeenIds('0xabc').size).toBe(0);
  });
});
