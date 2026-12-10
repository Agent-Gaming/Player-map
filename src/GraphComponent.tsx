import React, {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { Network } from "./hooks/useAtomData";
import { usePositions } from "./hooks/usePositions";
import { useSidebarData } from "./hooks/useSidebarData";
import { useOtherPlayerProfile } from "./hooks/useOtherPlayerProfile";
import { useSelectedAtomData } from "./hooks/useSelectedAtomData";
import { useSelectedAtomClaims } from "./hooks/useSelectedAtomClaims";
import PlayerMapHome from "./PlayerMapHome";
import PlayerMapGraph from "./PlayerMapGraph";
import { ConnectWalletModal } from "./components/modals";
import TopNavBar, { RightPanelMode, GraphControls } from "./components/TopNavBar";
import ArchetypeMission from "./missions/global/archetype/ArchetypeMission";
import PreferencesMission from "./missions/global/preferences/PreferencesMission";
import RightPanel from "./components/RightPanel";
import MissionsSimple from "./components/MissionsSimple";
import { PlayerMapQueryClientProvider, useQueryClientContext } from "./contexts/QueryClientContext";
import { useGameContext } from "./contexts/GameContext";
import { PREDICATES } from "./utils/constants";
import initGraphql from "./config/graphql";
import { apiCache } from "./utils/apiCache";
import { postSession } from "./api/sessionApi";
import { useArchetypeCompletion } from "./missions/global/archetype/hooks/useArchetypeCompletion";
import IntuitionLogo from "./assets/img/Intuition-logo.svg";
import styles from "./GraphComponent.module.css";

interface GraphComponentProps {
  walletConnected?: any;
  walletAddress?: string;
  wagmiConfig?: any;
  walletHooks?: any;
  isOpen?: boolean;
  onClose?: () => void;
  onCreatePlayer?: () => void;
  onConnectWallet?: () => void;
  initialProfile?: string;
  /** Host-supplied token getter (e.g. Privy's getAccessToken) — used by the
   * missions panel to authenticate claim requests. Omit if the host has no
   * auth; claiming is simply unavailable in that case. */
  getAccessToken?: () => Promise<string | null>;
  /** True once, right after the host's POST /session call resolves with
   * isNewPlayer: true — auto-opens the archetype questionnaire for a
   * genuinely first-ever visit. Omit or leave false/undefined otherwise. */
  isNewPlayer?: boolean;
}

const GraphComponentInner: React.FC<GraphComponentProps> = ({
  walletConnected = false,
  walletAddress = "",
  wagmiConfig,
  walletHooks,
  onClose,
  onCreatePlayer,
  onConnectWallet,
  getAccessToken,
  isNewPlayer,
}) => {
  // ── Init ──────────────────────────────────────────────────────────────────────
  useEffect(() => { initGraphql(); }, []);

  // Records "logged in today" for the daily-login mission. Lives here (not
  // in the PlayerMap wrapper) because hosts commonly render GraphComponent
  // directly, bypassing that wrapper entirely.
  const sessionRecordedFor = useRef<string | null>(null);
  useEffect(() => {
    // Wait for the wallet: the session must be recorded for the address whose missions are shown.
    if (!getAccessToken || !walletAddress || sessionRecordedFor.current === walletAddress) return;
    // Lock only once a token actually resolved — getAccessToken() can
    // transiently return null while host auth is still initializing on
    // mount; locking unconditionally here would permanently skip the
    // daily-login session record for that load.
    postSession(getAccessToken, walletAddress).then((result) => {
      if (result.ok) sessionRecordedFor.current = walletAddress;
    });
  }, [getAccessToken, walletAddress]);

  const { isLoading: gameLoading, activeGame, setActiveGameId } = useGameContext();

  // Track the last game the user had full access to — used to go back when switching
  // to a game without a player profile. useState (not ref) so the value is correct at render time.
  const [lastAccessibleGameId, setLastAccessibleGameId] = useState<string | null>(null);

  const [network] = useState<Network>(Network.MAINNET);

  // ── Wallet ────────────────────────────────────────────────────────────────────
  const [isWalletReady, setIsWalletReady] = useState(false);
  const [justRegistered, setJustRegistered] = useState(false);

  useEffect(() => {
    setIsWalletReady(Boolean(walletAddress && walletAddress !== ""));
  }, [walletAddress]);

  // ── Player atom & positions ───────────────────────────────────────────────────
  const { positions: activePositions, loading: positionsLoading } =
    usePositions(isWalletReady ? walletAddress : undefined, network);

  const isLoading = positionsLoading;
  const hasError = null;

  // ── Graph controls (remontés depuis GraphVisualization) ───────────────────────
  const [graphControls, setGraphControls] = useState<GraphControls | null>(null);

  // ── Mode du panneau droit ─────────────────────────────────────────────────────
  // Restore persisted mode on refresh — only stateless modes (speakup/profile) survive
  const PANEL_STORAGE_KEY = 'playermap_rightPanelMode';
  const persistedMode = localStorage.getItem(PANEL_STORAGE_KEY) as RightPanelMode | null;
  const initialPanelMode: RightPanelMode =
    persistedMode === 'profile' || persistedMode === 'speakup' ? persistedMode : 'speakup';
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>(initialPanelMode);

  // ── Quêtes à modal (archetype, préférences joueur) ────────────────────────────
  // Which click-to-launch mission's modal is open, if any — mission id is the
  // key, so adding another click-to-launch mission needs no new state slot,
  // just another branch below rendering its modal.
  const [openQuestMissionId, setOpenQuestMissionId] = useState<string | null>(null);

  const hasAutoOpenedArchetype = useRef(false);

  // ── Nœud sélectionné ─────────────────────────────────────────────────────────
  const [selectedNode, setSelectedNode] = useState<any>(null);

  // ── Profil autre joueur ───────────────────────────────────────────────────────
  const [selectedPlayerAccountId, setSelectedPlayerAccountId] = useState<string | null>(null);
  const [selectedPlayerPseudo, setSelectedPlayerPseudo] = useState<{ label: string; image: string }>({ label: '', image: '' });

  // ── Données sidebar "mon profil" ──────────────────────────────────────────────
  const {
    atomDetails: myAtomDetails,
    triples: myTriples,
    positions: myPositions,
    activities: myActivities,
    connections: myConnections,
    loading: sidebarLoading,
    error: sidebarError,
  } = useSidebarData(walletAddress, Network.MAINNET);

  // Any IS_PLAYER_OF position for this game — fallback while sidebar loads.
  const hasAnyIsPlayerOf = useMemo(
    () => activePositions.some((p: any) =>
      p.term?.triple?.predicate_id === PREDICATES.IS_PLAYER_OF &&
      p.term?.triple?.object_id === activeGame?.atomId
    ),
    [activePositions, activeGame],
  );

  // Strict check:
  // 1. inner subject must be MY account atom (avoids false positives from other players' IS_PLAYER_OF)
  // 2. user must also hold a position on the alias-triple (avoids access after redeeming alias-triple)
  const hasConfirmedPlayer = useMemo(
    () => {
      if (!myAtomDetails?.term_id) return hasAnyIsPlayerOf; // fallback while sidebar loads
      const myAtomId = myAtomDetails.term_id;
      const isPlayerOfPositions = activePositions.filter((p: any) =>
        p.term?.triple?.predicate_id === PREDICATES.IS_PLAYER_OF &&
        p.term?.triple?.object_id === activeGame?.atomId
      );
      return isPlayerOfPositions.some((p: any) => {
        const triple = p.term?.triple;
        if (triple._innerTriple?.subject?.term_id !== myAtomId) return false;
        const aliasTripleTermId: string | undefined = triple.subject_term?.id;
        if (!aliasTripleTermId) return true; // data missing — grant access
        return activePositions.some((ap: any) => ap.term_id === aliasTripleTermId);
      });
    },
    [activePositions, activeGame, myAtomDetails, hasAnyIsPlayerOf],
  );

  // Étend isLoading pour attendre le sidebar si le player est confirmé (évite flash du form)
  const isProfileLoading = hasConfirmedPlayer && sidebarLoading;
  // Accès complet au map : triple "is player of" + alias existant, ou juste après inscription
  const canAccessMap = justRegistered || (hasConfirmedPlayer && !!myAtomDetails);

  // Auto-open the archetype questionnaire once per wallet, for a first visit: the session says "new player", or the
  // profile was just created here. Only once the player can see the map (not over "Create your player"), and only
  // while the questionnaire is untouched. The flag is stored so a reload or a second game never asks again.
  const { completion: archetypeCompletion } = useArchetypeCompletion(walletAddress);
  useEffect(() => {
    if (!walletAddress || !canAccessMap || !(isNewPlayer || justRegistered)) return;
    if (!archetypeCompletion || archetypeCompletion.completed || archetypeCompletion.votedCount > 0) return;
    const flag = `playermap:archetype:autoOpened:${walletAddress.toLowerCase()}`;
    try {
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, '1');
    } catch {
      if (hasAutoOpenedArchetype.current) return; // storage blocked: at least once per page load
    }
    hasAutoOpenedArchetype.current = true;
    setOpenQuestMissionId('archetype');
  }, [walletAddress, canAccessMap, isNewPlayer, justRegistered, archetypeCompletion]);


  // Reset justRegistered and show speakup page when switching games. Not when the first game merely resolves on mount:
  // that would override the restored panel (e.g. a host sending the player back to their profile).
  const previousGameId = useRef<string>();
  useEffect(() => {
    const previous = previousGameId.current;
    previousGameId.current = activeGame?.atomId;
    if (!previous || previous === activeGame?.atomId) return;
    setJustRegistered(false);
    setRightPanelMode("speakup");
  }, [activeGame?.atomId]);

  // Keep the last accessible game ID up-to-date.
  // Using atomId (string) as dep so the effect only fires when the game actually changes.
  useEffect(() => {
    if (canAccessMap && activeGame?.atomId) {
      setLastAccessibleGameId(activeGame.atomId);
    }
  }, [canAccessMap, activeGame?.atomId]);

  const handleBackToGraph = useCallback(() => {
    if (lastAccessibleGameId) {
      setActiveGameId(lastAccessibleGameId);
    }
  }, [lastAccessibleGameId, setActiveGameId]);

  // ── Données atom sélectionné ──────────────────────────────────────────────────
  const { atomDetails: selectedAtomDetails, loading: selectedLoading, error: selectedError } =
    useSelectedAtomData(selectedNode, Network.MAINNET);

  const { claims: selectedClaims, loading: selectedClaimsLoading, error: selectedClaimsError } =
    useSelectedAtomClaims(selectedNode, Network.MAINNET);

  // ── Profil autre joueur ───────────────────────────────────────────────────────
  const {
    atomDetails: otherPlayerAtomDetails,
    walletAddress: otherPlayerWallet,
    positions: otherPlayerPositions,
    activities: otherPlayerActivities,
    connections: otherPlayerConnections,
    loading: otherPlayerLoading,
    error: otherPlayerError,
  } = useOtherPlayerProfile(
    selectedPlayerAccountId,
    selectedPlayerPseudo.label,
    selectedPlayerPseudo.image,
    Network.MAINNET,
  );

  // ── Quand un nœud est cliqué → changer de mode ────────────────────────────────
  const handleNodeSelect = useCallback(
    (node: any) => {
      setSelectedNode(node);
      if (!node) return;
      const accountId: string | undefined = node.accountId;
      if (accountId) {
        // Nœud joueur (pseudo résolu depuis account)
        const isMyNode = accountId === myAtomDetails?.term_id;
        if (isMyNode) {
          setRightPanelMode("profile");
        } else {
          setSelectedPlayerAccountId(accountId);
          setSelectedPlayerPseudo({ label: node.label || '', image: node.image || '' });
          setRightPanelMode("player-profile");
        }
      } else {
        // Nœud atom générique
        const isMyNode =
          node?.id === myAtomDetails?.id || node?.id === myAtomDetails?.term_id;
        setRightPanelMode(isMyNode ? "profile" : "atom");
      }
    },
    [myAtomDetails],
  );

  // ── Bouton profil dans la navbar change le mode ───────────────────────────────
  const handlePanelModeChange = useCallback((mode: RightPanelMode) => {
    setRightPanelMode(mode);
    if (mode === 'speakup' || mode === 'profile') {
      localStorage.setItem(PANEL_STORAGE_KEY, mode);
    }
  }, []);

  // ── Inscription ───────────────────────────────────────────────────────────────
  const handleCreatePlayer = useCallback(() => {
    if (onCreatePlayer) onCreatePlayer();
  }, [onCreatePlayer]);

  const handleConnectWallet = useCallback(() => {
    if (onConnectWallet) onConnectWallet();
  }, [onConnectWallet]);

  // ── Invalidation cache après création du joueur ───────────────────────────────
  const queryClient = useQueryClientContext();
  const refreshPlayerData = useCallback(() => {
    apiCache.clear();
    queryClient.invalidateQueries({ queryKey: ['triplesByCreator'] });
    queryClient.invalidateQueries({ queryKey: ['positions'] });
    queryClient.invalidateQueries({ queryKey: ['aliasesByPosition'] });
    queryClient.invalidateQueries({ queryKey: ['triplesForAgent'] });
  }, [queryClient]);

  const handleRegistrationComplete = useCallback(() => {
    refreshPlayerData();
    setJustRegistered(true);
  }, [refreshPlayerData]);

  // The indexer lags a few seconds behind the chain: right after creation the first read finds nothing, and that
  // empty answer would stay cached (the profile would only appear after a reload). Ask again until it shows up.
  const profileIndexed = hasConfirmedPlayer && !!myAtomDetails;
  useEffect(() => {
    if (!justRegistered || profileIndexed) return;
    let tries = 0;
    const id = setInterval(() => {
      if (++tries > 30) return clearInterval(id); // ~90 s, then the next reload will do
      refreshPlayerData();
    }, 3000);
    return () => clearInterval(id);
  }, [justRegistered, profileIndexed, refreshPlayerData]);

  // ── Erreur ────────────────────────────────────────────────────────────────────
  if (hasError) {
    return (
      <div className={styles.errorContainer}>
        <h2 className={styles.errorTitle}>Error loading data</h2>
        <p className={styles.mutedText}>{(hasError as any).message || "An unexpected error occurred"}</p>
        <button onClick={() => window.location.reload()} className={styles.reloadBtn}>
          Reload page
        </button>
      </div>
    );
  }

  // ── Loading game context ────────────────────────────────────────────────────
  if (gameLoading && !activeGame) {
    return (
      <div className={styles.errorContainer}>
        <div className={styles.spinner} />
        <p className={styles.mutedText}>Loading game data…</p>
      </div>
    );
  }

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (isLoading || isProfileLoading) {
    return (
      <div className={styles.errorContainer}>
        <div className={styles.spinner} />
        <p className={styles.mutedText}>Loading player data…</p>
      </div>
    );
  }

  // ── Rendu principal ───────────────────────────────────────────────────────────
  return (
    <div className={styles.root}>

      {/* Modal connexion wallet */}
      <ConnectWalletModal isOpen={!isWalletReady} onConnectWallet={handleConnectWallet} />

      {/* Mission archétype (global) */}
      <ArchetypeMission
        isOpen={openQuestMissionId === 'archetype'}
        walletConnected={walletConnected}
        walletAddress={walletAddress}
        onClose={() => setOpenQuestMissionId(null)}
        getAccessToken={getAccessToken}
      />

      {/* Mission préférences joueur (global) */}
      <PreferencesMission
        isOpen={openQuestMissionId === 'preferences'}
        walletConnected={walletConnected}
        walletAddress={walletAddress}
        onClose={() => setOpenQuestMissionId(null)}
      />

      {/* Home / inscription — wallet non connecté, pas encore de player, ou profil incomplet */}
      {(!isWalletReady || (isWalletReady && !canAccessMap)) && (
        <div className={!isWalletReady ? styles.homeBlurred : styles.homeVisible}>
          <PlayerMapHome
            walletConnected={walletConnected}
            walletAddress={walletAddress}
            wagmiConfig={wagmiConfig}
            walletHooks={walletHooks}
            hasConfirmedPlayer={hasConfirmedPlayer}
            onCreatePlayer={handleCreatePlayer}
            onRegistrationComplete={handleRegistrationComplete}
            onBack={lastAccessibleGameId && lastAccessibleGameId !== activeGame?.atomId ? handleBackToGraph : undefined}
          />
        </div>
      )}

      {/* Layout principal : navbar + graphe + panneau ─────────────────────── */}
      {isWalletReady && canAccessMap && (
        <div className={styles.mainLayout}>
          {/* Navbar fixe en haut */}
          <TopNavBar
            graphControls={graphControls}
            endpoint="base"
            rightPanelMode={rightPanelMode}
            onPanelModeChange={handlePanelModeChange}
            myAtomDetails={myAtomDetails}
            walletAddress={walletAddress}
          />

          {/* Corps : missions (gauche) + graphe + panneau droit */}
          <div className={styles.body}>
            {/* Panneau missions — retractable, largeur variable */}
            <MissionsSimple
              walletAddress={walletAddress}
              getAccessToken={getAccessToken}
              onOpenQuestModal={setOpenQuestMissionId}
              myAtomDetails={myAtomDetails}
            />

            {/* Graphe — prend tout l'espace restant */}
            <div className={styles.graphPane}>
              <PlayerMapGraph
                walletAddress={walletAddress}
                onNodeSelect={handleNodeSelect}
                onControlsReady={setGraphControls}
                onSpeakUpClick={() => handlePanelModeChange(rightPanelMode === "speakup" ? "atom" : "speakup")}
                isSpeakUpActive={rightPanelMode === "speakup"}
              />
            </div>

            {/* Panneau droit — largeur fixe, hauteur 100% du corps */}
            <div className={styles.rightPane}>
              <RightPanel
                mode={rightPanelMode}
                walletAddress={walletAddress}
                getAccessToken={getAccessToken}
                walletConnected={walletConnected}
                wagmiConfig={wagmiConfig}
                myAtomDetails={myAtomDetails}
                myTriples={myTriples}
                myPositions={myPositions}
                myActivities={myActivities}
                myConnections={myConnections}
                sidebarLoading={sidebarLoading}
                sidebarError={sidebarError}
                selectedAtomDetails={selectedAtomDetails}
                selectedClaims={selectedClaims}
                selectedLoading={selectedLoading || selectedClaimsLoading}
                selectedError={selectedError || selectedClaimsError}
                otherPlayerAtomDetails={otherPlayerAtomDetails}
                otherPlayerWallet={otherPlayerWallet}
                otherPlayerPositions={otherPlayerPositions}
                otherPlayerActivities={otherPlayerActivities}
                otherPlayerConnections={otherPlayerConnections}
                otherPlayerLoading={otherPlayerLoading}
                otherPlayerError={otherPlayerError}
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

// Wrapper avec QueryClientProvider
const GraphComponent: React.FC<GraphComponentProps> = (props) => (
  <PlayerMapQueryClientProvider>
    <GraphComponentInner {...props} />
  </PlayerMapQueryClientProvider>
);

export default GraphComponent;
