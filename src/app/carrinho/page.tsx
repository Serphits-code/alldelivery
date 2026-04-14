'use client'

import { Minus, Plus, Trash2, ArrowLeft, ShoppingBag } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCartStore } from '@/store/cart'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency } from '@/lib/utils'

export default function CartPage() {
  const router = useRouter()
  const { items, updateQuantity, removeItem, clearCart, getSubtotal } = useCartStore()
  const subtotal = getSubtotal()

  if (items.length === 0) {
    return (
      <PublicLayout>
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <ShoppingBag className="w-16 h-16 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-700 dark:text-gray-200">
            Seu carrinho está vazio
          </h2>
          <p className="text-gray-500 dark:text-gray-400 mt-2">Adicione itens do nosso cardápio</p>
          <Link href="/" className="btn-primary mt-6 inline-flex">
            Ver Cardápio
          </Link>
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-primary-600 mb-4 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Continuar comprando</span>
        </button>

        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Carrinho</h1>
          <button
            onClick={clearCart}
            className="text-sm text-red-600 hover:text-red-700"
          >
            Limpar tudo
          </button>
        </div>

        {/* Items */}
        <div className="space-y-4">
          {items.map((item) => {
            const extrasTotal = item.extras.reduce(
              (s, e) => s + e.price * e.quantity,
              0
            )
            const itemTotal = (item.price + extrasTotal) * item.quantity

            return (
              <div
                key={item.cartKey}
                className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4"
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">{item.name}</h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {formatCurrency(item.price)} cada
                    </p>

                    {/* Flavors */}
                    {item.flavors && item.flavors.length > 0 && (
                      <div className="mt-1">
                        <p className="text-xs text-purple-600 dark:text-purple-400">
                          Sabores: {item.flavors.map((f) => f.name).join(', ')}
                        </p>
                      </div>
                    )}

                    {/* Extras */}
                    {item.extras.length > 0 && (
                      <div className="mt-2 space-y-0.5">
                        {item.extras.map((extra) => (
                          <p key={extra.extraId} className="text-xs text-gray-500 dark:text-gray-400">
                            + {extra.quantity}x {extra.name} ({formatCurrency(extra.price)})
                          </p>
                        ))}
                      </div>
                    )}

                    {/* Complements */}
                    {item.complements && item.complements.length > 0 && (
                      <div className="mt-1">
                        <p className="text-xs text-teal-600 dark:text-teal-400">
                          Complementos: {item.complements.join(', ')}
                        </p>
                      </div>
                    )}

                    {/* Observations */}
                    {item.observations && (
                      <p className="text-xs text-gray-400 dark:text-gray-500 italic mt-1">
                        Obs: {item.observations}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={() => removeItem(item.cartKey)}
                    className="p-1.5 text-gray-400 dark:text-gray-500 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        updateQuantity(item.cartKey, item.quantity - 1)
                      }
                      className="w-8 h-8 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center font-medium text-gray-900 dark:text-gray-100">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() =>
                        updateQuantity(item.cartKey, item.quantity + 1)
                      }
                      className="w-8 h-8 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span className="font-bold text-gray-900 dark:text-gray-100">
                    {formatCurrency(itemTotal)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Summary */}
        <div className="mt-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex justify-between items-center text-lg font-bold text-gray-900 dark:text-gray-100">
            <span>Subtotal</span>
            <span className="text-primary-600">{formatCurrency(subtotal)}</span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Taxa de entrega calculada no checkout
          </p>
        </div>

        {/* Checkout button */}
        <Link
          href="/checkout"
          className="btn-primary w-full mt-4 py-3 text-base"
        >
          Finalizar Pedido
        </Link>
      </div>
    </PublicLayout>
  )
}
