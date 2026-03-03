import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface OrderHistoryItem {
  orderId: string
  orderNumber: number
  status: string
  total: number
  createdAt: string
}

interface OrderHistoryStore {
  orders: OrderHistoryItem[]
  addOrder: (order: OrderHistoryItem) => void
  updateStatus: (orderId: string, status: string) => void
  getLatestOrder: () => OrderHistoryItem | null
}

export const useOrderHistoryStore = create<OrderHistoryStore>()(
  persist(
    (set, get) => ({
      orders: [],

      addOrder: (order) => {
        set((state) => {
          const filtered = state.orders.filter((o) => o.orderId !== order.orderId)
          const updated = [order, ...filtered].slice(0, 20) // Keep last 20
          return { orders: updated }
        })
      },

      updateStatus: (orderId, status) => {
        set((state) => ({
          orders: state.orders.map((o) =>
            o.orderId === orderId ? { ...o, status } : o
          ),
        }))
      },

      getLatestOrder: () => {
        const orders = get().orders
        return orders.length > 0 ? orders[0] : null
      },
    }),
    {
      name: 'alldelivery-order-history',
    }
  )
)
