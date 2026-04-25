'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { getAvailableFlavors, isProductSoldOut } from '@/lib/product-availability'

interface ProductFlavor {
  id: string
  name: string
  price: number | null
  active: boolean
}

interface Product {
  id: string
  name: string
  slug: string
  description: string | null
  price: number
  image: string | null
  active: boolean
  type: 'simples' | 'variavel'
  categoryId: string
  category: { id: string; name: string }
  ingredients: { ingredient: { id: string; name: string } }[]
  flavors: ProductFlavor[]
}

interface Category {
  id: string
  name: string
  slug: string
}

interface Props {
  products: Product[]
  categories: Category[]
}

export function ProductGrid({ products, categories }: Props) {
  const [search, setSearch] = useState('')

  const grouped = useMemo(() => {
    const filtered = products.filter((p) => {
      if (!search) return true
      return (
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.ingredients.some((i) =>
          i.ingredient.name.toLowerCase().includes(search.toLowerCase())
        )
      )
    })

    return categories
      .map((cat) => ({
        category: cat,
        products: filtered.filter((p) => p.categoryId === cat.id),
      }))
      .filter((g) => g.products.length > 0)
  }, [products, categories, search])

  return (
    <div>
      {/* Search */}
      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          type="text"
          placeholder="Buscar por nome ou ingrediente..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input pl-10"
        />
      </div>

      {/* Sections by category */}
      {grouped.map(({ category, products: catProducts }) => (
        <section
          key={category.id}
          id={`category-${category.id}`}
          className="mb-10"
        >
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-4 border-b border-gray-200 dark:border-gray-700 pb-2">
            {category.name}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {catProducts.map((product) => {
              const soldOut = isProductSoldOut(product)
              const activeFlavorPrices = getAvailableFlavors(product.flavors)
                .filter((flavor) => flavor.price != null)
                .map((flavor) => flavor.price as number)

              const content = (
                <>
                  <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
                    {soldOut && (
                      <span className="absolute top-2 left-2 z-10 bg-red-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md shadow-sm">
                        Esgotado
                      </span>
                    )}
                    {product.type === 'variavel' && (
                      <span className="absolute top-2 right-2 z-10 bg-purple-600 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm">
                        Múltipla escolha
                      </span>
                    )}
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        className={`absolute inset-0 w-full h-full object-contain transition-transform duration-300 ${soldOut ? 'opacity-60' : 'group-hover:scale-105'}`}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400">
                        <span className="text-4xl">🍔</span>
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <span className="text-xs text-primary-600 font-medium">
                      {product.category.name}
                    </span>
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-sm mt-0.5 line-clamp-2">
                      {product.name}
                    </h3>
                    {product.description && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                        {product.description}
                      </p>
                    )}
                    <p className={`font-bold mt-2 ${soldOut ? 'text-red-500 dark:text-red-400' : 'text-primary-600'}`}>
                      {product.type === 'variavel' && activeFlavorPrices.length >= 2
                        ? (() => {
                            const min = Math.min(...activeFlavorPrices)
                            const max = Math.max(...activeFlavorPrices)
                            return min === max ? formatCurrency(min) : `${formatCurrency(min)} - ${formatCurrency(max)}`
                          })()
                        : formatCurrency(product.price)}
                    </p>
                    {soldOut && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Indisponível no momento</p>
                    )}
                  </div>
                </>
              )

              const className = `group bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden transition-shadow ${soldOut ? 'opacity-80 cursor-not-allowed' : 'hover:shadow-md'}`

              return soldOut ? (
                <div key={product.id} className={className}>
                  {content}
                </div>
              ) : (
                <Link key={product.id} href={`/cardapio/${product.slug}`} className={className}>
                  {content}
                </Link>
              )
            })}
          </div>
        </section>
      ))}

      {grouped.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          <p className="text-lg">Nenhum produto encontrado</p>
          <p className="text-sm mt-1">Tente buscar por outro termo</p>
        </div>
      )}
    </div>
  )
}
