'use client'

import { useEffect, useRef, useState, useCallback } from 'react'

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
  const navRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const isClickScrolling = useRef(false)

  const scrollToCategory = useCallback((categoryId: string | null) => {
    if (categoryId === null) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const section = document.getElementById(`category-${categoryId}`)
    if (section) {
      isClickScrolling.current = true
      const offset = 130 // header (64px) + category bar (~56px) + gap
      const top = section.getBoundingClientRect().top + window.scrollY - offset
      window.scrollTo({ top, behavior: 'smooth' })
      setTimeout(() => {
        isClickScrolling.current = false
      }, 800)
    }
  }, [])

  // Scroll active button into view in horizontal nav
  useEffect(() => {
    if (active && btnRefs.current.has(active)) {
      btnRefs.current.get(active)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      })
    }
  }, [active])

  // IntersectionObserver to highlight active category on scroll
  useEffect(() => {
    const sectionEls = categories
      .map((cat) => document.getElementById(`category-${cat.id}`))
      .filter(Boolean) as HTMLElement[]

    if (sectionEls.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (isClickScrolling.current) return
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id.replace('category-', '')
            setActive(id)
            break
          }
        }
      },
      { rootMargin: '-130px 0px -60% 0px', threshold: 0 }
    )

    sectionEls.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [categories])

  return (
    <div
      ref={navRef}
      className="sticky top-16 z-30 bg-gray-950/95 backdrop-blur-sm py-3 mb-6 -mx-4 px-4"
    >
      <div className="flex gap-2 overflow-x-auto scrollbar-none">
        <button
          onClick={() => {
            setActive(null)
            scrollToCategory(null)
          }}
          className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
            active === null
              ? 'bg-primary-600 text-white'
              : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700'
          }`}
        >
          Todos
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            ref={(el) => {
              if (el) btnRefs.current.set(cat.id, el)
            }}
            onClick={() => {
              setActive(cat.id)
              scrollToCategory(cat.id)
            }}
            className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              active === cat.id
                ? 'bg-primary-600 text-white'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>
    </div>
  )
}
