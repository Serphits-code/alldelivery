'use client'

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addSatelliteTiles } from '@/lib/map-tiles'

interface Props {
  lat: number
  lng: number
  onChange: (lat: number, lng: number) => void
}

const PIN_HTML = `<div style="width:32px;height:40px;display:flex;flex-direction:column;align-items:center;">
  <div style="width:32px;height:32px;background:#ef4444;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>
</div>`

export default function AdminMapPicker({ lat, lng, onChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const icon = L.divIcon({
      className: '',
      iconSize: [32, 40],
      iconAnchor: [16, 40],
      html: PIN_HTML,
    })

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: true,
      attributionControl: false,
    })

    // Satellite tiles: Google hybrid → Esri fallback
    addSatelliteTiles(map, L)

    const marker = L.marker([lat, lng], { icon, draggable: true }).addTo(map)

    marker.on('dragend', () => {
      const p = marker.getLatLng()
      onChange(p.lat, p.lng)
    })

    map.on('click', (e) => {
      marker.setLatLng(e.latlng)
      onChange(e.latlng.lat, e.latlng.lng)
    })

    markerRef.current = marker
    mapRef.current = map

    // Force layout recalculation after modal renders
    setTimeout(() => {
      map.invalidateSize()
      map.setView([lat, lng], 16)
    }, 100)

    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setLatLng([lat, lng])
      mapRef.current.setView([lat, lng], mapRef.current.getZoom())
    }
  }, [lat, lng])

  return <div ref={containerRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
}
