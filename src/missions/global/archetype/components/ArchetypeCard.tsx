import React, { useEffect, useRef } from 'react';
import styles from './ArchetypeCard.module.css';
import SafeImage from '../../../../components/SafeImage';
import { useArchetypeBadges } from '../hooks/useArchetypeBadges';
import { PlayerArchetypeResponse } from '../hooks/archetypeApi';

interface ArchetypeCardProps {
  archetype: PlayerArchetypeResponse;
  address: string;
  getAccessToken?: () => Promise<string | null>;
  animate?: boolean;
}

const ArchetypeCard: React.FC<ArchetypeCardProps> = ({ archetype, address, getAccessToken, animate = false }) => {
  // One badge per archetype, so there is nothing to choose: show it and equip it (the profile only displays an
  // equipped badge).
  const { items, equippedItemId, isLoading, equip } = useArchetypeBadges({ address, getAccessToken });
  const badge = items[0];
  const equipTried = useRef(false);
  useEffect(() => {
    if (isLoading || !badge || badge.id === equippedItemId || !getAccessToken || equipTried.current) return;
    equipTried.current = true;
    equip(badge.id);
  }, [isLoading, badge, equippedItemId, getAccessToken, equip]);

  return (
    <div className={[styles.card, animate ? styles.cardAnimate : ''].join(' ')}>
      <p className={styles.eyebrow}>Your archetype</p>
      {badge && <SafeImage src={badge.image_url} alt={badge.name} className={styles.image} />}
      <h2 className={styles.title}>
        {animate
          ? archetype.label.split('').map((char, i) => (
              <span key={i} className={styles.letter} style={{ animationDelay: `${i * 0.04}s` }}>
                {char === ' ' ? ' ' : char}
              </span>
            ))
          : archetype.label}
      </h2>
      <p className={styles.description}>{archetype.description}</p>
    </div>
  );
};

export default ArchetypeCard;
