import { describe, expect, it, vi } from 'vitest';
import { parseEther, toHex, type Hex } from 'viem';

vi.mock('../abi', () => ({ ATOM_CONTRACT_ADDRESS: '0x0000000000000000000000000000000000000001', atomABI: [] }));

import {
  buildRegistrationPlan,
  inspectPlan,
  newAtom,
  submitPlan,
  toTermId,
  type RegistrationPlan,
} from './registrationPlan';
import { planItems } from './planItems';

const WALLET = '0x000000000000000000000000000000000000dEaD';
const ATOM_COST = parseEther('0.1');
const TRIPLE_COST = parseEther('0.1');

const newPlayer = () =>
  buildRegistrationPlan({
    account: newAtom('account-atom', toHex('account')),
    pseudo: newAtom('pseudo-atom', toHex('alice')),
    consent: newAtom('consent-atom', toHex('ipfs://consent')),
    gameId: toTermId(1n),
    guildId: toTermId(2n),
    withFairplay: true,
  });

/** A chain that applies the contract rules used here: terms must exist before they are referenced. */
function fakeChain(existing: Hex[] = [], shares: Hex[] = []) {
  const terms = new Set<string>([toTermId(1n), toTermId(2n), ...existing]);
  const held = new Set<string>(shares);
  const sent: { functionName: string; args: any[]; value: bigint }[] = [];
  let failOn: string | null = null;
  let plan: RegistrationPlan;

  const publicClient = {
    readContract: async ({ functionName, args }: any) => {
      if (functionName === 'getAtomCost') return ATOM_COST;
      if (functionName === 'getTripleCost') return TRIPLE_COST;
      if (functionName === 'isTermCreated') return terms.has(args[0]);
      if (functionName === 'getShares') return held.has(args[1]) ? 1n : 0n;
      throw new Error(functionName);
    },
    simulateContract: async (request: any) => ({ request }),
    waitForTransactionReceipt: async () => ({ status: 'success' }),
  };
  const walletClient = {
    writeContract: async (request: any) => {
      if (request.functionName === failOn) throw new Error('User rejected the request.');
      sent.push(request);
      if (request.functionName === 'createAtoms') {
        for (const atom of plan.atoms) if (request.args[0].includes(atom.data)) terms.add(atom.id);
      }
      if (request.functionName === 'createTriples') {
        const [s, p, o] = request.args;
        for (let i = 0; i < s.length; i++) {
          const triple = plan.triples.find(t => t.subjectId === s[i] && t.predicateId === p[i] && t.objectId === o[i])!;
          for (const ref of [s[i], o[i]]) {
            const isPredefined = !plan.atoms.some(a => a.id === ref) && !plan.triples.some(t => t.id === ref);
            if (!isPredefined && !terms.has(ref)) throw new Error('MultiVault_TermDoesNotExist');
          }
          terms.add(triple.id);
          held.add(triple.id);
        }
      }
      return '0xhash';
    },
  };

  return {
    sent,
    ctx: { publicClient, walletClient, walletAddress: WALLET },
    use: (p: RegistrationPlan) => { plan = p; return p; },
    failOn: (name: string | null) => { failOn = name; },
  };
}

describe('registration plan', () => {
  it('registers a new player in two transactions, parents listed before their nested triples', async () => {
    const chain = fakeChain();
    await submitPlan(chain.use(newPlayer()), chain.ctx);

    expect(chain.sent.map(t => t.functionName)).toEqual(['createAtoms', 'createTriples']);
    expect(chain.sent[0].args[0]).toHaveLength(3);
    expect(chain.sent[1].args[0]).toHaveLength(6);
    expect(chain.sent[0].value).toBe(ATOM_COST * 3n);
    expect(chain.sent[1].value).toBe((TRIPLE_COST + parseEther('0.01')) * 6n);
  });

  it('keeps each call under the 1 TRUST ceiling of the one-click delegation', async () => {
    const chain = fakeChain();
    await submitPlan(chain.use(newPlayer()), chain.ctx);
    for (const tx of chain.sent) expect(tx.value <= parseEther('1')).toBe(true);
  });

  it('after a refused second transaction, a retry sends only the links', async () => {
    const chain = fakeChain();
    const plan = chain.use(newPlayer());
    chain.failOn('createTriples');
    await expect(submitPlan(plan, chain.ctx)).rejects.toThrow('rejected');

    chain.failOn(null);
    await submitPlan(plan, chain.ctx);
    expect(chain.sent.map(t => t.functionName)).toEqual(['createAtoms', 'createTriples']);
  });

  it('does not recreate an existing username atom', async () => {
    const plan = newPlayer();
    const chain = fakeChain([plan.atoms.find(a => a.key === 'pseudo-atom')!.id]);
    await submitPlan(chain.use(plan), chain.ctx);
    expect(chain.sent[0].args[0]).toHaveLength(2);
  });

  it('deposits only on existing vaults without shares, in a third transaction', async () => {
    const plan = newPlayer();
    const [alias, fairplay] = ['alias-triple', 'fairplay'].map(k => plan.triples.find(t => t.key === k)!.id);
    const chain = fakeChain([...plan.atoms.map(a => a.id), alias, fairplay], [alias]);
    await submitPlan(chain.use(plan), chain.ctx);

    expect(chain.sent.map(t => t.functionName)).toEqual(['createTriples', 'depositBatch']);
    expect(chain.sent[1].args[1]).toEqual([fairplay]);
  });

  it('sends nothing when everything is already there', async () => {
    const plan = newPlayer();
    const ids = [...plan.atoms, ...plan.triples].map(t => t.id);
    const chain = fakeChain(ids, ids);
    await submitPlan(chain.use(plan), chain.ctx);
    expect(chain.sent).toEqual([]);
  });

  it('sorts the recap into existing / to create / to deposit', async () => {
    const plan = newPlayer();
    const alias = plan.triples[0].id;
    const chain = fakeChain([...plan.atoms.map(a => a.id), alias]);
    const state = await inspectPlan(plan, chain.ctx);
    const items = planItems(plan, state, { pseudo: 'alice', game: 'Game', guild: 'Guild', fairplay: 'fairplay' });

    expect(items.existing.map(i => i.id)).toEqual(['consent-atom', 'pseudo-atom', 'account-atom']);
    expect(items.toDeposit.map(i => i.id)).toEqual(['alias-triple']);
    expect(items.toCreate).toHaveLength(5);
  });
});
