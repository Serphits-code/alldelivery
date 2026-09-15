'use client'

/**
 * DeliveryZoneMap — Leaflet imperativo (sem react-leaflet).
 *
 * Dois useEffects separados:
 *  1. [run-once]     — cria o mapa Leaflet e instala todos os handlers
 *  2. [drawingMode]  — muda o cursor e cancela o desenho em andamento
 *                      quando o pai desligar o modo de desenho
 */

import { useEffect, useRef } from 'react'
import type * as LType from 'leaflet'
import 'leaflet/dist/leaflet.css'

export interface ZoneForMap {
  id: string
  name: string
  color: string
  geometry: string
}

interface Props {
  /** Lista de zonas já salvas — exibidas como polígonos coloridos */
  zones: ZoneForMap[]
  cityCenter?: [number, number] | null
  /** Quando true, o mapa entra em modo de desenho de polígono */
  drawingMode: boolean
  /** Cor do polígono sendo desenhado (vem do color picker do formulário) */
  drawingColor: string
  /** Chamado com os coords do polígono fechado */
  onPolygonComplete: (coords: [number, number][]) => void
  /** Chamado quando o usuário cancela o desenho */
  onDrawingCancel: () => void
}

const DEFAULT_STORE_CENTER: [number, number] = [-8.485794, -36.236579]

function parseGeometry(g: string): [number, number][] {
  try {
    const p = JSON.parse(g)
    if (!Array.isArray(p) || p.length < 3) return []
    return p.map((v: unknown) =>
      Array.isArray(v) ? (v as [number, number]) : [(v as { lat: number }).lat, (v as { lng: number }).lng]
    )
  } catch { return [] }
}

