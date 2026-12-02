// Player-map/src/contexts/GameContext.tsx
import React, { createContext, useContext, useState, useEffect } from 'react'
import type { GameConfig } from '../types/PlayerMapConfig'
import { fetchAtomDetails } from '../api/fetchAtomDetails'
import { Network } from '../hooks/useAtomData'
import { ipfsToHttpUrl, isIpfsUrl } from '../utils/pinata'

export interface ResolvedClaim {
  atomId: string
  label: string
  imageUrl?: string
  score_type?: string
}

export interface ResolvedGuild {
  atomId: string
  label: string
}

export interface ResolvedGame {
  atomId: string
  label: string
  imageUrl?: string
  claims: ResolvedClaim[]
  guilds: ResolvedGuild[]
}

export interface GameContextValue {
  games: ResolvedGame[]
  activeGame: ResolvedGame | null
  setActiveGameId: (atomId: string) => void
  isLoading: boolean
}

const GameContext = createContext<GameContextValue | null>(null)

interface GameContextProviderProps {
  games: GameConfig[]
  activeGameId?: string
  onGameChange?: (atomId: string) => void
  children: React.ReactNode
}

const STORAGE_KEY = 'playermap_activeGameId'

export const GameContextProvider: React.FC<GameContextProviderProps> = ({
  games,
  activeGameId: initialActiveGameId,
  onGameChange,
  children,
}) => {
  const [resolvedGames, setResolvedGames] = useState<ResolvedGame[]>([])
  const [activeGameId, setActiveGameIdState] = useState<string | undefined>(
    initialActiveGameId ?? localStorage.getItem(STORAGE_KEY) ?? games[0]?.atomId
  )
  const [isLoading, setIsLoading] = useState(true)

  // Depend on the CONTENT of `games`, not its identity: hosts often pass a fresh array on every render
  // (e.g. Object.values(...)), which used to re-resolve every atom on each parent render.
  const gamesKey = JSON.stringify(games)

  useEffect(() => {
    if (games.length === 0) {
      setIsLoading(false)
      return
    }

    const resolveAll = async () => {
      setIsLoading(true)

      // Collect all unique atom IDs across all games, claims, and guilds
      const allAtomIds = Array.from(new Set([
        ...games.map(g => g.atomId),
        ...games.flatMap(g => g.claims.map(c => c.atomId)),
        ...games.flatMap(g => (g.guilds ?? []).map(guild => guild.atomId)),
      ]))

      // Resolve all in parallel
      const details = await Promise.all(
        allAtomIds.map(id => fetchAtomDetails(id, Network.MAINNET).catch(() => null))
      )

      // Build lookup: atomId → { label, imageUrl }
      const lookup = new Map<string, { label: string; imageUrl?: string }>()
      allAtomIds.forEach((id, i) => {
        const d = details[i]
        const rawImage = d?.image
        const imageUrl = rawImage
          ? (isIpfsUrl(rawImage) ? ipfsToHttpUrl(rawImage) : rawImage)
          : undefined
        lookup.set(id, {
          label: d?.label ?? `${id.slice(0, 8)}…${id.slice(-4)}`,
          imageUrl,
        })
      })

      const resolved: ResolvedGame[] = games.map(g => ({
        atomId: g.atomId,
        label: lookup.get(g.atomId)?.label ?? `${g.atomId.slice(0, 8)}…${g.atomId.slice(-4)}`,
        imageUrl: lookup.get(g.atomId)?.imageUrl,
        claims: g.claims.map(c => ({
          atomId: c.atomId,
          label: lookup.get(c.atomId)?.label ?? `${c.atomId.slice(0, 8)}…${c.atomId.slice(-4)}`,
          imageUrl: lookup.get(c.atomId)?.imageUrl,
          score_type: c.score_type,
        })),
        guilds: (g.guilds ?? []).map(guild => ({
          atomId: guild.atomId,
          label: lookup.get(guild.atomId)?.label ?? `${guild.atomId.slice(0, 8)}…${guild.atomId.slice(-4)}`,
        })),
      }))

      setResolvedGames(resolved)
      setIsLoading(false)
    }

    resolveAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gamesKey])

  const setActiveGameId = (atomId: string) => {
    setActiveGameIdState(atomId)
    localStorage.setItem(STORAGE_KEY, atomId)
    onGameChange?.(atomId)
  }

  const activeGame =
    resolvedGames.find(g => g.atomId === activeGameId) ?? resolvedGames[0] ?? null

  return (
    <GameContext.Provider value={{ games: resolvedGames, activeGame, setActiveGameId, isLoading }}>
      {children}
    </GameContext.Provider>
  )
}

export function useGameContext(): GameContextValue {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGameContext must be used inside GameContextProvider')
  return ctx
}
