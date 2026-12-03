import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SafeImage from '../../../../components/SafeImage';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import type { ClaimReward } from '../../../shared/claimApi';
import type { CosmeticItem } from '../cosmeticsLoadoutApi';
import { markItemsSeen } from '../cosmeticsNew';
import { useLoadout } from '../useLoadout';
import { useUpdateLoadout } from '../useUpdateLoadout';
import { BannerDecorationOverlay } from './BannerDecorationOverlay';
import { DecorationOverlay } from './DecorationOverlay';
import { describeCosmeticsError } from './CosmeticsLibraryModal';
import styles from './RewardReveal.module.css';

interface RewardRevealProps {
  /** The reward being revealed (the caller shows them one after another: see useRewardQueue). */
  reward: ClaimReward;
  /** Rewards still waiting after this one (only used to word the buttons). */
  remaining: number;
  address?: string;
  getAccessToken?: () => Promise<string | null>;
  /** The player's avatar, for the avatar-decoration preview. */
  avatarUrl?: string;
  /** Equip or Later: show the next reward, or nothing. */
  onDone: () => void;
}

const FOCUSABLE = 'button, [href], input, [tabindex]:not([tabindex="-1"])';

export const RewardReveal: React.FC<RewardRevealProps> = ({ reward, remaining, address, getAccessToken, avatarUrl, onDone }) => {
  const reducedMotion = useReducedMotion();
  const { loadout } = useLoadout(address);
  const { updateLoadout, isUpdating } = useUpdateLoadout({ address, getAccessToken });
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = `reward-reveal-title-${reward.cosmetic_id}`;

  // The reward is being shown right now: it must not also carry a "New" badge afterwards.
  useEffect(() => {
    markItemsSeen(address, [reward.cosmetic_id]);
  }, [address, reward.cosmetic_id]);

  // New reward in the queue: clear the previous reward's error.
  useEffect(() => setError(null), [reward.cosmetic_id]);

  // Focus trap + Escape = Later. Focus moves into the dialog on open and returns to where it was on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('button')?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDone();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute('disabled'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
    // Re-arm per reward so Escape always acts on the current one.
  }, [onDone, reward.cosmetic_id]);

  const item: CosmeticItem = {
    id: reward.cosmetic_id,
    slot: reward.slot,
    name: reward.name,
    src: reward.asset_url,
    src_static: reward.asset_url_static,
  };
  const bannerSrc = loadout?.banner ? (reducedMotion ? loadout.banner.src_static : loadout.banner.src) : loadout?.default_banner_url;

  const equip = async () => {
    setError(null);
    try {
      await updateLoadout({ slot: reward.slot, itemId: reward.cosmetic_id });
      onDone();
    } catch (err) {
      setError(describeCosmeticsError(err, 'Could not equip this item. Try again, or equip it later from Customize profile.'));
    }
  };

  // Portal to <body>: not trapped under the stacking context of the panel that rendered it (missions popup, profile...).
  return createPortal(
    <div className={styles.backdrop} data-testid="reward-reveal-backdrop">
      <div
        ref={dialogRef}
        className={`${styles.card} ${reducedMotion ? '' : styles.animated}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <p className={styles.kicker}>Mission reward</p>

        <div className={styles.preview}>
          {reward.slot === 'avatar_decoration' ? (
            <div className={styles.avatar}>
              <SafeImage src={avatarUrl} alt="" className={styles.avatarImage} showPlaceholder />
              <DecorationOverlay decoration={item} reducedMotion={reducedMotion} className={styles.avatarDecoration} />
            </div>
          ) : (
            <div className={styles.banner}>
              {reward.slot === 'banner' ? (
                <SafeImage src={reducedMotion ? item.src_static : item.src} alt={item.name} className={styles.bannerImage} showPlaceholder={false} />
              ) : (
                <>
                  {bannerSrc && <SafeImage src={bannerSrc} alt="" className={styles.bannerImage} showPlaceholder={false} />}
                  {/* Same component and fill rule as the profile. */}
                  <BannerDecorationOverlay decoration={item} reducedMotion={reducedMotion} className={styles.bannerDecoration} />
                </>
              )}
            </div>
          )}
        </div>

        <h2 id={titleId} className={styles.name}>
          {reward.name}
        </h2>

        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}

        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={equip} disabled={isUpdating}>
            {isUpdating ? 'Equipping…' : 'Equip now'}
          </button>
          <button type="button" className={styles.secondary} onClick={onDone} disabled={isUpdating}>
            Later
          </button>
        </div>
        {remaining > 1 && <p className={styles.more}>{remaining - 1} more reward{remaining - 1 > 1 ? 's' : ''} to show</p>}
      </div>
    </div>,
    document.body
  );
};
