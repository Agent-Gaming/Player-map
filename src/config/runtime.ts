/**
 * Runtime configuration of the library.
 *
 * The Worker URL is chosen by the host app at runtime (PlayerMapProvider or configure()),
 * never baked at the library's build time.
 */
export interface PlayerMapRuntimeConfig {
  /** Base URL of the Player Map Worker (production, staging or local). */
  workerUrl?: string;
  /** Base URL of the cosmetics assets (reserved, not read yet). */
  assetsBaseUrl?: string;
}

export const DEFAULT_WORKER_URL = 'https://api.playermap.box';

let workerBase: string | null = null;
let assetsBase: string | null = null;
let warned = false;

const clean = (url: string): string => url.trim().replace(/\/+$/, '');

/** Sets the runtime config. Idempotent. An empty or missing value keeps the current one. */
export function setRuntimeConfig(config: PlayerMapRuntimeConfig): void {
  if (config.workerUrl && config.workerUrl.trim()) workerBase = clean(config.workerUrl);
  if (config.assetsBaseUrl && config.assetsBaseUrl.trim()) assetsBase = clean(config.assetsBaseUrl);
}

/** Worker base URL, without trailing slash. Falls back to the production Worker. */
export function getWorkerBase(): string {
  if (workerBase) return workerBase;
  if (!warned && typeof process !== 'undefined' && process.env.NODE_ENV !== 'production') {
    warned = true;
    console.warn(
      `[player-map] No Worker URL configured: using the production default (${DEFAULT_WORKER_URL}). ` +
        'Wrap your app in <PlayerMapProvider config={{ workerUrl }}> or call configure({ workerUrl }).',
    );
  }
  return DEFAULT_WORKER_URL;
}

export function getAssetsBase(): string | null {
  return assetsBase;
}

/** Test helper. */
export function resetRuntimeConfig(): void {
  workerBase = null;
  assetsBase = null;
  warned = false;
}
