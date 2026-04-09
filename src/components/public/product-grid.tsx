'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'

interface ProductFlavor {
  id: string
  name: string
  price: number | null
}

interface Product {
  id: string
  name: string
  slug: string
  description: string | null
  price: number
  image: string | null
  type: 'simples' | 'variavel'
  categoryId: string
  category: { id: string; name: string }
  ingredients: { ingredient: { id: string; name: string } }[]
  flavors: ProductFlavor[]
}

interface Props {
  products: Product[]
}

export function ProductGrid({ products }: Props) {
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null)

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      setCategoryFilter(detail)
    }
    window.addEventListener('category-filter', handler)
    return () => window.removeEventListener('category-filter', handler)
  }, [])

  const filtered = products.filter((p) => {
    const matchesSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.ingredients.some((i) =>
        i.ingredient.name.toLowerCase().includes(search.toLowerCase())
      )

    const matchesCategory = !categoryFilter || p.categoryId === categoryFilter

    return matchesSearch && matchesCategory
  })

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

      {/* Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {filtered.map((product) => (
          <Link
            key={product.id}
            href={`/cardapio/${product.slug}`}
            className="group bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden hover:shadow-md transition-shadow"
          >
            <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
              {product.type === 'variavel' && (
                <span className="absolute top-2 right-2 z-10 bg-purple-600 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm">
                  Múltipla escolha
                </span>
              )}
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="absolute inset-0 w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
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
              <p className="text-primary-600 font-bold mt-2">
                {product.type === 'variavel' && product.flavors.length > 0 ? (() => {
                  const prices = product.flavors
                    .filter(f => f.price != null)
                    .map(f => f.price as number)
                  if (prices.length >= 2) {
                    const min = Math.min(...prices)
                    const max = Math.max(...prices)
                    return min === max
                      ? formatCurrency(min)
                      : `${formatCurrency(min)} - ${formatCurrency(max)}`
                  }
                  return formatCurrency(product.price)
                })() : formatCurrency(product.price)}
              </p>
            </div>
          </Link>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          <p className="text-lg">Nenhum produto encontrado</p>
          <p className="text-sm mt-1">Tente buscar por outro termo</p>
        </div>
      )}
    </div>
  )
}
