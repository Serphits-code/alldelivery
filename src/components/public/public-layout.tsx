'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShoppingCart, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useCartStore } from '@/store/cart'
import { useAppearance } from '@/components/providers/appearance-provider'

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const pathname = usePathname()
  const itemCount = useCartStore((s) => s.getItemCount())
  const subtotal = useCartStore((s) => s.getSubtotal())
  const { storeName, storeLogo } = useAppearance()

  useEffect(() => { setHydrated(true) }, [])

  const displayCount = hydrated ? itemCount : 0
  const displaySubtotal = hydrated ? subtotal : 0
  const isMenuPage = pathname === '/' || pathname.startsWith('/cardapio/')
  const showFloatingCart = displayCount > 0 && isMenuPage

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            {storeLogo ? (
              <img src={storeLogo} alt={storeName || 'Logo'} className="h-10 w-auto max-w-[180px] object-contain" />
            ) : (
              <span className="text-xl font-bold text-primary-600">
                {storeName || 'AllDelivery'}
              </span>
            )}
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            <Link href="/" className="text-gray-600 dark:text-gray-300 hover:text-primary-600 transition-colors">
              Cardápio
            </Link>
            <Link href="/pedido/historico" className="text-gray-600 dark:text-gray-300 hover:text-primary-600 transition-colors">
              Meus Pedidos
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link href="/carrinho" className="relative p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
              <ShoppingCart className="w-6 h-6 text-gray-700 dark:text-gray-300" />
              {displayCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-primary-600 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">
                  {displayCount}
                </span>
              )}
            </Link>

            <button
              className="md:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X className="w-6 h-6 dark:text-gray-300" /> : <Menu className="w-6 h-6 dark:text-gray-300" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 space-y-2">
            <Link href="/" className="block py-2 text-gray-600 dark:text-gray-300" onClick={() => setMenuOpen(false)}>
              Cardápio
            </Link>
            <Link href="/pedido/historico" className="block py-2 text-gray-600 dark:text-gray-300" onClick={() => setMenuOpen(false)}>
              Meus Pedidos
            </Link>
          </div>
        )}
      </header>

      {/* Content */}
      <main className="flex-1">{children}</main>

      {/* Footer */}
      <footer className="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 py-4">
        <p className="text-center text-xs text-gray-400 dark:text-gray-500">
          Desenvolvido pela{' '}
          <span className="font-semibold text-gray-500 dark:text-gray-400">Almeida Estúdios</span>
        </p>
      </footer>

      {/* Spacer so floating mobile cart doesn't overlap footer */}
      {showFloatingCart && (
        <div className="h-24 md:hidden" aria-hidden="true" />
      )}

      {/* Floating Cart Bar */}
      {showFloatingCart && (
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
