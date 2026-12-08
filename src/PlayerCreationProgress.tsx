import React from "react";
import { PlayerAlias, RegistrationPhase, IdentityCreationStep, InitItem } from './types/alias';
import SafeImage from './components/SafeImage';
import AgentMark from './assets/img/agent-mark.svg';
import styles from './PlayerCreationProgress.module.css';


interface PlayerCreationProgressProps {
  walletAddress?: string;

  // Game context
  gameLabel: string;
  resolvedClaims: Array<{ atomId: string; label: string; imageUrl?: string }>;

  // Phase state machine
  registrationPhase: RegistrationPhase;

  // Phase 1 — identity creation
  pseudoInput: string;
  onPseudoInputChange: (val: string) => void;
  onCreateIdentity: () => void;
  identityStep: IdentityCreationStep;
  isCreatingIdentity: boolean;
  identityError?: string;
  onRetryIdentity: () => void;
  onResetIdentity: () => void;
  guildName?: string;
  images?: AtomImages;

  // Context after Phase 1
  pseudo: string;
  aliases?: PlayerAlias[];
  aliasesLoading?: boolean;

  // Phase 2 — Player Initialization
  existingItems: InitItem[];
  toCreateItems: InitItem[];
  toDepositItems: InitItem[];
  onInitialize: () => void;
  isInitializing: boolean;
  /** What the pending transaction is doing. */
  txStatus: string;
  initError?: string;
}

// ─── Triple chip helpers ──────────────────────────────────────────────────────

/** `icon: false` shows the name alone (Profil_ID, which has no picture). */
type ChunkAtom      = { kind: 'atom';      icon: boolean; label: string; image?: string }
type ChunkPredicate = { kind: 'predicate'; label: string }
type Chunk          = ChunkAtom | ChunkPredicate

export interface AtomImages {
  pseudoImage?: string
  gameImage?: string
  guildImage?: string
  fairplayImage?: string
}

const profil: ChunkAtom = { kind: 'atom', icon: false, label: 'Profil_ID' }
const pred  = (label: string): ChunkPredicate => ({ kind: 'predicate', label })
const atom  = (label: string, image?: string): ChunkAtom      => ({ kind: 'atom', icon: true, label, image })

function getItemChunks(
  item: InitItem,
  pseudo: string,
  guildName: string | undefined,
  gameLabel: string,
  resolvedClaims: Array<{ atomId: string; label: string; imageUrl?: string }>,
  images: AtomImages,
): Chunk[] {
  const username = atom(pseudo || item.label, images.pseudoImage)
  const game = atom(gameLabel, images.gameImage)
  const claim = () => {
    const found = resolvedClaims.find(c => c.atomId === item.subjectId || c.atomId === item.objectId)
    return atom(found?.label ?? item.label, found?.imageUrl ?? images.fairplayImage)
  }
  switch (item.id) {
    case 'consent-atom':
      return [atom('terms')]
    case 'accepted-triple':
      return [profil, pred('accepted'), atom('terms')]
    case 'pseudo-atom':
      return [username]
    case 'account-atom':
      return [profil]
    case 'alias-triple':
      return [profil, pred('has alias'), username]
    case 'guild-nested':
      return [profil, pred('has alias'), username, pred('is member of'), atom(guildName ?? '…', images.guildImage)]
    case 'fairplay':
      return [profil, pred('is'), claim()]
    case 'game-nested':
      return [profil, pred('has alias'), username, pred('is player of'), game]
    case 'context-nested':
      return [profil, pred('is'), claim(), pred('in'), game]
    default:
      return [atom(item.label, item.image)]
  }
}

const TripleRow = ({ chunks }: { chunks: Chunk[] }) => (
  <div className={styles.tripleRow}>
    {chunks.map((chunk, i) =>
      chunk.kind === 'atom' ? (
        <span key={i} className={styles.atomChip}>
          {chunk.icon && (
            // Agent Studio logo for atoms without a picture, or whose picture fails to load.
            <SafeImage
              src={chunk.image || AgentMark}
              fallbackSrc={AgentMark}
              alt={chunk.label}
              className={chunk.image ? styles.atomChipImage : styles.atomChipLogo}
            />
          )}
          <span>{chunk.label}</span>
        </span>
      ) : (
        <span key={i} className={styles.predicateLabel}>{chunk.label}</span>
      )
    )}
  </div>
);

const statusLabel: Partial<Record<IdentityCreationStep, string>> = {
  'signing-consent': 'Signing terms and conditions (no fees)...',
  'preparing':       'Preparing your profile (no transaction yet)...',
};

