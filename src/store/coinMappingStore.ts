import { create } from 'zustand'
import type { Coin } from '../types'

const CG_BASE = 'https://api.coingecko.com/api/v3'
const DEMO_KEY = (import.meta.env.VITE_COINGECKO_API_KEY as string | undefined) ?? ''

interface CgListItem {
  id: string
  symbol: string
  name: string
}

export type MappingStatus = 'idle' | 'loading' | 'ready' | 'error'

interface MappingState {
  status: MappingStatus
  error: string | null
  /** CoinPaprika id  →  CoinGecko id, for every coin we successfully matched. */
  byPaprikaId: Record<string, string>
  /** Set of CoinPaprika ids we could not map (kept as a list for cheap snapshots). */
  unmatched: string[]
  /** The CoinPaprika coins the mapping was built against. Kept so `retry()` is parameterless. */
  sourceCoins: Coin[]

  /**
   * Build the mapping for the given CoinPaprika coin list.
   * - Idempotent: if the mapping is already `ready` for the same coin set, no-op.
   * - Caches the CoinGecko `/coins/list` response in module memory so repeated
   *   inits during a session don't re-hit the API.
   */
  init: (coins: Coin[]) => Promise<void>
  /** Force a re-fetch (used by the retry button if the initial load failed). */
  retry: () => Promise<void>
}

let cgListPromise: Promise<CgListItem[]> | null = null

function fetchCgList(): Promise<CgListItem[]> {
  if (cgListPromise) return cgListPromise
  cgListPromise = (async () => {
    const headers: HeadersInit = DEMO_KEY ? { 'x-cg-demo-api-key': DEMO_KEY } : {}
    const res = await fetch(`${CG_BASE}/coins/list`, { headers })
    if (!res.ok) throw new Error(`CoinGecko /coins/list failed: ${res.status}`)
    return (await res.json()) as CgListItem[]
  })().catch((err) => {
    cgListPromise = null
    throw err
  })
  return cgListPromise
}

/**
 * Build the mapping using the spec's matching rule: "match by symbol AND name".
 *
 * Implementation:
 *   1. Index every CoinGecko coin under the case-insensitive composite key
 *      `${symbol}|${name}`. If multiple CG entries share the same key
 *      (rare but possible — duplicates / forks), prefer the shortest id, which
 *      empirically tends to be the canonical project.
 *   2. Look every CoinPaprika coin up by the same key. Hits go into the
 *      forward map; misses are recorded in `unmatched` so the chart UI can
 *      show a clear message instead of silently failing.
 *
 * We deliberately do NOT fall back to a symbol-only match: the spec is
 * explicit, and a symbol-only fallback would silently confuse coins that
 * share a ticker (think `UNI`, `APE`, `LUNA`).
 */
function buildMapping(
  paprikaCoins: Coin[],
  cgList: CgListItem[],
): { byPaprikaId: Record<string, string>; unmatched: string[] } {
  const cgIndex = new Map<string, string[]>()
  for (const cg of cgList) {
    const key = `${cg.symbol.toLowerCase()}|${cg.name.toLowerCase()}`
    const arr = cgIndex.get(key)
    if (arr) arr.push(cg.id)
    else cgIndex.set(key, [cg.id])
  }

  const byPaprikaId: Record<string, string> = {}
  const unmatched: string[] = []
  for (const cp of paprikaCoins) {
    const key = `${cp.symbol.toLowerCase()}|${cp.name.toLowerCase()}`
    const candidates = cgIndex.get(key)
    if (!candidates || candidates.length === 0) {
      unmatched.push(cp.id)
      continue
    }
    const chosen =
      candidates.length === 1
        ? candidates[0]
        : [...candidates].sort((a, b) => a.length - b.length)[0]
    byPaprikaId[cp.id] = chosen
  }
  return { byPaprikaId, unmatched }
}

function sameSourceCoins(a: Coin[], b: Coin[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a.map((c) => c.id))
  for (const c of b) if (!set.has(c.id)) return false
  return true
}

export const useCoinMappingStore = create<MappingState>()((set, get) => ({
  status: 'idle',
  error: null,
  byPaprikaId: {},
  unmatched: [],
  sourceCoins: [],

  init: async (coins) => {
    if (coins.length === 0) return
    const { status, sourceCoins } = get()
    // Already done for this exact coin set: no-op.
    if (status === 'ready' && sameSourceCoins(sourceCoins, coins)) return
    if (status === 'loading') return
    set({ status: 'loading', error: null, sourceCoins: coins })
    try {
      const cgList = await fetchCgList()
      const { byPaprikaId, unmatched } = buildMapping(coins, cgList)
      set({
        status: 'ready',
        error: null,
        byPaprikaId,
        unmatched,
        sourceCoins: coins,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      set({ status: 'error', error: message, sourceCoins: coins })
    }
  },

  retry: async () => {
    const { sourceCoins } = get()
    if (sourceCoins.length === 0) return
    cgListPromise = null
    set({ status: 'idle' })
    await get().init(sourceCoins)
  },
}))

/** Convenience selector for the chart hook: returns null if the mapping isn't ready or the coin is unmatched. */
export function selectCoinGeckoId(state: MappingState, paprikaId: string | null): string | null {
  if (!paprikaId || state.status !== 'ready') return null
  return state.byPaprikaId[paprikaId] ?? null
}
