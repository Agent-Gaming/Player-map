import { authHeaders, workerUrl } from '../../lib/workerClient';

// A reward granted BY this claim (Worker field `rewards`, additive: absent from a Worker that predates it).
export interface ClaimReward {
  type: 'cosmetic';
  rule_id: number;
  cosmetic_id: string;
  slot: 'banner' | 'banner_decoration' | 'avatar_decoration';
  name: string;
  asset_url: string;
  asset_url_static: string;
}

export interface ClaimMissionResponse {
  claimed: true;
  xpAwarded: number;
  totalXp: number;
  rewards?: ClaimReward[];
}

export class ClaimError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function postClaimMission(
  missionId: string,
  getAccessToken: () => Promise<string | null>,
  address?: string
): Promise<ClaimMissionResponse> {
  const token = await getAccessToken();
  if (!token) {
    // The host's auth (e.g. Privy) holds no valid access token: nothing is sent. Usually a stale or revoked session.
    throw new ClaimError(401, 'Not authenticated: your session has expired, disconnect and reconnect your wallet');
  }

  const response = await fetch(workerUrl(`/api/player/missions/${missionId}/claim`), {
    method: 'POST',
    headers: authHeaders(token, address),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ClaimError(response.status, body.error ?? `Claim failed (${response.status})`);
  }

  return response.json();
}
