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

/**
 * Drives the price chart for one (coin, timeframe).
 *
 * Behaviour the spec specifically tests:
 *   - Switching timeframe cancels any in-flight request via AbortController.
 *   - We additionally guard with a monotonically increasing request id so a
 *     late-completing response that somehow escaped the abort can never
 *     overwrite the current chart. This is what makes the rapid-switch test
 *     deterministic ("the chart must only ever show data from the most
 *     recently requested timeframe").
 *   - Per-(coin, timeframe) data is cached in module memory; a revisit returns
 *     synchronously without firing a network request.
 *   - If the coin has no CoinGecko mapping, we surface that as a distinct
 *     `unmapped` phase so the UI can show a clear message instead of crashing
 *     or pretending the request just failed.
 */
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
  // Monotonic counter we bump from the retry button to re-trigger the effect
  // even when (coin, days) haven't changed.
  const [retryNonce, setRetryNonce] = useState(0)

  const retry = useCallback(() => {
    if (mappingStatus === 'error') {
      // Re-run the mapping load against the coin set the store remembers;
      // the chart effect below will pick up the new mapping status.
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
