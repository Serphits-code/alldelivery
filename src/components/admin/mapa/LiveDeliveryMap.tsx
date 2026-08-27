'use client'

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addSatelliteTiles } from '@/lib/map-tiles'
import { formatOrderAddress } from '@/lib/order-address'

export interface AdminMapDriver {
  id: string
  name: string
  driverLat: number | null
  driverLng: number | null
  driverUpdatedAt: string | null
}

export interface AdminMapOrder {
  id: string
  orderNumber: number
  status: string
  type: string
  customerName: string
  customerPhone: string
  customerAddress: string | null
  addressNumber: string | null
  reference: string | null
  customerLat: number | null
  customerLng: number | null
  createdAt: string
  preparedAt: string | null
  sentAt: string | null
  driverId: string | null
  driver: AdminMapDriver | null
  deliveryZone: { id: string; name: string; color: string; fee: number } | null
}

export interface AdminMapRoute {
  id: string
  driverId: string
  driver: AdminMapDriver
  orderedIds: string[]
  steps: unknown
  routeGeometry: unknown
  depotLocation: unknown
  summary: unknown
  updatedAt: string
}

export interface AdminMapZone {
  id: string
  name: string
  color: string
  geometry: string
}

interface LiveDeliveryMapProps {
  orders: AdminMapOrder[]
  activeRoutes: AdminMapRoute[]
  zones: AdminMapZone[]
  mapCenter: [number, number]
  selectedOrderId: string | null
  selectedDriverId: string | null
  showZones: boolean
  onSelectOrder: (orderId: string) => void
  onSelectDriver: (driverId: string) => void
}

const STATUS_STYLES: Record<string, { color: string; label: string }> = {
  novo: { color: '#3b82f6', label: 'Novo' },
  em_preparo: { color: '#eab308', label: 'Em preparo' },
  em_rota: { color: '#8b5cf6', label: 'Em rota' },
}

const ROUTE_COLORS = ['#8b5cf6', '#3b82f6', '#eab308']

function escapeHtml(value: string | null | undefined) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'E'
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
}

function minutesSince(value: string | null | undefined) {
  if (!value) return null
  const diffMs = Date.now() - new Date(value).getTime()
  if (!Number.isFinite(diffMs) || diffMs < 0) return null
  return Math.floor(diffMs / 60000)
}

export function getDriverLocationLabel(updatedAt: string | null | undefined) {
  const minutes = minutesSince(updatedAt)
  if (minutes == null) return { live: false, label: 'Sem localizacao' }
  if (minutes < 2) return { live: true, label: 'Tempo real' }
  if (minutes < 60) return { live: false, label: `Ultima localizacao ha ${minutes}min` }

  const hours = Math.floor(minutes / 60)
  return { live: false, label: `Ultima localizacao ha ${hours}h` }
}

function parseLatLngArray(value: unknown): [number, number][] {
  if (!Array.isArray(value)) return []

  return value
    .map((item) => {
      if (!Array.isArray(item) || item.length < 2) return null
      const lat = Number(item[0])
      const lng = Number(item[1])
      return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] as [number, number] : null
    })
    .filter((item): item is [number, number] => Boolean(item))
}

function parseZoneGeometry(value: string): [number, number][] {
  try {
    return parseLatLngArray(JSON.parse(value))
  } catch {
    return []
  }
}

function orderIcon(order: AdminMapOrder, selected: boolean) {
  const style = STATUS_STYLES[order.status] || STATUS_STYLES.novo
  const borderColor = selected ? '#111827' : '#ffffff'

  return L.divIcon({
    className: '',
    iconSize: [46, 50],
    iconAnchor: [23, 45],
    html: `
      <div style="position:relative;width:46px;height:50px;display:flex;justify-content:center;align-items:flex-start;">
        <div style="min-width:34px;height:34px;border-radius:999px;background:${style.color};border:3px solid ${borderColor};box-shadow:0 8px 18px rgba(15,23,42,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800;line-height:1;">
          #${order.orderNumber}
        </div>
        <div style="position:absolute;top:29px;width:14px;height:14px;background:${style.color};transform:rotate(45deg);border-right:3px solid ${borderColor};border-bottom:3px solid ${borderColor};box-shadow:4px 5px 10px rgba(15,23,42,.18);"></div>
      </div>
    `,
  })
}

