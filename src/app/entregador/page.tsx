'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import { RefreshCw, Navigation, Check, Phone, MapPin, Package, ChevronDown, PlusCircle, MinusCircle, ShoppingBag, X, Compass, Route } from 'lucide-react'
import { formatCurrency, formatPhone, generateWhatsAppLink } from '@/lib/utils'

const DeliveryMap = dynamic(() => import('@/components/entregador/DeliveryMap'), { ssr: false }) as React.ComponentType<{
  driverLat: number | null
  driverLng: number | null
  depotLocation: [number, number] | null
  cityCenter?: [number, number] | null
  deliveries: { id: string; lat: number; lng: number; label: string; name: string; orderNumber: number; selected: boolean }[]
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
}>

interface OrderItem {
  id: string
  quantity: number
  product: { name: string }
  extras: { quantity: number; extra: { name: string } }[]
  observations: string | null
}

interface Order {
  id: string
  orderNumber: number
  status: string
  driverId: string | null
  driver: { id: string; name: string } | null
  customerName: string
  customerPhone: string
  customerAddress: string | null
  addressNumber: string | null
  reference: string | null
  observations: string | null
  customerLat: number | null
  customerLng: number | null
  paymentMethod: string
  changeFor: number | null
  subtotal: number
  deliveryFee: number
  total: number
  createdAt: string
  items: OrderItem[]
  deliveryZone: { name: string; fee: number } | null
}

interface RouteStep {
  orderId: string
  location: [number, number]
  distance: number
}

interface RouteSummary {
  totalDistance: number
  totalDuration: number
  service: string
  returnToBase?: {
    configured: boolean
    location?: [number, number]
    arrival?: number
    distance?: number
    duration?: number
  }
}

interface DeviceOrientationEventWithCompass extends DeviceOrientationEvent {
  webkitCompassAccuracy?: number
  webkitCompassHeading?: number
}

type DeviceOrientationEventConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

function toRad(value: number) {
  return (value * Math.PI) / 180
}

function toDeg(value: number) {
  return (value * 180) / Math.PI
}

