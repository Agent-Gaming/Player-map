// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useClaimMission } from './useClaimMission';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ADDRESS = '0xada2c11d2871ecc2c0e8ac3edbd8919fcd133a5c';
let container: HTMLDivElement;
let root: Root;
let missionFetches = 0;
let claim: (id: string) => void;
let onRewards = vi.fn();
let state: { isError: boolean; isPending: boolean; error: Error | null };

// Harness: a missions query (counts its fetches) next to the claim mutation, like the Missions panels.
const Harness: React.FC = () => {
  const { data } = useQuery({ queryKey: ['missions', ADDRESS], queryFn: async () => ++missionFetches, staleTime: 60_000 });
  const m = useClaimMission({ address: ADDRESS, getAccessToken: async () => 'token', onRewards });
  claim = m.mutate;
  state = { isError: m.isError, isPending: m.isPending, error: m.error };
  return <span data-fetches={data} />;
};

const mount = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);
  });
};
const press = async (status: number, body: unknown = {}) => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));
  await act(async () => {
    claim('player-votes');
    await new Promise((r) => setTimeout(r, 20));
  });
};

beforeEach(() => {
  missionFetches = 0;
  onRewards = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('useClaimMission', () => {
  it('a 409 (double click, two tabs) is not an error: no error state, and the missions are refetched', async () => {
    await mount();
    expect(missionFetches).toBe(1);
    await press(409, { error: 'Mission already claimed' });
    expect(state.isError).toBe(false);
    expect(state.error).toBeNull();
    expect(missionFetches).toBe(2); // refetched: the panel shows the up-to-date state
  });

  it('a successful claim refetches the missions too', async () => {
    await mount();
    await press(200, { claimed: true, xpAwarded: 100, totalXp: 100 });
    expect(state.isError).toBe(false);
    expect(missionFetches).toBe(2);
  });

  it('other failures stay errors the player sees, and do not refetch', async () => {
    await mount();
    await press(400, { error: 'Mission not claimable' });
    expect(state.isError).toBe(true);
    expect(state.error?.message).toBe('Mission not claimable');
    expect(missionFetches).toBe(1);
    await press(429, { error: 'Too many requests' });
    expect(state.error?.message).toBe('Too many requests');
  });

  const reward = { type: 'cosmetic', rule_id: 1, cosmetic_id: 'a', slot: 'banner_decoration', name: 'A', asset_url: 'u', asset_url_static: 's' };

  it('rewards in the response: onRewards is called with them', async () => {
    await mount();
    await press(200, { claimed: true, xpAwarded: 10, totalXp: 10, rewards: [reward] });
    expect(onRewards).toHaveBeenCalledWith([reward]);
  });

  it('empty rewards, or an old Worker without the field: no call, no error', async () => {
    await mount();
    await press(200, { claimed: true, xpAwarded: 10, totalXp: 10, rewards: [] });
    await press(200, { claimed: true, xpAwarded: 10, totalXp: 20 });
    expect(onRewards).not.toHaveBeenCalled();
    expect(state.isError).toBe(false);
  });

  it('a duplicate claim (409) reveals nothing', async () => {
    await mount();
    await press(409, { error: 'already claimed' });
    expect(onRewards).not.toHaveBeenCalled();
  });
});
