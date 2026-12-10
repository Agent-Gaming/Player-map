import { authHeaders, workerUrl } from '../lib/workerClient';

export interface PostSessionResult {
  ok: boolean;
  isNewPlayer: boolean;
}

// The host app and GraphComponent both report the session on mount: calls for the same
// wallet share one request. A success is reused for a short time only, so a later mount
// (e.g. the next day) records again; a failure is never kept, so it can be retried.
const REUSE_MS = 60_000;
const sessions = new Map<string, Promise<PostSessionResult>>();

export function postSession(
  getAccessToken: () => Promise<string | null>,
  address?: string
): Promise<PostSessionResult> {
  if (!address) return sendSession(getAccessToken);

  const key = `${workerUrl('/api/player/session')}|${address.toLowerCase()}`;
  const shared = sessions.get(key);
  if (shared) return shared;

  const request = sendSession(getAccessToken, address).then((result) => {
    if (result.ok) setTimeout(() => sessions.delete(key), REUSE_MS);
    else sessions.delete(key);
    return result;
  });
  sessions.set(key, request);
  return request;
}

/**
 * Reports "app mounted with a live session" to the worker, for the
 * daily-login mission. Silent no-op if the host app has no auth
 * (getAccessToken returns null/empty) — expected for hosts that don't
 * provide one yet (e.g. Discord Activity). Never throws — a failed
 * session call must never break app mount.
 */
async function sendSession(
  getAccessToken: () => Promise<string | null>,
  address?: string
): Promise<PostSessionResult> {
  try {
    const token = await getAccessToken();
    if (!token) return { ok: false, isNewPlayer: false };

    const response = await fetch(workerUrl('/api/player/session'), {
      method: 'POST',
      headers: authHeaders(token, address),
    });
    if (!response.ok) return { ok: false, isNewPlayer: false };

    const body = await response.json().catch(() => ({}));
    return { ok: true, isNewPlayer: body.isNewPlayer === true };
  } catch {
    return { ok: false, isNewPlayer: false };
  }
}
