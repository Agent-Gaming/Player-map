// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CosmeticsLibraryModal } from './CosmeticsLibraryModal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const mount = async (shopUrl?: string) => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retryDelay: 1 } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <CosmeticsLibraryModal
          isOpen
          address="0xada2c11d2871ecc2c0e8ac3edbd8919fcd133a5c"
          getAccessToken={async () => 'privy-token'}
          draftBanner={null}
          draftBannerDecoration={null}
          draftDecoration={null}
          onSelectBanner={() => {}}
          onSelectBannerDecoration={() => {}}
          onSelectDecoration={() => {}}
          currentBannerId={null}
          currentBannerDecorationId={null}
          currentDecorationId={null}
          reducedMotion={false}
          onClose={() => {}}
          shopUrl={shopUrl}
        />
      </QueryClientProvider>
    );
  });
  // let the query settle
  await act(async () => {
    await new Promise((r) => setTimeout(r, 80));
  });
};

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('CosmeticsLibraryModal', () => {
  it('shows a clear error, not an empty list, when the Worker answers 400 ADDRESS_NOT_LINKED', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ success: false, error: 'ADDRESS_NOT_LINKED' }), { status: 400 }));
    await mount();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toMatch(/isn't linked to your account/i);
    expect(container.textContent).not.toMatch(/don't own any/i);
  });

  it('shows the generic error for any other failure', async () => {
    vi.stubGlobal('fetch', async () => new Response('boom', { status: 500 }));
    await mount();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).not.toMatch(/don't own any/i);
  });

  it('lists the items normally (with the new Banner decorations tab) when all is well', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await mount();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Banner decorations');
  });

  it('shows a Shop link in the header when the host provides a shop URL, and none otherwise', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await mount('/shop');
    const link = container.querySelector('a');
    expect(link?.textContent).toBe('Shop');
    expect(link?.getAttribute('href')).toBe('/shop');
    // same header row as the title, on its right
    expect(link?.parentElement?.querySelector('h2')?.textContent).toBe('Customize profile');

    await act(async () => root.unmount());
    root = createRoot(container);
    await mount();
    expect(container.querySelector('a')).toBeNull();
  });
});
