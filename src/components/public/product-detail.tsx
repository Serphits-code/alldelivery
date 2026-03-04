'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ArrowLeft, Minus, Plus, ShoppingCart } from 'lucide-react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { useCartStore, type CartItemExtra } from '@/store/cart'
import { formatCurrency } from '@/lib/utils'

interface Extra {
  extra: {
    id: string
    name: string
    price: number
  }
}

interface Product {
  id: string
  name: string
  slug: string
  description: string | null
  price: number
  image: string | null
  hasExtras: boolean
  category: { name: string }
  ingredients: { ingredient: { id: string; name: string } }[]
  extras: Extra[]
}

export function ProductDetail({ product }: { product: Product }) {
  const router = useRouter()
  const addItem = useCartStore((s) => s.addItem)
  const [quantity, setQuantity] = useState(1)
  const [observations, setObservations] = useState('')
  const [selectedExtras, setSelectedExtras] = useState<Record<string, number>>({})

  const handleExtraChange = (extraId: string, delta: number) => {
    setSelectedExtras((prev) => {
      const current = prev[extraId] || 0
      const next = Math.max(0, current + delta)
      if (next === 0) {
        const { [extraId]: _, ...rest } = prev
        return rest
      }
      return { ...prev, [extraId]: next }
    })
  }

  const extrasTotal = product.extras.reduce((sum, pe) => {
    const qty = selectedExtras[pe.extra.id] || 0
    return sum + pe.extra.price * qty
  }, 0)

  const unitTotal = product.price + extrasTotal
  const totalPrice = unitTotal * quantity

  const handleAddToCart = () => {
    const extras: CartItemExtra[] = Object.entries(selectedExtras).map(
      ([extraId, qty]) => {
        const pe = product.extras.find((e) => e.extra.id === extraId)!
        return {
          extraId,
          name: pe.extra.name,
          price: pe.extra.price,
          quantity: qty,
        }
      }
    )

    addItem({
      productId: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      quantity,
      observations,
      extras,
    })

    toast.success('Adicionado ao carrinho!')
    router.push('/')
  }

  return (
    <div>
      {/* Back button */}
      <button
        onClick={() => router.back()}
        className="flex items-center gap-2 text-gray-600 hover:text-primary-600 mb-4 transition-colors"
      >
        <ArrowLeft className="w-5 h-5" />
        <span>Voltar</span>
      </button>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="md:flex">
          {/* Image */}
          <div className="md:w-1/2 aspect-square relative bg-gray-100 dark:bg-gray-800">
            {product.image ? (
              <Image
                src={product.image}
                alt={product.name}
                fill
                className="object-cover"
                priority
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-400">
                <span className="text-8xl">🍔</span>
              </div>
            )}
          </div>

          {/* Details */}
          <div className="md:w-1/2 p-6">
            <span className="text-sm text-primary-600 font-medium">
              {product.category.name}
            </span>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1">
              {product.name}
            </h1>

            {product.description && (
              <p className="text-gray-600 dark:text-gray-400 mt-3">{product.description}</p>
            )}

            {/* Ingredients */}
            {product.ingredients.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Ingredientes
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {product.ingredients.map((pi) => (
                    <span
                      key={pi.ingredient.id}
                      className="px-2.5 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-full text-xs"
                    >
                      {pi.ingredient.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-2xl font-bold text-primary-600 mt-4">
              {formatCurrency(product.price)}
            </p>

            {/* Extras */}
            {product.hasExtras && product.extras.length > 0 && (
              <div className="mt-6 border-t dark:border-gray-700 pt-4">
                <h3 className="font-medium text-gray-900 dark:text-gray-100 mb-3">Adicionais</h3>
                <div className="space-y-2">
                  {product.extras.map((pe) => (
                    <div
                      key={pe.extra.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    >
                      <div>
                        <span className="text-sm text-gray-800 dark:text-gray-200">
                          {pe.extra.name}
                        </span>
                        <span className="text-sm text-primary-600 ml-2">
                          +{formatCurrency(pe.extra.price)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleExtraChange(pe.extra.id, -1)}
                          className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-700"
                          disabled={!selectedExtras[pe.extra.id]}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm font-medium">
                          {selectedExtras[pe.extra.id] || 0}
                        </span>
                        <button
                          onClick={() => handleExtraChange(pe.extra.id, 1)}
                          className="w-7 h-7 rounded-full border border-gray-300 dark:border-gray-600 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-700"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Observations */}
            <div className="mt-4">
              <label className="label">Observações</label>
              <textarea
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="Ex: sem cebola, molho à parte..."
                className="input resize-none h-20"
              />
            </div>

            {/* Quantity + Add to cart */}
            <div className="mt-6 flex items-center gap-4">
              <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg px-3 py-2">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-semibold dark:text-white">{quantity}</span>
                <button
                  onClick={() => setQuantity(quantity + 1)}
                  className="w-8 h-8 rounded-full bg-white dark:bg-gray-700 shadow-sm flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-600 dark:text-white"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button onClick={handleAddToCart} className="btn-primary flex-1 py-3">
                <ShoppingCart className="w-5 h-5 mr-2" />
                Adicionar {formatCurrency(totalPrice)}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
