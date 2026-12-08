import { getWorkerBase } from '../config/runtime';

export const PLAYER_ADDRESS_HEADER = 'X-Player-Address';

/**
 * Headers of an authenticated Worker call. `address` is the wallet the player sees: without it the Worker acts on
 * the first wallet linked to the account, which may be another one. It must be linked to the account.
 */
export function authHeaders(token: string, address?: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, ...(address ? { [PLAYER_ADDRESS_HEADER]: address } : {}) };
}

export function workerUrl(path: string): string {
  // Discord Activity: CSP blocks direct requests to the worker's own origin.
  // Route through the host's same-origin /.proxy/api/player/* passthrough
  // instead (see playermap-discord's unified-server.ts) — same pattern as
  // config/graphql.ts's discordsays.com branch.
  if (typeof window !== 'undefined' && window.location.hostname.includes('discordsays.com')) {
    return `${window.location.origin}/.proxy${path}`;
  }
  return `${getWorkerBase()}${path}`;
}

export async function fetchWorkerJson<T>(path: string): Promise<T> {
  const response = await fetch(workerUrl(path));
  if (!response.ok) {
    throw new Error(`Worker request failed: ${path} (${response.status})`);
  }
  return response.json();
}
