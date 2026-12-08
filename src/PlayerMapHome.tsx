import React, { useState, useEffect, useRef, useCallback } from "react";
import AgentLogo from "./assets/img/agent.svg";
import IntuitionSmallLogo from "./assets/img/Intuition-logo.svg";
import LogoAgentBg from "./assets/img/logo-agent.svg";
import Atom from "./assets/img/atom.svg";
import styles from "./PlayerMapHome.module.css";
import { usePlayerAliases } from "./hooks/usePlayerAliases";
import { fetchAccountConsent, fetchFirstClaimTripleId } from './api/fetchPlayerAliases';
import { fetchAtomDetails } from './api/fetchAtomDetails';
import { Network, API_URLS } from './hooks/useAtomData';
import { useRegisterPlayer } from "./hooks/useRegisterPlayer";
import { useBatchCreateTriple, TripleToCreate } from "./hooks/useBatchCreateTriple";
import { useNetworkCheck } from "./shared/hooks/useNetworkCheck";
import { NetworkSwitchMessage } from "./shared/components/NetworkSwitchMessage";
import PlayerCreationProgress from "./PlayerCreationProgress";
import { RegistrationPhase, InitItem } from "./types/alias";
import { useGameContext } from "./contexts/GameContext";
import { PREDICATES, ATOMS } from "./utils/constants";

interface PlayerMapHomeProps {
  walletConnected?: any;
  walletAddress?: string;
  wagmiConfig?: any;
  walletHooks?: any;
  onClose?: () => void;
  isOpen?: boolean;
  onCreatePlayer?: () => void;
  onRegistrationComplete?: () => void;
  hasConfirmedPlayer?: boolean;
  onBack?: () => void;
}

