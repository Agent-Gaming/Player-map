import { calculateAtomId, calculateTripleId } from '@0xintuition/sdk';
import { parseEther, toHex, type Address, type Hex } from 'viem';
import { ATOM_CONTRACT_ADDRESS, atomABI } from '../abi';
import { ATOMS, PREDICATES } from '../utils/constants';

/**
 * Player registration as at most two creation transactions.
 *
 * Every id is known before anything is sent (atom id = hash of its data, triple id = hash of its three
 * terms), so all atoms go into one createAtoms call and all triples into one createTriples call. Within
 * that call a triple may use as its subject a triple listed before it: keep parents first.
 */

export type AtomKey = 'consent-atom' | 'pseudo-atom' | 'account-atom';
export type TripleKey =
  | 'alias-triple'
  | 'accepted-triple'
  | 'guild-nested'
  | 'game-nested'
  | 'fairplay'
  | 'context-nested';
export type PlanKey = AtomKey | TripleKey;

export interface PlannedAtom {
  key: AtomKey;
  id: Hex;
  /** Absent for an atom that is already on-chain (nothing to create). */
  data?: Hex;
}

export interface PlannedTriple {
  key: TripleKey;
  id: Hex;
  subjectId: Hex;
  predicateId: Hex;
  objectId: Hex;
  /** The player must hold shares: deposit if the triple already exists without them. */
  needsPosition: boolean;
}

export interface RegistrationPlan {
  atoms: PlannedAtom[];
  triples: PlannedTriple[];
}

export interface PlanState {
  missingAtoms: PlannedAtom[];
  missingTriples: PlannedTriple[];
  deposits: PlannedTriple[];
}

export interface ChainContext {
  walletClient: any;
  publicClient: any;
  walletAddress: string;
}

export type TxKind = 'atoms' | 'triples' | 'deposit';
export type TxListener = (kind: TxKind, keys: PlanKey[], status: 'pending' | 'done') => void;

/** Stake added on top of the creation cost of each triple, and deposited on existing ones. */
export const STAKE_PER_VAULT = parseEther('0.01');
const CURVE_ID = 1n;

export const toTermId = (id: string | bigint): Hex => toHex(BigInt(id), { size: 32 });

export const newAtom = (key: AtomKey, data: Hex): PlannedAtom => ({ key, data, id: calculateAtomId(data) as Hex });
export const knownAtom = (key: AtomKey, id: string): PlannedAtom => ({ key, id: toTermId(id) });

export interface PlanInput {
  account: PlannedAtom;
  pseudo: PlannedAtom;
  consent?: PlannedAtom;
  gameId: string;
  guildId?: string;
  withFairplay: boolean;
  /** Id of an alias triple that is already on-chain. */
  aliasTripleId?: string;
}

export function buildRegistrationPlan(input: PlanInput): RegistrationPlan {
  const { account, pseudo, consent, gameId, guildId, withFairplay, aliasTripleId } = input;
  const triples: PlannedTriple[] = [];
  const add = (key: TripleKey, s: string, p: string, o: string, needsPosition = true, knownId?: string) => {
    const subjectId = toTermId(s);
    const predicateId = toTermId(p);
    const objectId = toTermId(o);
    const id = knownId ? toTermId(knownId) : (calculateTripleId(subjectId, predicateId, objectId) as Hex);
    triples.push({ key, id, subjectId, predicateId, objectId, needsPosition });
    return id;
  };

  const alias = add('alias-triple', account.id, PREDICATES.HAS_ALIAS, pseudo.id, true, aliasTripleId);
  if (consent) add('accepted-triple', account.id, PREDICATES.ACCEPTED, consent.id, false);
  if (guildId) add('guild-nested', alias, PREDICATES.IS_MEMBER_OF, guildId);
  add('game-nested', alias, PREDICATES.IS_PLAYER_OF, gameId);
  if (withFairplay) {
    const fairplay = add('fairplay', account.id, PREDICATES.IS, ATOMS.FAIRPLAY);
    add('context-nested', fairplay, PREDICATES.IN, gameId);
  }

  return { atoms: [...(consent ? [consent] : []), pseudo, account], triples };
}

const read = (ctx: ChainContext, functionName: string, args: unknown[] = []) =>
  ctx.publicClient.readContract({ address: ATOM_CONTRACT_ADDRESS as Address, abi: atomABI, functionName, args });

