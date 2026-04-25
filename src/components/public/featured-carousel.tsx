'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { formatCurrency } from '@/lib/utils'
import { Star, Flame } from 'lucide-react'
import { getAvailableFlavors } from '@/lib/product-availability'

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

interface Props {
  products: Product[]
}

export function FeaturedCarousel({ products }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [exitClone, setExitClone] = useState<{ product: Product; dir: number } | null>(null)
  const [exitPhase, setExitPhase] = useState<'out' | 'sliding-out' | 'sliding-in'>('out')
  const [isDragging, setIsDragging] = useState(false)
  const [startX, setStartX] = useState(0)
  const [deltaX, setDeltaX] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const exitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wasDragged = useRef(false)

  const count = products.length
  if (count === 0) return null

  const maxVisible = Math.min(count, 3)
  const step = 8

  const goTo = useCallback((index: number, dir?: number) => {
    const newIndex = ((index % count) + count) % count
    const exitProduct = products[currentIndex]
    const exitDirection = dir ?? (newIndex > currentIndex ? -1 : 1)

    // Phase 1: clone slides out from front position
    setExitClone({ product: exitProduct, dir: exitDirection })
    setExitPhase('out')
    setCurrentIndex(newIndex)

    if (exitTimeoutRef.current) clearTimeout(exitTimeoutRef.current)

    // Trigger slide-out animation after layout
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setExitPhase('sliding-out')
      })
    })

    // Phase 2: after slide-out completes, slide back into the back of deck
    exitTimeoutRef.current = setTimeout(() => {
      setExitPhase('sliding-in')
      // Phase 3: cleanup
      exitTimeoutRef.current = setTimeout(() => {
        setExitClone(null)
      }, 400)
    }, 350)
  }, [count, currentIndex, products])

  const next = useCallback(() => goTo(currentIndex + 1, -1), [currentIndex, goTo])
  const prev = useCallback(() => goTo(currentIndex - 1, 1), [currentIndex, goTo])

  const resetTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (count > 1) {
      timerRef.current = setInterval(next, 5000)
    }
  }, [next, count])

  useEffect(() => {
    resetTimer()
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (exitTimeoutRef.current) clearTimeout(exitTimeoutRef.current)
    }
  }, [resetTimer])

  const handleDragStart = (clientX: number) => {
    setIsDragging(true)
    setStartX(clientX)
    setDeltaX(0)
    wasDragged.current = false
    if (timerRef.current) clearInterval(timerRef.current)
  }

  const handleDragMove = (clientX: number) => {
    if (!isDragging) return
    const dx = clientX - startX
    setDeltaX(dx)
    if (Math.abs(dx) > 5) wasDragged.current = true
  }

  const handleDragEnd = () => {
    if (!isDragging) return
    setIsDragging(false)
    if (deltaX < -50) next()
    else if (deltaX > 50) prev()
    setDeltaX(0)
    resetTimer()
  }

  const onMouseDown = (e: React.MouseEvent) => { e.preventDefault(); handleDragStart(e.clientX) }
  const onMouseMove = (e: React.MouseEvent) => handleDragMove(e.clientX)
  const onMouseUp = () => handleDragEnd()
  const onMouseLeave = () => { if (isDragging) handleDragEnd() }
  const onTouchStart = (e: React.TouchEvent) => handleDragStart(e.touches[0].clientX)
  const onTouchMove = (e: React.TouchEvent) => handleDragMove(e.touches[0].clientX)
  const onTouchEnd = () => handleDragEnd()

  const getPrice = (product: Product) => {
    if (product.type === 'variavel' && product.flavors.length > 0) {
      const prices = getAvailableFlavors(product.flavors).filter(f => f.price != null).map(f => f.price as number)
      if (prices.length >= 2) {
        const min = Math.min(...prices)
        const max = Math.max(...prices)
        return min === max ? formatCurrency(min) : `${formatCurrency(min)} - ${formatCurrency(max)}`
      }
    }
    return formatCurrency(product.price)
  }

  const renderCardContent = (product: Product) => (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
      <div className="flex">
        <div className="w-36 h-36 sm:w-44 sm:h-44 relative bg-gray-100 dark:bg-gray-800 flex-shrink-0">
          <span className="absolute top-2 left-2 z-10 bg-primary-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md shadow-sm flex items-center gap-1">
            <Star className="w-3 h-3 fill-white" /> Destaque
          </span>
          {product.type === 'variavel' && (
            <span className="absolute top-2 right-2 z-10 bg-purple-600 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-md shadow-sm">
              Múltipla escolha
            </span>
          )}
          {product.image ? (
            <img src={product.image} alt={product.name} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-400">
              <span className="text-5xl">🍔</span>
            </div>
          )}
        </div>
        <div className="flex-1 p-4 flex flex-col justify-center min-w-0">
          <span className="text-xs text-primary-600 font-medium">{product.category.name}</span>
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-base sm:text-lg mt-0.5 line-clamp-2">{product.name}</h3>
          {product.description && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">{product.description}</p>
          )}
          <p className="text-primary-600 font-bold text-lg mt-2">{getPrice(product)}</p>
        </div>
      </div>
    </div>
  )

  // Cascade stack like a deck of cards:
  // Back card (offset 2): position (0, 0) — top-left, lowest z
  // Mid card  (offset 1): position (step, step) — shifted right+down
  // Front card (offset 0): position (2*step, 2*step) — most right+down, highest z, draggable

  return (
    <div className="mb-8">
      {/* Section title */}
      <div className="flex items-center gap-2 mb-4">
        <Flame className="w-5 h-5 text-primary-600" />
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
          Você não pode deixar de experimentar
        </h2>
      </div>

      {/* Carousel with cascade */}
      <div
        ref={containerRef}
        className="relative select-none overflow-hidden"
        onMouseDown={count > 1 ? onMouseDown : undefined}
        onMouseMove={count > 1 ? onMouseMove : undefined}
        onMouseUp={count > 1 ? onMouseUp : undefined}
        onMouseLeave={count > 1 ? onMouseLeave : undefined}
        onTouchStart={count > 1 ? onTouchStart : undefined}
        onTouchMove={count > 1 ? onTouchMove : undefined}
        onTouchEnd={count > 1 ? onTouchEnd : undefined}
        style={{ cursor: count > 1 ? (isDragging ? 'grabbing' : 'grab') : 'pointer' }}
      >
        {/* Fixed height container - all cards are absolute inside */}
        <div className="relative" style={{ height: `${176 + (maxVisible - 1) * step}px` }}>
          {/* Exit clone: slides out from front, then slides back into the back of deck */}
          {exitClone && (() => {
            const frontX = (maxVisible - 1) * step
            const frontY = (maxVisible - 1) * step

            let tx: number, ty: number, opacity: number, trans: string
            if (exitPhase === 'out') {
              // Starting position: front of cascade (no transition yet)
              tx = frontX; ty = frontY; opacity = 1
              trans = 'none'
            } else if (exitPhase === 'sliding-out') {
              // Slide off screen to the side the user dragged
              tx = exitClone.dir * 350; ty = frontY; opacity = 0
              trans = 'transform 0.35s ease-in, opacity 0.35s ease-in'
            } else {
              // sliding-in: come from the opposite edge back into the back of deck (0,0)
              // No transition on first frame — snap to off-screen opposite side, then animate in
              tx = 0; ty = 0; opacity = 1
              trans = 'transform 0.35s ease-out, opacity 0.35s ease-out'
            }

            return (
              <div
                key={`exit-${exitClone.product.id}`}
                className="absolute top-0 block pointer-events-none"
                style={{
                  left: 0,
                  right: `${(maxVisible - 1) * step}px`,
                  zIndex: exitPhase === 'sliding-in' ? 1 : 40,
                  transform: `translate(${tx}px, ${ty}px)`,
                  opacity,
                  transition: trans,
                }}
              >
                {renderCardContent(exitClone.product)}
              </div>
            )
          })()}

          {/* Cascade cards - render back-to-front */}
          {(() => {
            const cards: { product: typeof products[0]; offset: number }[] = []
            for (let i = 0; i < count; i++) {
              const offset = ((i - currentIndex) % count + count) % count
              if (offset < maxVisible) {
                cards.push({ product: products[i], offset })
              }
            }
            cards.sort((a, b) => b.offset - a.offset)

            // During drag, interpolate back cards toward their next position
            const dragProgress = isDragging ? Math.min(1, Math.abs(deltaX) / 150) : 0
            // Determine drag direction: left = next (cards advance), right = prev (cards retreat)
            const isDragLeft = deltaX < 0

            return cards.map(({ product, offset }) => {
              const posLevel = maxVisible - 1 - offset
              const isFront = offset === 0

              // During drag: back cards interpolate toward their destination
              let baseX: number, baseY: number
              if (isDragging && !isFront && offset > 0) {
                if (isDragLeft) {
                  // Dragging left (next): back cards advance forward in cascade
                  const targetLevel = Math.min(posLevel + 1, maxVisible - 1)
                  baseX = (posLevel + (targetLevel - posLevel) * dragProgress) * step
                  baseY = (posLevel + (targetLevel - posLevel) * dragProgress) * step
                } else {
                  // Dragging right (prev): back cards retreat slightly in cascade
                  const targetLevel = Math.max(posLevel - 1, 0)
                  baseX = (posLevel + (targetLevel - posLevel) * dragProgress) * step
                  baseY = (posLevel + (targetLevel - posLevel) * dragProgress) * step
                }
              } else {
                baseX = posLevel * step
                baseY = posLevel * step
              }

              const dragX = isFront && isDragging ? deltaX : 0

              return (
                <Link
                  key={product.id}
                  href={`/cardapio/${product.slug}`}
                  onClick={(e) => { if (wasDragged.current) { e.preventDefault(); wasDragged.current = false } }}
                  className="absolute top-0 block"
                  style={{
                    left: 0,
                    right: `${(maxVisible - 1) * step}px`,
                    zIndex: 30 - offset * 10,
                    transform: `translate(${baseX + dragX}px, ${baseY}px)`,
                    opacity: isFront && isDragging
                      ? Math.max(0.2, 1 - Math.abs(deltaX) / 250)
                      : 1,
                    transition: isDragging
                      ? 'none'
                      : 'all 0.45s cubic-bezier(0.4, 0, 0.2, 1)',
                    pointerEvents: isFront ? 'auto' : 'none',
                  }}
                >
                  {renderCardContent(product)}
                </Link>
              )
            })
          })()}
        </div>
      </div>

      {/* Dots indicator */}
      {count > 1 && (
        <div className="flex justify-center gap-2 mt-3">
          {products.map((_, index) => (
            <button
              key={index}
              onClick={() => { goTo(index, index > currentIndex ? -1 : 1); resetTimer() }}
              className={`h-2 rounded-full transition-all duration-300 ${
                index === currentIndex
                  ? 'w-6 bg-primary-600'
                  : 'w-2 bg-gray-300 dark:bg-gray-600 hover:bg-gray-400'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
