import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClaimError, postClaimMission } from './claimApi';
import { resetRuntimeConfig, setRuntimeConfig } from '../../config/runtime';

afterEach(() => {
  vi.unstubAllGlobals();
  resetRuntimeConfig();
});

describe('postClaimMission', () => {
  it('authenticated: a token is present, the request is sent with it to the configured Worker', async () => {
    setRuntimeConfig({ workerUrl: 'https://staging.example.test' });
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ claimed: true, xpAwarded: 10, totalXp: 10 }), { status: 200 });
    });
    const res = await postClaimMission('archetype', async () => 'tok');
    expect(res.claimed).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://staging.example.test/api/player/missions/archetype/claim');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('no token from the host: no request is sent, 401 with an actionable message', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const err = await postClaimMission('archetype', async () => null).catch((e) => e);
    expect(err).toBeInstanceOf(ClaimError);
    expect(err.status).toBe(401);
    expect(err.message).toMatch(/reconnect/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
