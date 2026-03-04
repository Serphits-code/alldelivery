'use client'

import { useState } from 'react'
import { Calendar, Phone, MapPin, Clock, ShoppingBag, CreditCard, ChefHat } from 'lucide-react'
import { formatCurrency, formatDate, formatPhone, getPaymentMethodLabel, getOrderStatusLabel } from '@/lib/utils'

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
  observations: string | null
  paymentMethod: string
  pixConfirmed: boolean
  changeFor: number | null
  subtotal: number
  deliveryFee: number
  total: number
  createdAt: string
  deliveredAt: string | null
  items: OrderItem[]
}

export default function DailySummaryPage() {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [totalDay, setTotalDay] = useState(0)
  const [loading, setLoading] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const fetchSummary = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/summary?date=${date}`)
      if (res.ok) {
        const data = await res.json()
        setOrders(data.orders)
        setTotalDay(data.total)
      }
    } catch {} finally { setLoading(false) }
  }

  const deliveryMinutes = (order: OrderSummary) => {
    if (!order.deliveredAt) return null
    return Math.round((new Date(order.deliveredAt).getTime() - new Date(order.createdAt).getTime()) / 60000)
  }

  const statusColor = (s: string) => {
    const map: Record<string, string> = {
      novo: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
      em_preparo: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
      em_rota: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
      entregue: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
      cancelado: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    }
    return map[s] || 'bg-gray-100 text-gray-600'
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Resumo Diário</h1>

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
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Entregues</p>
              <p className="text-xl font-bold text-green-600">{orders.filter(o => o.status === 'entregue').length}</p>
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
        <p className="text-center text-gray-500 dark:text-gray-400 py-8">Selecione uma data e clique em consultar</p>
      )}
    </div>
  )
}
