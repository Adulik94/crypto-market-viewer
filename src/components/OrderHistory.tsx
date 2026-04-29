import type { Coin } from '../types'
import { useOrdersStore } from '../store/ordersStore'
import { formatQuantity, formatTimestamp, formatUsd } from '../utils/format'

interface Props {
  onSelectCoin?: (coin: Coin) => void
}

const COLUMNS: { label: string; align: 'left' | 'right' }[] = [
  { label: 'Coin', align: 'left' },
  { label: 'Target', align: 'right' },
  { label: 'Execution', align: 'right' },
  { label: 'Slippage', align: 'right' },
  { label: 'Quantity', align: 'right' },
  { label: 'Executed at', align: 'left' },
]

export function OrderHistory({ onSelectCoin }: Props) {
  const history = useOrdersStore((s) => s.history)
  const clearHistory = useOrdersStore((s) => s.clearHistory)

  if (history.length === 0) {
    return (
      <div className="text-sm text-slate-400 italic">
        No executed orders yet. Filled orders will appear here with execution details.
      </div>
    )
  }

  return (
    <div>
      <div className="flex justify-end mb-2">
        <button
          type="button"
          onClick={() => {
            if (confirm('Clear all order history? This cannot be undone.')) clearHistory()
          }}
          className="text-xs rounded-md border border-slate-700 hover:border-rose-500 hover:text-rose-300 px-2 py-1"
        >
          Clear history
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800">
            <tr>
              {COLUMNS.map((col, i) => (
                <th
                  key={col.label}
                  className={`py-2 ${i === 0 ? 'pr-3' : 'px-3'} ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.map((h) => {
              const slippagePct = ((h.executionPrice - h.targetPrice) / h.targetPrice) * 100
              const handleOpenChart = () =>
                onSelectCoin?.({
                  id: h.coinId,
                  name: h.coinName,
                  symbol: h.coinSymbol,
                  rank: 0,
                })
              return (
                <tr key={h.id} className="border-b border-slate-800/60 hover:bg-slate-900/40">
                  <td className="py-2 pr-3">
                    <button
                      type="button"
                      onClick={handleOpenChart}
                      title="Open price chart for this coin"
                      className="text-left hover:text-emerald-300"
                    >
                      <div className="font-medium underline decoration-slate-700 underline-offset-2 hover:decoration-emerald-400">
                        {h.coinName}
                      </div>
                      <div className="text-xs text-slate-400">{h.coinSymbol}</div>
                    </button>
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatUsd(h.targetPrice)}</td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatUsd(h.executionPrice)}
                  </td>
                  <td
                    className={`py-2 px-3 text-right tabular-nums ${
                      slippagePct < 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {`${slippagePct >= 0 ? '+' : ''}${slippagePct.toFixed(2)}%`}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {formatQuantity(h.quantity)}
                  </td>
                  <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                    {formatTimestamp(h.executedAt)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
