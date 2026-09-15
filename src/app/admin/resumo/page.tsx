'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Calendar, CheckCircle2, Phone, MapPin, Clock, ShoppingBag, CreditCard, ChefHat, XCircle } from 'lucide-react'
import { formatCurrency, formatDate, formatPhone, getPaymentMethodLabel, getOrderStatusLabel } from '@/lib/utils'
import { getLocalDateString } from '@/lib/date-utils'
import toast from 'react-hot-toast'

interface OrderItem {
  id: string
  quantity: number
  totalPrice: number
  observations: string | null
  product: { name: string }
  extras: { quantity: number; price: number; extra: { name: string } }[]
}

interface OrderSummary {
  id: string
  orderNumber: number
  status: string
  type: string
  customerName: string
  customerPhone: string
  customerAddress: string | null
  addressNumber: string | null
  reference: string | null
  observations: string | null
  paymentMethod: string
  pixConfirmed: boolean
  changeFor: number | null
  subtotal: number
  deliveryFee: number
  total: number
  driver: { id: string; name: string } | null
  preparedAt: string | null
  sentAt: string | null
  readyForPickupAt: string | null
  createdAt: string
  deliveredAt: string | null
  items: OrderItem[]
}

interface StalledDeliveryAlert {
  lastClosedAt: string | null
  orders: OrderSummary[]
}

