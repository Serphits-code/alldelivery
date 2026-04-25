'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import { RefreshCw, Navigation, Check, Phone, MapPin, Package, ChevronDown, PlusCircle, MinusCircle, ShoppingBag } from 'lucide-react'
import { formatCurrency, formatPhone, generateWhatsAppLink } from '@/lib/utils'

const DeliveryMap = dynamic(() => import('@/components/entregador/DeliveryMap'), { ssr: false }) as React.ComponentType<{
  driverLat: number | null
  driverLng: number | null
  depotLocation: [number, number] | null
  deliveries: { id: string; lat: number; lng: number; label: string; name: string; orderNumber: number; selected: boolean }[]
  routeSteps: RouteStep[]
  routeGeometry: [number, number][] | null
  centerRequestKey: number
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

export default function EntregadorPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [optimizedIds, setOptimizedIds] = useState<string[]>([])
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>([])
  const [routeGeometry, setRouteGeometry] = useState<[number, number][] | null>(null)
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null)
  const [depotLocation, setDepotLocation] = useState<[number, number] | null>(null)
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null)
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null)
  const [centerMapRequest, setCenterMapRequest] = useState(0)
  const [loading, setLoading] = useState(true)
  const [optimizing, setOptimizing] = useState(false)
  const watchIdRef = useRef<number | null>(null)
  const prevOrderIdsRef = useRef('')
  const lastPosSentRef = useRef<string>('')
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)

  // ── Wake Lock: keep screen on for delivery drivers ─────────────────────
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLockRef.current = await navigator.wakeLock.request('screen')
        }
      } catch {
        // Wake Lock not supported or permission denied — ignore
      }
    }
    requestWakeLock()

    // Re-acquire wake lock when page becomes visible
    const onVisChange = () => {
      if (document.visibilityState === 'visible') requestWakeLock()
    }
    document.addEventListener('visibilitychange', onVisChange)

    return () => {
      wakeLockRef.current?.release().catch(() => {})
      document.removeEventListener('visibilitychange', onVisChange)
    }
  }, [])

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

  // ── GPS tracking + broadcast position ───────────────────────────────────
  useEffect(() => {
    if (!navigator.geolocation) {
      toast.error('GPS não disponível neste dispositivo')
      return
    }

    let lastSentTime = 0

    const sendPosition = (lat: number, lng: number, force = false) => {
      setDriverPos({ lat, lng })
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
      (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        console.warn('GPS error:', err.message)
        navigator.geolocation.getCurrentPosition(
          (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude),
          () => toast.error('Ative o GPS para usar o mapa')
        )
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    )

    // Fallback: poll getCurrentPosition every 10s to combat background tab throttling
    const fallbackIv = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, true),
        () => {},
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
      )
    }, 10000)

    // Re-acquire position immediately when page becomes visible again
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendPosition(pos.coords.latitude, pos.coords.longitude, true),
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

  // ── Optimize route via VROOM ─────────────────────────────────────────────
  const optimizeRoute = useCallback(async () => {
    if (!driverPos) {
      toast.error('Aguardando sua localização GPS...')
      return
    }

    const bagOrdersForRoute = orders.filter((o) => o.driverId)
    if (bagOrdersForRoute.length === 0) {
      toast('Coloque pedidos na sua bag para criar a rota', { icon: 'ℹ️' })
      return
    }

    const deliveriesWithCoords = bagOrdersForRoute.filter((o) => o.customerLat && o.customerLng)
    if (deliveriesWithCoords.length === 0) {
      toast('Nenhum pedido da sua bag tem coordenadas para otimizar', { icon: 'ℹ️' })
      return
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
        return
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
      }
    } catch {
      toast.error('Erro ao otimizar rota')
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
      }
    } catch {
      toast.error('Erro ao marcar como entregue')
    }
  }

  // ── Open Google Maps navigation ──────────────────────────────────────────
  const navigateTo = (lat: number, lng: number) => {
    window.open(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
      '_blank'
    )
  }

  // ── Sort orders by optimization ──────────────────────────────────────────
  const bagOrders = orders.filter((o) => o.driverId)
  const availableOrders = orders.filter((o) => !o.driverId)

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
        <div className="flex gap-2">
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
      <div className="card p-0 overflow-hidden relative" style={{ height: '45vh', minHeight: 300 }}>
        <button
          type="button"
          onClick={() => setCenterMapRequest((current) => current + 1)}
          disabled={!canCenterMap}
          className="absolute right-3 top-3 z-[1000] inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/95 px-3 py-2 text-sm font-semibold text-gray-700 shadow-lg backdrop-blur disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700/80 dark:bg-gray-900/95 dark:text-gray-100"
        >
          <Navigation className="h-4 w-4" />
          Centralizar rota
        </button>
        <DeliveryMap
          driverLat={driverPos?.lat ?? null}
          driverLng={driverPos?.lng ?? null}
          depotLocation={depotLocation}
          deliveries={mapDeliveries}
          routeSteps={routeSteps}
          routeGeometry={routeGeometry}
          centerRequestKey={centerMapRequest}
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
