# Crypto Market Viewer

A small React + TypeScript app with two features:

1. **Limit Order Simulator** — place pending limit-buy orders, the app polls live prices for the involved coins and "fills" each order the moment its target is crossed from above. Powered by **CoinPaprika** (no key required).
2. **Coin Price Chart** — historical USD price chart for any of the top 200 coins, with selectable ranges (1D / 7D / 1M / 3M / 1Y). Click any coin in the order form, pending orders, or history to open its chart. Powered by **CoinGecko** (free Demo key).

> Visual design isn't the focus — the interesting parts are the polling/crossing logic, the persistence model, and the way the two features share state.

---

## Quick start

```bash
npm install
cp .env.example .env       # then put your CoinGecko Demo key in VITE_COINGECKO_API_KEY
npm run dev
```

Then open http://localhost:5173.

> The app **works without** a CoinGecko key (the chart will fall back to anonymous requests), but you'll get rate-limited quickly. CoinPaprika needs no key at all.

Other scripts:

```bash
npm run typecheck   # tsc -b --noEmit
npm run build       # tsc -b && vite build
npm run preview     # serve the production build
npm test            # run vitest once (CI-style)
npm run test:watch  # vitest watch mode
```

---

## Stack & justifications

| Choice | Why |
| --- | --- |
| **Vite + React 18 + TS (strict)** | Fast dev server, zero-config TS, ESM-native. Strict mode catches the kind of `undefined`-handling bugs that the polling logic is sensitive to. |
| **Zustand + `persist`** | The app's state is small but has cross-cutting consumers (form, pending list, history, polling loop). Zustand gives me selector-based subscriptions and `getState()` outside of React, which the polling loop uses to read the latest pending orders without tearing the loop down on every change. The `persist` middleware handles the "orders survive a refresh" requirement with about three lines of config. Redux/RTK was overkill; React context would have forced unnecessary re-renders. |
| **Recharts** | Declarative, plays well with React, no canvas/imperative glue. The chart is a small surface so a tree-shakeable charting lib is fine. |
| **Tailwind** | Fastest path to a clean, dark, responsive layout when visual polish is explicitly out of scope. |
| **Native `fetch` + `AbortController`** | The polling hook needs precise control over cancellation when the tab hides or the component unmounts. A heavier client (axios, react-query) would either fight the manual scheduling or hide the cancellation semantics. |

---

## Architecture

```
src/
  api/
    coinpaprika.ts        — top-200 list, per-coin spot price (parallel fetches)
    coingecko.ts          — /market_chart + session chart cache
  store/
    ordersStore.ts        — Zustand store: pending[], history[], persist to localStorage
    coinMappingStore.ts   — Zustand (session-only): CoinPaprika ↔ CoinGecko id map
  hooks/
    useCoinList.ts        — top-200 with 10-min localStorage cache
    usePricePolling.ts    — THE polling/crossing engine (see below)
    useChartData.ts       — chart lifecycle: mapping → cache → fetch → abort → retry
  components/             — dumb-ish view layer (OrderForm, PendingOrders, CoinChart, ...)
  App.tsx                 — layout & wiring (also kicks off mapping init)
```

### Polling / crossing engine (`usePricePolling.ts`)

This is the file worth reading. It implements all the polling rules from the spec:

