import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface SavedAddress {
  address: string
  addressNumber: string
  reference: string
  lat: number
  lng: number
  savedAt: string
}

interface AddressHistoryStore {
  addresses: SavedAddress[]
  saveAddress: (addr: SavedAddress) => void
  removeAddress: (address: string, addressNumber: string) => void
}

export const useAddressHistoryStore = create<AddressHistoryStore>()(
  persist(
    (set) => ({
      addresses: [],

      saveAddress: (addr) => {
        set((state) => {
          // Remove duplicates (same address + number)
          const filtered = state.addresses.filter(
            (a) => !(a.address === addr.address && a.addressNumber === addr.addressNumber)
          )
          // Prepend newest and keep max 5
          return { addresses: [addr, ...filtered].slice(0, 5) }
        })
      },

      removeAddress: (address, addressNumber) => {
        set((state) => ({
          addresses: state.addresses.filter(
            (a) => !(a.address === address && a.addressNumber === addressNumber)
          ),
        }))
      },
    }),
    { name: 'alldelivery-address-history' }
  )
)
