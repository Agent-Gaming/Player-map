// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerMapHome from './PlayerMapHome';

const GAMES = [
  { atomId: '0x1', label: 'Boss Fighters', claims: [], guilds: [{ atomId: '0xg1', label: 'Guild One' }] },
  { atomId: '0x2', label: 'Spell Casters', claims: [], guilds: [] },
];
let games = GAMES;
let useGames: () => unknown;

vi.mock('./contexts/GameContext', () => ({ useGameContext: () => useGames() }));
vi.mock('./hooks/usePlayerAliases', () => ({
  usePlayerAliases: () => ({ aliases: [], playerAtomId: undefined, isLoading: false }),
}));
vi.mock('./hooks/useRegisterPlayer', () => ({
  useRegisterPlayer: () => ({ register: vi.fn(), reset: vi.fn(), step: 'idle' }),
}));
vi.mock('./hooks/useBatchCreateTriple', () => ({ useBatchCreateTriple: () => ({}) }));
vi.mock('./shared/hooks/useNetworkCheck', () => ({ useNetworkCheck: () => ({ isCorrectNetwork: true }) }));
vi.mock('./api/fetchPlayerAliases', () => ({ fetchAccountConsent: vi.fn(), fetchFirstClaimTripleId: vi.fn() }));
vi.mock('./api/fetchAtomDetails', () => ({ fetchAtomDetails: vi.fn() }));
vi.mock('./hooks/useAtomData', () => ({ Network: { MAINNET: 'mainnet' }, API_URLS: {} }));
vi.mock('./PlayerCreationProgress', () => ({ default: () => null }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  games = GAMES;
  useGames = () => {
    const [id, setActiveGameId] = useState(games[0].atomId);
    return { games, activeGame: games.find(g => g.atomId === id), setActiveGameId };
  };
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function openForm() {
  act(() => root.render(<PlayerMapHome walletAddress="0xabc" />));
  const create = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('CREATE YOUR PLAYER'))!;
  act(() => create.click());
}

function select(el: HTMLSelectElement, value: string) {
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const gameSelect = () => host.querySelector<HTMLSelectElement>('#playermap-game');
const guildSelect = () => Array.from(host.querySelectorAll('select')).find(s => s.id !== 'playermap-game');

describe('player creation: game choice', () => {
  it('lists every game and follows the choice', () => {
    openForm();
    expect(Array.from(gameSelect()!.options).map(o => o.textContent)).toEqual(['Boss Fighters', 'Spell Casters']);
    expect(guildSelect()).toBeDefined();

    select(gameSelect()!, '0x2');
    expect(gameSelect()!.value).toBe('0x2');
    expect(guildSelect()).toBeUndefined();
  });

  it('forgets the guild picked for the previous game', () => {
    openForm();
    select(guildSelect()!, '0xg1');
    select(gameSelect()!, '0x2');
    select(gameSelect()!, '0x1');
    expect(guildSelect()!.value).toBe('');
  });

  it('shows no choice when there is a single game', () => {
    games = [GAMES[0]];
    openForm();
    expect(gameSelect()).toBeNull();
  });
});
