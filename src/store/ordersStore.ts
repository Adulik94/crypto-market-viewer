import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { ExecutedOrder, PendingOrder } from '../types'

interface OrdersState {
  pending: PendingOrder[]
  history: ExecutedOrder[]

  addOrder: (
    order: Omit<PendingOrder, 'id' | 'createdAt'> & { createdAt?: string },
  ) => PendingOrder
  cancelOrder: (id: string) => void
  /**
   * Atomically execute a set of pending orders. Used by the polling hook so
   * that all orders crossing in the same tick are removed and recorded together.
   */
  executeOrders: (
    executions: Array<{ orderId: string; executionPrice: number; executedAt: string }>,
  ) => void
  clearHistory: () => void
}

function genId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `o_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

export const useOrdersStore = create<OrdersState>()(
  persist(
    (set) => ({
      pending: [],
      history: [],

      addOrder: (input) => {
        const order: PendingOrder = {
          ...input,
          id: genId(),
          createdAt: input.createdAt ?? new Date().toISOString(),
        }
        set((s) => ({ pending: [...s.pending, order] }))
        return order
      },

      cancelOrder: (id) =>
        set((s) => ({ pending: s.pending.filter((o) => o.id !== id) })),

      executeOrders: (executions) =>
        set((s) => {
          if (executions.length === 0) return s
          const byOrderId = new Map(executions.map((e) => [e.orderId, e]))
          const moved: ExecutedOrder[] = []
          const remaining: PendingOrder[] = []
          for (const order of s.pending) {
            const match = byOrderId.get(order.id)
            if (match) {
              moved.push({
                id: order.id,
                coinId: order.coinId,
                coinName: order.coinName,
                coinSymbol: order.coinSymbol,
                targetPrice: order.targetPrice,
                executionPrice: match.executionPrice,
                quantity: order.quantity,
                executedAt: match.executedAt,
                createdAt: order.createdAt,
              })
            } else {
              remaining.push(order)
            }
          }
          return {
            pending: remaining,
            // Newest executions first.
            history: [...moved.reverse(), ...s.history],
          }
        }),

      clearHistory: () => set({ history: [] }),
    }),
    {
      name: 'cmv.orders.v1',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: (s) => ({ pending: s.pending, history: s.history }),
    },
  ),
)

/** Stable selector for unique pending coin ids (used by the polling hook). */
export function selectPendingCoinIds(state: OrdersState): string[] {
  const seen = new Set<string>()
  for (const o of state.pending) seen.add(o.coinId)
  return Array.from(seen)
}
