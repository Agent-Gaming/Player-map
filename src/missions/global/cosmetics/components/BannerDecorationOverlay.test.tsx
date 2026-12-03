// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BannerDecorationOverlay } from './BannerDecorationOverlay';
import type { CosmeticItem, LoadoutResponse } from '../cosmeticsLoadoutApi';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (id: string): CosmeticItem => ({
  id,
  slot: 'banner_decoration',
  name: `Item ${id}`,
  src: `https://assets.example/${id}.webp`,
  src_static: `https://assets.example/${id}.png`,
});

let container: HTMLDivElement;
let root: Root;

const render = (decoration: CosmeticItem | null | undefined, reducedMotion = false) =>
  act(() => {
    root.render(<BannerDecorationOverlay decoration={decoration} reducedMotion={reducedMotion} className="overlay" />);
  });
const img = () => container.querySelector('img');
const fail = (el: Element | null) => act(() => void el?.dispatchEvent(new Event('error')));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('BannerDecorationOverlay', () => {
  it('renders nothing for an empty slot (null or undefined)', () => {
    render(null);
    expect(container.innerHTML).toBe('');
    render(undefined);
    expect(container.innerHTML).toBe('');
  });

  it('renders the animated asset for an equipped slot, as a decorative non-interactive layer', () => {
    render(item('gold'));
    expect(img()?.getAttribute('src')).toBe('https://assets.example/gold.webp');
    expect(img()?.getAttribute('aria-hidden')).toBe('true');
    expect(img()?.getAttribute('alt')).toBe('');
    expect(img()?.className).toBe('overlay'); // positioned / pointer-events: none by the profile's CSS class
  });

  it('uses the static asset under prefers-reduced-motion', () => {
    render(item('gold'), true);
    expect(img()?.getAttribute('src')).toBe('https://assets.example/gold.png');
  });

  it('falls back to the static asset when the animated one fails to load, then hides if that fails too', () => {
    render(item('gold'));
    fail(img());
    expect(img()?.getAttribute('src')).toBe('https://assets.example/gold.png');
    fail(img());
    expect(img()).toBeNull(); // never a broken-image icon
  });

  it('a failure of one item does not stick to the next one', () => {
    render(item('a'));
    fail(img());
    fail(img());
    expect(img()).toBeNull();
    render(item('b'));
    expect(img()?.getAttribute('src')).toBe('https://assets.example/b.webp');
  });

  it('unequipping removes the layer', () => {
    render(item('gold'));
    expect(img()).not.toBeNull();
    render(null);
    expect(img()).toBeNull();
  });

  it('is backward compatible with a Worker response that has no banner_decoration field', () => {
    const olderWorker: LoadoutResponse = { badge: null, banner: null, avatar_decoration: null, default_banner_url: 'x' };
    expect(() => render(olderWorker.banner_decoration)).not.toThrow();
    expect(container.innerHTML).toBe('');
  });
});
