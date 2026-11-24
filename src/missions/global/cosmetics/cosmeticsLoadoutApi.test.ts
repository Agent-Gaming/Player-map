import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLoadout } from './cosmeticsLoadoutApi';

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
