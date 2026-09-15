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
  cityCenter?: [number, number] | null
  deliveries: Delivery[]
  routeSteps: RouteStep[]
  routeGeometry: [number, number][] | null
  activeStepOrderId: string | null
  activeStopLocation: [number, number] | null
  centerRequestKey: number
  driverHeading: number | null
  routeMode: boolean
  autoFollowEnabled: boolean
  onAutoFollowChange: (enabled: boolean) => void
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

type RotatingMarker = L.Marker & {
  setRotation?: (rotation: number) => void
}

type RotatingMarkerOptions = L.MarkerOptions & {
  rotateWithView?: boolean
  rotation?: number
}

function normalizeBearing(value: number) {
  return ((Math.round(value) % 360) + 360) % 360
}

function shortestBearingDelta(from: number, to: number) {
  return ((to - from + 540) % 360) - 180
}

function findClosestPointIndex(points: [number, number][], target: [number, number], maxIndex = points.length - 1) {
  const limit = Math.min(maxIndex, points.length - 1)
  const targetLatLng = L.latLng(target[0], target[1])
  let closestIndex = 0
  let closestDistance = Number.POSITIVE_INFINITY

  for (let index = 0; index <= limit; index += 1) {
    const point = points[index]
    const distance = L.latLng(point[0], point[1]).distanceTo(targetLatLng)

    if (distance < closestDistance) {
      closestDistance = distance
      closestIndex = index
    }
  }

  return closestIndex
}

