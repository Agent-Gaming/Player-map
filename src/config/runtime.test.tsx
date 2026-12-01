// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerMapProvider } from './PlayerMapProvider';
import { initConfig } from '../utils/config';
import { DEFAULT_WORKER_URL, resetRuntimeConfig, setRuntimeConfig as configure } from './runtime';
import { fetchMissions } from '../missions/shared/missionsApi';
import { fetchLibrary, fetchLoadout } from '../missions/global/cosmetics/cosmeticsLoadoutApi';
import { workerUrl } from '../lib/workerClient';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ADDR = '0xada2c11d2871ecc2c0e8ac3edbd8919fcd133a5c';
let urls: string[];

beforeEach(() => {
  resetRuntimeConfig();
  urls = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify({ items: [], missions: [] }), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const callAll = async () => {
  await fetchMissions(ADDR).catch(() => {});
  await fetchLoadout(ADDR).catch(() => {});
  await fetchLibrary(ADDR, async () => 'token').catch(() => {});
};

describe('runtime Worker URL', () => {
  it('unconfigured: production default, one dev warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await callAll();
    expect(DEFAULT_WORKER_URL).toBe('https://api.playermap.box');
    expect(urls.length).toBe(3);
    for (const u of urls) expect(u.startsWith('https://api.playermap.box/api/player/')).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('provider: custom URL used by missions, cosmetics loadout and library', async () => {
    let root: Root;
    const el = document.createElement('div');
    await act(async () => {
      root = createRoot(el);
      root.render(
        <React.StrictMode>
          <PlayerMapProvider config={{ workerUrl: 'https://staging.example.test/' }}>
            <span />
          </PlayerMapProvider>
        </React.StrictMode>,
      );
    });
    await callAll();
    expect(urls).toEqual([
      `https://staging.example.test/api/player/${ADDR}/missions`,
      `https://staging.example.test/api/player/${ADDR}/cosmetics/loadout`,
      `https://staging.example.test/api/player/${ADDR}/cosmetics/library`,
    ]);
    await act(async () => root.unmount());
  });

  it('configure(): works for non-React callers, trailing slash trimmed', () => {
    configure({ workerUrl: 'http://localhost:8787///' });
    expect(workerUrl('/x')).toBe('http://localhost:8787/x');
  });

  it('deprecated init({ apiUrl }) (initConfig) maps to workerUrl', () => {
    initConfig({ apiUrl: 'https://legacy.example.test' });
    expect(workerUrl('/x')).toBe('https://legacy.example.test/x');
  });

  it('discordsays.com keeps the /.proxy branch', () => {
    configure({ workerUrl: 'https://staging.example.test' });
    vi.stubGlobal('location', { hostname: 'abc.discordsays.com', origin: 'https://abc.discordsays.com' });
    expect(workerUrl('/x')).toBe('https://abc.discordsays.com/.proxy/x');
  });
});