function driverIcon(driver: AdminMapDriver, orderCount: number, selected: boolean) {
  const location = getDriverLocationLabel(driver.driverUpdatedAt)
  const accent = location.live ? '#16a34a' : '#f59e0b'
  const borderColor = selected ? '#111827' : '#ffffff'
  const safeName = escapeHtml(driver.name)

  return L.divIcon({
    className: '',
    iconSize: [154, 50],
    iconAnchor: [18, 44],
    html: `
      <div style="display:flex;align-items:center;gap:7px;filter:drop-shadow(0 8px 18px rgba(15,23,42,.32));">
        <div style="width:36px;height:36px;border-radius:999px;background:${accent};border:3px solid ${borderColor};display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800;">
          ${escapeHtml(initials(driver.name))}
        </div>
        <div style="max-width:110px;border:1px solid rgba(255,255,255,.78);border-radius:8px;background:rgba(17,24,39,.92);color:#fff;padding:5px 7px;line-height:1.05;">
          <div style="font-size:11px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${safeName}</div>
          <div style="margin-top:2px;font-size:10px;color:${location.live ? '#bbf7d0' : '#fde68a'};white-space:nowrap;">${escapeHtml(location.label)} · ${orderCount}</div>
        </div>
      </div>
    `,
  })
}

function orderPopup(order: AdminMapOrder) {
  const address = formatOrderAddress(order.customerAddress, order.addressNumber)
  const status = STATUS_STYLES[order.status]?.label || order.status
  const driverName = order.driver?.name ? `<div><b>Entregador:</b> ${escapeHtml(order.driver.name)}</div>` : ''
  const zoneName = order.deliveryZone?.name ? `<div><b>Zona:</b> ${escapeHtml(order.deliveryZone.name)}</div>` : ''
  const reference = order.reference ? `<div style="margin-top:4px;color:#6b7280;"><b>Ref:</b> ${escapeHtml(order.reference)}</div>` : ''

  return `
    <div style="min-width:210px;">
      <div style="font-weight:800;color:#111827;">Pedido #${order.orderNumber}</div>
      <div style="margin-top:2px;color:#374151;">${escapeHtml(order.customerName)}</div>
      <div style="margin-top:6px;font-size:12px;color:#4b5563;"><b>Status:</b> ${escapeHtml(status)}</div>
      ${address ? `<div style="margin-top:4px;font-size:12px;color:#4b5563;"><b>Endereco:</b> ${escapeHtml(address)}</div>` : ''}
      ${reference}
      ${driverName ? `<div style="margin-top:6px;font-size:12px;color:#4b5563;">${driverName}</div>` : ''}
      ${zoneName ? `<div style="font-size:12px;color:#4b5563;">${zoneName}</div>` : ''}
    </div>
  `
}

function routeWaypoints(route: AdminMapRoute) {
  const geometry = parseLatLngArray(route.routeGeometry)
  if (geometry.length >= 2) return geometry

  if (!Array.isArray(route.steps)) return []
  return route.steps
    .map((step) => {
      if (typeof step !== 'object' || !step || !('location' in step)) return null
      return parseLatLngArray([(step as { location?: unknown }).location])[0] || null
    })
    .filter((point): point is [number, number] => Boolean(point))
}

