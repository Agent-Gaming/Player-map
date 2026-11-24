import { afterEach, describe, expect, it, vi } from 'vitest';
import { CosmeticsError } from '../archetype/hooks/cosmeticsApi';
import { fetchLibrary, fetchLoadout, putLoadout } from './cosmeticsLoadoutApi';

afterEach(() => vi.unstubAllGlobals());

describe('fetchLoadout', () => {
  it('passes banner_decoration through when the Worker provides it', async () => {
    const deco = { id: 'd', slot: 'banner_decoration', name: 'D', src: 'a', src_static: 'b' };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ badge: null, banner: null, banner_decoration: deco, avatar_decoration: null, default_banner_url: 'x' })));
    expect((await fetchLoadout('0xabc')).banner_decoration).toEqual(deco);
  });

  it('does not error when an older Worker omits banner_decoration: the field is simply undefined', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ badge: null, banner: null, avatar_decoration: null, default_banner_url: 'x' })));
    const loadout = await fetchLoadout('0xabc');
    expect(loadout.banner_decoration).toBeUndefined();
    expect(loadout.banner_decoration ?? null).toBeNull();
  });
});

const ADDRESS = '0xada2c11d2871ecc2c0e8ac3edbd8919fcd133a5c';
const session = async () => 'privy-token';
const noSession = async () => null;

const stubFetch = (status = 200, body: unknown = {}) => {
  const fn = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
};
const headersOf = (fn: ReturnType<typeof stubFetch>) => new Headers((fn.mock.calls[0][1]?.headers ?? {}) as HeadersInit);

describe('X-Player-Address (same address as the shop, with an authenticated session)', () => {
  it('is sent by fetchLibrary and putLoadout, alongside the token', async () => {
    const lib = stubFetch(200, { items: [] });
    await fetchLibrary(ADDRESS, session);
    expect(headersOf(lib).get('x-player-address')).toBe(ADDRESS);
    expect(headersOf(lib).get('authorization')).toBe('Bearer privy-token');

    const put = stubFetch(200, { slot: 'banner_decoration', item_id: null });
    await putLoadout(ADDRESS, 'banner_decoration', null, session);
    expect(headersOf(put).get('x-player-address')).toBe(ADDRESS);
    expect(headersOf(put).get('authorization')).toBe('Bearer privy-token');
  });

  it('is sent by fetchLoadout for the own profile when a session exists', async () => {
    const fn = stubFetch(200, { badge: null, banner: null, avatar_decoration: null, default_banner_url: 'x' });
    await fetchLoadout(ADDRESS, session);
    expect(headersOf(fn).get('x-player-address')).toBe(ADDRESS);
  });

  it('is absent on public reads: another player (no session passed) or a logged-out visitor', async () => {
    const other = stubFetch(200, { badge: null, banner: null, avatar_decoration: null, default_banner_url: 'x' });
    await fetchLoadout('0x2222222222222222222222222222222222222222');
    expect(headersOf(other).get('x-player-address')).toBeNull();

    const loggedOut = stubFetch(200, { badge: null, banner: null, avatar_decoration: null, default_banner_url: 'x' });
    await fetchLoadout(ADDRESS, noSession);
    expect(headersOf(loggedOut).get('x-player-address')).toBeNull();
  });

  it('never calls the Worker without a session for the authenticated routes', async () => {
    const fn = stubFetch();
    await expect(fetchLibrary(ADDRESS, noSession)).rejects.toMatchObject({ status: 401 });
    await expect(putLoadout(ADDRESS, 'banner', null, noSession)).rejects.toMatchObject({ status: 401 });
    expect(fn).not.toHaveBeenCalled();
  });

  it('surfaces ADDRESS_NOT_LINKED as a typed error (new Worker error format and legacy free text)', async () => {
    stubFetch(400, { success: false, error: 'ADDRESS_NOT_LINKED', message: 'This address is not linked to your account' });
    const err = await fetchLibrary(ADDRESS, session).catch((e) => e);
    expect(err).toBeInstanceOf(CosmeticsError);
    expect(err).toMatchObject({ status: 400, code: 'ADDRESS_NOT_LINKED', message: 'This address is not linked to your account' });

    stubFetch(400, { success: false, error: 'ADDRESS_NOT_LINKED' });
    expect(await putLoadout(ADDRESS, 'banner', null, session).catch((e) => e)).toMatchObject({ code: 'ADDRESS_NOT_LINKED' });

    stubFetch(403, { error: 'Item not owned' }); // older Worker: free text, no code
    expect(await putLoadout(ADDRESS, 'banner', 'x', session).catch((e) => e)).toMatchObject({ status: 403, message: 'Item not owned' });
  });
});
