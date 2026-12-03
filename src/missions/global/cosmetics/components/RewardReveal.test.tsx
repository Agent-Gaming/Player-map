// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClaimReward } from '../../../shared/claimApi';
import { readSeenIds } from '../cosmeticsNew';
import { useRewardQueue } from '../useRewardQueue';
import { RewardReveal } from './RewardReveal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ADDRESS = '0xada2c11d2871ecc2c0e8ac3edbd8919fcd133a5c';
const deco = (id: string, slot: ClaimReward['slot'] = 'banner_decoration'): ClaimReward => ({
  type: 'cosmetic',
  rule_id: 1,
  cosmetic_id: id,
  slot,
  name: `Name ${id}`,
  asset_url: `https://assets.test/${id}.webp`,
  asset_url_static: `https://assets.test/${id}.png`,
});

let container: HTMLDivElement;
let root: Root;
let puts: { url: string; headers: Record<string, string>; body: any }[];
let putStatus: number;

const stubEnv = (reduced: boolean) => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduced && q.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
};

beforeEach(() => {
  puts = [];
  putStatus = 200;
  localStorage.clear();
  stubEnv(false);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      puts.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(putStatus === 200 ? { slot: 'x', item_id: 'y' } : { error: 'BOOM', message: 'Equip failed on the server' }), { status: putStatus });
    }
    return new Response(JSON.stringify({ badge: null, banner: null, avatar_decoration: null, default_banner_url: 'https://assets.test/default_banner.png' }), { status: 200 });
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

// Same shape as the panels: a queue fed by the claim, one reveal at a time.
const Harness: React.FC<{ initial: ClaimReward[] }> = ({ initial }) => {
  const q = useRewardQueue();
  const started = React.useRef(false);
  if (!started.current) {
    started.current = true;
    q.push(initial);
  }
  return q.current ? (
    <RewardReveal key={q.current.cosmetic_id} reward={q.current} remaining={q.remaining} address={ADDRESS} getAccessToken={async () => 'tok'} avatarUrl="https://assets.test/me.png" onDone={q.next} />
  ) : (
    <span data-testid="done" />
  );
};

const mount = async (rewards: ClaimReward[]) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}><React.StrictMode><Harness initial={rewards} /></React.StrictMode></QueryClientProvider>);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50)); // let the loadout query settle
  });
};
const dialog = () => document.body.querySelector('[role="dialog"]') as HTMLElement | null;
const button = (label: string) => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
const click = async (label: string) => {
  await act(async () => {
    button(label).click();
    await new Promise((r) => setTimeout(r, 20));
  });
};

describe('RewardReveal', () => {
  it('shows one reward: labelled dialog, name, "Mission reward", the decoration over the current banner', async () => {
    await mount([deco('a')]);
    const d = dialog()!;
    expect(d).not.toBeNull();
    expect(d.getAttribute('aria-modal')).toBe('true');
    const label = document.getElementById(d.getAttribute('aria-labelledby')!);
    expect(label?.textContent).toBe('Name a');
    expect(d.textContent).toContain('Mission reward');
    const srcs = Array.from(d.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    expect(srcs).toContain('https://assets.test/default_banner.png'); // the player's current banner
    expect(srcs).toContain('https://assets.test/a.webp'); // animated asset
  });

  it('Equip now: PUT loadout for the slot with the X-Player-Address header, then closes', async () => {
    await mount([deco('a', 'avatar_decoration')]);
    await click('Equip now');
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toContain(`/api/player/${ADDRESS}/cosmetics/loadout`);
    expect(puts[0].body).toEqual({ slot: 'avatar_decoration', item_id: 'a' });
    expect(puts[0].headers['X-Player-Address']).toBe(ADDRESS);
    expect(puts[0].headers.Authorization).toBe('Bearer tok');
    expect(dialog()).toBeNull();
  });

  it('Equip failure: inline error, the dialog stays, nothing is closed', async () => {
    putStatus = 500;
    await mount([deco('a')]);
    await click('Equip now');
    expect(dialog()).not.toBeNull();
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('Equip failed on the server');
  });

  it('Later closes without calling the API', async () => {
    await mount([deco('a')]);
    await click('Later');
    expect(dialog()).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it('Escape = Later', async () => {
    await mount([deco('a')]);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(dialog()).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it('two rewards: shown one after another, Equip then Later each move to the next', async () => {
    await mount([deco('a'), deco('b', 'avatar_decoration')]);
    expect(dialog()!.textContent).toContain('Name a');
    expect(dialog()!.textContent).toContain('1 more reward');
    await click('Equip now');
    expect(puts.map((p) => p.body.item_id)).toEqual(['a']);
    expect(dialog()!.textContent).toContain('Name b');
    await click('Later');
    expect(dialog()).toBeNull();
    expect(puts).toHaveLength(1);
  });

  it('marks the revealed items as seen (no "New" badge afterwards)', async () => {
    await mount([deco('a'), deco('b')]);
    expect([...readSeenIds(ADDRESS)].sort()).toEqual(['a']);
    await click('Later');
    expect([...readSeenIds(ADDRESS)].sort()).toEqual(['a', 'b']);
  });

  it('reduced motion: static asset, no entrance animation class', async () => {
    stubEnv(true);
    await mount([deco('a')]);
    const srcs = Array.from(dialog()!.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    expect(srcs).toContain('https://assets.test/a.png');
    expect(srcs).not.toContain('https://assets.test/a.webp');
    expect(dialog()!.className).not.toMatch(/animated/);
  });

  it('is rendered in a portal on <body>, outside the host panel (so it sits over the missions popup)', async () => {
    await mount([deco('a')]);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(dialog()!.closest('[data-testid="reward-reveal-backdrop"]')!.parentElement).toBe(document.body);
  });

  it('animated by default (entrance class present)', async () => {
    await mount([deco('a')]);
    expect(dialog()!.className).toMatch(/animated/);
  });

  it('focus is trapped: Tab from the last button wraps to the first, Shift+Tab the other way', async () => {
    await mount([deco('a')]);
    const equip = button('Equip now');
    const later = button('Later');
    expect(document.activeElement).toBe(equip);
    later.focus();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(equip);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(later);
  });
});
