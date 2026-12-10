// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { markItemsSeen, newItemIds, readLastSeen, readSeenIds, sourceLabel } from './cosmeticsNew';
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
    expect([...newItemIds(items, '2026-11-10T00:00:00.000Z', new Date('2026-11-12T00:00:00.000Z'))]).toEqual(['fresh']);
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
  it('a marker never lasts more than 7 days, even with an older stored visit', () => {
    const now = new Date('2026-11-25T12:00:00.000Z');
    const list = [
      item({ id: 'recent', source: 'purchase', unlocked_at: '2026-11-22T00:00:00.000Z' }),
      item({ id: 'threeWeeks', source: 'reward', unlocked_at: '2026-11-04T00:00:00.000Z' }),
    ];
    expect([...newItemIds(list, '2026-11-01T00:00:00.000Z', now)]).toEqual(['recent']);
  });
});

describe('last seen storage (written by earlier versions)', () => {
  it('is read per address, case-insensitive, and tolerates no address', () => {
    window.localStorage.setItem('playermap:cosmetics:lastSeen:0xabc', '2026-11-25T10:00:00.000Z');
    expect(readLastSeen('0xABC')).toBe('2026-11-25T10:00:00.000Z');
    expect(readLastSeen('0xdef')).toBeNull();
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
