import { useEffect, useState } from 'react'
import type { Coin } from '../types'
import { fetchTopCoins } from '../api/coinpaprika'

interface CoinListState {
  coins: Coin[]
  loading: boolean
  error: string | null
}

const CACHE_KEY = 'cmv.coinList.v1'
const CACHE_TTL_MS = 10 * 60 * 1000 // 10 minutes — list of top-200 changes slowly.

interface CachedPayload {
  coins: Coin[]
  cachedAt: number
}

function readCache(): CachedPayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedPayload
    if (!parsed?.coins?.length || typeof parsed.cachedAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function writeCache(coins: Coin[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ coins, cachedAt: Date.now() }))
  } catch {
    // localStorage may be full or disabled — non-fatal.
  }
}

export function useCoinList(): CoinListState {
  const [state, setState] = useState<CoinListState>(() => {
    const cached = readCache()
    return {
      coins: cached?.coins ?? [],
      loading: !cached,
      error: null,
    }
  })

  useEffect(() => {
    const cached = readCache()
    const fresh = cached && Date.now() - cached.cachedAt < CACHE_TTL_MS
    if (fresh) return
    let cancelled = false
    ;(async () => {
      try {
        const coins = await fetchTopCoins(200)
        if (cancelled) return
        writeCache(coins)
        setState({ coins, loading: false, error: null })
      } catch (err) {
        if (cancelled) return
        const message = err instanceof Error ? err.message : String(err)
        setState((s) => ({
          coins: s.coins,
          loading: false,
          error: s.coins.length > 0 ? null : message,
        }))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return state
}
