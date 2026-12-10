import React, { useState, useEffect, useRef, useCallback } from "react";
import AgentLogo from "./assets/img/agent.svg";
import IntuitionSmallLogo from "./assets/img/Intuition-logo.svg";
import LogoAgentBg from "./assets/img/logo-agent.svg";
import Atom from "./assets/img/atom.svg";
import styles from "./PlayerMapHome.module.css";
import { usePlayerAliases } from "./hooks/usePlayerAliases";
import { fetchAccountConsent } from './api/fetchPlayerAliases';
import { fetchAtomDetails } from './api/fetchAtomDetails';
import { Network } from './hooks/useAtomData';
import { useRegisterPlayer, type RegisterInput } from "./hooks/useRegisterPlayer";
import type { PlanKey, PlanState, RegistrationPlan, TxKind } from "./registration/registrationPlan";
import { planItems, type PlanLabels } from "./registration/planItems";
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
  const [txStatus, setTxStatus] = useState('');
  const [initError, setInitError] = useState<string | undefined>(undefined);

  // ─── Hooks ──────────────────────────────────────────────────────────────────
  const { aliases, playerAtomId, isLoading: aliasesLoading } = usePlayerAliases({ walletAddress });

  const {
    register,
    submit,
    inspect,
    reset: resetIdentity,
    step: identityStep,
    isRegistering,
    error: identityError,
    errorText,
  } = useRegisterPlayer({
    walletConnected,
    walletAddress,
    publicClient,
    chainId: publicClient?.chain?.id,
  });

  const { isCorrectNetwork, currentChainId, targetChainId, switchNetwork } = useNetworkCheck({
    walletConnected,
    publicClient: wagmiConfig?.publicClient,
  });

  const guilds = activeGame?.guilds ?? [];
  const hasExistingAliases = !aliasesLoading && aliases && aliases.length > 0;

  // What will be sent, and the names to show for it. Fixed when the recap is built.
  const planRef = useRef<{ plan: RegistrationPlan; labels: PlanLabels } | null>(null);
  const lastInputRef = useRef<RegisterInput | null>(null);

  const aliasName = (raw: string) => {
    try { return JSON.parse(raw).name || raw; } catch { return raw; }
  };

  const showItems = (plan: RegistrationPlan, state: PlanState, labels: PlanLabels) => {
    const { existing, toCreate, toDeposit } = planItems(plan, state, labels);
    setExistingItems(existing);
    setToCreateItems(toCreate);
    setToDepositItems(toDeposit);
  };

  /** Prepares the registration (no transaction) and opens the recap. */
  const prepare = useCallback(async (input: RegisterInput) => {
    lastInputRef.current = input;
    setRegistrationPhase('creating-identity');
    const prepared = await register(input);
    if (!prepared) return;

    const details = async (id?: string) =>
      id ? fetchAtomDetails(id, Network.MAINNET).catch(() => null) : null;
    const [fairplayAtom, guildAtom] = await Promise.all([
      details(input.withFairplay ? ATOMS.FAIRPLAY : undefined),
      details(input.guildId),
    ]);
    if (lastInputRef.current !== input) return; // cancelled meanwhile

    const labels: PlanLabels = {
      pseudo: input.pseudo,
      game: activeGame?.label ?? 'this game',
      guild: guilds.find(g => g.atomId === input.guildId)?.label ?? input.guildId,
      fairplay: fairplayAtom?.label ?? 'fairplay',
      fairplayImage: fairplayAtom?.image || undefined,
      guildImage: guildAtom?.image || undefined,
      gameImage: activeGame?.imageUrl,
      pseudoImage: input.existingAlias
        ? aliases.find(a => a.atomId === input.existingAlias!.atomId)?.image
        : imagePreview ?? undefined,
    };
    planRef.current = { plan: prepared.plan, labels };
    showItems(prepared.plan, prepared.state, labels);
    setRegistrationPhase('ready-to-initialize');
  }, [register, activeGame, guilds, aliases, imagePreview]);

  // ─── Auto-transition: returning user already has account atom ────────────────
  useEffect(() => {
    if (!aliasesLoading && playerAtomId && showForm && registrationPhase === 'input') {

      if (hasConfirmedPlayer) {
        // Already registered for this game → skip form, check what is missing
        setRegistrationPhase('loading-existing');
      } else {
        // Has alias from another game → stay on form, pre-select existing alias
        setUseExistingAlias(true);
      }

      // Check if consent was already accepted on-chain (both cases)
      if (!playerAtomId.startsWith('<')) {
        fetchAccountConsent(playerAtomId, PREDICATES.ACCEPTED).then(result => {
          if (result.exists) setConsentAlreadyAccepted(true);
        }).catch(() => {/* silently ignore */});
      }
    }
  }, [playerAtomId, aliasesLoading, showForm, hasConfirmedPlayer]);
  // Note: registrationPhase intentionally NOT in deps (avoid re-trigger)

  useEffect(() => {
    if (registrationPhase !== 'loading-existing' || !playerAtomId || !activeGame) return;
    const primary = aliases.find(a => a.isPrimary);
    if (!primary) return;
    const name = aliasName(primary.pseudo);
    setPseudo(name);
    prepare({
      pseudo: name,
      existingAlias: { atomId: primary.atomId, tripleId: primary.tripleId },
      accountAtomId: playerAtomId,
      consentAlreadyAccepted: true, // this path never asked for consent
      gameId: activeGame.atomId,
      withFairplay: activeGame.claims.length > 0,
    });
  }, [registrationPhase]);

  // ─── Notify parent when registration is complete (triggers cache invalidation) ─
  useEffect(() => {
    if (registrationPhase === 'complete' && onRegistrationComplete) {
      onRegistrationComplete();
    }
  }, [registrationPhase, onRegistrationComplete]);

  // ─── Handlers ────────────────────────────────────────────────────────────────
  const handleOpenForm = () => {
    setShowForm(true);
    if (onCreatePlayer) onCreatePlayer();
  };

  const resetProgress = () => {
    resetIdentity();
    planRef.current = null;
    lastInputRef.current = null;
    setRegistrationPhase('input');
    setPseudo('');
    setExistingItems([]);
    setToCreateItems([]);
    setToDepositItems([]);
    setIsInitializing(false);
    setTxStatus('');
    setInitError(undefined);
  };

  const handleBack = () => {
    resetProgress();
    setShowForm(false);
    setPseudoInput('');
    setSelectedGuild('');
    setImageFile(null);
    setImagePreview(null);
    setUseExistingAlias(false);
    setSelectedExistingAlias('');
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
    if (!activeGame) return;
    const alias = useExistingAlias ? aliases.find(a => a.atomId === selectedExistingAlias) : undefined;
    if (useExistingAlias && !alias) return;
    const name = alias ? aliasName(alias.pseudo) : pseudoInput.trim();
    if (!name) return;
    setPseudo(name);
    prepare({
      pseudo: name,
      imageFile: alias ? undefined : imageFile ?? undefined,
      existingAlias: alias ? { atomId: alias.atomId, tripleId: alias.tripleId } : undefined,
      accountAtomId: playerAtomId || undefined,
      consentAlreadyAccepted,
      gameId: activeGame.atomId,
      guildId: selectedGuild || undefined,
      withFairplay: activeGame.claims.length > 0,
    });
  };

  const handleRetryIdentity = () => { if (lastInputRef.current) prepare(lastInputRef.current); };

  const handleInitialize = async () => {
    const current = planRef.current;
    if (!current) return;
    setIsInitializing(true);
    setInitError(undefined);
    setRegistrationPhase('creating-claims');

    const onTx = (kind: TxKind, keys: PlanKey[], status: 'pending' | 'done') => {
      const mark = (items: InitItem[], next: InitItem['status']) =>
        items.map(i => (keys.includes(i.id as PlanKey) ? { ...i, status: next } : i));
      if (kind === 'deposit') {
        setToDepositItems(prev => mark(prev, status === 'pending' ? 'depositing' : 'deposited'));
      } else {
        setToCreateItems(prev => mark(prev, status === 'pending' ? 'creating' : 'created'));
      }
      if (status === 'pending') {
        setTxStatus({ atoms: 'Creating atoms...', triples: 'Creating links...', deposit: 'Depositing...' }[kind]);
      }
    };

    try {
      await submit(current.plan, onTx);
      setRegistrationPhase('complete');
    } catch (err) {
      console.error('Registration transaction failed:', err);
      // Show what did go through, so Retry only sends the rest.
      await inspect(current.plan)
        .then(state => showItems(current.plan, state, current.labels))
        .catch(() => undefined);
      setInitError(errorText(err));
      setRegistrationPhase('ready-to-initialize');
    } finally {
      setIsInitializing(false);
      setTxStatus('');
    }
  };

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
                  onResetIdentity={resetProgress}
                  pseudo={pseudo}
                  aliases={aliases}
                  aliasesLoading={aliasesLoading}
                  guildName={selectedGuild
                    ? guilds.find(g => g.atomId === selectedGuild)?.label
                    : undefined}
                  images={planRef.current?.labels}
                  existingItems={existingItems}
                  toCreateItems={toCreateItems}
                  toDepositItems={toDepositItems}
                  onInitialize={handleInitialize}
                  isInitializing={isInitializing}
                  txStatus={txStatus}
                  initError={initError}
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
