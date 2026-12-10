import type { LibraryItem } from './cosmeticsLoadoutApi';

// "New" marker of the customize modal: an item unlocked (reward, gift or purchase) less than 7 days ago and not yet
// clicked. Kept in localStorage, per wallet address: no schema, no endpoint. Default items (nobody "unlocked" them) are
// never new. `lastSeen` is only read: earlier versions stored the last closing of the modal, and what they had cleared
// stays cleared.
export const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const key = (address: string) => `playermap:cosmetics:lastSeen:${address.toLowerCase()}`;

export function readLastSeen(address: string | undefined): string | null {
  if (!address) return null;
  try {
    return window.localStorage.getItem(key(address));
  } catch {
    return null; // storage blocked (private mode, Discord iframe): no marker, nothing breaks
  }
}

// Items the player has already seen individually (clicked in the modal, or shown by the reward reveal). Per wallet.
const seenKey = (address: string) => `playermap:cosmetics:seenIds:${address.toLowerCase()}`;

export function readSeenIds(address: string | undefined): Set<string> {
  if (!address) return new Set();
  try {
    const raw = window.localStorage.getItem(seenKey(address));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markItemsSeen(address: string | undefined, ids: string[]): void {
  if (!address || ids.length === 0) return;
  try {
    const all = readSeenIds(address);
    ids.forEach((id) => all.add(id));
    window.localStorage.setItem(seenKey(address), JSON.stringify([...all]));
  } catch {
    /* storage blocked: ignore */
  }
}

export function newItemIds(items: LibraryItem[], lastSeen: string | null, now: Date = new Date(), seenIds?: Set<string>): Set<string> {
  const windowStart = new Date(now.getTime() - NEW_WINDOW_MS).toISOString();
  const since = lastSeen && lastSeen > windowStart ? lastSeen : windowStart;
  const out = new Set<string>();
  for (const i of items) {
    if (!i.unlocked_at || i.source === 'default' || seenIds?.has(i.id)) continue;
    if (i.unlocked_at > since) out.add(i.id);
  }
  return out;
}

// Small label under the name: where the item came from. Purchases and defaults need none.
export function sourceLabel(item: Pick<LibraryItem, 'source'>): string | null {
  if (item.source === 'reward') return 'Mission reward';
  if (item.source === 'grant') return 'Gift';
  return null;
}
