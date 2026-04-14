import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface CartItemExtra {
  extraId: string
  name: string
  price: number
  quantity: number
}

export interface CartItemFlavor {
  name: string
  price: number | null
}

export interface CartItem {
  cartKey: string // unique key based on product + extras + flavors combination
  productId: string
  name: string
  price: number
  image: string | null
  quantity: number
  observations: string
  extras: CartItemExtra[]
  flavors: CartItemFlavor[]
  complements: string[]
}

interface CartStore {
  items: CartItem[]
  addItem: (item: Omit<CartItem, 'cartKey'>) => void
  removeItem: (cartKey: string) => void
  updateQuantity: (cartKey: string, quantity: number) => void
  clearCart: () => void
  getItemCount: () => number
  getSubtotal: () => number
}

function generateCartKey(productId: string, extras: CartItemExtra[], observations: string, flavors: CartItemFlavor[], complements: string[]): string {
  const extrasKey = extras
    .map((e) => `${e.extraId}:${e.quantity}`)
    .sort()
    .join('|')
  const flavorsKey = flavors
    .map((f) => f.name)
    .sort()
    .join('|')
  const complementsKey = [...complements].sort().join('|')
  return `${productId}-${extrasKey}-${flavorsKey}-${complementsKey}-${observations}`
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],

      addItem: (item) => {
        const cartKey = generateCartKey(item.productId, item.extras, item.observations, item.flavors, item.complements || [])
        set((state) => {
          const existing = state.items.find((i) => i.cartKey === cartKey)
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.cartKey === cartKey
                  ? { ...i, quantity: i.quantity + item.quantity }
                  : i
              ),
            }
          }
          return {
            items: [...state.items, { ...item, cartKey }],
          }
        })
      },

      removeItem: (cartKey) => {
        set((state) => ({
          items: state.items.filter((i) => i.cartKey !== cartKey),
        }))
      },

      updateQuantity: (cartKey, quantity) => {
        if (quantity <= 0) {
          get().removeItem(cartKey)
          return
        }
        set((state) => ({
          items: state.items.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity } : i
          ),
        }))
      },

      clearCart: () => set({ items: [] }),

      getItemCount: () => {
        return get().items.reduce((sum, item) => sum + item.quantity, 0)
      },

      getSubtotal: () => {
        return get().items.reduce((sum, item) => {
          const extrasTotal = item.extras.reduce(
            (s, e) => s + e.price * e.quantity,
            0
          )
          return sum + (item.price + extrasTotal) * item.quantity
        }, 0)
      },
    }),
    {
      name: 'alldelivery-cart',
    }
  )
)
