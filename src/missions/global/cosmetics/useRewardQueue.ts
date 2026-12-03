import { useCallback, useState } from 'react';
import type { ClaimReward } from '../../shared/claimApi';

// Rewards waiting to be revealed, one after another. Claims are one at a time, but one claim can grant several.
export function useRewardQueue() {
  const [queue, setQueue] = useState<ClaimReward[]>([]);
  const push = useCallback((rewards: ClaimReward[]) => setQueue((q) => [...q, ...rewards]), []);
  const next = useCallback(() => setQueue((q) => q.slice(1)), []);
  return { current: queue[0] ?? null, remaining: queue.length, push, next };
}
