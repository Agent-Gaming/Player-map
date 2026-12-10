import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClaimError, postClaimMission } from './claimApi';
import { postSession } from '../../api/sessionApi';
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
    const res = await postClaimMission('archetype', async () => 'tok', '0xShown');
    expect(res.claimed).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://staging.example.test/api/player/missions/archetype/claim');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    // The claim must act on the displayed wallet, not on the first one linked to the account.
    expect((calls[0].init.headers as Record<string, string>)['X-Player-Address']).toBe('0xShown');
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

describe('postSession', () => {
  it('records the daily login for the displayed wallet', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await postSession(async () => 'tok', '0xShown');
    expect((fetchSpy.mock.calls[0] as any)[1].headers['X-Player-Address']).toBe('0xShown');
  });

  it('concurrent and immediate repeat calls for one wallet send a single request', async () => {
    const fetchSpy = vi.fn(async () => new Response('{"isNewPlayer":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    const token = async () => 'tok';
    const [a, b] = await Promise.all([postSession(token, '0xShared'), postSession(token, '0xshared')]);
    const c = await postSession(token, '0xShared');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect([a, b, c].map((r) => r.isNewPlayer)).toEqual([true, true, true]);
  });

  it('a failed call is not kept: the next one retries', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', fetchSpy);
    await postSession(async () => 'tok', '0xFail');
    await postSession(async () => 'tok', '0xFail');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