function distanceMeters(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const radius = 6371e3
  const deltaLat = toRad(to.lat - from.lat)
  const deltaLng = toRad(to.lng - from.lng)
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(deltaLng / 2) ** 2
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function bearingBetween(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const startLat = toRad(from.lat)
  const endLat = toRad(to.lat)
  const deltaLng = toRad(to.lng - from.lng)
  const y = Math.sin(deltaLng) * Math.cos(endLat)
  const x = Math.cos(startLat) * Math.sin(endLat) - Math.sin(startLat) * Math.cos(endLat) * Math.cos(deltaLng)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

function smoothBearing(previous: number | null, next: number, factor = 0.22) {
  if (previous == null) return next
  const delta = ((next - previous + 540) % 360) - 180
  return (previous + delta * factor + 360) % 360
}

export default function EntregadorPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [optimizedIds, setOptimizedIds] = useState<string[]>([])
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>([])
  const [routeGeometry, setRouteGeometry] = useState<[number, number][] | null>(null)
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null)
  const [depotLocation, setDepotLocation] = useState<[number, number] | null>(null)
  const [cityCenter, setCityCenter] = useState<[number, number] | null>(null)
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null)
  const [driverHeading, setDriverHeading] = useState<number | null>(null)
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null)
  const [centerMapRequest, setCenterMapRequest] = useState(0)
  const [routeMode, setRouteMode] = useState(false)
  const [routeAutoFollowEnabled, setRouteAutoFollowEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [optimizing, setOptimizing] = useState(false)

  // ── Carrega a cidade configurada e a base do estabelecimento ──────────────
  useEffect(() => {
    let isMounted = true
    const loadCityLocation = async () => {
      try {
        const res = await fetch('/api/public/city')
        if (res.ok) {
          const data = await res.json()
          if (!isMounted) return
          if (data.lat && data.lng) {
            setCityCenter([data.lat, data.lng])
          }
          if (data.depotLocation) {
            setDepotLocation((prev) => prev || data.depotLocation)
          }
        }
      } catch {
        // ignore
      }
    }
    loadCityLocation()
    return () => {
      isMounted = false
    }
  }, [])
  const watchIdRef = useRef<number | null>(null)
  const prevOrderIdsRef = useRef('')
  const lastPosSentRef = useRef<string>('')
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)
  const lastDriverPosRef = useRef<{ lat: number; lng: number } | null>(null)
  const driverHeadingRef = useRef<number | null>(null)
  const deviceHeadingRef = useRef<number | null>(null)
  const movingByGpsRef = useRef(false)

  // ── Wake Lock: keep screen on in route mode ────────────────────────────
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        if (routeMode && 'wakeLock' in navigator) {
          wakeLockRef.current = await navigator.wakeLock.request('screen')
        }
      } catch {
        // Wake Lock not supported or permission denied — ignore
      }
    }

    if (!routeMode) {
      wakeLockRef.current?.release().catch(() => {})
      wakeLockRef.current = null
      return
    }

    requestWakeLock()

    // Re-acquire wake lock when page becomes visible
    const onVisChange = () => {
      if (document.visibilityState === 'visible' && routeMode) requestWakeLock()
    }
    document.addEventListener('visibilitychange', onVisChange)

    return () => {
      wakeLockRef.current?.release().catch(() => {})
      document.removeEventListener('visibilitychange', onVisChange)
    }
  }, [routeMode])

  // ── Fetch orders ─────────────────────────────────────────────────────────
  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/entregador/orders')
      if (res.ok) {
        const data = await res.json()
        setOrders(data)
      }
    } catch {
      console.error('Erro ao buscar pedidos')
    } finally {
      setLoading(false)
    }
  }, [])

  const requestOrientationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return

    const orientationEvent = window.DeviceOrientationEvent as DeviceOrientationEventConstructor
    if (typeof orientationEvent.requestPermission !== 'function') return

    try {
      const permission = await orientationEvent.requestPermission()
      if (permission !== 'granted') {
        toast('Permita a bússola do aparelho para a seta seguir a direção do celular', { icon: 'ℹ️' })
      }
    } catch {
      // Some browsers reject when not triggered by a direct user gesture.
    }
  }, [])

  // ── Device orientation: compass/gyro fallback when not moving ──────────
  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return

    const applyDeviceHeading = (nextHeading: number | null) => {
      if (nextHeading == null || !Number.isFinite(nextHeading)) return

      const normalizedHeading = (nextHeading + 360) % 360
      deviceHeadingRef.current = normalizedHeading

      if (movingByGpsRef.current) return

      const currentHeading = driverHeadingRef.current
      const headingChange = currentHeading == null ? Infinity : Math.abs(((normalizedHeading - currentHeading + 540) % 360) - 180)
      if (headingChange < 2) return

      const smoothed = smoothBearing(currentHeading, normalizedHeading, 0.14)
      driverHeadingRef.current = smoothed
      setDriverHeading(smoothed)
    }

    const handleOrientation = (event: Event) => {
      const orientationEvent = event as DeviceOrientationEventWithCompass

      if (
        typeof orientationEvent.webkitCompassHeading === 'number' &&
        Number.isFinite(orientationEvent.webkitCompassHeading)
      ) {
        if (
          typeof orientationEvent.webkitCompassAccuracy === 'number' &&
          orientationEvent.webkitCompassAccuracy > 45
        ) {
          return
        }

        applyDeviceHeading(orientationEvent.webkitCompassHeading)
        return
      }

      if (orientationEvent.absolute && typeof orientationEvent.alpha === 'number' && Number.isFinite(orientationEvent.alpha)) {
        applyDeviceHeading(360 - orientationEvent.alpha)
      }
    }

    window.addEventListener('deviceorientationabsolute', handleOrientation as EventListener, true)
    window.addEventListener('deviceorientation', handleOrientation as EventListener, true)

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation as EventListener, true)
      window.removeEventListener('deviceorientation', handleOrientation as EventListener, true)
    }
  }, [])

  // ── GPS tracking + broadcast position ───────────────────────────────────
  useEffect(() => {
    if (!navigator.geolocation) {
      toast.error('GPS não disponível neste dispositivo')
      return
    }

    let lastSentTime = 0

    const sendPosition = (lat: number, lng: number, force = false, rawHeading?: number | null, rawSpeed?: number | null) => {
      const nextPos = { lat, lng }
      const previousPos = lastDriverPosRef.current
      const movedEnough = previousPos ? distanceMeters(previousPos, nextPos) >= 4 : false
      const movingBySpeed = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed > 0.8
      const movingByGps = movingBySpeed || movedEnough
      const calculatedHeading = previousPos && movedEnough
        ? bearingBetween(previousPos, nextPos)
        : null
      const gpsHeading = movingByGps && typeof rawHeading === 'number' && Number.isFinite(rawHeading) && rawHeading >= 0
        ? rawHeading
        : null
      const nextHeading = gpsHeading ?? (movingByGps ? calculatedHeading : deviceHeadingRef.current ?? calculatedHeading)

      setDriverPos(nextPos)
      lastDriverPosRef.current = nextPos
      movingByGpsRef.current = movingByGps

      if (nextHeading != null) {
        const currentHeading = driverHeadingRef.current
        const headingChange = currentHeading == null ? Infinity : Math.abs(((nextHeading - currentHeading + 540) % 360) - 180)
        if (headingChange >= 2) {
          const smoothed = smoothBearing(currentHeading, nextHeading)
          driverHeadingRef.current = smoothed
          setDriverHeading(smoothed)
        }
      }

      // Only send if position changed meaningfully (5th decimal = ~1m) OR every 30s to keep alive
      const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
      const now = Date.now()
      const elapsed = now - lastSentTime
      if (!force && key === lastPosSentRef.current && elapsed < 30000) return
      lastPosSentRef.current = key
      lastSentTime = now
      fetch('/api/entregador/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      }).catch(() => {})
    }

    // Primary: watchPosition for real-time updates
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, false, pos.coords.heading, pos.coords.speed),
      (err) => {
        console.warn('GPS error:', err.message)
        navigator.geolocation.getCurrentPosition(
          (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, false, pos.coords.heading, pos.coords.speed),
          () => toast.error('Ative o GPS para usar o mapa')
        )
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    )

    // Fallback: poll getCurrentPosition every 10s to combat background tab throttling
    const fallbackIv = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, true, pos.coords.heading, pos.coords.speed),
        () => {},
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
      )
    }, 10000)

    // Re-acquire position immediately when page becomes visible again
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, true, pos.coords.heading, pos.coords.speed),
          () => {},
          { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
        )
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
      }
      clearInterval(fallbackIv)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // ── Poll orders every 5s ────────────────────────────────────────────────
  useEffect(() => {
    fetchOrders()
    const iv = setInterval(fetchOrders, 5000)
    return () => clearInterval(iv)
  }, [fetchOrders])

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setRouteMode(false)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  // ── Optimize route via VROOM ─────────────────────────────────────────────
  const optimizeRoute = useCallback(async () => {
    if (!driverPos) {
      toast.error('Aguardando sua localização GPS...')
      return false
    }

    const bagOrdersForRoute = orders.filter((o) => o.driverId)
    if (bagOrdersForRoute.length === 0) {
      toast('Coloque pedidos na sua bag para criar a rota', { icon: 'ℹ️' })
      return false
    }

    const deliveriesWithCoords = bagOrdersForRoute.filter((o) => o.customerLat && o.customerLng)
    if (deliveriesWithCoords.length === 0) {
      toast('Nenhum pedido da sua bag tem coordenadas para otimizar', { icon: 'ℹ️' })
      return false
    }

    setOptimizing(true)
    try {
      const res = await fetch('/api/entregador/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverLat: driverPos.lat,
          driverLng: driverPos.lng,
          deliveries: deliveriesWithCoords.map((o) => ({
            id: o.id,
            lat: o.customerLat,
            lng: o.customerLng,
          })),
        }),
      })

      const data = await res.json()
      if (!res.ok || data.error) {
        toast.error(data.error || 'Erro ao calcular rota')
        return false
      }
      if (data.orderedIds) {
        setOptimizedIds(data.orderedIds)
        setRouteSteps(data.steps || [])
        setRouteGeometry(data.routeGeometry || null)
        setRouteSummary(data.summary || null)
        setDepotLocation(data.depotLocation || null)

        if (data.routeGeometry) {
          toast.success(
            data.summary?.service === 'fallback'
              ? 'Rota calculada • traçado real nas ruas'
              : 'Rota otimizada • traçado real nas ruas'
          )
        } else {
          toast(
            data.summary?.service === 'fallback'
              ? 'Rota calculada (linha reta — OSRM indisponível)'
              : 'Rota otimizada (linha reta — OSRM indisponível)',
            { icon: 'ℹ️' }
          )
        }
        return true
      }
      return false
    } catch {
      toast.error('Erro ao otimizar rota')
      return false
    } finally {
      setOptimizing(false)
    }
  }, [orders, driverPos])

  // ── Auto-optimize when order IDs change ──────────────────────────────────
  useEffect(() => {
    const currentIds = orders.filter((o) => o.driverId).map((o) => o.id).sort().join(',')
    if (!currentIds) {
      prevOrderIdsRef.current = ''
      setOptimizedIds([])
      setRouteSteps([])
      setRouteGeometry(null)
      setRouteSummary(null)
      setDepotLocation(null)
      return
    }

    if (driverPos && currentIds !== prevOrderIdsRef.current) {
      prevOrderIdsRef.current = currentIds
      optimizeRoute()
    }
  }, [orders, driverPos, optimizeRoute])

  const updateBag = async (orderId: string, action: 'claim' | 'release') => {
    try {
      const res = await fetch(`/api/entregador/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(data?.error || 'Erro ao atualizar bag')
        fetchOrders()
        return
      }

      toast.success(action === 'claim' ? 'Pedido colocado na bag' : 'Pedido removido da bag')
      fetchOrders()
    } catch {
      toast.error('Erro ao atualizar bag')
    }
  }

  // ── Mark as delivered ────────────────────────────────────────────────────
  const markDelivered = async (orderId: string) => {
    try {
      const res = await fetch(`/api/entregador/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'entregue' }),
      })
      if (res.ok) {
        toast.success('Pedido entregue!')
        setOrders((prev) => prev.filter((o) => o.id !== orderId))
        setOptimizedIds((prev) => prev.filter((id) => id !== orderId))
        setSelectedOrder(null)
        const remainingBagCount = bagOrders.filter((order) => order.id !== orderId).length
        if (remainingBagCount === 0) {
          exitRouteMode()
        }
      }
    } catch {
      toast.error('Erro ao marcar como entregue')
    }
  }

  const exitRouteMode = useCallback(() => {
    setRouteMode(false)
    setRouteAutoFollowEnabled(true)
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    }
  }, [])

  const enterRouteMode = async () => {
    await requestOrientationPermission()

    if (!driverPos) {
      toast.error('Aguardando sua localização GPS...')
      return
    }

    if (bagOrders.length === 0) {
      toast('Coloque pedidos na sua bag para iniciar o modo rota', { icon: 'ℹ️' })
      return
    }

    if (mapDeliveries.length === 0) {
      toast('A bag precisa de pelo menos um pedido com coordenadas', { icon: 'ℹ️' })
      return
    }

    const hasRoute = routeGeometry?.length || routeSteps.length
    if (!hasRoute) {
      const optimized = await optimizeRoute()
      if (!optimized) return
    }

    setRouteAutoFollowEnabled(true)
    setRouteMode(true)
    document.documentElement.requestFullscreen?.().catch(() => {})
    setCenterMapRequest((current) => current + 1)
  }

  const toggleRouteAutoFollow = () => {
    const next = !routeAutoFollowEnabled
    setRouteAutoFollowEnabled(next)
    if (next) {
      setCenterMapRequest((request) => request + 1)
    }
  }

  // ── Open Google Maps navigation ──────────────────────────────────────────
  const navigateTo = (lat: number, lng: number) => {
    window.open(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
      '_blank'
    )
  }

  // ── Sort orders by optimization (FIFO - pedidos feitos há mais tempo primeiro) ──
  const bagOrders = orders
    .filter((o) => o.driverId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  const availableOrders = orders
    .filter((o) => !o.driverId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  const sortedBagOrders = optimizedIds.length > 0
    ? optimizedIds
        .map((id) => bagOrders.find((o) => o.id === id))
        .filter(Boolean) as Order[]
    : bagOrders

  const remainingBagOrders = bagOrders.filter((o) => !optimizedIds.includes(o.id))
  const finalBagOrders = [...sortedBagOrders, ...remainingBagOrders.filter((o) => !sortedBagOrders.includes(o))]
  const finalOrders = [...finalBagOrders, ...availableOrders]
  const returnToBaseSummary = routeSummary?.returnToBase?.configured ? routeSummary.returnToBase : null

  const formatDistance = (meters: number) => {
    if (meters < 1000) return `${Math.round(meters)} m`
    return `${(meters / 1000).toFixed(1)} km`
  }

  const formatDuration = (seconds: number) => {
    const totalMinutes = Math.round(seconds / 60)
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    if (hours > 0) return `${hours}h ${minutes.toString().padStart(2, '0')}min`
    return `${totalMinutes} min`
  }

  const returnAvailableAt =
    returnToBaseSummary?.arrival && returnToBaseSummary.arrival > 0
      ? new Date(Date.now() + returnToBaseSummary.arrival * 1000)
      : null

  // ── Map data ─────────────────────────────────────────────────────────────
  const mapDeliveries = finalBagOrders
    .filter((o) => o.customerLat && o.customerLng)
    .map((o, idx) => ({
      id: o.id,
      lat: o.customerLat!,
      lng: o.customerLng!,
      label: `${idx + 1}`,
      name: o.customerName,
      orderNumber: o.orderNumber,
      selected: o.id === selectedOrder,
    }))

  const routableBagOrders = finalBagOrders.filter((order) => order.customerLat != null && order.customerLng != null)
  const nextRouteOrder = routableBagOrders[0] || finalBagOrders[0] || null
  const nextRouteOrderIndex = nextRouteOrder
    ? routableBagOrders.findIndex((order) => order.id === nextRouteOrder.id)
    : -1
  const nextRouteStep = nextRouteOrder
    ? routeSteps.find((step) => step.orderId === nextRouteOrder.id) || routeSteps[0]
    : routeSteps[0]
  const routeModeDistance = routeSummary?.totalDistance || nextRouteStep?.distance || 0
  const routeModeDuration = routeSummary?.totalDuration || 0
  const distanceToNextDelivery = driverPos && nextRouteOrder?.customerLat != null && nextRouteOrder.customerLng != null
    ? distanceMeters(driverPos, { lat: nextRouteOrder.customerLat, lng: nextRouteOrder.customerLng })
    : null
  const isNearNextDelivery = distanceToNextDelivery != null && distanceToNextDelivery <= 80
  const routeProgressLabel = nextRouteOrderIndex >= 0
    ? `${nextRouteOrderIndex + 1}/${routableBagOrders.length}`
    : routableBagOrders.length > 0
      ? `1/${routableBagOrders.length}`
      : '0/0'
  const nextRouteTitle = nextRouteOrder
    ? `${nextRouteOrder.customerAddress || nextRouteOrder.customerName}${nextRouteOrder.addressNumber ? `, ${nextRouteOrder.addressNumber}` : ''}`
    : 'Aguardando rota'
  const activeStopLocation = nextRouteStep?.location
    || (nextRouteOrder?.customerLat != null && nextRouteOrder.customerLng != null
      ? [nextRouteOrder.customerLat, nextRouteOrder.customerLng] as [number, number]
      : null)

  const canCenterMap =
    mapDeliveries.length > 0 ||
    routeSteps.length > 0 ||
    Boolean(routeGeometry?.length) ||
    Boolean(driverPos) ||
    Boolean(depotLocation)

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Package className="w-6 h-6 text-primary-600" />
            Bag do Entregador
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {bagOrders.length} na bag · {availableOrders.length} disponíve{availableOrders.length === 1 ? 'l' : 'is'} em rota
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            onClick={enterRouteMode}
            disabled={optimizing || bagOrders.length === 0 || !driverPos}
            className="btn-secondary text-sm flex items-center gap-2 disabled:opacity-50"
          >
            <Route className="w-4 h-4" />
            Modo rota
          </button>
          <button
            onClick={optimizeRoute}
            disabled={optimizing || bagOrders.length === 0}
            className="btn-primary text-sm flex items-center gap-2 disabled:opacity-50"
          >
            <Navigation className={`w-4 h-4 ${optimizing ? 'animate-spin' : ''}`} />
            {optimizing ? 'Otimizando...' : 'Otimizar Rota'}
          </button>
          <button
            onClick={fetchOrders}
            className="p-2 border dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300"
            title="Atualizar"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Map */}
      <div
        className={routeMode
          ? 'fixed inset-0 z-[2000] h-[100dvh] w-screen overflow-hidden bg-gray-950'
          : 'card p-0 overflow-hidden relative'}
        style={routeMode ? undefined : { height: '45vh', minHeight: 300 }}
      >
        {!routeMode && (
          <button
            type="button"
            onClick={() => setCenterMapRequest((current) => current + 1)}
            disabled={!canCenterMap}
            className="absolute right-3 top-3 z-[1000] inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/95 px-3 py-2 text-sm font-semibold text-gray-700 shadow-lg backdrop-blur disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700/80 dark:bg-gray-900/95 dark:text-gray-100"
          >
            <Navigation className="h-4 w-4" />
            Centralizar rota
          </button>
        )}
        {routeMode && (
          <>
            <div className="absolute left-3 right-3 top-3 z-[1000] rounded-2xl bg-emerald-700 px-4 py-4 text-white shadow-2xl" style={{ marginTop: 'env(safe-area-inset-top)' }}>
              <div className="flex items-center gap-3">
                <Navigation className="h-9 w-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-100">Próxima entrega</p>
                  <p className="truncate text-xl font-bold">
                    {nextRouteTitle}
                  </p>
                  {nextRouteOrder && (
                    <p className="mt-0.5 truncate text-xs font-medium text-emerald-100/90">
                      Entrega {routeProgressLabel} · {nextRouteOrder.customerName}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={exitRouteMode}
                  className="rounded-full bg-white/15 p-2 transition-colors hover:bg-white/25"
                  title="Sair do modo rota"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="absolute bottom-0 left-0 right-0 z-[1000] rounded-t-3xl bg-white px-5 pb-5 pt-3 shadow-2xl dark:bg-gray-950" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
              <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-gray-300 dark:bg-gray-700" />
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={exitRouteMode}
                  className="flex h-14 w-14 items-center justify-center rounded-full border border-gray-200 text-gray-700 shadow-sm dark:border-gray-700 dark:text-gray-200"
                  title="Sair"
                >
                  <X className="h-6 w-6" />
                </button>
                <div className="min-w-0 flex-1 text-center">
                  <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                    {routeModeDuration > 0 ? formatDuration(routeModeDuration) : 'Em rota'}
                  </p>
                  <p className="truncate text-sm text-gray-500 dark:text-gray-400">
                    {routeModeDistance > 0 ? formatDistance(routeModeDistance) : 'Acompanhando por GPS'}
                    {nextRouteOrder ? ` · Pedido #${nextRouteOrder.orderNumber}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleRouteAutoFollow}
                  className={`flex h-14 w-14 items-center justify-center rounded-full border shadow-sm transition-colors ${routeAutoFollowEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400'}`}
                  title={routeAutoFollowEnabled ? 'Desativar centralização automática' : 'Ativar centralização automática'}
                >
                  <Compass className="h-6 w-6" />
                </button>
              </div>
              {nextRouteOrder?.customerLat != null && nextRouteOrder.customerLng != null && (
                <div className="mt-4 space-y-2">
                  {isNearNextDelivery && (
                    <button
                      type="button"
                      onClick={() => markDelivered(nextRouteOrder.id)}
                      className="w-full rounded-2xl bg-green-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-green-700"
                    >
                      Concluir e ir para próxima entrega
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigateTo(nextRouteOrder.customerLat!, nextRouteOrder.customerLng!)}
                    className="w-full rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
                  >
                    Abrir navegação externa
                  </button>
                </div>
              )}
            </div>
          </>
        )}
        <DeliveryMap
          driverLat={driverPos?.lat ?? null}
          driverLng={driverPos?.lng ?? null}
          depotLocation={depotLocation}
          cityCenter={cityCenter}
          deliveries={mapDeliveries}
          routeSteps={routeSteps}
          routeGeometry={routeGeometry}
          activeStepOrderId={nextRouteStep?.orderId ?? nextRouteOrder?.id ?? null}
          activeStopLocation={activeStopLocation}
          centerRequestKey={centerMapRequest}
          driverHeading={driverHeading}
          routeMode={routeMode}
          autoFollowEnabled={routeAutoFollowEnabled}
          onAutoFollowChange={setRouteAutoFollowEnabled}
          onMarkerClick={(id: string) => setSelectedOrder(id === selectedOrder ? null : id)}
        />
      </div>

      {returnToBaseSummary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="card">
            <p className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">Ciclo total</p>
            <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">
              {routeSummary ? formatDistance(routeSummary.totalDistance) : '—'}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {routeSummary && routeSummary.totalDuration > 0 ? formatDuration(routeSummary.totalDuration) : 'Estimativa simplificada'}
            </p>
          </div>
          <div className="card">
            <p className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">Volta para a base</p>
            <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">
              {typeof returnToBaseSummary.distance === 'number' ? formatDistance(returnToBaseSummary.distance) : '—'}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {returnToBaseSummary.duration && returnToBaseSummary.duration > 0
                ? formatDuration(returnToBaseSummary.duration)
                : 'Retorno incluído na rota'}
            </p>
          </div>
          <div className="card">
            <p className="text-xs uppercase tracking-wide text-gray-400 dark:text-gray-500">Disponível novamente</p>
            <p className="mt-1 text-lg font-bold text-gray-900 dark:text-white">
              {returnAvailableAt
                ? returnAvailableAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                : 'Ao concluir a rota'}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">Retorno ao estabelecimento</p>
          </div>
        </div>
      )}

      {/* GPS status */}
      {!driverPos && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 text-amber-800 dark:text-amber-300 text-sm rounded-lg p-3 flex items-center gap-2">
          <Navigation className="w-4 h-4 animate-pulse" />
          Aguardando sinal GPS... Ative a localização no seu dispositivo.
        </div>
      )}

      {/* Orders list */}
      {loading ? (
        <div className="text-center py-12 text-gray-400">Carregando entregas...</div>
      ) : finalOrders.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <Package className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>Nenhuma entrega em rota no momento</p>
        </div>
      ) : (
        <div className="space-y-3">
          {finalOrders.map((order, idx) => {
            const isOpen = order.id === selectedOrder
            const isInBag = Boolean(order.driverId)
            const routeIndex = finalBagOrders.findIndex((bagOrder) => bagOrder.id === order.id)
            const paymentLabel =
              order.paymentMethod === 'pix' ? 'PIX' :
              order.paymentMethod === 'dinheiro' ? 'Dinheiro' :
              order.paymentMethod === 'cartao_credito' ? 'Cartão de Crédito' : 'Cartão de Débito'

            return (
              <div
                key={order.id}
                className={`card transition-all border-2 ${
                  isOpen ? 'border-primary-500 ring-2 ring-primary-100 dark:ring-primary-900/30' : 'border-transparent'
                }`}
              >
                {/* ── Header clicável ── */}
                <button
                  type="button"
                  onClick={() => setSelectedOrder(isOpen ? null : order.id)}
                  className="w-full text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow">
                      {isInBag && routeIndex >= 0 ? routeIndex + 1 : '+'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
                        <span className="text-xs bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-semibold rounded px-1.5 py-0.5">
                          ⏱️ Há {Math.max(0, Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 60000))} min
                        </span>
                        <span className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded px-1.5 py-0.5">{paymentLabel}</span>
                        <span className={`text-xs rounded px-1.5 py-0.5 ${isInBag ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}`}>
                          {isInBag ? 'Minha bag' : 'Disponível'}
                        </span>
                        {order.deliveryZone && (
                          <span className="text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded px-1.5 py-0.5">{order.deliveryZone.name}</span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{order.customerName}</p>
                      {order.customerAddress && (
                        <p className="text-xs text-gray-400 truncate">
                          <MapPin className="inline w-3 h-3 mr-0.5" />
                          {order.customerAddress}{order.addressNumber ? `, ${order.addressNumber}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-base font-bold text-primary-600">{formatCurrency(order.total)}</span>
                      <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                    </div>
                  </div>
                </button>

                <div className="mt-3 flex flex-wrap gap-2">
                  {isInBag ? (
                    <button
                      type="button"
                      onClick={() => updateBag(order.id, 'release')}
                      className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      <MinusCircle className="h-4 w-4" />
                      Remover da bag
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateBag(order.id, 'claim')}
                      className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-green-700"
                    >
                      <PlusCircle className="h-4 w-4" />
                      Colocar na bag
                    </button>
                  )}
                  {isInBag && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 dark:bg-primary-900/20 dark:text-primary-300">
                      <ShoppingBag className="h-4 w-4" />
                      Rota será calculada por esta bag
                    </span>
                  )}
                </div>

                {/* ── Corpo expansível ── */}
                {isOpen && (
                  <div className="mt-4 space-y-3">

                    {/* Contacto */}
                    {order.customerPhone && (
                      <a
                        href={generateWhatsAppLink(order.customerPhone, `Olá ${order.customerName}! Estou a caminho com seu pedido #${order.orderNumber} 🛵`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 rounded-lg px-3 py-2 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors w-fit"
                      >
                        <Phone className="w-4 h-4" />
                        {formatPhone(order.customerPhone)}
                      </a>
                    )}

                    {/* Endereço completo */}
                    {(order.customerAddress || order.reference) && (
                      <div className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
                        <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" />
                        <span>
                          {order.customerAddress}{order.addressNumber ? `, ${order.addressNumber}` : ''}
                          {order.reference && <span className="block text-xs text-gray-400 mt-0.5">Ref: {order.reference}</span>}
                        </span>
                      </div>
                    )}

                    {/* Observações */}
                    {order.observations && (
                      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                        <span className="font-semibold">Obs: </span>{order.observations}
                      </div>
                    )}

                    {/* Itens */}
                    <div className="border border-gray-100 dark:border-gray-700 rounded-xl overflow-hidden">
                      <div className="bg-gray-50 dark:bg-gray-800 px-3 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                        Itens do pedido
                      </div>
                      <div className="divide-y divide-gray-100 dark:divide-gray-700">
                        {order.items.map((item) => (
                          <div key={item.id} className="px-3 py-2.5">
                            <div className="flex items-start gap-2">
                              <span className="text-xs font-bold text-primary-600 shrink-0 mt-0.5">{item.quantity}×</span>
                              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{item.product.name}</span>
                            </div>
                            {item.extras.length > 0 && (
                              <div className="mt-1 ml-5 space-y-0.5">
                                {item.extras.map((e, i) => (
                                  <p key={i} className="text-xs text-gray-500 dark:text-gray-400">+ {e.quantity}× {e.extra.name}</p>
                                ))}
                              </div>
                            )}
                            {item.observations && (
                              <p className="mt-1 ml-5 text-xs text-amber-600 italic">"{item.observations}"</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Resumo financeiro */}
                    <div className="bg-gray-50 dark:bg-gray-800 rounded-xl px-3 py-2.5 space-y-1.5 text-sm">
                      <div className="flex justify-between text-gray-500 dark:text-gray-400">
                        <span>Subtotal</span>
                        <span>{formatCurrency(order.subtotal)}</span>
                      </div>
                      {order.deliveryFee > 0 && (
                        <div className="flex justify-between text-gray-500 dark:text-gray-400">
                          <span>Taxa de entrega</span>
                          <span>{formatCurrency(order.deliveryFee)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-gray-900 dark:text-white border-t border-gray-200 dark:border-gray-700 pt-1.5">
                        <span>Total</span>
                        <span className="text-primary-600">{formatCurrency(order.total)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-gray-400 dark:text-gray-500">
                        <span>Forma de pagamento</span>
                        <span>{paymentLabel}</span>
                      </div>
                      {order.paymentMethod === 'dinheiro' && order.changeFor && order.changeFor > order.total && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                          <div>Troco para {formatCurrency(order.changeFor)}</div>
                          <div className="font-bold">Dar {formatCurrency(order.changeFor - order.total)} de troco</div>
                        </div>
                      )}
                    </div>

                    {isInBag && (
                      <button
                        onClick={() => markDelivered(order.id)}
                        className="w-full py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Check className="w-5 h-5" />
                        Marcar como Entregue
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
