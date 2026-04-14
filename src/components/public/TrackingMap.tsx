'use client'

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addSatelliteTiles } from '@/lib/map-tiles'

interface Props {
  driverLat: number
  driverLng: number
  customerLat: number
  customerLng: number
}

function driverIcon() {
  return L.divIcon({
    className: '',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: `<div style="width:42px;height:42px;background:#16a34a;color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);">🛵</div>`,
  })
}

function customerIcon() {
  return L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    html: `<div style="
      width:40px;height:40px;
      display:flex;align-items:center;justify-content:center;
      font-size:28px;
      filter:drop-shadow(0 2px 4px rgba(0,0,0,.3));
    ">🏠</div>`,
  })
}

export default function TrackingMap({ driverLat, driverLng, customerLat, customerLng }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const driverMarkerRef = useRef<L.Marker | null>(null)
  const routeLineRef = useRef<L.Polyline | null>(null)
  const customerMarkerRef = useRef<L.Marker | null>(null)

  // Init map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [customerLat, customerLng],
      zoom: 14,
      zoomControl: true,
      attributionControl: false,
    })

    // Satellite tiles: Google hybrid → Esri fallback
    addSatelliteTiles(map, L)

    // Customer marker (static)
    customerMarkerRef.current = L.marker([customerLat, customerLng], { icon: customerIcon() })
      .addTo(map)

    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      driverMarkerRef.current = null
      customerMarkerRef.current = null
      routeLineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update driver marker + route whenever position changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    // Move or create driver marker
    if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng([driverLat, driverLng])
    } else {
      driverMarkerRef.current = L.marker([driverLat, driverLng], {
        icon: driverIcon(),
        zIndexOffset: 1000,
      }).addTo(map)
    }

    // Fit both markers in view
    map.fitBounds(
      L.latLngBounds([[driverLat, driverLng], [customerLat, customerLng]]).pad(0.25)
    )

    // Draw road route via OSRM
    const drawRoute = async () => {
      try {
        const coords = `${driverLng},${driverLat};${customerLng},${customerLat}`
        const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`
        const res = await fetch(url)
        const data = await res.json()
        const geometry = data?.routes?.[0]?.geometry?.coordinates

        if (!mapRef.current) return

        if (routeLineRef.current) {
          routeLineRef.current.remove()
          routeLineRef.current = null
        }

        if (Array.isArray(geometry) && geometry.length > 0) {
          const latLngs: L.LatLngExpression[] = geometry.map((c: [number, number]) => [c[1], c[0]])
          routeLineRef.current = L.polyline(latLngs, {
            color: '#3b82f6',
            weight: 5,
            opacity: 0.8,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(mapRef.current)
        } else {
          // Fallback straight line
          routeLineRef.current = L.polyline(
            [[driverLat, driverLng], [customerLat, customerLng]],
            { color: '#3b82f6', weight: 4, opacity: 0.5, dashArray: '10 6' }
          ).addTo(mapRef.current)
        }
      } catch {
        // Offline fallback
        if (!mapRef.current) return
        if (routeLineRef.current) { routeLineRef.current.remove(); routeLineRef.current = null }
        routeLineRef.current = L.polyline(
          [[driverLat, driverLng], [customerLat, customerLng]],
          { color: '#3b82f6', weight: 4, opacity: 0.5, dashArray: '10 6' }
        ).addTo(mapRef.current)
      }
    }

    drawRoute()
  }, [driverLat, driverLng, customerLat, customerLng])

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
}