export default function DeliveryZoneMap({ zones, cityCenter, drawingMode, drawingColor, onPolygonComplete, onDrawingCancel }: Props) {
  const containerRef    = useRef<HTMLDivElement>(null)
  const mapRef           = useRef<LType.Map | null>(null)
  const zoneLayerRef     = useRef<LType.LayerGroup | null>(null)
  const leafletRef       = useRef<typeof LType | null>(null)

  // Refs so Leaflet handlers always see latest values without re-running the init effect
  const drawingRef      = useRef(drawingMode)
  const colorRef        = useRef(drawingColor)
  const zonesRef        = useRef(zones)
  const onCompleteRef   = useRef(onPolygonComplete)
  const onCancelRef     = useRef(onDrawingCancel)
  const cancelDrawRef   = useRef<() => void>(() => { /* noop until map is ready */ })

  drawingRef.current    = drawingMode
  colorRef.current      = drawingColor
  zonesRef.current      = zones
  onCompleteRef.current = onPolygonComplete
  onCancelRef.current   = onDrawingCancel

  // ── Effect 1: inicializa o mapa (roda uma vez) ────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return

    let cancelled = false

    // Estado interno do desenho (imperativo — não passa pelo React)
    let pts: [number, number][] = []
    let previewPoly:   LType.Polygon | LType.Polyline | null = null
    let vertexGroup:   LType.LayerGroup | null = null
    let followLine:    LType.Polyline   | null = null
    let hintDiv: HTMLDivElement | null = null
    // Flag: o próximo map.click deve ser ignorado (veio de um clique no 1º vértice)
    let skipNextClick = false

    const clearPreview = () => {
      previewPoly?.remove();  previewPoly = null
      followLine?.remove();   followLine  = null
      vertexGroup?.clearLayers()
    }

    const removeHint = () => { hintDiv?.remove(); hintDiv = null }

    const finishPolygon = () => {
      if (pts.length < 3) return
      const completed = [...pts]
      pts = []
      clearPreview()
      removeHint()
      onCompleteRef.current(completed)
    }

    const cancelDrawing = () => {
      pts = []
      clearPreview()
      removeHint()
      onCancelRef.current()
    }

    // Expõe para o Effect 2 poder cancelar quando drawingMode vira false
    cancelDrawRef.current = cancelDrawing

    const renderPreview = (L: typeof LType, map: LType.Map) => {
      clearPreview()
      if (!drawingRef.current || pts.length === 0) { removeHint(); return }

      const col = colorRef.current

      // Polígono preenchido quando >= 3 pontos, polilinha enquanto < 3
      if (pts.length >= 3) {
        previewPoly = L.polygon(pts, { color: col, weight: 2, dashArray: '6,4', fillColor: col, fillOpacity: 0.2 }).addTo(map)
      } else if (pts.length >= 2) {
        previewPoly = L.polyline(pts, { color: col, weight: 2, dashArray: '6,4' }).addTo(map) as never
      }

      // Vértices
      pts.forEach((pt, i) => {
        const isFirst  = i === 0
        const canClose = pts.length >= 3
        const marker = L.circleMarker(pt, {
          radius:      isFirst && canClose ? 10 : 6,
          color:       isFirst && canClose ? '#16a34a' : col,
          fillColor:   isFirst && canClose ? '#16a34a' : col,
          fillOpacity: 1, weight: 2, interactive: isFirst && canClose,
        }).addTo(vertexGroup!)

        if (isFirst && canClose) {
          const el = marker.getElement() as HTMLElement | undefined
          if (el) el.style.cursor = 'pointer'
          marker.on('click', () => {
            skipNextClick = true   // impede que o map.click processe este clique
            finishPolygon()
          })
        }
      })

      // Hint overlay (barra inferior)
      if (!hintDiv) {
        hintDiv = document.createElement('div')
        hintDiv.style.cssText =
          'position:absolute;bottom:12px;left:50%;transform:translateX(-50%);z-index:1000;' +
          'background:white;padding:7px 14px;border-radius:8px;font-size:12px;' +
          'box-shadow:0 2px 10px rgba(0,0,0,.2);display:flex;align-items:center;' +
          'gap:8px;white-space:nowrap;pointer-events:auto;user-select:none;'
        containerRef.current?.appendChild(hintDiv)
      }

      const canClose = pts.length >= 3
      const desfazerBtn = `<button id="lf-undo" style="background:#f3f4f6;border:1px solid #d1d5db;border-radius:5px;padding:3px 9px;cursor:pointer;font-size:11px;">↩ Desfazer</button>`
      const fecharBtn   = canClose
        ? `<button id="lf-close"  style="background:#16a34a;color:white;border:none;border-radius:5px;padding:3px 10px;cursor:pointer;font-size:12px;font-weight:600;">✓ Fechar</button>`
        : `<span style="color:#9ca3af;font-size:11px;">— mais ${3 - pts.length} ponto(s) para fechar</span>`
      const cancelarBtn = `<button id="lf-cancel" style="background:#ef4444;color:white;border:none;border-radius:5px;padding:3px 10px;cursor:pointer;font-size:12px;">✕</button>`

      hintDiv.innerHTML = `<b style="color:#374151;">${pts.length} ponto${pts.length > 1 ? 's' : ''}</b>${desfazerBtn}${fecharBtn}${cancelarBtn}`

      document.getElementById('lf-close')?.addEventListener('click',  finishPolygon)
      document.getElementById('lf-cancel')?.addEventListener('click', cancelDrawing)
      document.getElementById('lf-undo')?.addEventListener('click',   () => { pts.pop(); renderPreview(L, map) })
    }

    ;(async () => {
      const L = (await import('leaflet')).default as typeof LType
      if (cancelled || !containerRef.current) return

      // Corrige ícones padrão que o bundler quebra
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.0/dist/images/marker-icon-2x.png',
        iconUrl:       'https://unpkg.com/leaflet@1.9.0/dist/images/marker-icon.png',
        shadowUrl:     'https://unpkg.com/leaflet@1.9.0/dist/images/marker-shadow.png',
      })

      const initialCenter = cityCenter || DEFAULT_STORE_CENTER
      const map = L.map(containerRef.current, {
        doubleClickZoom: false,  // desabilitado para não conflitar com fechar polígono
      }).setView(initialCenter, 13)

      // Satellite tiles: Google hybrid → Esri fallback
      const { addSatelliteTiles } = await import('@/lib/map-tiles')
      addSatelliteTiles(map, L)

      vertexGroup = L.layerGroup().addTo(map)
      zoneLayerRef.current = L.layerGroup().addTo(map)
      leafletRef.current = L

      // ── Eventos do mapa ───────────────────────────────────────────────────
      map.on('click', (e: LType.LeafletMouseEvent) => {
        if (!drawingRef.current) return
        if (skipNextClick) { skipNextClick = false; return }
        pts.push([e.latlng.lat, e.latlng.lng])
        renderPreview(L, map)
      })

      // dblclick: fecha polígono sem adicionar pontos extras
      // (o map click anterior com timer 0 já foi ignorado OU
      //  simplesmente tentamos fechar com o que temos)
      map.on('dblclick', (e: LType.LeafletMouseEvent) => {
        e.originalEvent.preventDefault()
        if (!drawingRef.current) return
        // Remove o último ponto adicionado pelo segundo click do dblclick
        // (Leaflet dispara click + click + dblclick — tiramos o último click)
        if (pts.length > 0) pts.pop()
        finishPolygon()
      })

      // Linha de acompanhamento do cursor
      map.on('mousemove', (e: LType.LeafletMouseEvent) => {
        if (!drawingRef.current || pts.length === 0) return
        followLine?.remove()
        const last = pts[pts.length - 1]
        followLine = L.polyline([last, [e.latlng.lat, e.latlng.lng]], {
          color: colorRef.current, weight: 1.5, dashArray: '4,4', opacity: 0.55, interactive: false,
        }).addTo(map)
      })

      map.on('mouseout', () => { followLine?.remove(); followLine = null })

      // Cursor crosshair quando em modo desenho
      containerRef.current.style.cursor = drawingRef.current ? 'crosshair' : ''

      cancelDrawRef.current = cancelDrawing
      mapRef.current = map

      // Draw initial zones and fit bounds (zones effect may have run before map was ready)
      const group = zoneLayerRef.current!
      const initBounds: LType.LatLngBounds[] = []
      for (const zone of zonesRef.current) {
        const c = parseGeometry(zone.geometry)
        if (c.length >= 3) {
          const poly = L.polygon(c, { color: zone.color, fillColor: zone.color, fillOpacity: 0.2, weight: 2 }).addTo(group)
          initBounds.push(poly.getBounds())
        }
      }
      if (initBounds.length > 0) {
        const combined = initBounds.reduce((acc, b) => acc.extend(b))
        map.fitBounds(combined, { padding: [40, 40] })
      }
    })()

    return () => {
      cancelled = true
      hintDiv?.remove()
      cancelDrawRef.current()
      if (mapRef.current) {
        try { mapRef.current.remove() } catch { /* already removed */ }
        mapRef.current = null
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Effect 2b: redesenha zonas e ajusta bounds sempre que zones mudar ──────
  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    const group = zoneLayerRef.current
    if (!L || !map || !group) return

    group.clearLayers()
    const allBounds: LType.LatLngBounds[] = []
    for (const zone of zones) {
      const c = parseGeometry(zone.geometry)
      if (c.length >= 3) {
        const poly = L.polygon(c, { color: zone.color, fillColor: zone.color, fillOpacity: 0.2, weight: 2 }).addTo(group)
        allBounds.push(poly.getBounds())
      }
    }
    if (allBounds.length > 0) {
      const combined = allBounds.reduce((acc, b) => acc.extend(b))
      map.fitBounds(combined, { padding: [40, 40] })
    }
  }, [zones])

  // ── Effect 2: reage a mudanças de drawingMode ─────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return
    containerRef.current.style.cursor = drawingMode ? 'crosshair' : ''
    if (!drawingMode) {
      // Cancelar sem notificar o pai (ele já sabe — foi ele que desligou)
      cancelDrawRef.current()
    }
  }, [drawingMode])

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-gray-200" style={{ height: '100%', minHeight: 400 }}>
      {drawingMode && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] bg-blue-600 text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg pointer-events-none select-none">
          ✏️ Modo desenho — clique para adicionar vértices
        </div>
      )}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}

