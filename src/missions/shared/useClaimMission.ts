import { useMutation, useQueryClient } from '@tanstack/react-query';
import { postClaimMission, ClaimError, type ClaimMissionResponse } from './claimApi';

interface UseClaimMissionProps {
  address?: string;
  getAccessToken?: () => Promise<string | null>;
}

// A 409 means the claim was already recorded: a double click, two tabs, or a stale cached status. That is not a failure
// the player can act on, so it is NOT an error: the mutation resolves with `null` and the missions are refetched, which
// shows the real, up-to-date state (claimed, or the next tier). Every other status stays an error.
export const DUPLICATE_CLAIM_STATUS = 409;

export function useClaimMission({ address, getAccessToken }: UseClaimMissionProps) {
  const queryClient = useQueryClient();

  return useMutation<ClaimMissionResponse | null, Error, string>({
    mutationFn: async (missionId: string) => {
      if (!getAccessToken) {
        throw new ClaimError(401, 'No auth available for this host');
      }
      try {
        return await postClaimMission(missionId, getAccessToken);
      } catch (err) {
        if (err instanceof ClaimError && err.status === DUPLICATE_CLAIM_STATUS) return null;
        throw err;
      }
    },
    // Success or duplicate: the server state moved, replace the cached one.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['missions', address] });
    },
  });
}
