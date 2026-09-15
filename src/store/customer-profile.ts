import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface CustomerProfileStore {
  phone: string
  name: string
  favoriteCategory: string | null
  favoriteCategorySlug: string | null
  setProfile: (
    phone: string,
    name: string,
    favoriteCategory?: string | null,
    favoriteCategorySlug?: string | null
  ) => void
  clear: () => void
}

export const useCustomerProfileStore = create<CustomerProfileStore>()(
  persist(
    (set) => ({
      phone: '',
      name: '',
      favoriteCategory: null,
      favoriteCategorySlug: null,
      setProfile: (phone, name, favoriteCategory = null, favoriteCategorySlug = null) =>
        set((state) => ({
          phone,
          name,
          favoriteCategory: favoriteCategory !== undefined ? favoriteCategory : state.favoriteCategory,
          favoriteCategorySlug: favoriteCategorySlug !== undefined ? favoriteCategorySlug : state.favoriteCategorySlug,
        })),
      clear: () => set({ phone: '', name: '', favoriteCategory: null, favoriteCategorySlug: null }),
    }),
    { name: 'alldelivery-customer-profile' }
  )
)

