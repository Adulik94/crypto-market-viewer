import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCoinList } from './hooks/useCoinList'
import { usePricePolling } from './hooks/usePricePolling'
import { useOrdersStore, selectPendingCoinIds } from './store/ordersStore'
import { useCoinMappingStore } from './store/coinMappingStore'
import { OrderForm } from './components/OrderForm'
import { PendingOrders } from './components/PendingOrders'
import { OrderHistory } from './components/OrderHistory'
import { CoinChart } from './components/CoinChart'
import { CoinSelect } from './components/CoinSelect'
import { PollStatusBadge } from './components/PollStatusBadge'
import type { Coin } from './types'

export default function App() {
  const { coins, loading: coinsLoading, error: coinsError } = useCoinList()
  const { status, livePrices } = usePricePolling()
  const pendingCoinIds = useOrdersStore(selectPendingCoinIds)

  // Initialize the CoinPaprika ↔ CoinGecko mapping as soon as the top-200
  // list arrives. The store is idempotent for the same coin set, so this
  // effect won't refetch on re-renders.
  const initMapping = useCoinMappingStore((s) => s.init)
  useEffect(() => {
    if (coins.length > 0) void initMapping(coins)
  }, [coins, initMapping])

  // The chart pane is independent of order placement: the user can browse any
  // coin's history without committing to an order. Defaults to the most recent
  // coin selected in the form, but can be overridden via its own dropdown or
  // by clicking a row in pending orders / history.
  const [chartCoin, setChartCoin] = useState<Coin | null>(null)
  const chartSectionRef = useRef<HTMLDivElement>(null)

  const handleSelectCoin = useCallback((coin: Coin | null) => {
    setChartCoin(coin)
    if (coin && chartSectionRef.current) {
      // Smooth-scroll the chart into view on small screens. No-op on desktop
      // where the chart is already visible side-by-side.
      chartSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [])

  const trackedCoinCount = pendingCoinIds.length

  const headerStatus = useMemo(
    () => <PollStatusBadge status={status} trackedCoinCount={trackedCoinCount} />,
    [status, trackedCoinCount],
  )

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-lg font-semibold">Crypto Market Viewer</h1>
            <p className="text-xs text-slate-400">
              Limit order simulator (CoinPaprika) · Price chart (CoinGecko)
            </p>
          </div>
          {headerStatus}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {coinsError && coins.length === 0 && (
          <div className="rounded-md border border-rose-700/50 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">
            Failed to load coin list from CoinPaprika: {coinsError}
          </div>
        )}

        <section className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
            <h2 className="text-sm font-semibold text-slate-200 mb-3">Place limit order</h2>
            {coinsLoading && coins.length === 0 ? (
              <div className="text-sm text-slate-400">Loading top 200 coins…</div>
            ) : (
              <OrderForm coins={coins} livePrices={livePrices} onSelectCoin={handleSelectCoin} />
            )}
          </div>

          <div
            ref={chartSectionRef}
            className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">Price chart</h2>
              <div className="w-56">
                <CoinSelect
                  coins={coins}
                  value={chartCoin}
                  onChange={handleSelectCoin}
                  placeholder="Browse any coin…"
                  disabled={coinsLoading && coins.length === 0}
                />
              </div>
            </div>
            <CoinChart coin={chartCoin} />
          </div>
        </section>

        <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-sm font-semibold text-slate-200 mb-3">Pending orders</h2>
          <PendingOrders livePrices={livePrices} onSelectCoin={handleSelectCoin} />
        </section>

        <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
          <h2 className="text-sm font-semibold text-slate-200 mb-3">Order history</h2>
          <OrderHistory onSelectCoin={handleSelectCoin} />
        </section>

        <footer className="text-xs text-slate-500 pb-8">
          Polling every 30s while this tab is visible. Orders and history persist in your
          browser's localStorage. Chart data is cached per coin + timeframe for the session.
        </footer>
      </main>
    </div>
  )
}
