import React from "react";
import PlayerMapHome from "./PlayerMapHome";
import PlayerMapGraph from "./PlayerMapGraph";
import GraphComponent from "./GraphComponent";
import { ClaimVoting } from "./components/vote/ClaimVoting";
import VotingModal from "./components/vote/VotingModal";
import { useDepositTriple } from "./hooks/useDepositTriple";
import { useCheckSpecificTriplePosition } from "./hooks/useCheckSpecificTriplePosition";
import { useDisplayTriplesWithPosition } from "./hooks/useDisplayTriplesWithPosition";
import { usePositions } from "./hooks/usePositions";
import { useClaimsBySubject } from "./hooks/useClaimsBySubject";
import { checkTriplePosition } from "./utils/debugPosition";
// Auth supprimé - plus nécessaire
import { initConfig, getConfig } from "./utils/config";

// Définition de l'interface de configuration pour l'API publique
export interface PlayerMapConfigType {
  apiUrl: string;
}

// Export des composants principaux
export {
  PlayerMapHome,
  PlayerMapGraph,
  GraphComponent,
  ClaimVoting,
  VotingModal,
  useDepositTriple,
  useCheckSpecificTriplePosition,
  useDisplayTriplesWithPosition,
  usePositions,
  useClaimsBySubject,
  checkTriplePosition,
};

// Exporter les types pour le composant de vote
export { VoteDirection, type Claim, type VoteItem, type DepositResponse } from './types/vote';
export { UNIT_VALUE, PREDICATES } from './utils/constants';

// Runtime configuration (Worker URL chosen by the host app)
export { PlayerMapProvider, usePlayerMapConfig, type PlayerMapProviderProps } from './config/PlayerMapProvider';
export { setRuntimeConfig as configure, DEFAULT_WORKER_URL, type PlayerMapRuntimeConfig } from './config/runtime';

// Exporter la configuration avec types explicites
export const PlayerMapConfig = {
  /**
   * Initialise la configuration de la bibliothèque Player-map
   * @param config Configuration contenant l'URL de l'API (obligatoire)
   * @deprecated Use <PlayerMapProvider config={{ workerUrl }}> or configure({ workerUrl }).
   * `apiUrl` is mapped to `workerUrl`.
   */
  init: (config: PlayerMapConfigType) => {
    if (!config.apiUrl) {
      throw new Error(
        "L'URL de l'API est obligatoire pour initialiser Player-map"
      );
    }
    initConfig(config);
    return true;
  },

  /**
   * Récupère la configuration actuelle
   * @throws Error si la configuration n'a pas été initialisée
   */
  get: getConfig,
};

// Auth supprimé - plus nécessaire
import { setPinataConstants } from "./utils/globalConstants";

// Exporter setPinataConstants pour les apps
export { setPinataConstants };

// Exporter les hooks et types pour les alias et l'enregistrement
export { usePlayerAliases } from './hooks/usePlayerAliases';
export { useCreateAlias } from './hooks/useCreateAlias';
export { useRegisterPlayer } from './hooks/useRegisterPlayer';
export type { PlayerAlias, AliasCreationStep, RegistrationPhase, IdentityCreationStep, InitItem } from './types/alias';
// AliasCreationState and IdentityCreationState are internal — not exported publicly

// New public API — PlayerMap component + GameContext
export { default as PlayerMap } from './PlayerMap';
export { postSession } from './api/sessionApi';
export { default as MissionCard } from './missions/shared/MissionCard';
export { GameContextProvider, useGameContext } from './contexts/GameContext';
export type { ResolvedGame, ResolvedClaim, ResolvedGuild, GameContextValue } from './contexts/GameContext';
export type { GameConfig, ClaimConfig, GuildConfig, PlayerMapProps } from './types/PlayerMapConfig';
export type {
  MissionType,
  MissionStatus,
  BaseMission,
  DailyMission,
  GlobalMission,
  SocialMission,
  Mission,
} from './types/Missions';

// Exporter un composant par défaut
export default PlayerMapHome;