const PlayerCreationProgress: React.FC<PlayerCreationProgressProps> = ({
  walletAddress,
  gameLabel,
  resolvedClaims,
  registrationPhase,
  pseudoInput,
  onPseudoInputChange,
  onCreateIdentity,
  identityStep,
  isCreatingIdentity,
  identityError,
  onRetryIdentity,
  onResetIdentity,
  guildName,
  images = {},
  pseudo,
  aliases,
  aliasesLoading,
  existingItems,
  toCreateItems,
  toDepositItems,
  onInitialize,
  isInitializing,
  txStatus,
  initError,
}) => {

  if (!walletAddress) {
    return (
      <p className={styles.errorText}>Please connect your wallet first</p>
    );
  }

  // ─── Phase: creating-identity ─────────────────────────────────────────────
  if (registrationPhase === 'creating-identity') {
    return (
      <div>
        {identityStep !== 'error' ? (
          <p className={styles.statusText}>
            {statusLabel[identityStep] ?? '...'}
          </p>
        ) : (
          <div className={styles.errorBlock}>
            <p className={styles.errorText}>{identityError}</p>
            <div className={styles.errorActions}>
              <button className={styles.btnRetry} onClick={onRetryIdentity}>
                Retry
              </button>
              <button className={styles.btnCancel} onClick={onResetIdentity}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─── Phase: complete ──────────────────────────────────────────────────────
  if (registrationPhase === 'complete') {
    return (
      <div className={styles.completeBox}>
        <p className={styles.completeIcon}>✅</p>
        <h3 className={styles.completeTitle}>Profile complete!</h3>
        {pseudo && (
          <p className={styles.completeSubtext}>
            Username: <strong className={styles.completeUsername}>{pseudo}</strong>
          </p>
        )}
      </div>
    );
  }

  // ─── Phase: loading-existing ──────────────────────────────────────────────
  if (registrationPhase === 'loading-existing') {
    return (
      <div className={styles.loadingExisting}>
        <p className={styles.loadingExistingText}>Checking existing profile elements...</p>
      </div>
    );
  }

  // ─── Phases: ready-to-initialize + creating-claims ────────────────────────
  if (registrationPhase === 'ready-to-initialize' || registrationPhase === 'creating-claims') {
    const pendingCount        = toCreateItems.filter(i => i.status === 'to-create').length;
    const pendingDepositCount = toDepositItems.filter(i => i.status === 'to-deposit').length;
    const totalPending        = pendingCount + pendingDepositCount;
    // One transaction for all atoms, one for all links, one for the deposits.
    const txCount =
      Number(toCreateItems.some(i => i.type === 'atom' && i.status === 'to-create')) +
      Number(toCreateItems.some(i => i.type !== 'atom' && i.status === 'to-create')) +
      Number(pendingDepositCount > 0);

    return (
      <div>
        <p className={styles.title2}>PLAYER INITIALIZATION</p>

        {/* Zone 1 — Created */}
        {existingItems.length > 0 && (
          <div className={styles.initZone}>
            <p className={styles.initZoneLabel}>Created</p>
            <div className={styles.initItemList}>
              {existingItems.map(item => (
                <div key={item.id} className={styles.initItem}>
                  <TripleRow chunks={getItemChunks(item, pseudo, guildName, gameLabel, resolvedClaims, images)} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Zone 2 — Deposit necessary */}
        {toDepositItems.length > 0 && (
          <div className={styles.initZone}>
            <p className={styles.initZoneLabel}>Deposit necessary</p>
            <div className={styles.initItemList}>
              {toDepositItems.map((item: InitItem) => {
                const isActive = item.status === 'depositing';
                const isDone   = item.status === 'deposited';
                return (
                  <div
                    key={item.id}
                    className={[
                      styles.initItem,
                      isDone   ? styles.initItemDone   : '',
                      isActive ? styles.initItemActive : '',
                    ].join(' ')}
                  >
                    <span className={[
                      styles.initItemIcon,
                      isDone   ? styles.initItemIconDone   : '',
                      isActive ? styles.initItemIconActive : '',
                    ].join(' ')}>
                      {isDone ? '✓' : isActive ? '⟳' : '◎'}
                    </span>
                    <TripleRow chunks={getItemChunks(item, pseudo, guildName, gameLabel, resolvedClaims, images)} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Zone 3 — To create */}
        {toCreateItems.length > 0 && (
          <div className={styles.initZone}>
            <p className={styles.initZoneLabel}>To create</p>
            <div className={styles.initItemList}>
              {toCreateItems.map((item: InitItem) => {
                const isActive = item.status === 'creating';
                const isDone   = item.status === 'created';
                const isErr    = item.status === 'error';
                return (
                  <div
                    key={item.id}
                    className={[
                      styles.initItem,
                      isDone   ? styles.initItemDone   : '',
                      isActive ? styles.initItemActive : '',
                      isErr    ? styles.initItemError  : '',
                    ].join(' ')}
                  >
                    <span className={[
                      styles.initItemIcon,
                      isDone   ? styles.initItemIconDone   : '',
                      isActive ? styles.initItemIconActive : '',
                      isErr    ? styles.initItemIconError  : '',
                    ].join(' ')}>
                      {isDone ? '✓' : isActive ? '⟳' : '○'}
                    </span>
                    <TripleRow chunks={getItemChunks(item, pseudo, guildName, gameLabel, resolvedClaims, images)} />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Error */}
        {initError && <p className={styles.claimError}>Error: {initError}</p>}

        {!isInitializing && txCount > 0 && (
          <p className={styles.statusText}>
            {txCount === 1 ? '1 transaction to confirm' : `${txCount} transactions to confirm`}
          </p>
        )}

        {/* Action */}
        {!isInitializing && (
          <div className={styles.actionsRow}>
            <button
              className={styles.btnCreateClaims}
              onClick={onInitialize}
              disabled={
                (toCreateItems.length > 0 || toDepositItems.length > 0) &&
                pendingCount === 0 && pendingDepositCount === 0 &&
                !initError
              }
            >
              {initError
                ? 'Retry'
                : totalPending > 0
                  ? `Validate (${totalPending})`
                  : 'Continue'}
            </button>
          </div>
        )}
        {isInitializing && <p className={styles.statusText}>{txStatus || 'Checking...'}</p>}
      </div>
    );
  }

  return null;
};

export default PlayerCreationProgress;
