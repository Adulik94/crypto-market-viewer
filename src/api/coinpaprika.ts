import type { Coin } from '../types'

const BASE = 'https://api.coinpaprika.com/v1'

interface PaprikaTickerResponse {
  id: string
  name: string
  symbol: string
  rank: number
  quotes: {
    USD: {
      price: number
    }
  }
}

/**
 * Fetch the top N coins by market-cap rank.
 * The /tickers endpoint already returns rank-sorted results, so a single call
 * gives us everything we need to populate the searchable dropdown.
 */
export async function fetchTopCoins(limit = 200): Promise<Coin[]> {
  const res = await fetch(`${BASE}/tickers?limit=${limit}`)
  if (!res.ok) throw new Error(`CoinPaprika /tickers failed: ${res.status}`)
  const data: PaprikaTickerResponse[] = await res.json()
  return data
    .map((t) => ({ id: t.id, name: t.name, symbol: t.symbol, rank: t.rank }))
    .sort((a, b) => a.rank - b.rank)
}

export interface PriceTick {
  coinId: string
  price: number
  fetchedAt: string
}

/**
 * Fetch the current USD price for a single coin.
 * We deliberately call /tickers/{id} per coin (in parallel) instead of /tickers
 * with a server-side filter because:
 *   - the global /tickers payload is ~1MB even when we only care about a few coins
 *   - per-coin requests fail independently, so one bad coin can't break the cycle
 */
export async function fetchPrice(coinId: string, signal?: AbortSignal): Promise<PriceTick> {
  const res = await fetch(`${BASE}/tickers/${encodeURIComponent(coinId)}`, { signal })
  if (!res.ok) throw new Error(`CoinPaprika /tickers/${coinId} failed: ${res.status}`)
  const data: PaprikaTickerResponse = await res.json()
  return {
    coinId: data.id,
    price: data.quotes.USD.price,
    fetchedAt: new Date().toISOString(),
  }
}

/** Fetch prices for multiple coins in parallel. Failures are returned as null entries. */
export async function fetchPrices(
  coinIds: string[],
  signal?: AbortSignal,
): Promise<Array<PriceTick | { coinId: string; error: string }>> {
  return Promise.all(
    coinIds.map(async (id) => {
      try {
        return await fetchPrice(id, signal)
      } catch (err) {
        return { coinId: id, error: err instanceof Error ? err.message : String(err) }
      }
    }),
  )
}