- **Subscribed set is dynamic.** Each tick reads `useOrdersStore.getState().pending` fresh, so newly added orders are picked up without restarting the interval. Coins with zero remaining pending orders are dropped from the polled set automatically.
- **Crossing detection (the important bit).** For each polled coin we keep `previousPrice` in a `useRef` map. An order fills iff:

  ```
  previousPrice > order.targetPrice  AND  currentPrice <= order.targetPrice
  ```

  - The first observation for a coin only seeds the map (no prior sample → can't have crossed anything). This is what makes "place an order whose target is already below spot" wait for an upward move first, instead of firing immediately on the next poll — matching the warning shown in the form.
  - The baseline is updated **after** evaluating crossings, otherwise every subsequent tick would compare current-vs-current and never fire.
  - Naive `currentPrice <= target` is explicitly avoided: it would re-execute the same order on every tick and would also incorrectly fire on orders placed below spot.

- **Gap-through still fills.** Because the comparison is `prev > target && curr <= target`, the example from the spec (`prev=$105, target=$100, curr=$92`) executes correctly — no need for the price to land exactly on the target.

- **Multiple orders, same coin, same tick.** The pending list is iterated for every coin returned, so all crossing orders on that coin are batched into a single `executeOrders([...])` call. The store moves them from `pending → history` in one atomic update.

- **Visibility handling.** A `visibilitychange` listener stops the interval when the tab hides and, on becoming visible again, fires `runPoll()` immediately and then restarts the interval — so users coming back to the tab don't have to wait up to 30 seconds for fresh prices.

- **API errors don't crash anything.** Per-coin requests are wrapped individually; one failing coin doesn't void the rest of the cycle. The header status badge shows the last good poll time and the latest error message. The next tick proceeds normally.

- **In-flight requests are aborted** on unmount and when polling stops (tab hidden), via `AbortController`.

### Store (`ordersStore.ts`)

Single Zustand store with two arrays: `pending` and `history`. Both are persisted under `cmv.orders.v1` in `localStorage` via the `persist` middleware (`partialize` deliberately excludes nothing for now, but the version key is in place for future migrations).

`executeOrders` takes an array of `{ orderId, executionPrice, executedAt }` and atomically:
1. Removes the matched orders from `pending`.
2. Pushes them onto the front of `history` with the recorded execution price/timestamp and original target/quantity.

This is the only path that writes to history, which keeps the bookkeeping in one place.

### Why polling state lives in a hook, not in the store

The previous-price map is not user-visible state and must not be persisted (a stale baseline from yesterday would cause spurious "crossings" the next time the app loads). Keeping it in a `useRef` inside the polling hook also means the StrictMode-safe pattern of "abort in-flight + cleanup interval on unmount" Just Works without leaking into Zustand.

### Refresh behaviour

On reload:
- `pending` and `history` are restored from `localStorage` immediately.
- The polling hook starts from a clean slate of previous prices and runs an immediate poll, which establishes a fresh baseline. This is intentional — a "previous price" from before the refresh would be arbitrarily old (could be hours/days) and would produce false crossings.

### Chart pipeline (`useChartData.ts`, `coinMappingStore.ts`, `coingecko.ts`)

The chart is a separate problem from the polling loop — it's about async request lifecycle, caching, and cancellation rather than continuous state. Three pieces collaborate:

#### 1. The mapping store (`coinMappingStore.ts`)

CoinPaprika ids look like `btc-bitcoin`; CoinGecko ids look like `bitcoin`. They aren't interchangeable, so we build a lookup table once.

- **Built at app startup**, not lazily on first chart open. `App.tsx` calls `useCoinMappingStore.init(coins)` as soon as the CoinPaprika top-200 list arrives. Subsequent calls with the same coin set are a no-op (the store remembers its source coins for cheap idempotency).
- **CoinGecko `/coins/list` is fetched at most once per session** — the response is memoized in module-level state, so even multiple concurrent `init`s share the same in-flight promise.
- **Strict matching by symbol AND name** (case-insensitive), per the spec. We deliberately avoid a symbol-only fallback: tickers like `UNI`, `APE`, and `LUNA` are shared by many CoinGecko entries, and silently picking one would produce wrong data instead of a clean "no match" message. Where multiple CG entries share both symbol and name (rare — duplicate listings), we pick the shortest id, which empirically tracks the canonical project.
- **Mismatches are first-class**, not exceptions. Unmatched CoinPaprika ids are stored in `unmatched[]`. The chart UI checks for this and renders a clear *"No CoinGecko mapping for X (SYM) — historical data isn't available"* message. No crash, no silent fallback.
- **Failure is recoverable**. If `/coins/list` itself fails, the store enters `error` state with a parameterless `retry()` action wired to the chart's Retry button. The store remembers `sourceCoins` so retry doesn't need them passed back in.
- **Session-only**. The store is plain Zustand without `persist` — a stale snapshot of CoinGecko's coin list is worse than refetching once on app load.

#### 2. The chart cache (`coingecko.ts`)

A module-level `Map<"${cgId}:${days}", ChartPoint[]>`.

- **Per (coin × timeframe)** as the spec requires.
- **Session-only** — kept in memory, never persisted, because price points go stale by definition.
- **Cache hit → synchronous render**, no loading flash, no network request. This is what makes flipping back and forth between timeframes you've already viewed feel instant and stay within CoinGecko Demo's 30 req/min budget.

#### 3. The chart hook (`useChartData.ts`)

A small state machine over phases: `idle → mapping-loading → (mapping-error | unmapped | loading → ready | error)`.

For each `(coin, days)`, the effect:
1. Returns early with `mapping-loading` while the mapping store is still resolving.
2. Returns `unmapped` if mapping is ready but the coin has no CG match.
3. Checks the cache; if hit, sets `ready` synchronously and returns.
4. Otherwise: bumps a monotonic `requestId`, aborts any prior `AbortController`, fires a fresh `fetch`. On success, writes to the cache and sets `ready`. On error, sets `error` with a `retry()` callback.

**Why both an AbortController *and* a request-id guard?**

The spec is explicit: rapid timeframe switches must never let an old request overwrite the chart. `AbortController` handles the common case — the older fetch rejects with `AbortError` and we bail out. The request-id guard is belt-and-braces for the (rare but possible) case where a response materializes after a new request was started but before the old controller's abort had a chance to propagate through `fetch`'s internals. Both checks are O(1) and make the rapid-switch test deterministic regardless of network timing.

```ts
const myRequestId = ++requestIdRef.current
abortRef.current?.abort()
const ac = new AbortController()
abortRef.current = ac

const points = await fetchMarketChart(cgId, days, ac.signal)
if (ac.signal.aborted) return
if (myRequestId !== requestIdRef.current) return    // late-completing response from a previous switch
setCachedChart(cgId, days, points)
```

#### Why a separate mapping store rather than a hook or a context?

The mapping is *shared, mutating, derived state* with three consumers (the chart hook, potentially the order form, and "click coin → open chart" wiring) and a long-lived async lifecycle. A hook would have to be either re-instantiated everywhere (re-fetching each time) or hoisted to a context (re-renders whenever any consumer reads it). A Zustand store gives selector-scoped subscriptions and `getState()` access from non-React code (the retry callback), and matches the existing pattern used by `ordersStore`.

#### Charting library

**Recharts**, for two reasons: declarative React API (no canvas/imperative glue), and tree-shakeable so we only pay for `LineChart` + axes + tooltip. The chart surface is small enough that a heavier library (Highcharts, ECharts) wasn't worth the bundle cost.

---

## Testing

Minimal Vitest + Testing Library setup, with snapshots. Tests live in a top-level `tests/` folder that mirrors the `src/` layout — kept out of `tsconfig.app.json` so the production typecheck and build stay focused on app code.

```
tests/
  utils/format.test.ts                     — snapshot of formatUsd / formatQuantity outputs
  utils/__snapshots__/                     — committed; the formatting contract
  components/PollStatusBadge.test.tsx      — snapshot of all PollStatus states
  components/__snapshots__/                — committed; the rendered-DOM contract
```

What's covered today:

- **`formatUsd` / `formatQuantity`** — representative inputs (nullish, NaN, sub-cent, typical, negative, compact-billions, fractional precision) snapshotted as a single object so any change to currency formatting shows up as one localized diff. `Intl.NumberFormat` is pinned to `'en-US'` in the source, so snapshots are deterministic across machines.
- **`PollStatusBadge`** — every branch of the `PollStatus` discriminated union is rendered and its DOM snapshotted. `formatTimestamp` is mocked because it routes through `toLocaleString()`, which would make snapshots host-TZ/locale dependent.

Toolchain notes:

- Vitest config lives in `vite.config.ts` (`test` block, `environment: 'jsdom'`, `globals: true`, scoped to `tests/**`).
- `tsconfig.test.json` extends `tsconfig.app.json`, adds `vitest/globals` to `types`, and includes only `tests/` so the editor type-checks tests with the same strictness as `src/` (with `noUnusedLocals` relaxed for test ergonomics).
- **`vitest@^2`** is intentional. Vitest 4 ships its own bundled Vite that conflicts with this project's Vite 5 (resulting in a `Cannot read properties of undefined (reading 'config')` config-loader error). When Vite gets bumped to 6+, Vitest can move forward in lockstep.

---

## Edge case checklist (from the spec)

- [x] Multiple simultaneous pending orders, including multiple on the same coin.
- [x] Polling runs only for coins with at least one pending order; coins are added/removed from the polled set as orders are placed/cancelled/filled.
- [x] 30-second poll interval.
- [x] Polling pauses on `document.visibilityState === 'hidden'` and resumes with an immediate poll on visible.
- [x] Crossing detection uses prev > target && curr ≤ target (gap-through fills).
- [x] Multiple orders on the same coin crossing in the same tick all execute.
- [x] Executed orders record execution price (current poll price), quantity, and timestamp.
- [x] Order history is separate from pending; both persist across refresh in `localStorage`.
- [x] Order placed with target ≥ current price triggers an in-form warning and a confirm step before submission.
- [x] API error during a poll cycle: error indicator in header, no crash, next cycle proceeds normally.
- [x] Refresh while orders pending: orders reload, polling resumes correctly.

### Feature 2 — chart

- [x] Click any coin (order form, pending list, history, chart-pane dropdown) opens its chart.
- [x] Switch between 1D / 7D / 1M / 3M / 1Y; each switch triggers a fresh fetch (no pre-fetching of all timeframes).
- [x] Loading and error states distinct from the empty state; error state has a Retry button.
- [x] In-flight requests are cancelled on timeframe switch via `AbortController`, with a request-id guard against late-completing responses (the rapid-switch test).
- [x] Same `(coin, timeframe)` revisit hits the in-session cache — no second network call.
- [x] Mapping is built once at startup from CoinGecko `/coins/list`, by strict `(symbol, name)` match, cached in memory for the session.
- [x] Coins with no CoinGecko match render a clear "no mapping found" message instead of crashing or silently failing.
- [x] If `/coins/list` itself fails, the mapping shows an error state with a Retry button.

---

## Things I deliberately didn't build

- **Sell orders / take-profit.** The spec is "limit buy" only; supporting sells would just mirror the comparison (`prev < target && curr >= target`) but add UI noise.
- **Notifications on fill.** Easy to add (`Notification` API or a toast lib) but out of scope.
- **Server-side anything.** Everything is client-side, including persistence — appropriate for a simulator.
- **Exhaustive test coverage.** A minimal snapshot suite is in place (see [Testing](#testing)) — formatting and one pure presentational component — but the trickier behavioural pieces (polling/crossing, chart rapid-switch race) are still uncovered. See the next section.

---

## What I'd do differently with more time

- **Expand the test suite to the trickier logic.** The current snapshots cover formatting and one stateless component. The two pieces still worth locking down are `usePricePolling`'s crossing logic (mocked `fetchPrices`, controllable previous-price map, assertions on `prev>target && curr<=target` including the gap-through case and the "first observation only seeds" rule) and the rapid-timeframe-switch race in `useChartData` (mocked `fetchMarketChart` with controllable resolution order, asserting that a late-completing earlier request can never overwrite a newer one). A behavioural test for `ordersStore.executeOrders` (atomic move from `pending` to `history`, newest-first) would be cheap and high-value too.
- **Persist the chart cache to `sessionStorage`** so a single soft-refresh (e.g. devtools-driven HMR or accidental F5) doesn't blow it away. Spec says "session", and `sessionStorage` is closer to the literal meaning than module memory.
- **Code-split `recharts`.** It's the dominant chunk — a `React.lazy` boundary around `CoinChart` would knock the initial JS payload down from ~560 kB to ~140 kB.
- **Smarter mapping fallback.** Strict `(symbol, name)` is the safe default but misses cases like CoinPaprika "BNB" vs CoinGecko "BNB" (which used to be "Binance Coin"). I'd add a normalized-name pass (strip non-alphanum, fold "Coin"/"Token" suffixes) as a tier-2 match, behind a debug log so I could see how often it fires.

---

## Known limitations

- **Strict (symbol, name) mapping** rejects ~5% of edge-case coins where CoinPaprika and CoinGecko disagree on the display name (re-brands, "Wrapped X" variants, chain-specific listings). These show the "no mapping" message rather than guessing wrong. The trade-off is deliberate per the spec.
- **CoinPaprika rate limits.** The free tier is generous but not infinite. Poll-set size scales with the number of distinct coins in pending orders, not the number of orders, so this is rarely an issue in practice.
- **CoinGecko Demo: 30 req/min.** The chart cache plus startup-only `/coins/list` keep us comfortably under that ceiling even with aggressive timeframe-switching.
