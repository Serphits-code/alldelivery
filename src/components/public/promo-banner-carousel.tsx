'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export interface PublicBanner {
  id: string
  title: string | null
  desktopImage: string | null
  mobileImage: string | null
  targetHref: string | null
  targetProductName: string | null
}

interface Props {
  banners: PublicBanner[]
}

export function PromoBannerCarousel({ banners }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [dragOffset, setDragOffset] = useState(0)

  const touchStartX = useRef<number | null>(null)
  const wasDragged = useRef(false)
  const count = banners.length

  const goTo = useCallback(
    (index: number) => {
      if (count === 0) return
      setCurrentIndex(((index % count) + count) % count)
    },
    [count]
  )

  const next = useCallback(() => goTo(currentIndex + 1), [currentIndex, goTo])
  const prev = useCallback(() => goTo(currentIndex - 1), [currentIndex, goTo])

  useEffect(() => {
    if (currentIndex >= count && count > 0) {
      setCurrentIndex(0)
    }
  }, [count, currentIndex])

  useEffect(() => {
    if (count <= 1 || isPaused) return
    const timer = setInterval(() => {
      setCurrentIndex((prevIndex) => (prevIndex + 1) % count)
    }, 5500)
    return () => clearInterval(timer)
  }, [count, isPaused])

  if (count === 0) return null

  const handleTouchStart = (e: React.TouchEvent) => {
    if (count <= 1) return
    touchStartX.current = e.touches[0].clientX
    wasDragged.current = false
    setIsPaused(true)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null || count <= 1) return
    const dx = e.touches[0].clientX - touchStartX.current
    setDragOffset(dx)
    if (Math.abs(dx) > 10) wasDragged.current = true
  }

  const handleTouchEnd = () => {
    if (touchStartX.current === null) return
    if (dragOffset < -45) next()
    else if (dragOffset > 45) prev()
    touchStartX.current = null
    setDragOffset(0)
    setIsPaused(false)
  }

  return (
    <section
      aria-label="Banners promocionais"
      className="mb-6"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div
        className="relative overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-gray-900 shadow-sm select-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex"
          style={{
            transform: `translate3d(calc(-${currentIndex * 100}% + ${dragOffset}px), 0, 0)`,
            transition: dragOffset !== 0 ? 'none' : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {banners.map((banner, idx) => {
            const desktopSrc = banner.desktopImage || banner.mobileImage
            const mobileSrc = banner.mobileImage || banner.desktopImage
            const altText = banner.title || banner.targetProductName || `Banner promocional ${idx + 1}`

            const slideBody = (
              <>
                {/* Mobile 1:1 */}
                <div className="block md:hidden w-full aspect-square relative bg-gray-100 dark:bg-gray-900 overflow-hidden">
                  {mobileSrc && (
                    <img
                      src={mobileSrc}
                      alt={altText}
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>

                {/* Tablet & Desktop 16:9 widescreen */}
                <div className="hidden md:block w-full aspect-video relative bg-gray-100 dark:bg-gray-900 overflow-hidden">
                  {desktopSrc && (
                    <img
                      src={desktopSrc}
                      alt={altText}
                      draggable={false}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.01]"
                    />
                  )}
                </div>
              </>
            )

            return (
              <div key={banner.id} className="w-full flex-shrink-0">
                {banner.targetHref ? (
                  <Link
                    href={banner.targetHref}
                    onClick={(e) => {
                      if (wasDragged.current) {
                        e.preventDefault()
                        wasDragged.current = false
                      }
                    }}
                    aria-label={
                      banner.targetProductName
                        ? `${altText} — ver ${banner.targetProductName}`
                        : altText
                    }
                    className="group block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    {slideBody}
                  </Link>
                ) : (
                  <div className="w-full">{slideBody}</div>
                )}
              </div>
            )
          })}
        </div>

        {/* Navigation Arrows (Tablet & Desktop) */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Banner anterior"
              className="hidden md:flex items-center justify-center absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-sm transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Próximo banner"
              className="hidden md:flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-sm transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Dots */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 backdrop-blur-sm">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => goTo(index)}
                  aria-label={`Ir para banner ${index + 1}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    index === currentIndex
                      ? 'w-5 bg-primary-500'
                      : 'w-1.5 bg-white/60 hover:bg-white/90'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
