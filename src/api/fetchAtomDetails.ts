import { Network, API_URLS } from '../hooks/useAtomData';
import { ipfsToHttpUrl, isIpfsUrl } from '../utils/pinata';
import { filterAtomImage } from '../config/atomFiltering';

// Interface pour les détails d'un atom
export interface AtomDetails {
  term_id: string;
  image: string;
  label: string;
  emoji: string;
  type: string;
  creator_id: string;
  value?: {
    person?: {
      description: string;
    };
    organization?: {
      description: string;
    };
    thing?: {
      description: string;
    };
    book?: {
      description: string;
    };
  };
  term?: {
    total_market_cap: number;
  };
}

// ── Fetch Atom Details: batched + cached ─────────────────────────────────────
// Every caller asks for ONE atom, but many components ask in the same tick (game registry, sidebar, labels...).
// Requests are coalesced into a single GraphQL query (`term_id _in [...]`, atoms + terms together), and the result is
// cached per atom id: concurrent callers share one in-flight promise, successes live CACHE_TTL_MS, failures
// only FAILURE_TTL_MS (so an error is retried, but never in a tight loop).
const BATCH_WINDOW_MS = 10;
const BATCH_MAX = 50;
const CACHE_TTL_MS = 60_000;
const FAILURE_TTL_MS = 5_000;

const BATCH_QUERY = `
  query GetAtoms($ids: [String!]!) {
    atoms(where: { term_id: { _in: $ids } }) {
      term_id
      image
      label
      emoji
      type
      creator_id
      data
      value {
        person { description }
        organization { description }
        thing { description }
        book { description }
      }
    }
    terms(where: { id: { _in: $ids } }) {
      id
      total_market_cap
    }
  }
`;

interface Pending {
  id: string;
  resolve: (v: AtomDetails | null) => void;
}
interface Entry {
  promise: Promise<AtomDetails | null>;
  expiresAt: number;
}

const cache = new Map<string, Entry>();
const queues = new Map<Network, { items: Pending[]; timer: ReturnType<typeof setTimeout> | null }>();

/** Test helper. */
export const resetAtomDetailsCache = (): void => {
  cache.clear();
  queues.clear();
};

const toDetails = (atom: any, term: any): AtomDetails | null => {
  const imageUrl = atom.image && isIpfsUrl(atom.image) ? ipfsToHttpUrl(atom.image) : atom.image;
  const result = {
    ...atom,
    image: imageUrl,
    term: term ? { total_market_cap: term.total_market_cap } : undefined,
    value: atom.value || undefined,
  } as AtomDetails;
  // Appliquer le filtre de vérification pour les images
  return filterAtomImage(result);
};

async function runBatch(network: Network, items: Pending[]): Promise<void> {
  const ids = Array.from(new Set(items.map((i) => i.id)));
  try {
    const response = await fetch(API_URLS[network], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: BATCH_QUERY, variables: { ids } }),
    });
    if (!response.ok) throw new Error(`GraphQL ${response.status}`);
    const json = await response.json();
    if (json.errors?.length && !json.data) throw new Error(json.errors[0]?.message ?? 'GraphQL error');
    const atoms: any[] = json.data?.atoms ?? [];
    const terms: any[] = json.data?.terms ?? [];
    for (const item of items) {
      const atom = atoms.find((a) => a.term_id === item.id);
      const term = terms.find((t) => t.id === item.id);
      item.resolve(atom ? toDetails(atom, term) : null);
    }
  } catch (error) {
    console.error('Error fetching atom details:', error);
    for (const item of items) {
      cache.set(`${network}:${item.id}`, { promise: Promise.resolve(null), expiresAt: Date.now() + FAILURE_TTL_MS });
      item.resolve(null);
    }
  }
}

function flush(network: Network): void {
  const q = queues.get(network);
  if (!q) return;
  queues.delete(network);
  if (q.timer) clearTimeout(q.timer);
  for (let i = 0; i < q.items.length; i += BATCH_MAX) void runBatch(network, q.items.slice(i, i + BATCH_MAX));
}

// Fetch Atom Details
export const fetchAtomDetails = (atomId: string, network: Network = Network.MAINNET): Promise<AtomDetails | null> => {
  const key = `${network}:${atomId}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.promise;

  const promise = new Promise<AtomDetails | null>((resolve) => {
    let q = queues.get(network);
    if (!q) {
      q = { items: [], timer: null };
      queues.set(network, q);
      q.timer = setTimeout(() => flush(network), BATCH_WINDOW_MS);
    }
    q.items.push({ id: atomId, resolve });
  });
  cache.set(key, { promise, expiresAt: Date.now() + CACHE_TTL_MS });
  return promise;
};
