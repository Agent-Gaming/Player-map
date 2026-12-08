import { useRef, useState } from 'react';
import { calculateAtomId } from '@0xintuition/sdk';
import { getAddress, keccak256, toBytes, toHex, type Hex } from 'viem';
import { Network } from './useAtomData';
import { IdentityCreationStep } from '../types/alias';
import { pinJsonUri, pinThingUri } from './useAtomCreation';
import { fetchAccountAtom } from '../api/fetchPlayerAliases';
import { uploadToPinata } from '../utils/pinata';
import { ATOM_CONTRACT_ADDRESS, atomABI } from '../abi';
import {
  buildRegistrationPlan,
  inspectPlan,
  knownAtom,
  newAtom,
  submitPlan,
  type ChainContext,
  type PlannedAtom,
  type PlanState,
  type RegistrationPlan,
  type TxListener,
} from '../registration/registrationPlan';

interface UseRegisterPlayerProps {
  walletConnected?: any;
  walletAddress?: string;
  publicClient?: any;
  network?: Network;
  chainId?: number; // for the EIP-712 domain
}

export interface RegisterInput {
  pseudo: string;
  imageFile?: File;
  /** Reuse a username the account already has. */
  existingAlias?: { atomId: string; tripleId?: string };
  /** Account atom, when already known. */
  accountAtomId?: string;
  /** Terms already accepted (or not asked on this path): no signature, no consent records. */
  consentAlreadyAccepted?: boolean;
  gameId: string;
  guildId?: string;
  withFairplay: boolean;
}

export interface PreparedRegistration {
  plan: RegistrationPlan;
  state: PlanState;
}

interface Consent {
  wallet: string;
  message: Record<string, string>;
  signature: string;
}

const errorText = (err: any): string => {
  const rejected =
    err?.name === 'UserRejectedRequestError' ||
    `${err?.message ?? ''} ${err?.shortMessage ?? ''}`.toLowerCase().includes('user rejected');
  return rejected ? 'User rejected the request.' : err?.shortMessage ?? err?.message ?? String(err);
};

/**
 * Player registration, in two stages:
 *  - register(): asks for the terms signature, pins everything on IPFS, computes every id and reads what is
 *    already on-chain. Sends no transaction.
 *  - submit(): sends what is missing (see registration/registrationPlan).
 */
export const useRegisterPlayer = ({
  walletConnected,
  walletAddress,
  publicClient,
  network,
  chainId,
}: UseRegisterPlayerProps) => {
  const [state, setState] = useState<{ step: IdentityCreationStep; error?: string }>({ step: 'idle' });
  // Kept for retries: the user signs once. Pins need no cache, the same content gives the same URI.
  const consentRef = useRef<Consent | null>(null);
  const runRef = useRef(0);

  const context = (): ChainContext => {
    if (!walletConnected || !walletAddress || !publicClient) throw new Error('Wallet not connected');
    return { walletClient: walletConnected, publicClient, walletAddress };
  };

  const signConsent = async (): Promise<Consent> => {
    if (consentRef.current?.wallet === walletAddress) return consentRef.current!;
    const message = {
      wallet: walletAddress as Hex,
      termsVersion: 'v1.0',
      termsURI: 'https://playermap.box/terms-of-service/',
      privacyURI: 'https://playermap.box/privacy-policy/',
      timestamp: new Date().toISOString(),
      statement: 'I confirm that I have read and agree to the Terms of Service and Privacy Policy. I understand that blockchain records are permanent and that I am solely responsible for content I publish through this interface.',
    };
    const signature = await walletConnected.signTypedData({
      domain: {
        name: 'Player Map',
        version: '1',
        chainId: walletConnected?.chain?.id ?? chainId ?? publicClient?.chain?.id ?? 1,
      },
      types: {
        TermsAcceptance: [
          { name: 'wallet', type: 'address' },
          { name: 'termsVersion', type: 'string' },
          { name: 'termsURI', type: 'string' },
          { name: 'privacyURI', type: 'string' },
          { name: 'timestamp', type: 'string' },
          { name: 'statement', type: 'string' },
        ],
      },
      primaryType: 'TermsAcceptance',
      message,
    });
    consentRef.current = { wallet: walletAddress!, message, signature };
    return consentRef.current;
  };

  const consentAtom = async ({ message, signature }: Consent): Promise<PlannedAtom> => {
    const uri = await pinJsonUri({
      type: 'terms_acceptance',
      schema_version: '1.0',
      accepted_at: message.timestamp,
      terms_version: message.termsVersion,
      terms_uri: message.termsURI,
      privacy_uri: message.privacyURI,
      message_hash: keccak256(toBytes(JSON.stringify(message))),
      signature,
    });
    return newAtom('consent-atom', toHex(uri));
  };

  const pseudoAtom = async (pseudo: string, imageFile?: File): Promise<PlannedAtom> => {
    if (!imageFile) return newAtom('pseudo-atom', toHex(pseudo));
    const image = await uploadToPinata(imageFile);
    return newAtom('pseudo-atom', toHex(await pinThingUri({ name: pseudo, image })));
  };

  const accountAtom = async (knownId?: string): Promise<PlannedAtom> => {
    const found = knownId ?? (await fetchAccountAtom(walletAddress!, network));
    if (found) return knownAtom('account-atom', found);
    // Indexer miss: only the checksummed-address format counts. The legacy lowercase format would match
    // old string atoms that are not Ethereum Account atoms.
    const data = toHex(getAddress(walletAddress!));
    const id = calculateAtomId(data);
    const exists = await publicClient.readContract({
      address: ATOM_CONTRACT_ADDRESS,
      abi: atomABI,
      functionName: 'isAtom',
      args: [id],
    });
    return exists ? knownAtom('account-atom', id) : newAtom('account-atom', data);
  };

  /** Resolves to null on error (see `error`) or when reset() was called meanwhile. */
  const register = async (input: RegisterInput): Promise<PreparedRegistration | null> => {
    const run = ++runRef.current;
    const stale = () => run !== runRef.current;
    try {
      const ctx = context();
      let consent: Consent | undefined;
      if (!input.consentAlreadyAccepted) {
        setState({ step: 'signing-consent' });
        consent = await signConsent();
      }
      if (stale()) return null;
      setState({ step: 'preparing' });

      const plan = buildRegistrationPlan({
        account: await accountAtom(input.accountAtomId),
        pseudo: input.existingAlias
          ? knownAtom('pseudo-atom', input.existingAlias.atomId)
          : await pseudoAtom(input.pseudo.trim(), input.imageFile),
        consent: consent ? await consentAtom(consent) : undefined,
        aliasTripleId: input.existingAlias?.tripleId,
        gameId: input.gameId,
        guildId: input.guildId?.trim() || undefined,
        withFairplay: input.withFairplay,
      });
      const planState = await inspectPlan(plan, ctx);
      if (stale()) return null;
      setState({ step: 'success' });
      return { plan, state: planState };
    } catch (err) {
      if (stale()) return null;
      console.error('[useRegisterPlayer] preparation failed:', err);
      setState({ step: 'error', error: errorText(err) });
      return null;
    }
  };

  const inspect = (plan: RegistrationPlan) => inspectPlan(plan, context());
  const submit = (plan: RegistrationPlan, onTx?: TxListener) => submitPlan(plan, context(), onTx);

  const reset = () => {
    runRef.current++;
    consentRef.current = null;
    setState({ step: 'idle' });
  };

  return {
    register,
    submit,
    inspect,
    reset,
    step: state.step,
    isRegistering: state.step === 'signing-consent' || state.step === 'preparing',
    error: state.error,
    errorText,
  };
};
