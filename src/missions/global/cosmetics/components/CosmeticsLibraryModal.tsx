import React, { useMemo, useState } from 'react';
import SafeImage from '../../../../components/SafeImage';
import { useLibrary } from '../useLibrary';
import { useUpdateLoadout } from '../useUpdateLoadout';
import type { CosmeticItem, LibraryItem } from '../cosmeticsLoadoutApi';
import { markItemsSeen, newItemIds, readLastSeen, readSeenIds, sourceLabel } from '../cosmeticsNew';
import { CosmeticsError } from '../../archetype/hooks/cosmeticsApi';
import styles from './CosmeticsLibraryModal.module.css';

// The Worker refuses an address that Privy does not list for the session (400 ADDRESS_NOT_LINKED): say so, instead of
// showing an empty library that looks like "you own nothing".
export const describeCosmeticsError = (err: unknown, fallback: string): string =>
  err instanceof CosmeticsError && err.code === 'ADDRESS_NOT_LINKED'
    ? "This wallet isn't linked to your account. Please disconnect and log in again."
    : err instanceof Error && err.message
      ? err.message
      : fallback;

interface SectionProps {
  title: string;
  items: LibraryItem[];
  // Ids unlocked since the last visit (see cosmeticsNew.ts): get a small "New" marker.
  newIds: Set<string>;
  selectedId: string | null;
  onSelect: (item: CosmeticItem | null) => void;
  reducedMotion: boolean;
  noneLabel: string;
  // Wide previews for assets that share the banner's ratio.
  wide?: boolean;
}

const Section: React.FC<SectionProps> = ({ title, items, newIds, selectedId, onSelect, reducedMotion, noneLabel, wide }) => (
  <div className={styles.section}>
    {items.length === 0 ? (
      <p className={styles.emptyState}>You don't own any {title.toLowerCase()} yet.</p>
    ) : (
      <div className={styles.grid}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={selectedId === item.id ? styles.optionSelected : styles.option}
            onClick={() => onSelect(item)}
          >
            {/* Static previews under reduced-motion, same as the live profile. */}
            <SafeImage
              src={reducedMotion ? item.src_static : item.src}
              alt={item.name}
              className={wide ? styles.imageWide : styles.image}
            />
            <span className={styles.name}>{item.name}</span>
            {sourceLabel(item) && <span className={styles.origin}>{sourceLabel(item)}</span>}
            {newIds.has(item.id) && <span className={styles.newBadge}>New</span>}
          </button>
        ))}
      </div>
    )}
    <button type="button" className={selectedId === null ? styles.optionSelected : styles.option} onClick={() => onSelect(null)}>
      <span className={styles.noneLabel}>{noneLabel}</span>
    </button>
  </div>
);

interface CosmeticsLibraryModalProps {
  isOpen: boolean;
  address?: string;
  getAccessToken?: () => Promise<string | null>;
  draftBanner: CosmeticItem | null;
  draftBannerDecoration: CosmeticItem | null;
  draftDecoration: CosmeticItem | null;
  onSelectBanner: (item: CosmeticItem | null) => void;
  onSelectBannerDecoration: (item: CosmeticItem | null) => void;
  onSelectDecoration: (item: CosmeticItem | null) => void;
  currentBannerId: string | null;
  currentBannerDecorationId: string | null;
  currentDecorationId: string | null;
  reducedMotion: boolean;
  onClose: () => void;
  // Where the host app sells cosmetics (e.g. "/shop"). When set, a "Shop" link is shown in the header, next to the
  // title; when undefined (hosts without a shop, e.g. a Discord Activity) nothing is rendered.
  shopUrl?: string;
}

