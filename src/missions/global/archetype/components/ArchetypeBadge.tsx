import React from 'react';
import ArchetypeCard from './ArchetypeCard';
import styles from './ArchetypeBadge.module.css';
import { usePlayerArchetype } from '../hooks/usePlayerArchetype';

interface ArchetypeBadgeProps {
  address: string;
  getAccessToken?: () => Promise<string | null>;
}

const ArchetypeBadge: React.FC<ArchetypeBadgeProps> = ({ address, getAccessToken }) => {
  const { archetype, isLoading, error } = usePlayerArchetype(address);

  return (
    <div className={styles.wrapper}>
      {isLoading && <p className={styles.status}>Loading your archetype...</p>}
      {!isLoading && (error || !archetype) && (
        <p className={styles.status}>Failed to load your archetype right now.</p>
      )}
      {!isLoading && !error && archetype && (
        <ArchetypeCard archetype={archetype} address={address} getAccessToken={getAccessToken} />
      )}
    </div>
  );
};

export default ArchetypeBadge;
