'use client'

import { useState } from 'react'

interface Category {
  id: string
  name: string
  slug: string
}

interface Props {
  categories: Category[]
}

export function CategoryFilter({ categories }: Props) {
  const [active, setActive] = useState<string | null>(null)

  const handleFilter = (categoryId: string | null) => {
    setActive(categoryId)
    // Dispatch custom event for product grid filtering
    window.dispatchEvent(
      new CustomEvent('category-filter', { detail: categoryId })
    )
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-3 mb-6 scrollbar-none">
      <button
        onClick={() => handleFilter(null)}
        className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
          active === null
            ? 'bg-primary-600 text-white'
            : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
        }`}
      >
        Todos
      </button>
      {categories.map((cat) => (
        <button
          key={cat.id}
          onClick={() => handleFilter(cat.id)}
          className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
            active === cat.id
              ? 'bg-primary-600 text-white'
              : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          {cat.name}
        </button>
      ))}
    </div>
  )
}