export default function LiveDeliveryMap({
  orders,
  activeRoutes,
  zones,
  mapCenter,
  selectedOrderId,
  selectedDriverId,
  showZones,
  onSelectOrder,
  onSelectDriver,
}: LiveDeliveryMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const zoneLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const markerLayerRef = useRef<L.LayerGroup | null>(null)
  const hasAutoFitRef = useRef(false)
  const [mapReady, setMapReady] = useState(false)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: mapCenter,
      zoom: 13,
      zoomControl: true,
      attributionControl: false,
    })

    addSatelliteTiles(map, L)
    zoneLayerRef.current = L.layerGroup().addTo(map)
    routeLayerRef.current = L.layerGroup().addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    setMapReady(true)

    return () => {
      map.remove()
      mapRef.current = null
      zoneLayerRef.current = null
      routeLayerRef.current = null
      markerLayerRef.current = null
      hasAutoFitRef.current = false
      setMapReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const timer = window.setTimeout(() => map.invalidateSize(), 80)
    return () => window.clearTimeout(timer)
  }, [orders.length, activeRoutes.length])

  useEffect(() => {
    const map = mapRef.current
    const zoneLayer = zoneLayerRef.current
    const routeLayer = routeLayerRef.current
    const markerLayer = markerLayerRef.current
    if (!mapReady || !map || !zoneLayer || !routeLayer || !markerLayer) return

    zoneLayer.clearLayers()
    routeLayer.clearLayers()
    markerLayer.clearLayers()

    const boundsPoints: [number, number][] = []

    if (showZones) {
      zones.forEach((zone) => {
        const points = parseZoneGeometry(zone.geometry)
        if (points.length < 3) return
        L.polygon(points, {
          color: zone.color,
          fillColor: zone.color,
          fillOpacity: 0.12,
          weight: 2,
        })
          .addTo(zoneLayer)
          .bindTooltip(zone.name, { sticky: true })
      })
    }

    const orderIds = new Set(orders.map((order) => order.id))
    activeRoutes.forEach((route, index) => {
      const points = routeWaypoints(route)
      if (points.length < 2) return
      const activeOrderCount = route.orderedIds.filter((orderId) => orderIds.has(orderId)).length
      if (activeOrderCount === 0) return

      const color = ROUTE_COLORS[index % ROUTE_COLORS.length]
      L.polyline(points as L.LatLngExpression[], {
        color,
        weight: selectedDriverId === route.driverId ? 7 : 5,
        opacity: selectedDriverId === route.driverId ? 0.92 : 0.65,
        dashArray: points.length >= 2 && !Array.isArray(route.routeGeometry) ? '10 8' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      })
        .addTo(routeLayer)
        .bindTooltip(`${route.driver.name} · ${activeOrderCount} pedido${activeOrderCount === 1 ? '' : 's'}`, { sticky: true })

      boundsPoints.push(...points)
    })

    orders.forEach((order) => {
      if (order.customerLat == null || order.customerLng == null) return
      const position: [number, number] = [order.customerLat, order.customerLng]
      boundsPoints.push(position)

      L.marker(position, { icon: orderIcon(order, order.id === selectedOrderId), zIndexOffset: order.id === selectedOrderId ? 700 : 300 })
        .addTo(markerLayer)
        .bindPopup(orderPopup(order))
        .bindTooltip(`#${order.orderNumber} · ${STATUS_STYLES[order.status]?.label || order.status}`, { direction: 'top', offset: [0, -35] })
        .on('click', () => onSelectOrder(order.id))
    })

    const drivers = new Map<string, { driver: AdminMapDriver; orderCount: number }>()

    activeRoutes.forEach((route) => {
      if (!route.driver) return
      const orderCount = route.orderedIds.filter((orderId) => orderIds.has(orderId)).length
      if (orderCount === 0) return
      drivers.set(route.driverId, { driver: route.driver, orderCount })
    })

    orders.forEach((order) => {
      if (!order.driver) return
      const current = drivers.get(order.driver.id)
      drivers.set(order.driver.id, {
        driver: order.driver,
        orderCount: current ? Math.max(current.orderCount, 1) : 1,
      })
    })

    drivers.forEach(({ driver, orderCount }) => {
      if (driver.driverLat == null || driver.driverLng == null) return
      const position: [number, number] = [driver.driverLat, driver.driverLng]
      boundsPoints.push(position)

      const location = getDriverLocationLabel(driver.driverUpdatedAt)
      L.marker(position, {
        icon: driverIcon(driver, orderCount, driver.id === selectedDriverId),
        zIndexOffset: driver.id === selectedDriverId ? 900 : 600,
      })
        .addTo(markerLayer)
        .bindTooltip(`${driver.name} · ${location.label}`, { direction: 'top', offset: [0, -38] })
        .on('click', () => onSelectDriver(driver.id))
    })

    if (boundsPoints.length === 0) {
      return
    }

    if (!hasAutoFitRef.current) {
      map.fitBounds(L.latLngBounds(boundsPoints).pad(0.18), { animate: true })
      hasAutoFitRef.current = true
    }
  }, [activeRoutes, mapCenter, mapReady, onSelectDriver, onSelectOrder, orders, selectedDriverId, selectedOrderId, showZones, zones])

  return <div ref={containerRef} className="h-full w-full" />
}