const PlayerMapHome: React.FC<PlayerMapHomeProps> = ({
  walletConnected,
  walletAddress,
  wagmiConfig,
  walletHooks,
  onClose,
  isOpen: externalIsOpen,
  onCreatePlayer,
  onRegistrationComplete,
  hasConfirmedPlayer = false,
  onBack,
}) => {
  const publicClient = wagmiConfig?.publicClient;
  const { games, activeGame, setActiveGameId } = useGameContext();

  // ─── View state ─────────────────────────────────────────────────────────────
  const [showForm, setShowForm] = useState(false);
  const [registrationPhase, setRegistrationPhase] = useState<RegistrationPhase>('input');
  const [pseudo, setPseudo] = useState('');
  const [pseudoAtomId, setPseudoAtomId] = useState<string | undefined>(undefined);
  const [accountAtomId, setAccountAtomId] = useState<string | undefined>(undefined);
  const [aliasTripleId, setAliasTripleId] = useState<string | undefined>(undefined);

  // ─── Form fields ─────────────────────────────────────────────────────────────
  const [pseudoInput, setPseudoInput] = useState('');
  const [useExistingAlias, setUseExistingAlias] = useState(false);
  const [selectedExistingAlias, setSelectedExistingAlias] = useState('');
  const [selectedGuild, setSelectedGuild] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // ─── Consent state ───────────────────────────────────────────────────────────
  const [consentAlreadyAccepted, setConsentAlreadyAccepted] = useState(false);
  const [rgpdChecked, setRgpdChecked] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);

  // ─── Phase 2 state ──────────────────────────────────────────────────────────
  const [existingItems, setExistingItems] = useState<InitItem[]>([]);
  const [toCreateItems, setToCreateItems] = useState<InitItem[]>([]);
  const [toDepositItems, setToDepositItems] = useState<InitItem[]>([]);
  const [walletAddrCopied, setWalletAddrCopied] = useState(false);
  const [walletAddrExpanded, setWalletAddrExpanded] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  const [currentInitIndex, setCurrentInitIndex] = useState(0);
  const [initError, setInitError] = useState<string | undefined>(undefined);

  // ─── Hooks ──────────────────────────────────────────────────────────────────
  const { aliases, playerAtomId, isLoading: aliasesLoading } = usePlayerAliases({ walletAddress });

  const {
    register,
    reset: resetIdentity,
    step: identityStep,
    isRegistering,
    error: identityError,
    pseudoAtomId: reg_pseudoAtomId,
    accountAtomId: reg_accountAtomId,
    aliasTripleId: reg_aliasTripleId,
  } = useRegisterPlayer({
    walletConnected,
    walletAddress,
    publicClient,
    guildId: selectedGuild,
    existingAccountAtomId: accountAtomId,
    existingPseudoAtomId: useExistingAlias
      ? aliases.find(a => a.atomId === selectedExistingAlias)?.atomId
      : undefined,
    existingAliasTripleId: useExistingAlias
      ? aliases.find(a => a.atomId === selectedExistingAlias)?.tripleId
      : undefined,
    consentAlreadyAccepted,
    chainId: publicClient?.chain?.id,
  });

  const { batchCreateTriple, checkTripleExists, computeTripleId, depositOnVaultsWithoutPosition } = useBatchCreateTriple({
    walletConnected,
    walletAddress,
    publicClient,
    network: Network.MAINNET,
  });

  const { isCorrectNetwork, currentChainId, targetChainId, switchNetwork } = useNetworkCheck({
    walletConnected,
    publicClient: wagmiConfig?.publicClient,
  });

  const guilds = activeGame?.guilds ?? [];
  const hasExistingAliases = !aliasesLoading && aliases && aliases.length > 0;

  // ─── Auto-transition: returning user already has account atom ────────────────
  useEffect(() => {
    if (!aliasesLoading && playerAtomId && showForm && registrationPhase === 'input') {

      if (hasConfirmedPlayer) {
        // Already registered for this game → skip form, go to Phase 2 check
        const primary = aliases.find(a => a.isPrimary);
        if (primary) {
          let primaryPseudo = primary.pseudo;
          try { primaryPseudo = JSON.parse(primaryPseudo).name || primaryPseudo; } catch { /* use raw */ }
          setPseudo(primaryPseudo);
          setPseudoAtomId(primary.atomId);
          setAliasTripleId(primary.tripleId);
          setAccountAtomId(playerAtomId);
        }
        setRegistrationPhase('loading-existing');
      } else {
        // Has alias from another game → stay on form, pre-select existing alias
        setUseExistingAlias(true);
        setAccountAtomId(playerAtomId);
      }

      // Check if consent was already accepted on-chain (both cases)
      const acceptedId = PREDICATES.ACCEPTED;
      if (playerAtomId && !playerAtomId.startsWith('<')) {
        fetchAccountConsent(playerAtomId, acceptedId).then(result => {
          if (result.exists) setConsentAlreadyAccepted(true);
        }).catch(() => {/* silently ignore */});
      }
    }
  }, [playerAtomId, aliasesLoading, showForm, hasConfirmedPlayer]);
  // Note: registrationPhase intentionally NOT in deps (avoid re-trigger)

  // ─── Transition after Phase 1 success → loading-existing ─────────────────────
  useEffect(() => {
    if (identityStep === 'success' && registrationPhase === 'creating-identity') {
      if (reg_pseudoAtomId) setPseudoAtomId(reg_pseudoAtomId);
      if (reg_accountAtomId) setAccountAtomId(reg_accountAtomId);
      if (reg_aliasTripleId) setAliasTripleId(reg_aliasTripleId);
      setRegistrationPhase('loading-existing');
    }
  }, [identityStep, registrationPhase, reg_pseudoAtomId, reg_accountAtomId, reg_aliasTripleId]);

  // ─── Notify parent when registration is complete (triggers cache invalidation) ─
  useEffect(() => {
    if (registrationPhase === 'complete' && onRegistrationComplete) {
      onRegistrationComplete();
    }
  }, [registrationPhase, onRegistrationComplete]);

  // ─── Check existing items — defined before the useEffect that calls it ────────
  const checkExistingItems = useCallback(async () => {
    if (!accountAtomId || !aliasTripleId || !pseudoAtomId) return;
    const gamesId = activeGame?.atomId;
    if (!gamesId) return;
    const isPlayerOfId = PREDICATES.IS_PLAYER_OF;
    const isMemberOfId = PREDICATES.IS_MEMBER_OF;

    // Check [aliasTripleId] → IS_PLAYER_OF → [gamesId]
    const gameExists = await checkTripleExists(
      BigInt(aliasTripleId), BigInt(isPlayerOfId), BigInt(gamesId)
    );

    const guildName = selectedGuild
      ? guilds.find(g => g.atomId === selectedGuild)?.label ?? selectedGuild
      : null;

    // Check guild membership on-chain
    let guildExists = false;
    if (selectedGuild) {
      guildExists = await checkTripleExists(
        BigInt(aliasTripleId), BigInt(isMemberOfId), BigInt(selectedGuild)
      );
    }

    // Phase 1 items are always existing (created during identity step)
    const phase1Items: InitItem[] = [
      {
        id: 'pseudo-atom', type: 'atom',
        label: `Atom: "${pseudo}"`,
        description: 'Username atom',
        status: 'existing',
        image: aliases?.find(a => a.atomId === pseudoAtomId)?.image,
      },
      {
        id: 'account-atom', type: 'atom',
        label: `Account: ${accountAtomId.slice(0, 8)}...`,
        description: 'Wallet address atom',
        status: 'existing',
      },
      {
        id: 'alias-triple', type: 'triple',
        label: `Account has alias ${pseudo}`,
        description: `[Account] — [has alias] — [${pseudo}]`,
        status: 'existing',
        image: aliases?.find(a => a.atomId === pseudoAtomId)?.image,
      },
    ];
    if (guildName) {
      phase1Items.push({
        id: 'guild-nested', type: 'nested-triple',
        label: `(has alias) is member of ${guildName}`,
        description: `Nested: (alias triple) — [is member of] — [${guildName}]`,
        status: guildExists ? 'existing' : 'to-create',
      });
    }

    const existing: InitItem[] = phase1Items.filter(i => i.status === 'existing');
    const toCreate: InitItem[] = phase1Items.filter(i => i.status === 'to-create');

    const gameLabel = activeGame?.label ?? 'this game';
    const claims = activeGame?.claims ?? [];
    const firstClaim = claims[0] ?? null;
    const isId = PREDICATES.IS;
    const inId = PREDICATES.IN;

    // Maps item.id → term_id for existing triples that need position checks
    const depositCheckMap = new Map<string, string>();

    // alias-triple: (account → HAS_ALIAS → pseudo) — phase-1 triple, user must hold shares
    const aliasTermId = `0x${(await computeTripleId(BigInt(accountAtomId), BigInt(PREDICATES.HAS_ALIAS), BigInt(pseudoAtomId))).toString(16).padStart(64, '0')}`;
    depositCheckMap.set('alias-triple', aliasTermId);

    // game-nested: (alias triple) → is player of → game
    if (gameExists) {
      const termId = `0x${(await computeTripleId(BigInt(aliasTripleId), BigInt(isPlayerOfId), BigInt(gamesId))).toString(16).padStart(64, '0')}`;
      depositCheckMap.set('game-nested', termId);
      existing.push({
        id: 'game-nested', type: 'nested-triple',
        label: `(has alias) is player of ${gameLabel}`,
        description: `Nested: (alias triple) — [is player of] — [${gameLabel}]`,
        status: 'existing',
      });
    } else {
      toCreate.push({
        id: 'game-nested', type: 'nested-triple',
        label: `(has alias) is player of ${gameLabel}`,
        description: `Nested: (alias triple) — [is player of] — [${gameLabel}]`,
        status: 'to-create',
        subjectId: aliasTripleId,
        predicateId: isPlayerOfId,
        objectId: gamesId,
      });
    }

    // fairplay + context-nested: (Account is fairplay) in game
    // ATOMS.FAIRPLAY is the canonical fairplay concept atom (PLAYER_QUALITY_1 in PlayerMapGraph).
    // claims[0].atomId is the predefined TRIPLE term_id for graph display — NOT the fairplay atom.
    if (firstClaim) {
      const fairplayAtomId = ATOMS.FAIRPLAY;

      // Fetch the actual on-chain label of the fairplay atom.
      // firstClaim.label resolves from the predefined claim TRIPLE id, not the fairplay atom — so it's wrong.
      const fairplayDetails = await fetchAtomDetails(fairplayAtomId, Network.MAINNET);
      const fairplayLabel = fairplayDetails?.label ?? 'fairplay';

      // Query GraphQL for the existing (accountAtom → IS → fairplayAtom) triple.
      // Returns the on-chain term_id if found (same pattern as aliasTripleId retrieval).
      const existingFirstClaimTripleId = await fetchFirstClaimTripleId(
        accountAtomId, isId, fairplayAtomId
      );

      if (existingFirstClaimTripleId) {
        // Triple exists from a previous registration (same or another game)
        const fairplayTermId = `0x${(await computeTripleId(BigInt(accountAtomId), BigInt(isId), BigInt(fairplayAtomId))).toString(16).padStart(64, '0')}`;
        depositCheckMap.set('fairplay', fairplayTermId);
        existing.push({
          id: 'fairplay', type: 'triple',
          label: fairplayLabel,                                // used by getItemChunks 'fairplay' case
          description: `[Account] — [is] — [${fairplayLabel}]`,
          status: 'existing',
        });

        // Check context-nested using the retrieved triple ID as subject
        const contextExists = await checkTripleExists(
          BigInt(existingFirstClaimTripleId), BigInt(inId), BigInt(gamesId)
        );
        if (contextExists) {
          const contextTermId = `0x${(await computeTripleId(BigInt(existingFirstClaimTripleId), BigInt(inId), BigInt(gamesId))).toString(16).padStart(64, '0')}`;
          depositCheckMap.set('context-nested', contextTermId);
          existing.push({
            id: 'context-nested', type: 'nested-triple',
            label: fairplayLabel,                             // used by getItemChunks 'context-nested' case as claimLabel
            description: `Nested: (is ${fairplayLabel}) — [in] — [${gameLabel}]`,
            status: 'existing',
          });
        } else {
          toCreate.push({
            id: 'context-nested', type: 'nested-triple',
            label: fairplayLabel,                             // used by getItemChunks 'context-nested' case as claimLabel
            description: `Nested: (is ${fairplayLabel}) — [in] — [${gameLabel}]`,
            status: 'to-create',
          });
        }
      } else {
        // Brand new player — create (Account → IS → fairplayAtom) first, then context-nested
        toCreate.push({
          id: 'fairplay', type: 'triple',
          label: fairplayLabel,
          description: `[Account] — [is] — [${fairplayLabel}]`,
          status: 'to-create',
          subjectId: accountAtomId,
          predicateId: isId,
          objectId: fairplayAtomId,
        });
        toCreate.push({
          id: 'context-nested', type: 'nested-triple',
          label: fairplayLabel,
          description: `Nested: (is ${fairplayLabel}) — [in] — [${gameLabel}]`,
          status: 'to-create',
        });
      }
    }

    // ── Batch check positions for existing phase-2 triples ─────────────────────
    // Items where the triple exists but user has 0 shares need a deposit.
    const toDeposit: InitItem[] = [];
    if (depositCheckMap.size > 0 && walletAddress) {
      const termIds = [...depositCheckMap.values()];
      const apiUrl = API_URLS[Network.MAINNET];
      try {
        const posRes = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query CheckPositions($termIds: [String!]!, $account: String!) {
              positions(where: { term_id: { _in: $termIds }, account_id: { _ilike: $account }, shares: { _gt: 0 } }) {
                term_id
              }
            }`,
            variables: { termIds, account: walletAddress.toLowerCase() },
          }),
        });
        const posData = await posRes.json();
        const withPos = new Set<string>(
          (posData.data?.positions ?? []).map((p: any) => (p.term_id as string).toLowerCase())
        );

        for (const [itemId, termId] of depositCheckMap) {
          if (!withPos.has(termId.toLowerCase())) {
            const item = existing.find(e => e.id === itemId);
            if (item) {
              toDeposit.push({ ...item, status: 'to-deposit' });
              const idx = existing.findIndex(e => e.id === itemId);
              if (idx !== -1) existing.splice(idx, 1);
            }
          }
        }
      } catch {
        // Position check failed — treat all as having positions (safe fallback: deposit step will catch it)
      }
    }

    setToDepositItems(toDeposit);
    setExistingItems(existing);
    setToCreateItems(toCreate);
    setRegistrationPhase('ready-to-initialize');
  }, [accountAtomId, aliasTripleId, pseudoAtomId, pseudo, selectedGuild, aliases, activeGame, guilds,
      walletAddress, checkTripleExists, computeTripleId]);

  // ─── Trigger existence checks when entering loading-existing ──────────────────
  useEffect(() => {
    if (
      registrationPhase === 'loading-existing' &&
      accountAtomId &&
      aliasTripleId &&
      pseudoAtomId
    ) {
      checkExistingItems().catch(err => {
        console.error('Phase 2 check error:', err);
        setRegistrationPhase('error');
      });
    }
  }, [registrationPhase, accountAtomId, aliasTripleId, pseudoAtomId, checkExistingItems]);

  // ─── Handlers ────────────────────────────────────────────────────────────────
  const handleOpenForm = () => {
    setShowForm(true);
    if (onCreatePlayer) onCreatePlayer();
  };

  const handleBack = () => {
    setShowForm(false);
    setRegistrationPhase('input');
    resetIdentity();
    setPseudoInput('');
    setPseudo('');
    setPseudoAtomId(undefined);
    setAccountAtomId(undefined);
    setAliasTripleId(undefined);
    setSelectedGuild('');
    setImageFile(null);
    setImagePreview(null);
    setUseExistingAlias(false);
    setSelectedExistingAlias('');
    setExistingItems([]);
    setToCreateItems([]);
    setToDepositItems([]);
    setIsInitializing(false);
    setCurrentInitIndex(0);
    setInitError(undefined);
    setConsentAlreadyAccepted(false);
    setRgpdChecked(false);
  };

  const handleGameChange = (atomId: string) => {
    setActiveGameId(atomId);
    setSelectedGuild(''); // guilds belong to one game
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleValidate = () => {
    if (useExistingAlias && selectedExistingAlias) {
      // Existing alias: find by atomId, extract display name, skip pseudo/alias/guild creation
      // but still run the consent flow (sign + consent atom + accepted triple) if not already accepted
      const selectedAlias = aliases.find(a => a.atomId === selectedExistingAlias);
      if (!selectedAlias) return;
      let label = selectedAlias.pseudo;
      try { label = JSON.parse(selectedAlias.pseudo).name || selectedAlias.pseudo; } catch { /* use raw */ }
      setPseudo(label);
      setPseudoAtomId(selectedAlias.atomId);
      setAliasTripleId(selectedAlias.tripleId);
      // accountAtomId already set in useEffect (= playerAtomId)
      setRegistrationPhase('creating-identity');
      register(label); // useRegisterPlayer skips pseudo/account/alias/guild, runs consent if needed
      return;
    }

    const username = pseudoInput.trim();
    if (!username) return;
    setPseudo(username);
    setRegistrationPhase('creating-identity');
    register(username, imageFile ?? undefined);
  };

  const handleRetryIdentity = () => { register(pseudo, imageFile ?? undefined); };

  const handleResetIdentity = () => {
    resetIdentity();
    setRegistrationPhase('input');
    setPseudo('');
    setPseudoAtomId(undefined);
    setAccountAtomId(undefined);
    setAliasTripleId(undefined);
  };

  const handleInitialize = useCallback(async () => {
    if (!accountAtomId || !aliasTripleId) return;
    const gamesId = activeGame?.atomId;
    if (!gamesId) return;

    const pending = toCreateItems.filter(i => i.status === 'to-create');

    setIsInitializing(true);
    setInitError(undefined);
    setRegistrationPhase('creating-claims');

    const isId = PREDICATES.IS;
    const isPlayerOfId = PREDICATES.IS_PLAYER_OF;
    const inId = PREDICATES.IN;
    const isMemberOfId = PREDICATES.IS_MEMBER_OF;
    const firstClaim = activeGame?.claims?.[0] ?? null;

    try {
      // ── Batch 1: game-nested + guild-nested + first-claim ──────────────────
      const batch1: TripleToCreate[] = [];
      const batch1Ids: string[] = [];

      for (const item of pending) {
        if (item.id === 'game-nested') {
          batch1.push({ subjectId: BigInt(aliasTripleId), predicateId: BigInt(isPlayerOfId), objectId: BigInt(gamesId) });
          batch1Ids.push(item.id);
        } else if (item.id === 'guild-nested' && selectedGuild) {
          batch1.push({ subjectId: BigInt(aliasTripleId), predicateId: BigInt(isMemberOfId), objectId: BigInt(selectedGuild) });
          batch1Ids.push(item.id);
        } else if (item.id === 'fairplay' && firstClaim) {
          // Object is the canonical fairplay atom (PLAYER_QUALITY_1), not firstClaim.atomId which is a predefined triple ID
          batch1.push({ subjectId: BigInt(accountAtomId), predicateId: BigInt(isId), objectId: BigInt(ATOMS.FAIRPLAY) });
          batch1Ids.push(item.id);
        }
      }

      const hasContextNested = pending.some(i => i.id === 'context-nested');

      // No new triples to create — skip directly to deposit step below

      if (batch1.length > 0) {
        setToCreateItems(prev => prev.map(i => batch1Ids.includes(i.id) ? { ...i, status: 'creating' } : i));
        await batchCreateTriple(batch1);
        setToCreateItems(prev => prev.map(i => batch1Ids.includes(i.id) ? { ...i, status: 'created' } : i));
      }

      // ── Batch 2: context-nested ─────────────────────────────────────────────
      // The subject is the (Account → IS → fairplay) triple.
      // For returning users: it was fetched from GraphQL in checkExistingItems.
      // For new users: it was just created in batch1 — compute its ID via SDK (deterministic).
      if (hasContextNested && firstClaim) {
        const computedId = await computeTripleId(BigInt(accountAtomId), BigInt(isId), BigInt(ATOMS.FAIRPLAY));
        const firstClaimTripleId = `0x${computedId.toString(16)}`;
        setToCreateItems(prev => prev.map(i => i.id === 'context-nested' ? { ...i, status: 'creating' } : i));
        await batchCreateTriple([{
          subjectId: BigInt(firstClaimTripleId),
          predicateId: BigInt(inId),
          objectId: BigInt(gamesId),
        }]);
        setToCreateItems(prev => prev.map(i => i.id === 'context-nested' ? { ...i, status: 'created' } : i));
      }

      // ── Deposit step: ensure user has position on all initialization vaults ───
      // Collects term_ids of all relevant triples and deposits on those without position.
      const aliasTermId = `0x${(await computeTripleId(BigInt(accountAtomId), BigInt(PREDICATES.HAS_ALIAS), BigInt(pseudoAtomId!!))).toString(16).padStart(64, '0')}`;
      const isPlayerOfTermId = `0x${(await computeTripleId(BigInt(aliasTripleId), BigInt(isPlayerOfId), BigInt(gamesId))).toString(16).padStart(64, '0')}`;
      const vaultsToCheck: string[] = [aliasTermId, isPlayerOfTermId];

      if (selectedGuild) {
        const isMemberOfTermId = `0x${(await computeTripleId(BigInt(aliasTripleId), BigInt(isMemberOfId), BigInt(selectedGuild))).toString(16).padStart(64, '0')}`;
        vaultsToCheck.push(isMemberOfTermId);
      }

      if (firstClaim) {
        const fairplayTripleTermId = `0x${(await computeTripleId(BigInt(accountAtomId), BigInt(isId), BigInt(ATOMS.FAIRPLAY))).toString(16).padStart(64, '0')}`;
        const contextTripleTermId = `0x${(await computeTripleId(BigInt(fairplayTripleTermId), BigInt(inId), BigInt(gamesId))).toString(16).padStart(64, '0')}`;
        vaultsToCheck.push(fairplayTripleTermId, contextTripleTermId);
      }

      setToDepositItems(prev => prev.map(i => ({ ...i, status: 'depositing' as const })));
      await depositOnVaultsWithoutPosition(vaultsToCheck);
      setToDepositItems(prev => prev.map(i => ({ ...i, status: 'deposited' as const })));

      setIsInitializing(false);
      setRegistrationPhase('complete');
    } catch (err) {
      setToCreateItems(prev => prev.map(i => i.status === 'creating' ? { ...i, status: 'error' } : i));
      setInitError(err instanceof Error ? err.message : String(err));
      setIsInitializing(false);
      setRegistrationPhase('ready-to-initialize');
    }
  }, [accountAtomId, aliasTripleId, toCreateItems, selectedGuild, activeGame,
      batchCreateTriple, computeTripleId, depositOnVaultsWithoutPosition]);

  const isValidateDisabled =
    (useExistingAlias ? !selectedExistingAlias : !pseudoInput.trim()) ||
    !termsChecked ||
    (!rgpdChecked && !consentAlreadyAccepted);

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className={styles.container}>
      <img src={LogoAgentBg} alt="" aria-hidden="true" className={styles.backgroundLogo} />
      <div className={styles.topBar} />
      <div className={styles.logoRow}>
        <img src={AgentLogo} alt="Agent Logo" className={styles.logo} />
        <span className={styles.logoText}>- PLAYER MAP</span>
      </div>

      <h2 className={styles.title}>GAMING COMMUNITY GRAPH</h2>


      {!showForm ? (
        /* ── Landing View ───────────────────────────────────────────────────── */
        <>
          {onBack && (
            <button
              onClick={onBack}
              style={{
                position: 'fixed', top: 16, left: 16, zIndex: 100,
                background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.2)',
                color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: 600,
                padding: '8px 16px', borderRadius: 8, cursor: 'pointer',
                backdropFilter: 'blur(8px)',
              }}
            >
              ← Back
            </button>
          )}

          <div className={styles.textBlock}>
            <p>At first, there was nothing. And then, suddenly, the whole community appeared !</p>
            <p>Everything of which the gaming community would one day be composed, would be born in an instant.</p>
            <p>A single species of condensed matter, exploding in a vast universe.</p>
            <p>Although energy would neither be created nor destroyed, the interaction between these newly-created atoms would continue to create something beautiful...</p>
            <p>What had been separate would become whole again. And what would be created in the process would be even more beautiful than what came before...</p>
            <p>Our story begins with the atom. The cornerstone of our ecosystem.</p>
            <p>And our "atoms" start with you !</p>
          </div>

          <div className={styles.claimsBox}>
            <p>
              <span className={styles.highlight}>Claims</span> in Intuition, also referred to as{" "}
              <span className={styles.highlight}>"Triples"</span>{" "}
              structured in Semantic Triple format :
            </p>
            <p>
              [<span className={styles.highlight}>Subject</span>] ⇒ [
              <span className={styles.highlight}>Predicate</span>] ⇒ [
              <span className={styles.highlight}>Object</span>] (For example, a triple could be : [player42] ⇒ [is] ⇒ [fairplay])
            </p>
            <p>This keeps our attestations tidy !</p>
          </div>

          <div className={styles.walletSection}>
            <p>
              You need to connect your{" "}
              <span className={styles.highlight}>wallet (Intuition network)</span>{" "}
              and pay{" "}
              <span className={styles.highlight}>1 $TRUST (less than $0.20)</span>{" "}
              to create your player !
            </p>
            <button className={styles.createBtn} onClick={handleOpenForm}>
              <img src={Atom} alt="Atom" className={styles.createBtnIcon} />
              CREATE YOUR PLAYER
            </button>
            <div className={styles.networkBadge}>
              ON{" "}
              <img src={IntuitionSmallLogo} alt="Intuition" className={styles.networkLogo} />{" "}
              MAINNET
            </div>
          </div>
        </>
      ) : (
        /* ── Form View ──────────────────────────────────────────────────────── */
        <>
          <div className={styles.formWrapper}>
            {!isCorrectNetwork ? (
              <NetworkSwitchMessage
                currentChainId={currentChainId}
                targetChainId={targetChainId}
                onSwitchNetwork={switchNetwork}
              />
            ) : registrationPhase === 'input' ? (
              /* ── Input Form ─────────────────────────────────────────────────── */
              <div className={styles.formBlock}>
                <button className={styles.backLink} onClick={handleBack}>
                  ← Back
                </button>

                <p className={styles.title2}>CREATE YOUR PLAYER</p>

                {walletAddress && (
                  <p className={styles.walletAddressDisplay}>
                    <span className={styles.walletAddressLabel}>Your Address</span>
                    <span
                      onClick={() => {
                        navigator.clipboard.writeText(walletAddress);
                        setWalletAddrCopied(true);
                        setTimeout(() => setWalletAddrCopied(false), 2000);
                        setWalletAddrExpanded(true);
                      }}
                      className={styles.walletAddressValue}
                      title="Click to copy"
                    >
                      {walletAddress}
                      {walletAddrCopied && <span className={styles.copiedBadge}> ✓ Copied</span>}
                    </span>
                  </p>
                )}

                {/* Game row — which game this player is created for */}
                {games.length >= 2 && (
                  <div className={styles.formRow}>
                    <label className={styles.formRowLabel} htmlFor="playermap-game">
                      <span className={styles.rowTitle}>Game</span>
                    </label>
                    <div className={styles.formRowControl}>
                      <select
                        id="playermap-game"
                        value={activeGame?.atomId ?? ''}
                        onChange={e => handleGameChange(e.target.value)}
                        className={styles.select}
                      >
                        {games.map(g => (
                          <option key={g.atomId} value={g.atomId}>{g.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Username row — with alias select when user has existing aliases */}
                <div className={styles.formRow}>
                  <div className={styles.formRowControl}>
                    {hasExistingAliases ? (
                      <>
                        <div className={styles.aliasModeButtons}>
                          <button
                            className={`${styles.aliasModeBtn} ${useExistingAlias ? styles.aliasModeActive : styles.aliasModeInactive}`}
                            onClick={() => setUseExistingAlias(true)}
                          >
                            Existing username
                          </button>
                          <button
                            className={`${styles.aliasModeBtn} ${!useExistingAlias ? styles.aliasModeActive : styles.aliasModeInactive}`}
                            onClick={() => setUseExistingAlias(false)}
                          >
                            Create username
                          </button>
                        </div>
                        {useExistingAlias ? (
                          <>
                            <p className={styles.selectHint}>
                              Your account already has a username for at least one game in the Player Map. Do you want to use one of them to confirm you are a player of{' '}
                              <span className={styles.gameNameHighlight}>
                                {activeGame?.label ?? 'this game'}
                              </span>?
                            </p>
                            <select
                              value={selectedExistingAlias}
                              onChange={e => setSelectedExistingAlias(e.target.value)}
                              className={styles.select}
                            >
                              <option value="">— Select a username —</option>
                              {aliases.map(a => {
                                let label = a.pseudo;
                                try { label = JSON.parse(a.pseudo).name || a.pseudo; } catch { /* use raw */ }
                                return (
                                  <option key={a.atomId} value={a.atomId}>
                                    {label}{a.isPrimary ? "" : ""}
                                  </option>
                                );
                              })}
                            </select>
                          </>
                        ) : (
                          <input
                            type="text"
                            value={pseudoInput}
                            onChange={e => setPseudoInput(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && !isValidateDisabled) handleValidate(); }}
                            className={styles.input}
                            placeholder="Username"
                          />
                        )}
                      </>
                    ) : (
                      <input
                        type="text"
                        value={pseudoInput}
                        onChange={e => setPseudoInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && !isValidateDisabled) handleValidate(); }}
                        className={styles.input}
                        placeholder="Username"
                      />
                    )}
                  </div>
                </div>

                {/* Guild row */}
                {guilds.length > 0 && (
                  <div className={styles.formRow}>
                    <div className={styles.formRowLabel}>
                      <span>Are you a member of a guild in <span className={styles.gameNameHighlight}>{activeGame?.label ?? 'this game'} </span> ?</span>
                    </div>
                    <div className={styles.formRowControl}>
                      <select
                        value={selectedGuild}
                        onChange={e => setSelectedGuild(e.target.value)}
                        className={styles.select}
                      >
                        <option value="">— No guild —</option>
                        {guilds.map(g => (
                          <option key={g.atomId} value={g.atomId}>{g.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Profile picture row — hidden when reusing an existing alias */}
                {!useExistingAlias && (
                <div className={styles.formRow}>
                  <div className={styles.formRowLabel}>
                    <span className={styles.rowTitle}>Player profile picture</span>
                    <span className={styles.rowDesc}>This image will be used as the player's profile picture and can't be replaced or added later.</span>
                  </div>
                  <div className={styles.formRowControl}>
                    <div className={styles.uploadRow}>
                      <button
                        className={styles.uploadBtn}
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                      >
                        UPLOAD
                      </button>
                      {imagePreview && (
                        <img src={imagePreview} alt="Preview" className={styles.imagePreviewThumb} />
                      )}
                    </div>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      style={{ display: "none" }}
                    />
                  </div>
                </div>
                )} {/* end !useExistingAlias */}

                {/* Terms */}
                <div className={styles.termsBox}>

                  <div className={styles.termsCheckRow}>
                    <input
                      id="terms-checkbox"
                      type="checkbox"
                      className={styles.termsCheckbox}
                      checked={termsChecked}
                      onChange={e => setTermsChecked(e.target.checked)}
                    />
                    <label htmlFor="terms-checkbox" className={styles.termsCheckLabel}>
                      <p>Users are solely responsible for any information, data, or content they record on the blockchain through the Service.</p>
                      <p>Users agree not to create or publish profiles that : impersonate another person, contain defamatory information, violate privacy rights, infringe intellectual property rights or violate applicable laws.</p>

                      <p>The Company does not review, approve, or moderate all information recorded on the blockchain through the Service.</p>
                    </label>
                  </div>
                </div>

                {consentAlreadyAccepted ? (
                  <div className={styles.consentAccepted}>
                    <span>✓ You have already accepted the Terms of Services and Privacy Policy.</span>
                  </div>
                ) : (
                  <div className={styles.termsCheckRow}>
                    <input
                      id="rgpd-checkbox"
                      type="checkbox"
                      className={styles.termsCheckbox}
                      checked={rgpdChecked}
                      onChange={e => setRgpdChecked(e.target.checked)}
                    />
                    <label htmlFor="rgpd-checkbox" className={styles.termsCheckLabel}>
                      I confirm that I have read, consent and agree to the Player Map{' '}
                      <a
                        href="https://playermap.box/terms-of-service/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.consentLink}
                      >
                        Terms of Service
                      </a>
                      {' '}and{' '}
                      <a
                        href="https://playermap.box/privacy-policy/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.consentLink}
                      >
                        Privacy Policy
                      </a>
                      .
                    </label>
                  </div>
                )}

                {/* Validate */}
                <button
                  className={styles.validateBtn}
                  onClick={handleValidate}
                  disabled={isValidateDisabled}
                >
                  VALIDATE
                </button>
              </div>
            ) : (
              /* ── Progress / Phase 2 / Complete ─────────────────────────────── */
              <div className={styles.formBlock}>
                <button className={styles.backLink} onClick={handleBack}>
                  ← Back
                </button>
                <PlayerCreationProgress
                  walletAddress={walletAddress}
                  gameLabel={activeGame?.label ?? ''}
                  resolvedClaims={activeGame?.claims ?? []}
                  registrationPhase={registrationPhase}
                  pseudoInput={pseudoInput}
                  onPseudoInputChange={setPseudoInput}
                  onCreateIdentity={handleValidate}
                  identityStep={identityStep}
                  isCreatingIdentity={isRegistering}
                  identityError={identityError}
                  onRetryIdentity={handleRetryIdentity}
                  onResetIdentity={handleResetIdentity}
                  pseudo={pseudo}
                  aliases={aliases}
                  aliasesLoading={aliasesLoading}
                  hasGuild={Boolean(selectedGuild)}
                  guildName={selectedGuild
                    ? guilds.find(g => g.atomId === selectedGuild)?.label
                    : undefined}
                  existingItems={existingItems}
                  toCreateItems={toCreateItems}
                  toDepositItems={toDepositItems}
                  onInitialize={handleInitialize}
                  isInitializing={isInitializing}
                  currentInitIndex={currentInitIndex}
                  initError={initError}
                  consentAlreadyAccepted={consentAlreadyAccepted}
                />

              </div>
            )}
          </div>
        </>
      )}

      <div className={styles.bottomBar} />
    </div>
  );
};

export default PlayerMapHome;