export default function DailySummaryPage() {
  const [date, setDate] = useState(() => getLocalDateString())
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [totalDay, setTotalDay] = useState(0)
  const [stalledAlert, setStalledAlert] = useState<StalledDeliveryAlert | null>(null)
  const [loading, setLoading] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)

  const fetchSummary = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/summary?date=${date}`)
      if (res.ok) {
        const data = await res.json()
        setOrders(data.orders || [])
        setTotalDay(data.total || 0)
        setStalledAlert(data.stalledDeliveryAlert || null)
      }
    } catch {} finally { setLoading(false) }
  }, [date])

  useEffect(() => {
    fetchSummary()
  }, [fetchSummary])

  const updateStalledOrderStatus = async (orderId: string, status: 'entregue' | 'cancelado') => {
    setUpdatingOrderId(orderId)
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Erro ao atualizar pedido')
        return
      }

      toast.success(status === 'entregue' ? 'Entrega confirmada' : 'Pedido cancelado')
      await fetchSummary()
    } catch {
      toast.error('Erro ao atualizar pedido')
    } finally {
      setUpdatingOrderId(null)
    }
  }

  const cancelStalledOrder = (orderId: string) => {
    if (!confirm('Tem certeza que deseja cancelar este pedido?')) return
    updateStalledOrderStatus(orderId, 'cancelado')
  }

  const deliveryMinutes = (order: OrderSummary) => {
    if (!order.deliveredAt) return null
    return Math.round((new Date(order.deliveredAt).getTime() - new Date(order.createdAt).getTime()) / 60000)
  }

  const elapsedFrom = (dateValue: string | null | undefined) => {
    if (!dateValue) return null
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(dateValue).getTime()) / 60000))
    if (minutes < 1) return '<1min'
    if (minutes < 60) return `${minutes}min`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    if (hours < 24) return rest > 0 ? `${hours}h ${rest}min` : `${hours}h`
    const days = Math.floor(hours / 24)
    const dayHours = hours % 24
    return dayHours > 0 ? `${days}d ${dayHours}h` : `${days}d`
  }

  const statusColor = (s: string) => {
    const map: Record<string, string> = {
      novo: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
      em_preparo: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
      em_rota: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
      pronto_retirada: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
      entregue: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
      cancelado: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    }
    return map[s] || 'bg-gray-100 text-gray-600'
  }

  const stalledOrders = stalledAlert?.orders || []

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Resumo Diário</h1>

      {stalledOrders.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-5 shadow-sm dark:border-amber-800 dark:bg-amber-900/20">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-amber-100 p-2 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-amber-900 dark:text-amber-100">Entregas aguardando fechamento</h2>
                <p className="text-sm text-amber-800 dark:text-amber-200">
                  {stalledOrders.length} pedido{stalledOrders.length > 1 ? 's' : ''} de delivery ficou parado depois que o delivery fechou e virou o dia.
                </p>
                {stalledAlert?.lastClosedAt && (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                    Delivery fechado em {formatDate(stalledAlert.lastClosedAt)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {stalledOrders.map((order) => {
              const waitingSince = order.sentAt || order.preparedAt || order.createdAt
              const orderAddress = [order.customerAddress, order.addressNumber].filter(Boolean).join(', ')
              const isUpdating = updatingOrderId === order.id

              return (
                <div key={order.id} className="rounded-lg border border-amber-200 bg-white p-4 dark:border-amber-900/60 dark:bg-gray-950/60">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(order.status)}`}>
                          {getOrderStatusLabel(order.status)}
                        </span>
                        {order.driver && (
                          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                            Entregador: {order.driver.name}
                          </span>
                        )}
                      </div>

                      <p className="font-medium text-gray-900 dark:text-white">{order.customerName}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 dark:text-gray-400">
                        {order.customerPhone && (
                          <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{formatPhone(order.customerPhone)}</span>
                        )}
                        {orderAddress && (
                          <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{orderAddress}</span>
                        )}
                        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Parado há {elapsedFrom(waitingSince)}</span>
                      </div>
                      <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                        Pedido em {formatDate(order.createdAt)} • {order.items.length} item{order.items.length !== 1 ? 's' : ''} • {formatCurrency(order.total)}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row lg:flex-col xl:flex-row">
                      <button
                        type="button"
                        onClick={() => updateStalledOrderStatus(order.id, 'entregue')}
                        disabled={isUpdating}
                        className="inline-flex items-center justify-center rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="mr-2 h-4 w-4" /> Confirmar entrega
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelStalledOrder(order.id)}
                        disabled={isUpdating}
                        className="inline-flex items-center justify-center rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <XCircle className="mr-2 h-4 w-4" /> Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="card mb-6">
        <div className="flex gap-4 items-end">
          <div>
            <label className="label">Data</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input w-auto" />
          </div>
          <button onClick={fetchSummary} className="btn-primary" disabled={loading}>
            <Calendar className="w-4 h-4 mr-2" /> {loading ? 'Carregando...' : 'Consultar'}
          </button>
        </div>
      </div>

      {orders.length > 0 && (
        <>
          {/* Totals */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <div className="card text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Total</p>
              <p className="text-xl font-bold text-primary-600">{formatCurrency(totalDay)}</p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Pedidos</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{orders.length}</p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Finalizados</p>
              <p className="text-xl font-bold text-green-600">{orders.filter(o => ['entregue', 'pronto_retirada'].includes(o.status)).length}</p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Média/Pedido</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{formatCurrency(totalDay / orders.length)}</p>
            </div>
          </div>

          <div className="space-y-3">
            {orders.map((order) => {
              const expanded = expandedId === order.id
              const mins = deliveryMinutes(order)
              return (
                <div
                  key={order.id}
                  className="card cursor-pointer hover:border-primary-300 dark:hover:border-primary-700 transition-colors"
                  onClick={() => setExpandedId(expanded ? null : order.id)}
                >
                  {/* Header row */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(order.status)}`}>
                        {getOrderStatusLabel(order.status)}
                      </span>
                    </div>
                    <span className="font-bold text-primary-600 text-lg">{formatCurrency(order.total)}</span>
                  </div>

                  {/* Customer */}
                  <div className="mt-2 space-y-1">
                    <p className="font-medium text-gray-800 dark:text-gray-200">{order.customerName}</p>
                    {order.customerPhone && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />{formatPhone(order.customerPhone)}
                      </p>
                    )}
                    {order.customerAddress && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />{order.customerAddress}
                      </p>
                    )}
                  </div>

                  {/* Timing row */}
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-gray-400 dark:text-gray-500">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />Pedido: {formatDate(order.createdAt)}</span>
                    {order.deliveredAt && (
                      <span className="flex items-center gap-1 text-green-500"><Clock className="w-3 h-3" />Entregue: {formatDate(order.deliveredAt)}</span>
                    )}
                    {mins !== null && (
                      <span className="flex items-center gap-1 text-blue-500 font-medium">⏱ {mins} min</span>
                    )}
                  </div>

                  {/* Expanded details */}
                  {expanded && (
                    <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800 space-y-4">

                      {/* Items */}
                      <div>
                        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2 flex items-center gap-1">
                          <ShoppingBag className="w-3.5 h-3.5" /> Itens
                        </p>
                        <div className="space-y-2">
                          {order.items.map((item, i) => (
                            <div key={i} className="text-sm">
                              <div className="flex justify-between">
                                <span className="text-gray-800 dark:text-gray-200">{item.quantity}x {item.product.name}</span>
                                <span className="text-gray-600 dark:text-gray-400">{formatCurrency(item.totalPrice)}</span>
                              </div>
                              {item.extras.map((ex, j) => (
                                <div key={j} className="flex justify-between text-xs text-gray-400 dark:text-gray-500 pl-4">
                                  <span>+ {ex.quantity}x {ex.extra.name}</span>
                                  <span>{formatCurrency(ex.price)}</span>
                                </div>
                              ))}
                              {item.observations && (
                                <p className="text-xs text-amber-600 dark:text-amber-400 pl-4 flex items-center gap-1"><ChefHat className="w-3 h-3" />{item.observations}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Financial */}
                      <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 space-y-1 text-sm">
                        <div className="flex justify-between text-gray-600 dark:text-gray-400">
                          <span>Subtotal</span><span>{formatCurrency(order.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-gray-600 dark:text-gray-400">
                          <span>Entrega</span><span>{formatCurrency(order.deliveryFee)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-gray-900 dark:text-white border-t dark:border-gray-700 pt-1 mt-1">
                          <span>Total</span><span>{formatCurrency(order.total)}</span>
                        </div>
                      </div>

                      {/* Payment */}
                      <div>
                        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1 flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5" /> Pagamento
                        </p>
                        <p className="text-sm text-gray-800 dark:text-gray-200">{getPaymentMethodLabel(order.paymentMethod)}</p>
                        {order.changeFor && (
                          <p className="text-xs text-gray-400 dark:text-gray-500">Troco para {formatCurrency(order.changeFor)} → Dar {formatCurrency(order.changeFor - order.total)} de troco</p>
                        )}
                        {order.paymentMethod === 'pix' && (
                          <p className={`text-xs mt-0.5 ${order.pixConfirmed ? 'text-green-500' : 'text-red-400'}`}>{order.pixConfirmed ? '✓ PIX confirmado' : '⚠ PIX pendente'}</p>
                        )}
                      </div>

                      {/* Observations */}
                      {order.observations && (
                        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-2">
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-0.5">Observações</p>
                          <p className="text-sm text-amber-800 dark:text-amber-300">{order.observations}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                    {expanded ? '▲ Ocultar detalhes' : '▼ Ver detalhes'}
                  </p>
                </div>
              )
            })}
          </div>
        </>
      )}

      {orders.length === 0 && !loading && (
        <p className="text-center text-gray-500 dark:text-gray-400 py-8">Nenhum pedido encontrado para a data selecionada</p>
      )}
    </div>
  )
}
