import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface CustomerProfileStore {
  phone: string
  name: string
  setProfile: (phone: string, name: string) => void
  clear: () => void
}

export const useCustomerProfileStore = create<CustomerProfileStore>()(
  persist(
    (set) => ({
      phone: '',
      name: '',
      setProfile: (phone, name) => set({ phone, name }),
      clear: () => set({ phone: '', name: '' }),
    }),
    { name: 'alldelivery-customer-profile' }
  )
)
