'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Compass, RotateCcw, RotateCw } from 'lucide-react'
import { addSatelliteTiles } from '@/lib/map-tiles'

interface Delivery {
  id: string
  lat: number
  lng: number
  label: string
  name: string
  orderNumber: number
  selected: boolean
}

interface RouteStep {
  orderId: string
  location: [number, number]
  distance: number
}

interface Props {
  driverLat: number | null
  driverLng: number | null
  depotLocation: [number, number] | null
  deliveries: Delivery[]
  routeSteps: RouteStep[]
  routeGeometry: [number, number][] | null
  centerRequestKey: number
  onMarkerClick: (id: string) => void
}

type RotatableMap = L.Map & {
  setBearing?: (bearing: number) => void
  getBearing?: () => number
}

type RotatableMapOptions = L.MapOptions & {
  rotate?: boolean
  touchRotate?: boolean
  bearing?: number
}

// ── Ícones ──────────────────────────────────────────────────────────────────

function deliveryIcon(label: string, selected: boolean) {
  const bg = selected ? '#ef4444' : '#3b82f6'
  const size = selected ? 36 : 30
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
      width:${size}px;height:${size}px;
      background:${bg};
      color:#fff;
      border-radius:50%;
      display:flex;align-items:center;justify-content:center;
      font-weight:bold;font-size:${selected ? 16 : 13}px;
      border:3px solid #fff;
      box-shadow:0 2px 6px rgba(0,0,0,.35);
      transition:all .15s;
    ">${label}</div>`,
  })
}

function driverIcon() {
  return L.divIcon({
    className: '',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: `<div style="
      width:42px;height:42px;
      background:#16a34a;
      color:#fff;
      border-radius:50%;
      display:flex;align-items:center;justify-content:center;
      font-size:22px;
      border:3px solid #fff;
      box-shadow:0 2px 8px rgba(0,0,0,.4);
      animation:pulse 2s infinite;
    ">🛵</div>
    <style>
      @keyframes pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(22,163,74,.6); }
        50% { box-shadow: 0 0 0 12px rgba(22,163,74,0); }
      }
    </style>`,
  })
}

function depotIcon() {
  return L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `<div style="
      width:34px;height:34px;
      background:#f97316;
      color:#fff;
      border-radius:50%;
      display:flex;align-items:center;justify-content:center;
      font-size:18px;
      border:3px solid #fff;
      box-shadow:0 2px 8px rgba(0,0,0,.35);
    ">🏪</div>`,
  })
}

// ── Component ───────────────────────────────────────────────────────────────

