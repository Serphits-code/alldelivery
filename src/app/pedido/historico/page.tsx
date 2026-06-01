'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { PublicLayout } from '@/components/public/public-layout'
import { useOrderHistoryStore } from '@/store/order-history'
import { getOrderStatusLabel, getOrderStatusColor, formatCurrency, formatDate, formatDateShort } from '@/lib/utils'
import { CalendarDays, Clock, Package, PackageCheck } from 'lucide-react'

type HistoryFilter = 'todos' | 'andamento' | 'prontos' | 'cancelados'

interface HistoryOrder {
  orderId: string
  orderNumber: number
  status: string
  type?: string
  total: number
  createdAt: string
}

const filters: { key: HistoryFilter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'andamento', label: 'Em andamento' },
  { key: 'prontos', label: 'Finalizados' },
  { key: 'cancelados', label: 'Cancelados' },
]

function isInProgress(status: string) {
  return ['novo', 'em_preparo', 'em_rota'].includes(status)
}

function isFinished(status: string) {
  return ['entregue', 'pronto_retirada'].includes(status)
}

function getDateGroupLabel(date: string) {
  const value = new Date(date)
  const today = new Date()
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const startValue = new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diffDays = Math.round((startToday - startValue) / 86400000)

  if (diffDays === 0) return 'Hoje'
  if (diffDays === 1) return 'Ontem'
  return formatDateShort(value)
}

function getOrderTypeLabel(type?: string) {
  if (type === 'retirada') return 'Retirada'
  if (type === 'local') return 'Local'
  return 'Delivery'
}

function matchesFilter(order: HistoryOrder, filter: HistoryFilter) {
  if (filter === 'todos') return true
  if (filter === 'andamento') return isInProgress(order.status)
  if (filter === 'prontos') return isFinished(order.status)
  return order.status === 'cancelado'
}

function OrderHistoryCard({ order, featured = false }: { order: HistoryOrder; featured?: boolean }) {
  return (
    <Link href={`/pedido/${order.orderId}`} className="block">
      <div className={`rounded-lg border transition-shadow hover:shadow-md ${
        featured
          ? 'border-primary-300 bg-primary-50/60 p-4 dark:border-primary-800 dark:bg-primary-900/20'
          : 'border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900'
      }`}>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            {featured && (
              <p className="text-xs text-primary-600 dark:text-primary-400 font-medium mb-1">
                Pedido mais recente
              </p>
            )}
            <p className="font-bold text-gray-900 dark:text-gray-100 truncate">
              Pedido #{order.orderNumber}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {formatDate(order.createdAt)}
              </span>
              <span>{getOrderTypeLabel(order.type)}</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className={`badge ${getOrderStatusColor(order.status)}`}>
              {getOrderStatusLabel(order.status)}
            </span>
            <p className="font-bold text-gray-900 dark:text-gray-100 mt-2">
              {formatCurrency(order.total)}
            </p>
          </div>
        </div>
      </div>
    </Link>
  )
}

export default function OrderHistoryPage() {
  const { orders, updateStatus, getLatestOrder } = useOrderHistoryStore()
  const latest = getLatestOrder()
  const [filter, setFilter] = useState<HistoryFilter>('todos')

  // Poll for status updates
  useEffect(() => {
    if (orders.length === 0) return

    const fetchStatuses = async () => {
      try {
        const ids = orders.map((o) => o.orderId).join(',')
        const res = await fetch(`/api/public/orders/statuses?ids=${ids}`)
        if (res.ok) {
          const data = await res.json()
          Object.entries(data).forEach(([id, info]) => {
            const statusInfo = info as { status: string; type?: string; pixConfirmed?: boolean }
            updateStatus(id, statusInfo.status, statusInfo.type)
          })
        }
      } catch {
        // silently fail
      }
    }

    fetchStatuses()
    const interval = setInterval(fetchStatuses, 30000)
    return () => clearInterval(interval)
  }, [orders.length, updateStatus])

  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders]
  )

  const filteredOrders = useMemo(
    () => sortedOrders.filter((order) => matchesFilter(order, filter)),
    [sortedOrders, filter]
  )

  const featuredOrder = filteredOrders[0] || null
  const groupedOrders = useMemo(() => {
    return filteredOrders.slice(featuredOrder ? 1 : 0).reduce<Record<string, HistoryOrder[]>>((acc, order) => {
      const key = getDateGroupLabel(order.createdAt)
      acc[key] = acc[key] || []
      acc[key].push(order)
      return acc
    }, {})
  }, [filteredOrders, featuredOrder])

  const stats = useMemo(() => ({
    all: sortedOrders.length,
    active: sortedOrders.filter((order) => isInProgress(order.status)).length,
    finished: sortedOrders.filter((order) => isFinished(order.status)).length,
    canceled: sortedOrders.filter((order) => order.status === 'cancelado').length,
  }), [sortedOrders])

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Meus Pedidos</h1>
            {latest && (
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Último pedido #{latest.orderNumber} em {formatDateShort(latest.createdAt)}
              </p>
            )}
          </div>
          <div className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">
            <PackageCheck className="h-5 w-5" />
          </div>
        </div>

        {orders.length === 0 ? (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
            <p>Você ainda não tem pedidos</p>
            <Link href="/" className="btn-primary mt-4 inline-flex">
              Ver Cardápio
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
                <p className="text-xs text-gray-500 dark:text-gray-400">Total</p>
                <p className="text-lg font-bold text-gray-900 dark:text-gray-100">{stats.all}</p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-900 dark:bg-blue-900/20">
                <p className="text-xs text-blue-700 dark:text-blue-300">Em andamento</p>
                <p className="text-lg font-bold text-blue-900 dark:text-blue-100">{stats.active}</p>
              </div>
              <div className="rounded-lg border border-green-200 bg-green-50 p-3 dark:border-green-900 dark:bg-green-900/20">
                <p className="text-xs text-green-700 dark:text-green-300">Finalizados</p>
                <p className="text-lg font-bold text-green-900 dark:text-green-100">{stats.finished}</p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-900/20">
                <p className="text-xs text-red-700 dark:text-red-300">Cancelados</p>
                <p className="text-lg font-bold text-red-900 dark:text-red-100">{stats.canceled}</p>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {filters.map((item) => (
                <button
                  key={item.key}
                  onClick={() => setFilter(item.key)}
                  className={`whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    filter === item.key
                      ? 'border-primary-500 bg-primary-600 text-white'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {featuredOrder && <OrderHistoryCard order={featuredOrder} featured />}

            {filteredOrders.length === 0 && (
              <div className="rounded-lg border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                Nenhum pedido neste filtro
              </div>
            )}

            {Object.entries(groupedOrders).map(([group, groupOrders]) => (
              <section key={group} className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
                  <CalendarDays className="h-4 w-4 text-gray-400" />
                  {group}
                  <span className="text-xs font-normal text-gray-400">{groupOrders.length}</span>
                </div>
                <div className="space-y-2">
                  {groupOrders.map((order) => (
                    <OrderHistoryCard key={order.orderId} order={order} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
