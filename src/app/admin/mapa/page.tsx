'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { Clock, Layers, MapPinned, Navigation, RefreshCw, Route, Truck } from 'lucide-react'
import { formatOrderAddress } from '@/lib/order-address'
import type { AdminMapOrder, AdminMapRoute, AdminMapZone } from '@/components/admin/mapa/LiveDeliveryMap'

const LiveDeliveryMap = dynamic(() => import('@/components/admin/mapa/LiveDeliveryMap'), { ssr: false })

type StatusFilter = 'todos' | 'novo' | 'em_preparo' | 'em_rota'
type DriverFilter = 'todos' | 'sem' | string

interface AdminMapData {
  orders: AdminMapOrder[]
  activeRoutes: AdminMapRoute[]
  zones: AdminMapZone[]
  mapCenter: [number, number]
  generatedAt: string
}

const EMPTY_DATA: AdminMapData = {
  orders: [],
  activeRoutes: [],
  zones: [],
  mapCenter: [-8.485794, -36.236579],
  generatedAt: '',
}

const statusOptions: { key: StatusFilter; label: string; className: string }[] = [
  { key: 'todos', label: 'Todos', className: 'border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300' },
  { key: 'novo', label: 'Novos', className: 'border-blue-200 text-blue-700 dark:border-blue-900 dark:text-blue-300' },
  { key: 'em_preparo', label: 'Preparo', className: 'border-yellow-200 text-yellow-700 dark:border-yellow-900 dark:text-yellow-300' },
  { key: 'em_rota', label: 'Em rota', className: 'border-purple-200 text-purple-700 dark:border-purple-900 dark:text-purple-300' },
]

function getStatusLabel(status: string) {
  if (status === 'novo') return 'Novo'
  if (status === 'em_preparo') return 'Em preparo'
  if (status === 'em_rota') return 'Em rota'
  return status
}

function getStatusClass(status: string) {
  if (status === 'novo') return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
  if (status === 'em_preparo') return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300'
  if (status === 'em_rota') return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'
  return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
}

function minutesSince(value: string | null | undefined) {
  if (!value) return null
  const diffMs = Date.now() - new Date(value).getTime()
  if (!Number.isFinite(diffMs) || diffMs < 0) return null
  return Math.floor(diffMs / 60000)
}

function getLocationLabel(updatedAt: string | null | undefined) {
  const minutes = minutesSince(updatedAt)
  if (minutes == null) return { live: false, label: 'Sem localizacao' }
  if (minutes < 2) return { live: true, label: 'Tempo real' }
  if (minutes < 60) return { live: false, label: `Ultima localizacao ha ${minutes}min` }
  return { live: false, label: `Ultima localizacao ha ${Math.floor(minutes / 60)}h` }
}

function formatUpdatedAt(value: string) {
  if (!value) return 'Aguardando dados'
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(value))
}