/** Reads the chain (not the indexer, which lags) to find what is left to do. */
export async function inspectPlan(plan: RegistrationPlan, ctx: ChainContext): Promise<PlanState> {
  const exists = (id: Hex) => read(ctx, 'isTermCreated', [id]) as Promise<boolean>;
  const atomExists = await Promise.all(plan.atoms.map((a) => exists(a.id)));
  const tripleExists = await Promise.all(plan.triples.map((t) => exists(t.id)));

  const missingAtoms = plan.atoms.filter((_, i) => !atomExists[i]);
  const unknown = missingAtoms.find((a) => !a.data);
  if (unknown) throw new Error(`The ${unknown.key} ${unknown.id} was not found on-chain.`);

  const held = plan.triples.filter((t, i) => tripleExists[i] && t.needsPosition);
  const shares = await Promise.all(
    held.map((t) => read(ctx, 'getShares', [ctx.walletAddress, t.id, CURVE_ID]) as Promise<bigint>),
  );

  return {
    missingAtoms,
    missingTriples: plan.triples.filter((_, i) => !tripleExists[i]),
    deposits: held.filter((_, i) => shares[i] === 0n),
  };
}

async function send(ctx: ChainContext, functionName: string, args: unknown[], value: bigint, gas?: bigint) {
  const { request } = await ctx.publicClient.simulateContract({
    account: ctx.walletClient.account ?? ctx.walletAddress,
    address: ATOM_CONTRACT_ADDRESS as Address,
    abi: atomABI,
    functionName,
    args,
    value,
  });
  const hash = await ctx.walletClient.writeContract(gas ? { ...request, gas } : request);
  // A relaying wallet client reports lost or replaced transactions itself: prefer its receipt.
  const source = ctx.walletClient.waitForTransactionReceipt ? ctx.walletClient : ctx.publicClient;
  const receipt = await source.waitForTransactionReceipt({ hash });
  if (receipt?.status === 'reverted') throw new Error('Transaction reverted on-chain.');
}

/**
 * Sends what is still missing: at most createAtoms, createTriples, and a depositBatch when some vaults
 * already existed. Safe to call again after a failure: the chain is read first.
 */
export async function submitPlan(plan: RegistrationPlan, ctx: ChainContext, onTx?: TxListener): Promise<void> {
  const { missingAtoms, missingTriples, deposits } = await inspectPlan(plan, ctx);

  if (missingAtoms.length > 0) {
    const cost = (await read(ctx, 'getAtomCost')) as bigint;
    const minAccount = BigInt(import.meta.env.VITE_VALUE_PER_ATOM || '10000000000000000');
    const assets = missingAtoms.map((a) => (a.key === 'account-atom' && minAccount > cost ? minAccount : cost));
    const keys = missingAtoms.map((a) => a.key);
    onTx?.('atoms', keys, 'pending');
    await send(ctx, 'createAtoms', [missingAtoms.map((a) => a.data), assets], assets.reduce((s, v) => s + v, 0n));
    onTx?.('atoms', keys, 'done');
  }

  if (missingTriples.length > 0) {
    const perTriple = ((await read(ctx, 'getTripleCost')) as bigint) + STAKE_PER_VAULT;
    const keys = missingTriples.map((t) => t.key);
    onTx?.('triples', keys, 'pending');
    await send(
      ctx,
      'createTriples',
      [
        missingTriples.map((t) => t.subjectId),
        missingTriples.map((t) => t.predicateId),
        missingTriples.map((t) => t.objectId),
        missingTriples.map(() => perTriple),
      ],
      perTriple * BigInt(missingTriples.length),
    );
    onTx?.('triples', keys, 'done');
  }

  if (deposits.length > 0) {
    const keys = deposits.map((t) => t.key);
    onTx?.('deposit', keys, 'pending');
    await send(
      ctx,
      'depositBatch',
      [
        ctx.walletAddress,
        deposits.map((t) => t.id),
        deposits.map(() => CURVE_ID),
        deposits.map(() => STAKE_PER_VAULT),
        deposits.map(() => 0n), // minShares
      ],
      STAKE_PER_VAULT * BigInt(deposits.length),
      300000n * BigInt(deposits.length),
    );
    onTx?.('deposit', keys, 'done');
  }
}