// Own-profile-only (see RightPanel.tsx — never rendered from
// OtherPlayerProfileContent). Selections here drive a live preview on the
// caller's own AtomDetailsSection via draftBanner/draftDecoration; this
// modal only commits them (PUT) on Confirm. Cancel/close never touches the
// server — the caller just stops showing the draft and falls back to the
// real, unchanged loadout.
export const CosmeticsLibraryModal: React.FC<CosmeticsLibraryModalProps> = ({
  isOpen,
  address,
  getAccessToken,
  draftBanner,
  draftBannerDecoration,
  draftDecoration,
  onSelectBanner,
  onSelectBannerDecoration,
  onSelectDecoration,
  currentBannerId,
  currentBannerDecorationId,
  currentDecorationId,
  reducedMotion,
  onClose,
  shopUrl,
}) => {
  const { items, isLoading, error: libraryError } = useLibrary({ address, getAccessToken });
  const { updateLoadout, isUpdating, reset } = useUpdateLoadout({ address, getAccessToken });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'banner' | 'banner_decoration' | 'avatar_decoration'>('banner');

  // A marker goes away when its item is clicked (remembered), not when the modal closes.
  const [clickedIds, setClickedIds] = useState<ReadonlySet<string>>(new Set());
  const newIds = useMemo(() => newItemIds(items, readLastSeen(address), new Date(), readSeenIds(address)), [items, address, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const pick = (select: (item: CosmeticItem | null) => void) => (item: CosmeticItem | null) => {
    if (item) {
      markItemsSeen(address, [item.id]);
      setClickedIds((ids) => new Set(ids).add(item.id));
    }
    select(item);
  };
  const unseenIds = new Set([...newIds].filter((id) => !clickedIds.has(id)));

  const banners = items.filter((i) => i.slot === 'banner');
  const bannerDecorations = items.filter((i) => i.slot === 'banner_decoration');
  const decorations = items.filter((i) => i.slot === 'avatar_decoration');

  const handleCancel = () => {
    reset();
    setSaveError(null);
    onClose();
  };

  const handleConfirm = async () => {
    setSaveError(null);
    try {
      const updates: Promise<unknown>[] = [];
      if ((draftBanner?.id ?? null) !== currentBannerId) {
        updates.push(updateLoadout({ slot: 'banner', itemId: draftBanner?.id ?? null }));
      }
      if ((draftBannerDecoration?.id ?? null) !== currentBannerDecorationId) {
        updates.push(updateLoadout({ slot: 'banner_decoration', itemId: draftBannerDecoration?.id ?? null }));
      }
      if ((draftDecoration?.id ?? null) !== currentDecorationId) {
        updates.push(updateLoadout({ slot: 'avatar_decoration', itemId: draftDecoration?.id ?? null }));
      }
      if (updates.length === 0) {
        onClose();
        return;
      }
      await Promise.all(updates);
      onClose();
    } catch (err) {
      // Previous (real, server-side) selection is untouched — nothing
      // partially committed, draft stays as-is so the user can just retry.
      setSaveError(describeCosmeticsError(err, 'Failed to save. Please try again.'));
    }
  };

  return (
    <div className={styles.overlay} onClick={handleCancel}>
      <div className={styles.content} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>Customize profile</h2>
          {shopUrl && (
            <a className={styles.shopLink} href={shopUrl}>
              <span className={styles.shopLinkCore}>Shop</span>
            </a>
          )}
        </div>
        <div className={styles.tabs}>
          <button
            type="button"
            className={activeTab === 'banner' ? styles.tabActive : styles.tab}
            onClick={() => setActiveTab('banner')}
          >
            Banners
          </button>
          <button
            type="button"
            className={activeTab === 'banner_decoration' ? styles.tabActive : styles.tab}
            onClick={() => setActiveTab('banner_decoration')}
          >
            Banner decorations
          </button>
          <button
            type="button"
            className={activeTab === 'avatar_decoration' ? styles.tabActive : styles.tab}
            onClick={() => setActiveTab('avatar_decoration')}
          >
            Decorations
          </button>
        </div>
        {isLoading ? (
          <p className={styles.loading}>Loading your items…</p>
        ) : libraryError ? (
          <p className={styles.error} role="alert">
            {describeCosmeticsError(libraryError, "We couldn't load your items. Please try again.")}
          </p>
        ) : activeTab === 'banner' ? (
          <Section
            title="Banners"
            items={banners}
            newIds={unseenIds}
            selectedId={draftBanner?.id ?? null}
            onSelect={pick(onSelectBanner)}
            reducedMotion={reducedMotion}
            noneLabel="None (default banner)"
          />
        ) : activeTab === 'banner_decoration' ? (
          <Section
            title="Banner decorations"
            items={bannerDecorations}
            newIds={unseenIds}
            selectedId={draftBannerDecoration?.id ?? null}
            onSelect={pick(onSelectBannerDecoration)}
            reducedMotion={reducedMotion}
            noneLabel="None"
            wide
          />
        ) : (
          <Section
            title="Decorations"
            items={decorations}
            newIds={unseenIds}
            selectedId={draftDecoration?.id ?? null}
            onSelect={pick(onSelectDecoration)}
            reducedMotion={reducedMotion}
            noneLabel="None"
          />
        )}
        {saveError && <p className={styles.error}>{saveError}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.cancelBtn} onClick={handleCancel} disabled={isUpdating}>
            Cancel
          </button>
          <button type="button" className={styles.confirmBtn} onClick={handleConfirm} disabled={isUpdating}>
            {isUpdating ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};
