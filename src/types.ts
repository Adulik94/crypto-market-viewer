export interface Coin {
  id: string
  name: string
  symbol: string
  rank: number
}

export interface PendingOrder {
  id: string
  coinId: string
  coinName: string
  coinSymbol: string
  targetPrice: number
  quantity: number
  createdAt: string
  /** Spot price observed at the moment the order was placed (for context, not used by execution logic). */
  priceAtCreation: number | null
}

export interface ExecutedOrder {
  id: string
  coinId: string
  coinName: string
  coinSymbol: string
  targetPrice: number
  executionPrice: number
  quantity: number
  executedAt: string
  createdAt: string
}

export type PollStatus =
  | { state: 'idle' }
  | { state: 'polling' }
  | { state: 'paused-hidden' }
  | { state: 'error'; message: string; lastSuccessAt: string | null }
  | { state: 'ok'; lastSuccessAt: string }
