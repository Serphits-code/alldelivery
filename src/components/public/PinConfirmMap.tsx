'use client'

/**
 * PinConfirmMap — mapa Leaflet imperativo com marcador arrastável.
 * O cliente pode arrastar o pin para o local exato da casa antes de confirmar.
 */

import { useEffect, useRef } from 'react'
import type * as LType from 'leaflet'
import 'leaflet/dist/leaflet.css'

interface Props {
  lat: number
  lng: number
  onConfirm: (lat: number, lng: number) => void
  onBack: () => void
  confirming?: boolean
  hideButtons?: boolean
  onDragEnd?: (lat: number, lng: number) => void
}

export default function PinConfirmMap({ lat, lng, onConfirm, onBack, confirming, hideButtons, onDragEnd }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const markerRef    = useRef<LType.Marker | null>(null)
  const latRef       = useRef(lat)
  const lngRef       = useRef(lng)
  const onConfirmRef  = useRef(onConfirm)
  const onBackRef     = useRef(onBack)
  const onDragEndRef  = useRef(onDragEnd)

  // Atualiza refs sem re-rodar o effect
  latRef.current        = lat
  lngRef.current        = lng
  onConfirmRef.current  = onConfirm
  onBackRef.current     = onBack
  onDragEndRef.current  = onDragEnd

  useEffect(() => {
    if (!containerRef.current) return
    let cancelled = false

    ;(async () => {
      const L = (await import('leaflet')).default as typeof LType
      if (cancelled || !containerRef.current) return

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.0/dist/images/marker-icon-2x.png',
        iconUrl:       'https://unpkg.com/leaflet@1.9.0/dist/images/marker-icon.png',
        shadowUrl:     'https://unpkg.com/leaflet@1.9.0/dist/images/marker-shadow.png',
      })

      const map = L.map(containerRef.current).setView([latRef.current, lngRef.current], 17)

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)

      // Ícone personalizado vermelho para o pin de entrega
      const icon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:36px;height:44px;position:relative;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.35));
          ">
            <svg viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%">
              <path d="M18 0C8.06 0 0 8.06 0 18c0 12.75 18 26 18 26s18-13.25 18-26C36 8.06 27.94 0 18 0z" fill="#ef4444"/>
              <circle cx="18" cy="18" r="8" fill="white"/>
            </svg>
          </div>`,
        iconSize:   [36, 44],
        iconAnchor: [18, 44],
      })

      const marker = L.marker([latRef.current, lngRef.current], {
        draggable: true,
        icon,
      }).addTo(map)

      markerRef.current = marker

      // Quando parar de arrastar: centraliza o mapa no novo ponto
      marker.on('dragend', () => {
        const pos = marker.getLatLng()
        map.panTo(pos)
        onDragEndRef.current?.(pos.lat, pos.lng)
      })

      return () => {
        try { map.remove() } catch { /* already removed */ }
      }
    })().then((cleanup) => {
      if (cleanup && !cancelled) {
        // guardado para o return do useEffect
        ;(containerRef.current as HTMLElement & { _lfCleanup?: () => void })._lfCleanup = cleanup
      }
    })

    return () => {
      cancelled = true
      const el = containerRef.current as (HTMLElement & { _lfCleanup?: () => void }) | null
      el?._lfCleanup?.()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleConfirm = () => {
    const pos = markerRef.current?.getLatLng()
    onConfirmRef.current(pos?.lat ?? latRef.current, pos?.lng ?? lngRef.current)
  }

  return (
    <div className="space-y-3">
      {/* Instrução */}
      <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 rounded-xl px-4 py-3 text-sm text-blue-800 dark:text-blue-300">
        <span className="text-lg leading-none">📍</span>
        <span>
          <strong>Arraste o pin</strong> para o local exato da sua casa.
          Use o zoom para precisão.
        </span>
      </div>

      {/* Mapa */}
      <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 shadow-sm" style={{ height: 340 }}>
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      </div>

      {/* Ações */}
      {!hideButtons && (
        <div className="flex flex-col gap-2">
          <button
            onClick={handleConfirm}
            disabled={confirming}
            className="btn-primary w-full py-3 text-base disabled:opacity-60"
          >
            {confirming ? 'Verificando zona...' : 'Confirmar localização →'}
          </button>
          <button
            onClick={() => onBackRef.current()}
            disabled={confirming}
            className="btn-secondary w-full py-2 text-sm"
          >
            ← Editar endereço
          </button>
        </div>
      )}
    </div>
  )
}
