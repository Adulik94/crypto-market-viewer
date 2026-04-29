import type { Coin } from '../types'
import { useOrdersStore } from '../store/ordersStore'
import { formatQuantity, formatTimestamp, formatUsd } from '../utils/format'

interface Props {
  livePrices: Record<string, number>
  onSelectCoin?: (coin: Coin) => void
}

const COLUMNS: { label: string | null; align: 'left' | 'right' | null }[] = [
  { label: 'Coin', align: 'left' },
  { label: 'Target', align: 'right' },
  { label: 'Live', align: 'right' },
  { label: 'Distance', align: 'right' },
  { label: 'Quantity', align: 'right' },
  { label: 'Placed', align: 'left' },
  { label: null, align: null },
]

export function PendingOrders({ livePrices, onSelectCoin }: Props) {
  const pending = useOrdersStore((s) => s.pending)
  const cancelOrder = useOrdersStore((s) => s.cancelOrder)

  if (pending.length === 0) {
    return (
      <div className="text-sm text-slate-400 italic">
        No pending orders. Place one above to start polling its coin.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs uppercase text-slate-400 border-b border-slate-800">
          <tr>
            {COLUMNS.map((col, i) => {
              const padding =
                i === 0 ? 'pr-3' : i === COLUMNS.length - 1 ? 'pl-3' : 'px-3'
              const align =
                col.align === 'right' ? 'text-right' : col.align === 'left' ? 'text-left' : ''
              return (
                <th key={col.label ?? `_spacer-${i}`} className={`py-2 ${padding} ${align}`}>
                  {col.label}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {pending.map((o) => {
            const live = livePrices[o.coinId]
            const distancePct =
              live !== undefined ? ((live - o.targetPrice) / o.targetPrice) * 100 : null
            const armed = live !== undefined && live > o.targetPrice
            const handleOpenChart = () =>
              onSelectCoin?.({
                id: o.coinId,
                name: o.coinName,
                symbol: o.coinSymbol,
                rank: 0,
              })
            return (
              <tr key={o.id} className="border-b border-slate-800/60 hover:bg-slate-900/40">
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={handleOpenChart}
                    title="Open price chart for this coin"
                    className="text-left hover:text-emerald-300"
                  >
                    <div className="font-medium underline decoration-slate-700 underline-offset-2 hover:decoration-emerald-400">
                      {o.coinName}
                    </div>
                    <div className="text-xs text-slate-400">{o.coinSymbol}</div>
                  </button>
                </td>
                <td className="py-2 px-3 text-right tabular-nums">{formatUsd(o.targetPrice)}</td>
                <td className="py-2 px-3 text-right tabular-nums">
                  {live !== undefined ? formatUsd(live) : <span className="text-slate-500">—</span>}
                </td>
                <td
                  className={`py-2 px-3 text-right tabular-nums ${
                    distancePct === null
                      ? ''
                      : distancePct > 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  {distancePct !== null ? `${distancePct >= 0 ? '+' : ''}${distancePct.toFixed(2)}%` : '—'}
                </td>
                <td className="py-2 px-3 text-right tabular-nums">{formatQuantity(o.quantity)}</td>
                <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                  {formatTimestamp(o.createdAt)}
                </td>
                <td className="py-2 pl-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    {armed ? (
                      <span
                        title="Live price is above target — order is waiting for a downward crossing."
                        className="text-xs px-2 py-0.5 rounded bg-emerald-900/50 text-emerald-300 border border-emerald-700/50"
                      >
                        armed
                      </span>
                    ) : live !== undefined ? (
                      <span
                        title="Live price is at or below target — order will fill the next time the price first goes above and then crosses back down."
                        className="text-xs px-2 py-0.5 rounded bg-amber-900/40 text-amber-300 border border-amber-700/50"
                      >
                        waiting
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => cancelOrder(o.id)}
                      className="text-xs rounded-md border border-slate-700 hover:border-rose-500 hover:text-rose-300 px-2 py-1"
                    >
                      Cancel
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
