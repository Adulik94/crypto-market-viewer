import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Coin } from '../types'
import { useChartData } from '../hooks/useChartData'
import { formatUsd } from '../utils/format'

interface Props {
  coin: Coin | null
}

const RANGES: Array<{ label: string; days: number }> = [
  { label: '1D', days: 1 },
  { label: '7D', days: 7 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '1Y', days: 365 },
]

export function CoinChart({ coin }: Props) {
  const [days, setDays] = useState(7)
  const { phase, points, error, retry } = useChartData(coin, days)

  const data = useMemo(
    () => points.map((p) => ({ time: p.timestamp, price: p.price })),
    [points],
  )

  if (!coin) {
    return (
      <div className="text-sm text-slate-400 italic">
        Pick a coin in the order form, click any row in pending orders / history, or use the
        dropdown above to view its price history.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <div className="font-medium">
            {coin.name} <span className="text-slate-400 font-normal">({coin.symbol})</span>
          </div>
          <div className="text-xs text-slate-400">Historical price · CoinGecko</div>
        </div>
        <div
          className="flex gap-1"
          role="tablist"
          aria-label="Chart timeframe"
        >
          {RANGES.map((r) => {
            const active = r.days === days
            return (
              <button
                key={r.days}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDays(r.days)}
                className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                  active
                    ? 'bg-slate-700 border-slate-600 text-slate-100'
                    : 'border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {r.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="h-72 w-full rounded-md border border-slate-800 bg-slate-900/40 p-2">
        <ChartBody
          phase={phase}
          coin={coin}
          data={data}
          days={days}
          error={error}
          onRetry={retry}
        />
      </div>
    </div>
  )
}

interface BodyProps {
  phase: ReturnType<typeof useChartData>['phase']
  coin: Coin
  data: Array<{ time: number; price: number }>
  days: number
  error: string | null
  onRetry: () => void
}

function ChartBody({ phase, coin, data, days, error, onRetry }: BodyProps) {
  if (phase === 'mapping-loading') {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-400">
        Building CoinPaprika ↔ CoinGecko mapping…
      </div>
    )
  }
  if (phase === 'mapping-error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-4">
        <div className="text-sm text-rose-300">
          Failed to load CoinGecko coin list (mapping unavailable).
        </div>
        {error && <div className="text-xs text-slate-500">{error}</div>}
        <button
          type="button"
          onClick={onRetry}
          className="text-xs rounded-md border border-slate-600 hover:border-slate-400 px-2 py-1"
        >
          Retry
        </button>
      </div>
    )
  }
  if (phase === 'unmapped') {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-300 text-center px-4">
        No CoinGecko mapping for{' '}
        <span className="font-medium px-1">
          {coin.name} ({coin.symbol})
        </span>
        . Historical price data isn't available for this coin.
      </div>
    )
  }
  if (phase === 'loading') {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-400">
        Loading chart…
      </div>
    )
  }
  if (phase === 'error') {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-4">
        <div className="text-sm text-rose-300">Couldn't load chart data.</div>
        {error && <div className="text-xs text-slate-500">{error}</div>}
        <button
          type="button"
          onClick={onRetry}
          className="text-xs rounded-md border border-slate-600 hover:border-slate-400 px-2 py-1"
        >
          Retry
        </button>
      </div>
    )
  }
  if (phase === 'ready' && data.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-400">
        No data points returned.
      </div>
    )
  }
  if (phase === 'ready') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
          <XAxis
            dataKey="time"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(t) =>
              days <= 1
                ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : new Date(t).toLocaleDateString()
            }
            stroke="#64748b"
            fontSize={11}
            minTickGap={32}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickFormatter={(v) => formatUsd(v, { compact: true })}
            stroke="#64748b"
            fontSize={11}
            width={70}
          />
          <Tooltip
            contentStyle={{
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: 6,
              fontSize: 12,
            }}
            labelFormatter={(t) => new Date(t as number).toLocaleString()}
            formatter={(v: number) => [formatUsd(v), 'Price']}
          />
          <Line
            type="monotone"
            dataKey="price"
            stroke="#34d399"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    )
  }
  return null
}
