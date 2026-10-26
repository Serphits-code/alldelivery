'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Calendar, CheckCircle2, Phone, MapPin, Clock, ShoppingBag, CreditCard, ChefHat, XCircle, FileText } from 'lucide-react'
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
  comandaId?: string | null
  comanda?: { id: string; number: number } | null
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
  const [viewMode, setViewMode] = useState<'date' | 'shift'>('date')
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [totalDay, setTotalDay] = useState(0)
  const [totalDeliveryFees, setTotalDeliveryFees] = useState(0)
  const [totalDeliveries, setTotalDeliveries] = useState(0)
  const [unfinalizedCount, setUnfinalizedCount] = useState(0)
  const [unfinalizedTotal, setUnfinalizedTotal] = useState(0)
  const [finalizedTotal, setFinalizedTotal] = useState(0)
  const [cashierLastClosedAt, setCashierLastClosedAt] = useState<string | null>(null)
  const [finalizedPaymentBreakdown, setFinalizedPaymentBreakdown] = useState<Record<string, { count: number; total: number }>>({})
  const [channelBreakdown, setChannelBreakdown] = useState<Record<string, { count: number; total: number }>>({})
  const [selectedChannel, setSelectedChannel] = useState<'all' | 'delivery' | 'comanda' | 'rapido'>('all')
  const [stalledAlert, setStalledAlert] = useState<StalledDeliveryAlert | null>(null)
  const [loading, setLoading] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null)

  const fetchSummary = useCallback(async () => {
    setLoading(true)
    try {
      const url = viewMode === 'shift' ? '/api/admin/summary?shift=current' : `/api/admin/summary?date=${date}`
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        setOrders(data.orders || [])
        setTotalDay(data.total || 0)
        setTotalDeliveryFees(data.totalDeliveryFees || 0)
        setTotalDeliveries(data.totalDeliveries || 0)
        setFinalizedPaymentBreakdown(data.finalizedPaymentBreakdown || {})
        setFinalizedTotal(data.finalizedTotal || 0)
        setChannelBreakdown(data.channelBreakdown || {})
        setStalledAlert(data.stalledDeliveryAlert || null)
        setUnfinalizedCount(data.unfinalizedCount || 0)
        setUnfinalizedTotal(data.unfinalizedTotal || 0)
        setCashierLastClosedAt(data.cashierLastClosedAt || null)
      }
    } catch {} finally { setLoading(false) }
  }, [date, viewMode])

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
                      {order.observations && order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim() && (
                        <div className="mt-2 rounded-lg border border-amber-300 bg-amber-100/70 dark:border-amber-800 dark:bg-amber-900/30 p-2 text-xs text-amber-900 dark:text-amber-200">
                          <span className="font-semibold">Obs: </span>
                          {order.observations.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()}
                        </div>
                      )}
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
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('date')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'date'
                  ? 'bg-primary-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              <Calendar className="w-4 h-4" /> Por Data
            </button>
            <button
              type="button"
              onClick={() => setViewMode('shift')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'shift'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              <span>🔒</span> Turno Atual do Caixa
            </button>
          </div>

          {viewMode === 'date' ? (
            <div className="flex gap-3 items-end">
              <div>
                <label className="label">Data de Consulta</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input w-auto" />
              </div>
              <button onClick={fetchSummary} className="btn-primary" disabled={loading}>
                <Calendar className="w-4 h-4 mr-2" /> {loading ? 'Carregando...' : 'Consultar'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-xs text-gray-500 dark:text-gray-400">Turno em aberto desde:</p>
                <p className="text-xs font-bold text-gray-900 dark:text-white">
                  {cashierLastClosedAt ? formatDate(cashierLastClosedAt) : 'Início das operações'}
                </p>
              </div>
              <button onClick={fetchSummary} className="btn-primary" disabled={loading}>
                {loading ? 'Atualizando...' : 'Atualizar Turno'}
              </button>
            </div>
          )}
        </div>

        {unfinalizedCount > 0 && (
          <div className="mt-4 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between">
            <span>
              ℹ️ <strong>{unfinalizedCount} pedido(s) em andamento ({formatCurrency(unfinalizedTotal)})</strong> ainda não foram marcados como Entregues no Kanban.
            </span>
            <span className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">
              Vendas concluídas: {formatCurrency(totalDay - unfinalizedTotal)}
            </span>
          </div>
        )}
      </div>

      {orders.length > 0 && (
        <>
          {/* Totals Principais */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div className="card text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Total Geral</p>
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
              <p className="text-xl font-bold text-gray-900 dark:text-white">{formatCurrency(orders.length > 0 ? totalDay / orders.length : 0)}</p>
            </div>
          </div>

          {/* Discriminação por Formas de Pagamento e Taxas */}
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-2 -mt-2">
            Considera apenas pedidos finalizados (Entregues/Prontos para Retirada) — reflete o dinheiro efetivamente recebido.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-amber-500 uppercase tracking-wider mb-1">
                <span>💵</span> Dinheiro
              </div>
              <p className="text-lg font-black text-amber-400 font-mono">
                {formatCurrency(finalizedPaymentBreakdown['dinheiro']?.total || 0)}
              </p>
              <span className="text-[11px] text-gray-400 font-medium">
                {finalizedPaymentBreakdown['dinheiro']?.count || 0} pedido{finalizedPaymentBreakdown['dinheiro']?.count !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-500 uppercase tracking-wider mb-1">
                <span>📱</span> PIX
              </div>
              <p className="text-lg font-black text-emerald-400 font-mono">
                {formatCurrency(finalizedPaymentBreakdown['pix']?.total || 0)}
              </p>
              <span className="text-[11px] text-gray-400 font-medium">
                {finalizedPaymentBreakdown['pix']?.count || 0} pedido{finalizedPaymentBreakdown['pix']?.count !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-400 uppercase tracking-wider mb-1">
                <span>💳</span> Débito
              </div>
              <p className="text-lg font-black text-blue-400 font-mono">
                {formatCurrency(finalizedPaymentBreakdown['cartao_debito']?.total || 0)}
              </p>
              <span className="text-[11px] text-gray-400 font-medium">
                {finalizedPaymentBreakdown['cartao_debito']?.count || 0} pedido{finalizedPaymentBreakdown['cartao_debito']?.count !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-indigo-400 uppercase tracking-wider mb-1">
                <span>💳</span> Crédito
              </div>
              <p className="text-lg font-black text-indigo-400 font-mono">
                {formatCurrency(finalizedPaymentBreakdown['cartao_credito']?.total || 0)}
              </p>
              <span className="text-[11px] text-gray-400 font-medium">
                {finalizedPaymentBreakdown['cartao_credito']?.count || 0} pedido{finalizedPaymentBreakdown['cartao_credito']?.count !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3.5 text-center col-span-2 sm:col-span-1">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-purple-400 uppercase tracking-wider mb-1">
                <span>🛵</span> Taxas Entrega
              </div>
              <p className="text-lg font-black text-purple-400 font-mono">
                {formatCurrency(totalDeliveryFees)}
              </p>
              <span className="text-[11px] text-gray-400 font-medium">
                {totalDeliveries} entrega{totalDeliveries !== 1 ? 's' : ''}
              </span>
            </div>
          </div>

          {/* Card de Conciliação Financeira (somente pedidos finalizados) */}
          {(() => {
            const sumPayments = Object.values(finalizedPaymentBreakdown).reduce((s, p) => s + (p.total || 0), 0)
            const diff = Math.round((finalizedTotal - sumPayments) * 100) / 100
            const isPerfect = Math.abs(diff) < 0.01

            return (
              <div
                className={`mb-6 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  isPerfect
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
                    : 'bg-red-500/10 border-red-500/30 text-red-950 dark:text-red-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`p-1.5 rounded-lg ${isPerfect ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/20 text-red-600 dark:text-red-400'}`}>
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-extrabold uppercase tracking-wide">
                      {isPerfect ? 'Conciliação de Pedidos Finalizados 100% Batida' : 'Atenção: Diferença Detectada nos Finalizados'}
                    </span>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Recebido (Finalizados): <strong>{formatCurrency(finalizedTotal)}</strong> • Soma das Formas de Pagamento: <strong>{formatCurrency(sumPayments)}</strong>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center font-mono font-bold">
                  <span>Diferença:</span>
                  <span className={`px-2 py-0.5 rounded-md text-[11px] ${isPerfect ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/20 text-red-600 dark:text-red-400'}`}>
                    {formatCurrency(diff)}
                  </span>
                </div>
              </div>
            )
          })()}

          {/* Filtro por Canal de Venda */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4">
            <button
              onClick={() => setSelectedChannel('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                selectedChannel === 'all'
                  ? 'bg-primary-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              Todos ({orders.length})
            </button>
            <button
              onClick={() => setSelectedChannel('delivery')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                selectedChannel === 'delivery'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              <span>🛵</span> Delivery ({orders.filter(o => o.type === 'delivery').length})
            </button>
            <button
              onClick={() => setSelectedChannel('comanda')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                selectedChannel === 'comanda'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              <span>🍽️</span> Mesas / Comandas ({orders.filter(o => o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa')).length})
            </button>
            <button
              onClick={() => setSelectedChannel('rapido')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                selectedChannel === 'rapido'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              <span>⚡</span> Balcão / Rápido ({orders.filter(o => o.type !== 'delivery' && !o.comandaId && !o.comanda && !o.customerName?.toLowerCase().includes('mesa')).length})
            </button>
          </div>

          <div className="space-y-3">
            {orders
              .filter((o) => {
                if (selectedChannel === 'all') return true
                const isDelivery = o.type === 'delivery'
                const isComanda = Boolean(o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa'))
                if (selectedChannel === 'delivery') return isDelivery
                if (selectedChannel === 'comanda') return isComanda
                if (selectedChannel === 'rapido') return !isDelivery && !isComanda
                return true
              })
              .map((order) => {
                const expanded = expandedId === order.id
                const mins = deliveryMinutes(order)
                const isComandaOrder = Boolean(order.comandaId || order.comanda || order.customerName?.toLowerCase().includes('mesa'))
                const comandaNum = order.comanda?.number || (order.customerName.match(/#(\d+)/)?.[1]) || null
                const cleanObs = order.observations?.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim() || null
                const itemsWithObs = order.items.filter((item) => item.observations && item.observations.trim())
                const hasObservations = Boolean(cleanObs || itemsWithObs.length > 0)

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

                        {/* Canal Badge */}
                        {order.type === 'delivery' ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                            🛵 Delivery
                          </span>
                        ) : order.type === 'retirada' ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-orange-500/10 text-orange-400 border border-orange-500/20">
                            📦 Retirada
                          </span>
                        ) : isComandaOrder ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                            🍽️ Mesa {comandaNum ? `#${comandaNum}` : ''}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            ⚡ Balcão
                          </span>
                        )}

                        {/* Forma de Pagamento Badge */}
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                          {order.paymentMethod === 'pix' ? '📱 PIX' : order.paymentMethod === 'dinheiro' ? '💵 Dinheiro' : order.paymentMethod === 'cartao_debito' ? '💳 Débito' : '💳 Crédito'}
                        </span>

                        {/* Taxa de Entrega Badge */}
                        {order.type === 'delivery' && order.deliveryFee > 0 && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/10 text-sky-400 border border-sky-500/20">
                            Taxa: {formatCurrency(order.deliveryFee)}
                          </span>
                        )}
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

                  {/* Observações sempre visíveis sem precisar abrir o card */}
                  {hasObservations && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 rounded-xl border border-amber-300/80 bg-amber-50/90 p-3 text-xs dark:border-amber-700/60 dark:bg-amber-950/40 cursor-text"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200 mb-1">
                        <FileText className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 flex-shrink-0" />
                        <span>Observações:</span>
                      </div>
                      {cleanObs && (
                        <p className="text-sm text-amber-950 dark:text-amber-100 font-medium whitespace-pre-line leading-relaxed">
                          {cleanObs}
                        </p>
                      )}
                      {itemsWithObs.length > 0 && (
                        <div className={`space-y-1 ${cleanObs ? 'mt-2 pt-2 border-t border-amber-200 dark:border-amber-800/60' : ''}`}>
                          {itemsWithObs.map((item, idx) => (
                            <p key={idx} className="text-xs text-amber-900 dark:text-amber-200 flex items-start gap-1.5">
                              <ChefHat className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                              <span>
                                <strong className="font-semibold">{item.quantity}x {item.product.name}:</strong>{' '}
                                <span className="italic">{item.observations}</span>
                              </span>
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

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
