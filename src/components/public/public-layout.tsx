'use client'

import Link from 'next/link'
import { ShoppingCart, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useCartStore } from '@/store/cart'

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  // Delay reading from persisted store until after hydration to avoid SSR mismatch
  const [hydrated, setHydrated] = useState(false)
  const itemCount = useCartStore((s) => s.getItemCount())
  const subtotal = useCartStore((s) => s.getSubtotal())

  useEffect(() => { setHydrated(true) }, [])

  const displayCount = hydrated ? itemCount : 0
  const displaySubtotal = hydrated ? subtotal : 0

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="text-xl font-bold text-primary-600">
            AllDelivery
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            <Link href="/" className="text-gray-600 hover:text-primary-600 transition-colors">
              Cardápio
            </Link>
            <Link href="/pedido/historico" className="text-gray-600 hover:text-primary-600 transition-colors">
              Meus Pedidos
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            {/* Mini Cart */}
            <Link href="/carrinho" className="relative p-2 rounded-lg hover:bg-gray-100 transition-colors">
              <ShoppingCart className="w-6 h-6 text-gray-700" />
              {displayCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-primary-600 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                  {displayCount}
                </span>
              )}
            </Link>

            {/* Mobile menu */}
            <button
              className="md:hidden p-2 rounded-lg hover:bg-gray-100"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile nav */}
        {menuOpen && (
          <div className="md:hidden border-t bg-white px-4 py-3 space-y-2">
            <Link href="/" className="block py-2 text-gray-600" onClick={() => setMenuOpen(false)}>
              Cardápio
            </Link>
            <Link href="/pedido/historico" className="block py-2 text-gray-600" onClick={() => setMenuOpen(false)}>
              Meus Pedidos
            </Link>
          </div>
        )}
      </header>

      {/* Content */}
      <main>{children}</main>

      {/* Floating Cart Bar */}
      {displayCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-50 p-4 md:p-0">
          <Link href="/carrinho">
            <div className="md:fixed md:bottom-6 md:right-6 md:w-auto bg-primary-600 text-white rounded-xl md:rounded-2xl shadow-lg p-4 flex items-center justify-between md:gap-4 cursor-pointer hover:bg-primary-700 transition-colors">
              <div className="flex items-center gap-3">
                <div className="bg-primary-500 rounded-lg p-2">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <span className="font-medium">{displayCount} {displayCount === 1 ? 'item' : 'itens'}</span>
              </div>
              <span className="font-bold text-lg">
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(displaySubtotal)}
              </span>
            </div>
          </Link>
        </div>
      )}
    </div>
  )
}
