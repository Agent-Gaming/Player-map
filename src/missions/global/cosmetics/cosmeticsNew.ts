import type { LibraryItem } from './cosmeticsLoadoutApi';

// "New" marker of the customize modal: an item unlocked (reward, gift or purchase) after the last time the player
// closed the modal. Kept in localStorage, per wallet address: no schema, no endpoint. With nothing stored yet (first
// visit), only items unlocked within the last 7 days count as new, everything older counts as already seen, so an
// existing player is not shown a "New" badge on their whole library. Default items (nobody "unlocked" them) are never new.
export const FIRST_VISIT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const key = (address: string) => `playermap:cosmetics:lastSeen:${address.toLowerCase()}`;

export function readLastSeen(address: string | undefined): string | null {
  if (!address) return null;
  try {
    return window.localStorage.getItem(key(address));
  } catch {
    return null; // storage blocked (private mode, Discord iframe): no marker, nothing breaks
  }
}

export function markSeen(address: string | undefined, now: Date = new Date()): void {
  if (!address) return;
  try {
    window.localStorage.setItem(key(address), now.toISOString());
  } catch {
    /* storage blocked: ignore */
  }
}

// Items the player was already SHOWN individually (the reward reveal), so they carry no "New" badge even though they were
// unlocked after the last visit. Same storage, per wallet.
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
  // No store yet: behave as if the last visit was 7 days ago.
  const since = lastSeen ?? new Date(now.getTime() - FIRST_VISIT_WINDOW_MS).toISOString();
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