export default function DeliveryMap({
  driverLat,
  driverLng,
  depotLocation,
  deliveries,
  routeSteps,
  routeGeometry,
  centerRequestKey,
  onMarkerClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const driverMarkerRef = useRef<L.Marker | null>(null)
  const depotMarkerRef = useRef<L.Marker | null>(null)
  const deliveryMarkersRef = useRef<L.Marker[]>([])
  const routeLineRef = useRef<L.Polyline | null>(null)
  const handledCenterRequestRef = useRef(0)
  const [bearing, setBearing] = useState(0)

  const setMapBearing = useCallback((nextBearing: number) => {
    const normalized = ((Math.round(nextBearing) % 360) + 360) % 360
    const map = mapRef.current as RotatableMap | null
    map?.setBearing?.(normalized)
    setBearing(normalized)
  }, [])

  // ── Init map once ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    let disposed = false

    const init = async () => {
      await import('leaflet-rotate')
      if (!containerRef.current || mapRef.current || disposed) return

      const map = L.map(containerRef.current, {
        center: [-8.05, -34.87], // default: Recife
        zoom: 13,
        zoomControl: true,
        attributionControl: false,
        rotate: true,
        touchRotate: true,
        bearing: 0,
      } as RotatableMapOptions) as RotatableMap

      const syncBearing = () => {
        setBearing(((Math.round(map.getBearing?.() ?? 0) % 360) + 360) % 360)
      }
      map.on('rotate', syncBearing)

      // Satellite tiles: Google hybrid → Esri fallback
      addSatelliteTiles(map, L)

      mapRef.current = map
    }

    init()

    return () => {
      disposed = true
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [])

  // ── Update driver marker ───────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (driverLat != null && driverLng != null) {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng([driverLat, driverLng])
      } else {
        driverMarkerRef.current = L.marker([driverLat, driverLng], {
          icon: driverIcon(),
          zIndexOffset: 1000,
        })
          .addTo(map)
          .bindTooltip('Você está aqui', { direction: 'top', offset: [0, -20] })
      }
    }
  }, [driverLat, driverLng])

  // ── Update depot marker ───────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (depotMarkerRef.current) {
      depotMarkerRef.current.remove()
      depotMarkerRef.current = null
    }

    if (depotLocation) {
      depotMarkerRef.current = L.marker(depotLocation, {
        icon: depotIcon(),
        zIndexOffset: 600,
      })
        .addTo(map)
        .bindTooltip('Base / estabelecimento', { direction: 'top', offset: [0, -18] })
    }
  }, [depotLocation])

  // ── Update delivery markers ────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    // Remove old markers
    deliveryMarkersRef.current.forEach((m) => m.remove())
    deliveryMarkersRef.current = []

    deliveries.forEach((d) => {
      const marker = L.marker([d.lat, d.lng], {
        icon: deliveryIcon(d.label, d.selected),
        zIndexOffset: d.selected ? 500 : 0,
      })
        .addTo(map)
        .bindTooltip(`#${d.orderNumber} — ${d.name}`, { direction: 'top', offset: [0, -18] })
        .on('click', () => onMarkerClick(d.id))

      deliveryMarkersRef.current.push(marker)
    })
  }, [deliveries, onMarkerClick])

  // ── Center route on demand ─────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || centerRequestKey === 0 || handledCenterRequestRef.current === centerRequestKey) return

    const points: [number, number][] = []

    if (routeGeometry && routeGeometry.length > 0) {
      points.push(...routeGeometry)
    } else if (routeSteps.length > 0) {
      points.push(...routeSteps.map((step) => step.location))
    } else {
      points.push(...deliveries.map((delivery) => [delivery.lat, delivery.lng] as [number, number]))
    }

    if (driverLat != null && driverLng != null) {
      points.push([driverLat, driverLng])
    }

    if (depotLocation) {
      points.push(depotLocation)
    }

    if (points.length === 1) {
      map.setView(points[0], Math.max(map.getZoom(), 16))
      handledCenterRequestRef.current = centerRequestKey
      return
    }

    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points).pad(0.15))
      handledCenterRequestRef.current = centerRequestKey
    }
  }, [centerRequestKey, deliveries, depotLocation, driverLat, driverLng, routeGeometry, routeSteps])

  // ── Draw actual road route ────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    // Remove old line
    if (routeLineRef.current) {
      routeLineRef.current.remove()
      routeLineRef.current = null
    }

    // If we have pre-fetched geometry from the server, use it directly
    if (routeGeometry && routeGeometry.length >= 2) {
      routeLineRef.current = L.polyline(routeGeometry as L.LatLngExpression[], {
        color: '#3b82f6',
        weight: 5,
        opacity: 0.85,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map)
      return
    }

    // Fallback: straight dashed lines between known waypoints
    const waypoints: [number, number][] = []
    if (driverLat != null && driverLng != null) {
      waypoints.push([driverLat, driverLng])
    }
    routeSteps.forEach((step) => {
      waypoints.push([step.location[0], step.location[1]])
    })
    if (depotLocation) {
      waypoints.push(depotLocation)
    }
    if (waypoints.length >= 2) {
      drawStraightLine(map, waypoints)
    }
  }, [routeGeometry, routeSteps, depotLocation, driverLat, driverLng])

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      <div className="absolute bottom-3 right-3 z-[1000] flex items-center overflow-hidden rounded-full border border-white/80 bg-white/95 shadow-lg backdrop-blur dark:border-gray-700/80 dark:bg-gray-900/95">
        <button
          type="button"
          onClick={() => setMapBearing(bearing - 15)}
          className="p-2 text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800"
          title="Girar mapa para a esquerda"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMapBearing(0)}
          className="flex min-w-[4rem] items-center justify-center gap-1 border-x border-gray-200 px-2 py-2 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-700 dark:text-gray-100 dark:hover:bg-gray-800"
          title="Voltar mapa para o norte"
        >
          <Compass className="h-4 w-4" />
          {bearing}°
        </button>
        <button
          type="button"
          onClick={() => setMapBearing(bearing + 15)}
          className="p-2 text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-800"
          title="Girar mapa para a direita"
        >
          <RotateCw className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

/** Fallback: dashed straight line — waypoints are [lat, lng] */
function drawStraightLine(map: L.Map, waypoints: [number, number][]) {
  L.polyline(waypoints as L.LatLngExpression[], {
    color: '#3b82f6',
    weight: 4,
    opacity: 0.5,
    dashArray: '12, 8',
    lineCap: 'round',
  }).addTo(map)
}
