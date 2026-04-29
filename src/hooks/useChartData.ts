import { useCallback, useEffect, useRef, useState } from 'react'
import type { Coin } from '../types'
import {
  fetchMarketChart,
  getCachedChart,
  setCachedChart,
  type ChartPoint,
} from '../api/coingecko'
import { selectCoinGeckoId, useCoinMappingStore } from '../store/coinMappingStore'

export type ChartPhase =
  | 'idle'
  | 'mapping-loading'
  | 'mapping-error'
  | 'unmapped'
  | 'loading'
  | 'ready'
  | 'error'

export interface ChartState {
  phase: ChartPhase
  points: ChartPoint[]
  error: string | null
  /** Resolved CoinGecko id for the current coin, or null if unmapped/not yet known. */
  coingeckoId: string | null
  /** Re-runs the most recent failed action (mapping load, or chart fetch). */
  retry: () => void
}


export function useChartData(coin: Coin | null, days: number): ChartState {
  const mappingStatus = useCoinMappingStore((s) => s.status)
  const mappingError = useCoinMappingStore((s) => s.error)
  const cgId = useCoinMappingStore((s) => selectCoinGeckoId(s, coin?.id ?? null))
  const isUnmapped = useCoinMappingStore(
    (s) => coin !== null && s.status === 'ready' && !s.byPaprikaId[coin.id],
  )

  const [state, setState] = useState<ChartState>(() => ({
    phase: 'idle',
    points: [],
    error: null,
    coingeckoId: null,
    retry: () => {},
  }))

  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)

  const retry = useCallback(() => {
    if (mappingStatus === 'error') {
      void useCoinMappingStore.getState().retry()
    }
    setRetryNonce((n) => n + 1)
  }, [mappingStatus])

  useEffect(() => {
    if (!coin) {
      setState({
        phase: 'idle',
        points: [],
        error: null,
        coingeckoId: null,
        retry,
      })
      return
    }

    if (mappingStatus === 'loading' || mappingStatus === 'idle') {
      setState((prev) => ({ ...prev, phase: 'mapping-loading', error: null, retry }))
      return
    }

    if (mappingStatus === 'error') {
      setState({
        phase: 'mapping-error',
        points: [],
        error: mappingError,
        coingeckoId: null,
        retry,
      })
      return
    }

    if (isUnmapped || !cgId) {
      setState({
        phase: 'unmapped',
        points: [],
        error: null,
        coingeckoId: null,
        retry,
      })
      return
    }

    // Cache hit → render synchronously, no network call, no loading flash.
    const cached = getCachedChart(cgId, days)
    if (cached) {
      setState({
        phase: 'ready',
        points: cached,
        error: null,
        coingeckoId: cgId,
        retry,
      })
      return
    }

    const myRequestId = ++requestIdRef.current
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac

    setState((prev) => ({
      phase: 'loading',
      points: prev.coingeckoId === cgId ? prev.points : [],
      error: null,
      coingeckoId: cgId,
      retry,
    }))

    ;(async () => {
      try {
        const points = await fetchMarketChart(cgId, days, ac.signal)
        // Both guards are intentional. AbortController handles the common case
        // (cancelled fetch rejects with AbortError); the request-id guard is
        // belt-and-braces for any edge case where the response materializes
        // after a new request was started but before the old controller's
        // abort had a chance to propagate.
        if (ac.signal.aborted) return
        if (myRequestId !== requestIdRef.current) return
        setCachedChart(cgId, days, points)
        setState({
          phase: 'ready',
          points,
          error: null,
          coingeckoId: cgId,
          retry,
        })
      } catch (err) {
        if (ac.signal.aborted) return
        if (myRequestId !== requestIdRef.current) return
        setState({
          phase: 'error',
          points: [],
          error: err instanceof Error ? err.message : String(err),
          coingeckoId: cgId,
          retry,
        })
      }
    })()

    return () => {
      ac.abort()
    }
  }, [coin, days, cgId, isUnmapped, mappingStatus, mappingError, retryNonce, retry])

  return state
}
