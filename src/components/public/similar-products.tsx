'use client'

import Image from 'next/image'
import Link from 'next/link'
import { formatCurrency } from '@/lib/utils'

interface Product {
  id: string
  name: string
  slug: string
  price: number
  image: string | null
  category: { name: string }
}

export function SimilarProducts({ products }: { products: Product[] }) {
  return (
    <div className="mt-8">
      <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-4">
        Produtos Similares
      </h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {products.map((product) => (
          <Link
            key={product.id}
            href={`/cardapio/${product.slug}`}
            className="group bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden hover:shadow-md transition-shadow"
          >
            <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
              {product.image ? (
                <Image
                  src={product.image}
                  alt={product.name}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                  sizes="(max-width: 768px) 50vw, 25vw"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-4xl">
                  🍔
                </div>
              )}
            </div>
            <div className="p-3">
              <h3 className="font-medium text-sm text-gray-900 dark:text-gray-100 line-clamp-2">
                {product.name}
              </h3>
              <p className="text-primary-600 font-bold mt-1 text-sm">
                {formatCurrency(product.price)}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
