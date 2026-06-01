import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface OrderHistoryItem {
  orderId: string
  orderNumber: number
  status: string
  type?: string
  total: number
  createdAt: string
}

interface OrderHistoryStore {
  orders: OrderHistoryItem[]
  addOrder: (order: OrderHistoryItem) => void
  updateStatus: (orderId: string, status: string, type?: string) => void
  getLatestOrder: () => OrderHistoryItem | null
}

// Sanitize status: if it's an object {status: "..."} fix it to just the string
function sanitizeStatus(s: unknown): string {
  if (typeof s === 'string') return s
  if (s && typeof s === 'object' && 'status' in s) return String((s as { status: string }).status)
  return 'novo'
}

export const useOrderHistoryStore = create<OrderHistoryStore>()(
  persist(
    (set, get) => ({
      orders: [],

      addOrder: (order) => {
        set((state) => {
          const filtered = state.orders.filter((o) => o.orderId !== order.orderId)
          const updated = [{ ...order, status: sanitizeStatus(order.status) }, ...filtered].slice(0, 20) // Keep last 20
          return { orders: updated }
        })
      },

      updateStatus: (orderId, status, type) => {
        const clean = sanitizeStatus(status)
        set((state) => ({
          orders: state.orders.map((o) =>
            o.orderId === orderId ? { ...o, status: clean, type: type || o.type } : o
          ),
        }))
      },

      getLatestOrder: () => {
        const orders = get().orders
        if (orders.length === 0) return null
        // Sanitize status on read to fix any corrupt localStorage data
        const first = orders[0]
        return { ...first, status: sanitizeStatus(first.status) }
      },
    }),
    {
      name: 'alldelivery-order-history',
      // Migrate corrupt data on rehydrate
      onRehydrateStorage: () => (state) => {
        if (state?.orders) {
          state.orders = state.orders.map((o) => ({
            ...o,
            status: sanitizeStatus(o.status),
          }))
        }
      },
    }
  )
)
