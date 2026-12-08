import { workerUrl, PLAYER_ADDRESS_HEADER } from '../../../lib/workerClient';
import { CosmeticsError } from '../archetype/hooks/cosmeticsApi';

export type CosmeticSlot = 'banner' | 'banner_decoration' | 'avatar_decoration';

// Local duplicate of the worker's CosmeticCatalogItem/ResolvedCosmeticItem
// shape (same cross-repo convention as ArchetypeBadgeOption in
// ../archetype/hooks/cosmeticsApi.ts — this package can't import
// @playermap/shared). src is animated (format not guaranteed — GIF/APNG/
// WebP/PNG), src_static is always a static fallback.
export interface CosmeticItem {
  id: string;
  slot: CosmeticSlot | 'badge';
  name: string;
  src: string;
  src_static: string;
}

export interface LoadoutResponse {
  badge: CosmeticItem | null;
  banner: CosmeticItem | null;
  // Optional: absent from the response of a Worker that predates banner decorations — treated as "none".
  banner_decoration?: CosmeticItem | null;
  avatar_decoration: CosmeticItem | null;
  default_banner_url: string;
}

// How the player has the item: free for everyone, a mission / XP reward, a shop purchase, or given by an admin.
export type LibraryOrigin = 'default' | 'reward' | 'purchase' | 'grant';

export interface LibraryItem extends CosmeticItem {
  equipped: boolean;
  // Optional: absent from the response of a Worker that predates rewards — no label, never "new".
  source?: LibraryOrigin;
  // ISO time the player unlocked it.
  unlocked_at?: string;
}

export { PLAYER_ADDRESS_HEADER };

// With an authenticated session, tell the Worker WHICH of the user's wallets is displayed / selected in the lib.
// The Worker only honours it if Privy vouches for that address (else 400 ADDRESS_NOT_LINKED); it keeps the shop, the
// library and the loadout resolving to the same address. No session -> no header (public reads stay as they were).
async function playerAddressHeader(
  address: string,
  getAccessToken?: () => Promise<string | null>
): Promise<Record<string, string>> {
  if (!getAccessToken) return {};
  const token = await getAccessToken();
  return token ? { [PLAYER_ADDRESS_HEADER]: address } : {};
}

async function toCosmeticsError(response: Response, fallback: string): Promise<CosmeticsError> {
  const body = await response.json().catch(() => ({}));
  // Worker error format: {success:false, error:"CODE", message?}; older Workers sent {error:"free text"}.
  return new CosmeticsError(response.status, body.message ?? body.error ?? fallback, body.error);
}

// :address is URL symmetry only — the worker trusts the Privy-resolved
// identity for authenticated routes, never this path segment (same
// convention as putArchetypeBadge in cosmeticsApi.ts).
//
// Public read. `getAccessToken` is passed ONLY for the connected player's own profile: it makes the call carry
// X-Player-Address (when a session exists). Reads of another player's profile pass nothing and are unchanged.
export async function fetchLoadout(
  address: string,
  getAccessToken?: () => Promise<string | null>
): Promise<LoadoutResponse> {
  const headers = await playerAddressHeader(address, getAccessToken);
  const response = await fetch(workerUrl(`/api/player/${address}/cosmetics/loadout`), { headers });
  if (!response.ok) {
    throw new Error(`Failed to fetch cosmetics loadout: ${response.status}`);
  }
  return response.json();
}

export async function fetchLibrary(
  address: string,
  getAccessToken: () => Promise<string | null>
): Promise<LibraryItem[]> {
  const token = await getAccessToken();
  if (!token) {
    throw new CosmeticsError(401, 'Not authenticated');
  }

  const response = await fetch(workerUrl(`/api/player/${address}/cosmetics/library`), {
    headers: { Authorization: `Bearer ${token}`, [PLAYER_ADDRESS_HEADER]: address },
  });

  if (!response.ok) {
    throw await toCosmeticsError(response, `Failed to fetch library (${response.status})`);
  }

  const data: { items: LibraryItem[] } = await response.json();
  return data.items;
}

export async function putLoadout(
  address: string,
  slot: CosmeticSlot,
  itemId: string | null,
  getAccessToken: () => Promise<string | null>
): Promise<{ slot: CosmeticSlot; item_id: string | null }> {
  const token = await getAccessToken();
  if (!token) {
    throw new CosmeticsError(401, 'Not authenticated');
  }

  const response = await fetch(workerUrl(`/api/player/${address}/cosmetics/loadout`), {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      [PLAYER_ADDRESS_HEADER]: address,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ slot, item_id: itemId }),
  });

  if (!response.ok) {
    throw await toCosmeticsError(response, `Update failed (${response.status})`);
  }

  return response.json();
}
