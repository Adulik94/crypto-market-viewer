import { useEffect, useMemo, useState } from 'react'
import type { Coin } from '../types'
import { CoinSelect } from './CoinSelect'
import { useOrdersStore } from '../store/ordersStore'
import { fetchPrice } from '../api/coinpaprika'
import { formatUsd } from '../utils/format'

interface Props {
  coins: Coin[]
  livePrices: Record<string, number>
  onSelectCoin?: (coin: Coin | null) => void
}

/**
 * Lets the user place a new pending limit-buy order.
 *
 * The "target already below current" warning is computed against:
 *   - the most recent live-poll price for the coin if available, otherwise
 *   - a one-shot fetch performed when the coin is selected (so the warning
 *     still appears for coins that have no other pending order yet).
 */
export function OrderForm({ coins, livePrices, onSelectCoin }: Props) {
  const addOrder = useOrdersStore((s) => s.addOrder)

  const [coin, setCoin] = useState<Coin | null>(null)
  const [targetStr, setTargetStr] = useState('')
  const [quantityStr, setQuantityStr] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [oneShotPrice, setOneShotPrice] = useState<number | null>(null)
  const [oneShotLoading, setOneShotLoading] = useState(false)

  // Whenever the user picks a different coin: reset confirm state and pull a
  // fresh spot price so the warning logic has something to compare against
  // even if no order on this coin is currently being polled.
  useEffect(() => {
    setConfirming(false)
    setOneShotPrice(null)
    if (!coin) return
    if (livePrices[coin.id] !== undefined) return
    let cancelled = false
    setOneShotLoading(true)
    fetchPrice(coin.id)
      .then((p) => {
        if (!cancelled) setOneShotPrice(p.price)
      })
      .catch(() => {
        // Non-fatal: warning just won't render if we can't get a reference price.
      })
      .finally(() => {
        if (!cancelled) setOneShotLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [coin, livePrices])

  const referencePrice: number | null = useMemo(() => {
    if (!coin) return null
    if (livePrices[coin.id] !== undefined) return livePrices[coin.id]
    return oneShotPrice
  }, [coin, livePrices, oneShotPrice])

  const target = parseFloat(targetStr)
  const quantity = parseFloat(quantityStr)
  const validNumbers =
    Number.isFinite(target) && target > 0 && Number.isFinite(quantity) && quantity > 0

  const targetBelowSpot =
    validNumbers && referencePrice !== null && target >= referencePrice

  function reset() {
    setCoin(null)
    setTargetStr('')
    setQuantityStr('')
    setConfirming(false)
    setOneShotPrice(null)
    onSelectCoin?.(null)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!coin || !validNumbers) return
    if (targetBelowSpot && !confirming) {
      setConfirming(true)
      return
    }
    addOrder({
      coinId: coin.id,
      coinName: coin.name,
      coinSymbol: coin.symbol,
      targetPrice: target,
      quantity,
      priceAtCreation: referencePrice,
    })
    reset()
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-slate-400 mb-1">Coin</label>
        <CoinSelect
          coins={coins}
          value={coin}
          onChange={(c) => {
            setCoin(c)
            onSelectCoin?.(c)
          }}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">
            Target price (USD)
          </label>
          <input
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            value={targetStr}
            onChange={(e) => {
              setTargetStr(e.target.value)
              setConfirming(false)
            }}
            placeholder="e.g. 60000"
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Quantity</label>
          <input
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            value={quantityStr}
            onChange={(e) => setQuantityStr(e.target.value)}
            placeholder="e.g. 0.25"
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:border-slate-500"
          />
        </div>
      </div>

      {coin && (
        <div className="text-xs text-slate-400">
          Reference price:{' '}
          {oneShotLoading && referencePrice === null ? (
            <span>fetching…</span>
          ) : (
            <span className="text-slate-200 font-medium">{formatUsd(referencePrice)}</span>
          )}
        </div>
      )}

      {targetBelowSpot && (
        <div className="rounded-md border border-amber-700/50 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          Heads up: your target ({formatUsd(target)}) is at or above the current price (
          {formatUsd(referencePrice)}). The order will only execute if the price first rises
          above the target and then falls back through it.
          {confirming && (
            <div className="mt-1 font-medium">Click "Place order" again to confirm.</div>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={!coin || !validNumbers}
          className="rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-400 px-4 py-2 text-sm font-medium"
        >
          {confirming ? 'Confirm & place order' : 'Place order'}
        </button>
        {(coin || targetStr || quantityStr) && (
          <button
            type="button"
            onClick={reset}
            className="rounded-md border border-slate-700 hover:border-slate-500 px-3 py-2 text-sm"
          >
            Reset
          </button>
        )}
      </div>
    </form>
  )
}
