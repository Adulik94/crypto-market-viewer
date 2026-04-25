const BASE = 'https://api.coingecko.com/api/v3'
const DEMO_KEY = (import.meta.env.VITE_COINGECKO_API_KEY as string | undefined) ?? ''

function headers(): HeadersInit {
  // The Demo plan accepts the key via the `x-cg-demo-api-key` header.
  // Requests still work without a key but get aggressively rate-limited.
  return DEMO_KEY ? { 'x-cg-demo-api-key': DEMO_KEY } : {}
}

export interface ChartPoint {
  timestamp: number
  price: number
}

/**
 * In-memory cache keyed by `${coingeckoId}:${days}`.
 *
 * Per the spec: "Chart data per coin per timeframe must be cached within the
 * session — do not re-fetch if the user revisits the same coin and timeframe."
 *
 * We deliberately keep this in module memory (not localStorage):
 *   - The spec scopes the cache to the session.
 *   - Cached price points would go stale across days/weeks if persisted.
 *   - It also keeps the Demo plan's 30 req/min budget intact while clicking
 *     between timeframes.
 */
const chartCache = new Map<string, ChartPoint[]>()

function cacheKey(coingeckoId: string, days: number): string {
  return `${coingeckoId}:${days}`
}

export function getCachedChart(coingeckoId: string, days: number): ChartPoint[] | null {
  return chartCache.get(cacheKey(coingeckoId, days)) ?? null
}

export function setCachedChart(coingeckoId: string, days: number, points: ChartPoint[]): void {
  chartCache.set(cacheKey(coingeckoId, days), points)
}

/**
 * Fetch historical price points for a coin over the last N days.
 * CoinGecko returns `prices: [[ts, price], ...]`.
 *
 * Note: the Demo plan caps single requests at 365 days of data, which is the
 * largest timeframe we expose anyway.
 */
export async function fetchMarketChart(
  coingeckoId: string,
  days: number,
  signal?: AbortSignal,
): Promise<ChartPoint[]> {
  const url = `${BASE}/coins/${encodeURIComponent(coingeckoId)}/market_chart?vs_currency=usd&days=${days}`
  const res = await fetch(url, { headers: headers(), signal })
  if (!res.ok) throw new Error(`CoinGecko /market_chart failed: ${res.status}`)
  const json = (await res.json()) as { prices: [number, number][] }
  return json.prices.map(([ts, price]) => ({ timestamp: ts, price }))
}
