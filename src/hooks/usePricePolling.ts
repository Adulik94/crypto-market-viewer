import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchPrices } from '../api/coinpaprika'
import { selectPendingCoinIds, useOrdersStore } from '../store/ordersStore'
import type { PollStatus } from '../types'

const POLL_INTERVAL_MS = 30_000

interface PollingApi {
  status: PollStatus
  /** Last observed price per coin (for display in the UI). */
  livePrices: Record<string, number>
  /** Run a poll now (used by the order form to validate against live price). */
  pollNow: () => Promise<void>
}

/**
 * Drives live-price polling for every coin with at least one pending order.
 *
 * Crossing detection
 * ------------------
 * A limit-buy is filled when the price *crosses* the target from above, i.e.
 *   previousPrice > target  AND  currentPrice <= target
 *
 * The naive `currentPrice <= target` check is wrong for two reasons:
 *   1. It re-fires on every subsequent poll while the price stays below target
 *      (so a single order would "execute" repeatedly).
 *   2. It can't distinguish "the price gapped through the target" from
 *      "the price was already below when we placed the order".
 *
 * We therefore keep an in-memory map of the previous price per coin. The very
 * first observation for a coin only seeds the map (we can't have crossed
 * anything if we have no prior sample). This matches the spec's "show a
 * warning before submission, but allow it" rule for orders placed below spot:
 * they wait for the price to climb above target before they can be filled.
 *
 * Lifecycle
 * ---------
 *   - Subscribed coin set is read fresh from the store on every tick (so newly
 *     added orders are picked up without restarting the interval).
 *   - When the tab is hidden, the interval is cleared. When it becomes visible
 *     again we fire one poll immediately and then restart the interval.
 *   - Any in-flight request is aborted on unmount or when polling stops.
 */
export function usePricePolling(): PollingApi {
  const [status, setStatus] = useState<PollStatus>({ state: 'idle' })
  const [livePrices, setLivePrices] = useState<Record<string, number>>({})

  // The previous-price map is intentionally a ref — it's polling-loop state,
  // not render state, and we don't want it cleared by re-renders.
  const previousPricesRef = useRef<Map<string, number>>(new Map())
  const intervalRef = useRef<number | null>(null)
  const inFlightRef = useRef<AbortController | null>(null)
  const lastSuccessRef = useRef<string | null>(null)

  const runPoll = useCallback(async () => {
    // Always read the latest store snapshot so newly placed orders are included
    // immediately on the next tick.
    const state = useOrdersStore.getState()
    const coinIds = selectPendingCoinIds(state)

    // Drop previous-price entries for coins we no longer track. This guarantees
    // that if the user cancels and re-adds an order on a coin, we re-establish
    // a fresh baseline rather than reusing a stale (possibly hours-old) sample.
    const tracked = new Set(coinIds)
    for (const k of previousPricesRef.current.keys()) {
      if (!tracked.has(k)) previousPricesRef.current.delete(k)
    }

    if (coinIds.length === 0) {
      setStatus({ state: 'idle' })
      return
    }

    setStatus({ state: 'polling' })

    inFlightRef.current?.abort()
    const ac = new AbortController()
    inFlightRef.current = ac

    let results: Awaited<ReturnType<typeof fetchPrices>>
    try {
      results = await fetchPrices(coinIds, ac.signal)
    } catch (err) {
      if (ac.signal.aborted) return
      const message = err instanceof Error ? err.message : String(err)
      setStatus({ state: 'error', message, lastSuccessAt: lastSuccessRef.current })
      return
    }

    if (ac.signal.aborted) return

    const now = new Date().toISOString()
    const successfulPrices: Record<string, number> = {}
    const executions: Array<{ orderId: string; executionPrice: number; executedAt: string }> = []
    let anyError: string | null = null

    // We re-read the pending list here (rather than reusing the snapshot taken
    // before the network call) so that orders added/cancelled mid-flight are
    // correctly reflected.
    const pending = useOrdersStore.getState().pending

    for (const result of results) {
      if ('error' in result) {
        anyError = result.error
        continue
      }
      const { coinId, price } = result
      successfulPrices[coinId] = price

      const prev = previousPricesRef.current.get(coinId)
      if (prev !== undefined) {
        for (const order of pending) {
          if (order.coinId !== coinId) continue
          // Crossing from above: includes "gapped through" (prev >> target >> current).
          if (prev > order.targetPrice && price <= order.targetPrice) {
            executions.push({ orderId: order.id, executionPrice: price, executedAt: now })
          }
        }
      }
      // Update baseline AFTER evaluating crossings, otherwise the very next
      // poll would compare current-vs-current and never detect anything.
      previousPricesRef.current.set(coinId, price)
    }

    if (Object.keys(successfulPrices).length > 0) {
      setLivePrices((prev) => ({ ...prev, ...successfulPrices }))
    }

    if (executions.length > 0) {
      useOrdersStore.getState().executeOrders(executions)
    }

    if (anyError && Object.keys(successfulPrices).length === 0) {
      // Every coin failed — surface as error.
      setStatus({ state: 'error', message: anyError, lastSuccessAt: lastSuccessRef.current })
    } else {
      lastSuccessRef.current = now
      setStatus(
        anyError
          ? { state: 'error', message: anyError, lastSuccessAt: now }
          : { state: 'ok', lastSuccessAt: now },
      )
    }
  }, [])

  const start = useCallback(() => {
    if (intervalRef.current !== null) return
    void runPoll() // immediate poll
    intervalRef.current = window.setInterval(() => {
      void runPoll()
    }, POLL_INTERVAL_MS)
  }, [runPoll])

  const stop = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    inFlightRef.current?.abort()
    inFlightRef.current = null
  }, [])

  // Visibility handling: pause when hidden, resume + immediate poll when visible.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop()
        setStatus({ state: 'paused-hidden' })
      } else {
        start()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    if (document.visibilityState === 'visible') {
      start()
    } else {
      setStatus({ state: 'paused-hidden' })
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [start, stop])

  // If the user adds the very first pending order while the loop is idle,
  // we need to kick off polling. Subscribing to coin-id changes (rather than
  // the whole pending list) keeps re-runs minimal.
  useEffect(() => {
    let prevIds: string[] = selectPendingCoinIds(useOrdersStore.getState())
    const unsub = useOrdersStore.subscribe((state) => {
      const ids = selectPendingCoinIds(state)
      const sameLength = ids.length === prevIds.length
      const sameMembers =
        sameLength && ids.every((id) => prevIds.includes(id))
      if (sameMembers) return
      const becameNonEmpty = prevIds.length === 0 && ids.length > 0
      prevIds = ids
      if (document.visibilityState !== 'visible') return
      if (becameNonEmpty) {
        // Restart loop so we get an immediate poll for the newly-tracked coin.
        stop()
        start()
      } else {
        // Set membership changed (e.g. new coin added or last order cancelled).
        // Fire an immediate poll so the new coin gets a baseline ASAP and the
        // dropped coin is purged from the previous-price map.
        void runPoll()
      }
    })
    return () => {
      unsub()
    }
  }, [runPoll, start, stop])

  return { status, livePrices, pollNow: runPoll }
}
