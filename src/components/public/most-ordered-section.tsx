'use client'

import { useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { getAvailableFlavors } from '@/lib/product-availability'

interface ProductFlavor {
  id: string
  name: string
  price: number | null
  active: boolean
}

export interface MostOrderedProduct {
  id: string
  name: string
  slug: string
  price: number
  image: string | null
  type: 'simples' | 'variavel'
  category: { id: string; name: string }
  flavors: ProductFlavor[]
  totalOrdered: number
}

function formatProductPrice(product: MostOrderedProduct): string {
  if (product.type === 'variavel' && product.flavors.length > 0) {
    const prices = getAvailableFlavors(product.flavors)
      .filter((flavor) => flavor.price != null)
      .map((flavor) => flavor.price as number)

    if (prices.length >= 2) {
      const min = Math.min(...prices)
      const max = Math.max(...prices)
      return min === max ? formatCurrency(min) : `${formatCurrency(min)} - ${formatCurrency(max)}`
    }
  }
  return formatCurrency(product.price)
}

export function MostOrderedSection({ products }: { products: MostOrderedProduct[] }) {
  const trackRef = useRef<HTMLDivElement>(null)

  if (products.length === 0) return null

  const scrollTrack = (direction: 'prev' | 'next') => {
    const el = trackRef.current
    if (!el) return
    const distance = Math.max(260, Math.round(el.clientWidth * 0.7))
    el.scrollBy({
      left: direction === 'next' ? distance : -distance,
      behavior: 'smooth',
    })
  }

  return (
    <section aria-label="Mais pedidos" className="mb-8">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="w-5 h-5 text-primary-600 flex-shrink-0" />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 leading-tight">
              Mais pedidos
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Os favoritos dos nossos clientes
            </p>
          </div>
        </div>

        {products.length > 2 && (
          <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => scrollTrack('prev')}
              aria-label="Rolar mais pedidos para esquerda"
              className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTrack('next')}
              aria-label="Rolar mais pedidos para direita"
              className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        className="flex gap-3 overflow-x-auto pb-1 snap-x snap-mandatory scrollbar-none"
      >
        {products.map((product, index) => (
          <Link
            key={product.id}
            href={`/cardapio/${product.slug}`}
            className="group w-[136px] sm:w-[152px] md:w-[160px] flex-shrink-0 snap-start bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden hover:shadow-md hover:border-primary-500/60 transition-all"
          >
            <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
              <span
                className={`absolute top-1.5 left-1.5 z-10 text-[10px] font-bold px-1.5 py-0.5 rounded-md shadow-sm ${
                  index < 3
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-900/75 text-white'
                }`}
              >
                #{index + 1}
              </span>
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="absolute inset-0 w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400">
                  <span className="text-3xl">🍔</span>
                </div>
              )}
            </div>

            <div className="p-2.5">
              <span className="block text-[10px] text-primary-600 font-medium truncate">
                {product.category.name}
              </span>
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-xs sm:text-[13px] leading-snug mt-0.5 line-clamp-2 min-h-[2.1rem]">
                {product.name}
              </h3>
              <p className="text-primary-600 font-bold text-xs sm:text-sm mt-1">
                {formatProductPrice(product)}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  )
}
