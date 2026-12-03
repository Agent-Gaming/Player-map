// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameContextProvider } from './GameContext';
import { fetchAtomDetails, resetAtomDetailsCache } from '../api/fetchAtomDetails';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const N = 25;
const ids = Array.from({ length: N }, (_, i) => `0x${i.toString(16).padStart(64, '0')}`);
let graphqlCalls: { ids: string[] }[];
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  resetAtomDetailsCache();
  graphqlCalls = [];
  localStorage.clear();
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(String(init.body));
    graphqlCalls.push({ ids: variables.ids ?? [variables.atomId] });
    const atoms = (variables.ids as string[]).map((id) => ({ term_id: id, label: `L-${id.slice(-2)}`, image: '', type: 'Thing', creator_id: 'c' }));
    return new Response(JSON.stringify({ data: { atoms, terms: [] } }), { status: 200 });
  });
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

// Host that re-renders many times and passes a FRESH `games` array each time (like Object.values(...) in apps/app).
let rerender: () => void;
const Host: React.FC = () => {
  const [, setN] = React.useState(0);
  rerender = () => setN((n) => n + 1);
  const games = [{ atomId: ids[0], claims: ids.slice(1, N - 2).map((atomId) => ({ atomId })), guilds: ids.slice(N - 2).map((atomId) => ({ atomId })) }];
  return <GameContextProvider games={games}><span /></GameContextProvider>;
};

describe('GraphQL request count', () => {
  it('StrictMode + N atoms + 10 parent re-renders with a fresh games array: bounded', async () => {
    await act(async () => { root.render(<React.StrictMode><Host /></React.StrictMode>); });
    await settle();
    for (let i = 0; i < 10; i++) { await act(async () => rerender()); await settle(); }
    // One batched query for all N atoms (StrictMode's second effect run hits the cache / in-flight promise).
    expect(graphqlCalls.length).toBeLessThanOrEqual(2);
    expect(graphqlCalls.flatMap((c) => c.ids).length).toBeLessThanOrEqual(N);
  });

  it('concurrent single-atom callers are coalesced and cached', async () => {
    const results = await Promise.all([...ids.slice(0, 10), ...ids.slice(0, 10)].map((id) => fetchAtomDetails(id)));
    expect(results.every((r) => r?.label)).toBe(true);
    expect(graphqlCalls.length).toBe(1);
    await fetchAtomDetails(ids[0]);
    expect(graphqlCalls.length).toBe(1);
  });

  it('a failed request is not retried in a tight loop', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => { graphqlCalls.push({ ids: [] }); return new Response('{}', { status: 429 }); });
    for (let i = 0; i < 5; i++) await fetchAtomDetails(ids[0]);
    expect(graphqlCalls.length).toBe(1);
  });
});