export default function AdminMapPage() {
  const [data, setData] = useState<AdminMapData>(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos')
  const [driverFilter, setDriverFilter] = useState<DriverFilter>('todos')
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null)
  const [showZones, setShowZones] = useState(true)

  const fetchMap = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true)
    try {
      const res = await fetch(`/api/admin/mapa?t=${Date.now()}`, { cache: 'no-store' })
      if (res.ok) {
        setData(await res.json())
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchMap(true)
    const interval = setInterval(() => fetchMap(true), 5000)
    return () => clearInterval(interval)
  }, [fetchMap])

  const drivers = useMemo(() => {
    const map = new Map<string, { driver: AdminMapOrder['driver']; orderCount: number; route: AdminMapRoute | null }>()

    data.activeRoutes.forEach((route) => {
      map.set(route.driverId, {
        driver: route.driver,
        orderCount: route.orderedIds.filter((orderId) => data.orders.some((order) => order.id === orderId)).length,
        route,
      })
    })

    data.orders.forEach((order) => {
      if (!order.driver) return
      const current = map.get(order.driver.id)
      map.set(order.driver.id, {
        driver: order.driver,
        orderCount: current ? Math.max(current.orderCount, 1) : 1,
        route: current?.route || null,
      })
    })

    return Array.from(map.values()).filter((entry): entry is { driver: NonNullable<AdminMapOrder['driver']>; orderCount: number; route: AdminMapRoute | null } => Boolean(entry.driver))
  }, [data.activeRoutes, data.orders])

  const filteredOrders = useMemo(() => {
    return data.orders.filter((order) => {
      if (statusFilter !== 'todos' && order.status !== statusFilter) return false
      if (driverFilter === 'sem' && order.driverId) return false
      if (driverFilter !== 'todos' && driverFilter !== 'sem' && order.driverId !== driverFilter) return false
      return true
    })
  }, [data.orders, driverFilter, statusFilter])

  const visibleOrderIds = useMemo(() => new Set(filteredOrders.map((order) => order.id)), [filteredOrders])
  const visibleRoutes = useMemo(
    () => data.activeRoutes.filter((route) => route.orderedIds.some((orderId) => visibleOrderIds.has(orderId))),
    [data.activeRoutes, visibleOrderIds]
  )

  const stats = useMemo(() => ({
    total: data.orders.length,
    novo: data.orders.filter((order) => order.status === 'novo').length,
    preparo: data.orders.filter((order) => order.status === 'em_preparo').length,
    rota: data.orders.filter((order) => order.status === 'em_rota').length,
  }), [data.orders])

  const selectedOrder = selectedOrderId ? data.orders.find((order) => order.id === selectedOrderId) : null

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white">
            <MapPinned className="h-6 w-6 text-primary-600" />
            Mapa de Entregas
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Pedidos abertos com coordenadas, rotas ativas e localizacao dos entregadores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
            <Clock className="h-3.5 w-3.5" />
            Atualizado {formatUpdatedAt(data.generatedAt)}
          </span>
          <button
            type="button"
            onClick={() => setShowZones((current) => !current)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${showZones
              ? 'border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-800 dark:bg-primary-900/20 dark:text-primary-300'
              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'}`}
          >
            <Layers className="h-4 w-4" />
            Zonas
          </button>
          <button
            type="button"
            onClick={() => fetchMap(false)}
            disabled={refreshing}
            className="btn-primary inline-flex items-center gap-2 text-sm disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-100 shadow-sm dark:border-gray-700 dark:bg-gray-900" style={{ height: 'min(72vh, 720px)', minHeight: 520 }}>
          {loading ? (
            <div className="flex h-full items-center justify-center text-sm text-gray-400">
              Carregando mapa...
            </div>
          ) : (
            <LiveDeliveryMap
              orders={filteredOrders}
              activeRoutes={visibleRoutes}
              zones={data.zones}
              mapCenter={data.mapCenter}
              selectedOrderId={selectedOrderId}
              selectedDriverId={selectedDriverId}
              showZones={showZones}
              onSelectOrder={(orderId) => {
                setSelectedOrderId(orderId)
                const order = data.orders.find((item) => item.id === orderId)
                setSelectedDriverId(order?.driverId || null)
              }}
              onSelectDriver={(driverId) => {
                setSelectedDriverId(driverId)
                setDriverFilter(driverId)
              }}
            />
          )}
        </div>

        <aside className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
              <p className="text-xs text-gray-500 dark:text-gray-400">Abertos</p>
              <p className="mt-1 text-xl font-bold text-gray-900 dark:text-white">{stats.total}</p>
            </div>
            <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 dark:border-purple-900 dark:bg-purple-900/20">
              <p className="text-xs text-purple-700 dark:text-purple-300">Em rota</p>
              <p className="mt-1 text-xl font-bold text-purple-900 dark:text-purple-100">{stats.rota}</p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-900/20">
              <p className="text-xs text-blue-700 dark:text-blue-300">Novos</p>
              <p className="mt-1 text-xl font-bold text-blue-900 dark:text-blue-100">{stats.novo}</p>
            </div>
            <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 dark:border-yellow-900 dark:bg-yellow-900/20">
              <p className="text-xs text-yellow-700 dark:text-yellow-300">Preparo</p>
              <p className="mt-1 text-xl font-bold text-yellow-900 dark:text-yellow-100">{stats.preparo}</p>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">Filtros</p>
            <div className="flex flex-wrap gap-2">
              {statusOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setStatusFilter(option.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${statusFilter === option.key
                    ? 'border-primary-500 bg-primary-600 text-white'
                    : option.className + ' bg-white hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-gray-800'}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <select
              value={driverFilter}
              onChange={(event) => setDriverFilter(event.target.value)}
              className="input mt-3 text-sm"
            >
              <option value="todos">Todos os entregadores</option>
              <option value="sem">Sem entregador</option>
              {drivers.map(({ driver }) => (
                <option key={driver.id} value={driver.id}>{driver.name}</option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-gray-900 dark:text-white">Entregadores</p>
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">{drivers.length}</span>
            </div>
            <div className="space-y-2">
              {drivers.length === 0 && <p className="py-3 text-center text-sm text-gray-400">Nenhum entregador em rota</p>}
              {drivers.map(({ driver, orderCount, route }) => {
                const location = getLocationLabel(driver.driverUpdatedAt)
                return (
                  <button
                    key={driver.id}
                    type="button"
                    onClick={() => {
                      setSelectedDriverId(driver.id)
                      setDriverFilter(driver.id)
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedDriverId === driver.id
                      ? 'border-primary-400 bg-primary-50 dark:border-primary-800 dark:bg-primary-900/20'
                      : 'border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
                        <Truck className="h-4 w-4 text-gray-400" />
                        {driver.name}
                      </span>
                      <span className={`h-2.5 w-2.5 rounded-full ${location.live ? 'bg-green-500' : 'bg-amber-500'}`} />
                    </div>
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{location.label}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
                      <Route className="h-3.5 w-3.5" />
                      {route ? `${orderCount} pedido${orderCount === 1 ? '' : 's'} na rota salva` : `${orderCount} pedido${orderCount === 1 ? '' : 's'} sem rota salva`}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-bold text-gray-900 dark:text-white">Pedidos no mapa</p>
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">{filteredOrders.length}</span>
            </div>
            <div className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
              {filteredOrders.length === 0 && <p className="py-5 text-center text-sm text-gray-400">Nenhum pedido para os filtros atuais</p>}
              {filteredOrders.map((order) => {
                const address = formatOrderAddress(order.customerAddress, order.addressNumber)
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(order.id)
                      setSelectedDriverId(order.driverId || null)
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedOrderId === order.id
                      ? 'border-primary-400 bg-primary-50 dark:border-primary-800 dark:bg-primary-900/20'
                      : 'border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">#{order.orderNumber} · {order.customerName}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">{address || 'Endereco sem descricao'}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusClass(order.status)}`}>
                        {getStatusLabel(order.status)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
                      {order.driver ? (
                        <span className="inline-flex items-center gap-1"><Navigation className="h-3.5 w-3.5" />{order.driver.name}</span>
                      ) : (
                        <span>Sem entregador</span>
                      )}
                      {order.deliveryZone && <span>{order.deliveryZone.name}</span>}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {selectedOrder && (
            <div className="rounded-xl border border-primary-200 bg-primary-50 p-3 text-sm text-primary-900 dark:border-primary-800 dark:bg-primary-900/20 dark:text-primary-100">
              Pedido #{selectedOrder.orderNumber} selecionado no mapa.
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