function segmentGeometry(
  points: [number, number][],
  driverLocation: [number, number] | null,
  activeStopLocation: [number, number]
) {
  if (points.length < 2) {
    return { active: null, remaining: null }
  }

  const stopIndex = findClosestPointIndex(points, activeStopLocation)
  const startIndex = driverLocation
    ? findClosestPointIndex(points, driverLocation, stopIndex)
    : 0
  const activeStartIndex = startIndex === stopIndex && stopIndex > 0
    ? stopIndex - 1
    : startIndex

  const active = points.slice(activeStartIndex, stopIndex + 1)
  const remaining = points.slice(stopIndex)

  return {
    active: active.length >= 2 ? active : null,
    remaining: remaining.length >= 2 ? remaining : null,
  }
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

function driverIcon(routeMode: boolean) {
  const size = routeMode ? 58 : 46

  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
      width:${size}px;height:${size}px;
      display:flex;align-items:center;justify-content:center;
      filter:drop-shadow(0 3px 8px rgba(0,0,0,.45));
    ">
      <div style="
        width:${routeMode ? 44 : 36}px;height:${routeMode ? 44 : 36}px;
        border-radius:50%;
        background:#ffffff;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 0 0 2px rgba(37,99,235,.2);
        animation:driverPulse 2.2s infinite;
      ">
        <svg width="${routeMode ? 34 : 28}" height="${routeMode ? 34 : 28}" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M16 2.8L25.6 27.8L16 23.2L6.4 27.8L16 2.8Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.8" stroke-linejoin="round"/>
          <path d="M16 8.5L20.3 22.4L16 20.3L11.7 22.4L16 8.5Z" fill="#60a5fa" opacity="0.95"/>
        </svg>
      </div>
    </div>
    <style>
      @keyframes driverPulse {
        0%, 100% { box-shadow: 0 0 0 2px rgba(37,99,235,.22), 0 0 0 0 rgba(37,99,235,.35); }
        50% { box-shadow: 0 0 0 2px rgba(37,99,235,.18), 0 0 0 14px rgba(37,99,235,0); }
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
  cityCenter,
  deliveries,
  routeSteps,
  routeGeometry,
  activeStepOrderId,
  activeStopLocation,
  centerRequestKey,
  driverHeading,
  routeMode,
  autoFollowEnabled,
  onAutoFollowChange,
  onMarkerClick,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const driverMarkerRef = useRef<RotatingMarker | null>(null)
  const depotMarkerRef = useRef<L.Marker | null>(null)
  const deliveryMarkersRef = useRef<L.Marker[]>([])
  const routeLineRefs = useRef<L.Polyline[]>([])
  const handledCenterRequestRef = useRef(0)
  const initialCenteredRef = useRef(false)
  const bearingAnimationRef = useRef<number | null>(null)
  const suppressAutoFollowDisableUntilRef = useRef(0)
  const bearingRef = useRef(0)
  const [bearing, setBearing] = useState(0)

  const suppressAutoFollowDisable = useCallback((duration = 900) => {
    suppressAutoFollowDisableUntilRef.current = Date.now() + duration
  }, [])

  const applyMapBearing = useCallback((nextBearing: number) => {
    const normalized = normalizeBearing(nextBearing)
    const map = mapRef.current as RotatableMap | null
    map?.setBearing?.(normalized)
    bearingRef.current = normalized
    setBearing(normalized)
  }, [])

  const setMapBearing = useCallback((nextBearing: number, animated = true) => {
    const target = normalizeBearing(nextBearing)
    const start = bearingRef.current
    const delta = shortestBearingDelta(start, target)

    if (bearingAnimationRef.current != null) {
      cancelAnimationFrame(bearingAnimationRef.current)
      bearingAnimationRef.current = null
    }

    if (!animated || Math.abs(delta) < 1) {
      suppressAutoFollowDisable(500)
      applyMapBearing(target)
      return
    }

    const startedAt = performance.now()
    const duration = routeMode ? 700 : 360
    suppressAutoFollowDisable(duration + 200)

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - (1 - progress) ** 3
      applyMapBearing(start + delta * eased)

      if (progress < 1) {
        bearingAnimationRef.current = requestAnimationFrame(tick)
      } else {
        bearingAnimationRef.current = null
      }
    }

    bearingAnimationRef.current = requestAnimationFrame(tick)
  }, [applyMapBearing, routeMode, suppressAutoFollowDisable])

  // ── Init map once ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    let disposed = false

    const init = async () => {
      await import('leaflet-rotate')
      if (!containerRef.current || mapRef.current || disposed) return

      const initialCenter: [number, number] =
        depotLocation ||
        cityCenter ||
        (driverLat != null && driverLng != null ? [driverLat, driverLng] : null) ||
        (deliveries.length > 0 ? [deliveries[0].lat, deliveries[0].lng] : null) ||
        [-8.485794, -36.236579]

      const map = L.map(containerRef.current, {
        center: initialCenter,
        zoom: 14,
        zoomControl: true,
        attributionControl: false,
        rotate: true,
        touchRotate: true,
        bearing: 0,
      } as RotatableMapOptions) as RotatableMap

      const syncBearing = () => {
        const syncedBearing = normalizeBearing(map.getBearing?.() ?? 0)
        bearingRef.current = syncedBearing
        setBearing(syncedBearing)
      }
      map.on('rotate', syncBearing)

      // Satellite tiles: Google hybrid → Esri fallback
      addSatelliteTiles(map, L)

      // Fit bounds if deliveries or depot are present on init
      const initialPoints: [number, number][] = []
      if (deliveries.length > 0) {
        initialPoints.push(...deliveries.map((d) => [d.lat, d.lng] as [number, number]))
      }
      if (depotLocation) {
        initialPoints.push(depotLocation)
      } else if (cityCenter) {
        initialPoints.push(cityCenter)
      }

      if (initialPoints.length > 1) {
        map.fitBounds(L.latLngBounds(initialPoints).pad(0.18))
        initialCenteredRef.current = true
      } else if (initialPoints.length === 1) {
        map.setView(initialPoints[0], 15)
        initialCenteredRef.current = true
      }

      mapRef.current = map
    }

    init()

    return () => {
      disposed = true
      if (bearingAnimationRef.current != null) cancelAnimationFrame(bearingAnimationRef.current)
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [])

  // ── Center on configured city/depot as soon as they load ───────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || initialCenteredRef.current) return

    const target = depotLocation || cityCenter
    if (target) {
      initialCenteredRef.current = true
      if (deliveries.length > 0) {
        const points = [target, ...deliveries.map((d) => [d.lat, d.lng] as [number, number])]
        map.fitBounds(L.latLngBounds(points).pad(0.18))
      } else {
        map.setView(target, 14)
      }
    }
  }, [cityCenter, depotLocation, deliveries])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const timer = window.setTimeout(() => {
      map.invalidateSize()
    }, 80)

    return () => window.clearTimeout(timer)
  }, [routeMode])

  useEffect(() => {
    const map = mapRef.current as RotatableMap | null
    if (!map || !routeMode) return

    const disableAutoFollow = () => {
      if (!autoFollowEnabled) return
      if (Date.now() < suppressAutoFollowDisableUntilRef.current) return
      onAutoFollowChange(false)
    }

    map.on('dragstart', disableAutoFollow)
    map.on('zoomstart', disableAutoFollow)
    map.on('rotate', disableAutoFollow)

    return () => {
      map.off('dragstart', disableAutoFollow)
      map.off('zoomstart', disableAutoFollow)
      map.off('rotate', disableAutoFollow)
    }
  }, [autoFollowEnabled, onAutoFollowChange, routeMode])

  // ── Update driver marker ───────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (driverLat != null && driverLng != null) {
      const icon = driverIcon(routeMode)
      const markerRotation = driverHeading == null ? 0 : routeMode ? 0 : (((driverHeading + 180) % 360) * Math.PI) / 180

      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng([driverLat, driverLng])
        driverMarkerRef.current.setIcon(icon)
        driverMarkerRef.current.setRotation?.(markerRotation)
      } else {
        driverMarkerRef.current = L.marker([driverLat, driverLng], {
          icon,
          rotateWithView: false,
          rotation: markerRotation,
          zIndexOffset: 1000,
        } as RotatingMarkerOptions)
          .addTo(map)
          .bindTooltip('Você está aqui', { direction: 'top', offset: [0, -20] })
      }
    }
  }, [driverHeading, driverLat, driverLng, routeMode])

  // ── Follow driver in navigation mode ──────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !routeMode || !autoFollowEnabled || driverLat == null || driverLng == null) return

    suppressAutoFollowDisable(800)
    map.setView([driverLat, driverLng], Math.max(map.getZoom(), 17), {
      animate: true,
      duration: 0.6,
    })
  }, [autoFollowEnabled, driverLat, driverLng, routeMode, suppressAutoFollowDisable])

  useEffect(() => {
    if (!routeMode || !autoFollowEnabled || driverHeading == null) return
    setMapBearing(driverHeading, true)
  }, [autoFollowEnabled, driverHeading, routeMode, setMapBearing])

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

    if (routeMode && driverLat != null && driverLng != null) {
      suppressAutoFollowDisable(800)
      map.setView([driverLat, driverLng], Math.max(map.getZoom(), 17), { animate: true, duration: 0.5 })
      handledCenterRequestRef.current = centerRequestKey
      return
    }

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
    } else if (cityCenter) {
      points.push(cityCenter)
    }

    if (points.length === 0) {
      const fallback = depotLocation || cityCenter || [-8.485794, -36.236579]
      suppressAutoFollowDisable(500)
      map.setView(fallback, 14)
      handledCenterRequestRef.current = centerRequestKey
      return
    }

    if (points.length === 1) {
      suppressAutoFollowDisable(500)
      map.setView(points[0], Math.max(map.getZoom(), 16))
      handledCenterRequestRef.current = centerRequestKey
      return
    }

    if (points.length > 1) {
      suppressAutoFollowDisable(800)
      map.fitBounds(L.latLngBounds(points).pad(0.15))
      handledCenterRequestRef.current = centerRequestKey
    }
  }, [centerRequestKey, cityCenter, deliveries, depotLocation, driverLat, driverLng, routeGeometry, routeMode, routeSteps, suppressAutoFollowDisable])

  // ── Draw actual road route ────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    routeLineRefs.current.forEach((line) => line.remove())
    routeLineRefs.current = []

    const driverLocation = driverLat != null && driverLng != null
      ? [driverLat, driverLng] as [number, number]
      : null

    const addRouteLine = (points: [number, number][], options: L.PolylineOptions) => {
      if (points.length < 2) return
      routeLineRefs.current.push(
        L.polyline(points as L.LatLngExpression[], options).addTo(map)
      )
    }

    // If we have pre-fetched geometry from the server, use it directly
    if (routeGeometry && routeGeometry.length >= 2) {
      if (routeMode && activeStopLocation) {
        const { active, remaining } = segmentGeometry(routeGeometry, driverLocation, activeStopLocation)

        if (remaining) {
          addRouteLine(remaining, {
            color: '#3b82f6',
            weight: 6,
            opacity: 0.55,
            lineCap: 'round',
            lineJoin: 'round',
          })
        }

        if (active) {
          addRouteLine(active, {
            color: '#f97316',
            weight: 8,
            opacity: 0.96,
            lineCap: 'round',
            lineJoin: 'round',
          })
        }
      } else {
        addRouteLine(routeGeometry, {
          color: '#3b82f6',
          weight: routeMode ? 7 : 5,
          opacity: routeMode ? 0.95 : 0.85,
          lineCap: 'round',
          lineJoin: 'round',
        })
      }
      return
    }

    // Fallback: straight dashed lines between known waypoints
    if (routeMode && activeStepOrderId) {
      const activeStepIndex = routeSteps.findIndex((step) => step.orderId === activeStepOrderId)

      if (activeStepIndex >= 0 && driverLocation) {
        const activeWaypoints: [number, number][] = [driverLocation, routeSteps[activeStepIndex].location]
        const remainingWaypoints: [number, number][] = [
          routeSteps[activeStepIndex].location,
          ...routeSteps.slice(activeStepIndex + 1).map((step) => step.location),
          ...(depotLocation ? [depotLocation] : []),
        ]

        addDashedLine(map, remainingWaypoints, routeMode, '#3b82f6', 0.38, routeLineRefs.current)
        addDashedLine(map, activeWaypoints, routeMode, '#f97316', 0.8, routeLineRefs.current)
        return
      }
    }

    const waypoints: [number, number][] = []
    if (driverLocation) {
      waypoints.push(driverLocation)
    }
    routeSteps.forEach((step) => {
      waypoints.push(step.location)
    })
    if (depotLocation) {
      waypoints.push(depotLocation)
    }
    if (waypoints.length >= 2) {
      addDashedLine(map, waypoints, routeMode, '#3b82f6', routeMode ? 0.7 : 0.5, routeLineRefs.current)
    }
  }, [activeStepOrderId, activeStopLocation, routeGeometry, routeSteps, depotLocation, driverLat, driverLng, routeMode])

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {!routeMode && (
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
      )}
    </div>
  )
}

/** Fallback: dashed straight line — waypoints are [lat, lng] */
function addDashedLine(
  map: L.Map,
  waypoints: [number, number][],
  routeMode: boolean,
  color: string,
  opacity: number,
  lines: L.Polyline[]
) {
  if (waypoints.length < 2) return

  lines.push(L.polyline(waypoints as L.LatLngExpression[], {
    color,
    weight: routeMode ? 6 : 4,
    opacity,
    dashArray: '12, 8',
    lineCap: 'round',
  }).addTo(map))
}
