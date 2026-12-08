// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerMapHome from './PlayerMapHome';

const GAME = { atomId: '0x1', label: 'Boss Fighters', imageUrl: 'https://img.test/game.png', claims: [], guilds: [] };

const register = vi.fn();
const submit = vi.fn();
const inspect = vi.fn();
const done = vi.fn();

vi.mock('./contexts/GameContext', () => ({
  useGameContext: () => ({ games: [GAME], activeGame: GAME, setActiveGameId: vi.fn() }),
}));
vi.mock('./hooks/usePlayerAliases', () => ({
  usePlayerAliases: () => ({ aliases: [], playerAtomId: '', isLoading: false }),
}));
vi.mock('./hooks/useRegisterPlayer', () => ({
  useRegisterPlayer: () => {
    const [step] = useState('success');
    return { register, submit, inspect, reset: vi.fn(), step, errorText: (e: Error) => e.message };
  },
}));
vi.mock('./shared/hooks/useNetworkCheck', () => ({ useNetworkCheck: () => ({ isCorrectNetwork: true }) }));
vi.mock('./api/fetchPlayerAliases', () => ({ fetchAccountConsent: vi.fn() }));
vi.mock('./api/fetchAtomDetails', () => ({ fetchAtomDetails: vi.fn() }));
vi.mock('./hooks/useAtomData', () => ({ Network: { MAINNET: 'mainnet' } }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const term = (key: string) => ({ key, id: key });
const PLAN = {
  atoms: [term('pseudo-atom'), term('account-atom')],
  triples: [term('alias-triple'), term('game-nested')],
};
const ALL_MISSING = { missingAtoms: PLAN.atoms, missingTriples: PLAN.triples, deposits: [] };

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  register.mockResolvedValue({ plan: PLAN, state: ALL_MISSING });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (text: string) =>
  Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(text))!;
const click = async (text: string) => { await act(async () => { button(text).click(); }); };

async function fillAndValidate() {
  act(() => root.render(<PlayerMapHome walletAddress="0xabc" onRegistrationComplete={done} />));
  await click('CREATE YOUR PLAYER');
  const input = host.querySelector<HTMLInputElement>('input[placeholder="Username"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'alice');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  for (const box of Array.from(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))) {
    act(() => box.click());
  }
  await click('VALIDATE');
}

describe('player creation flow', () => {
  it('shows one recap before any transaction, then completes', async () => {
    await fillAndValidate();

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ pseudo: 'alice', gameId: '0x1' }));
    expect(submit).not.toHaveBeenCalled();
    expect(host.textContent).toContain('2 transactions to confirm');
    expect(host.querySelector('img[alt="Boss Fighters"]')?.getAttribute('src')).toBe('https://img.test/game.png');
    expect(host.querySelector('img[alt="terms"], img[alt="alice"]')?.getAttribute('src')).toContain('svg');
    const profileChip = Array.from(host.querySelectorAll('span')).find(s => s.textContent === 'Profil_ID')!;
    expect(profileChip.parentElement!.children).toHaveLength(1); // name only, no circle

    await click('Validate (4)');
    expect(submit).toHaveBeenCalledWith(PLAN, expect.any(Function));
    expect(host.textContent).toContain('Profile complete!');
    expect(done).toHaveBeenCalled();
  });

  it('on a failed transaction, keeps what went through and offers to retry the rest', async () => {
    submit.mockRejectedValueOnce(new Error('User rejected the request.'));
    inspect.mockResolvedValue({ missingAtoms: [], missingTriples: PLAN.triples, deposits: [] });
    await fillAndValidate();
    await click('Validate (4)');

    expect(host.textContent).toContain('User rejected the request.');
    expect(host.textContent).toContain('1 transaction to confirm');

    await click('Retry');
    expect(host.textContent).toContain('Profile complete!');
    expect(register).toHaveBeenCalledTimes(1);
  });
});
