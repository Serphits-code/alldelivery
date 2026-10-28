'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  FileText,
  Lock,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Utensils,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import { formatCurrency, formatDate, formatPhone, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'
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
  userId?: string | null
  user?: { id: string; name: string; role: string } | null
  operatorName?: string | null
  cashierSessionId?: string | null
  preparedAt: string | null
  sentAt: string | null
  readyForPickupAt: string | null
  createdAt: string
  deliveredAt: string | null
  items: OrderItem[]
}

interface CashierTransaction {
  id: string
  cashierSessionId: string
  type: 'entrada' | 'retirada'
  amount: number
  reason: string
  description?: string | null
  operatorId?: string | null
  operatorName: string
  createdAt: string
}

interface CashierSessionData {
  id: string
  sessionNumber: number
  status: 'aberto' | 'fechado'
  operatorId: string | null
  operatorName: string
  openedAt: string
  closedAt: string | null
  initialAmount: number
  finalAmount: number | null
  expectedCash: number
  currentCashBalance: number
  totalInflows: number
  totalOutflows: number
  cashSales: number
  notes?: string | null
  summary: any
  transactions: CashierTransaction[]
  orders: OrderSummary[]
}

interface WaiterAuditItem {
  userId: string | null
  name: string
  orderCount: number
  totalRevenue: number
  paymentBreakdown: Record<string, { count: number; total: number }>
}

interface CashierReason {
  id: string
  type: 'entrada' | 'retirada'
  title: string
  active: boolean
  order: number
}

function deliveryMinutes(order: OrderSummary): number | null {
  if (!order.sentAt || !order.deliveredAt) return null
  return Math.round((new Date(order.deliveredAt).getTime() - new Date(order.sentAt).getTime()) / 60000)
}

function statusColor(status: string) {
  switch (status) {
    case 'novo':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border border-yellow-300 dark:border-yellow-700'
    case 'preparando':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-300 dark:border-blue-700'
    case 'saiu_para_entrega':
      return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700'
    case 'pronto':
    case 'pronto_retirada':
      return 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300 dark:border-purple-700'
    case 'entregue':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
    case 'cancelado':
      return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border border-red-300 dark:border-red-700'
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
  }
}

export default function CaixaGeralPage() {
  const [date, setDate] = useState(() => getLocalDateString())
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [sessions, setSessions] = useState<CashierSessionData[]>([])
  const [waiterAudit, setWaiterAudit] = useState<WaiterAuditItem[]>([])
  const [paymentBreakdown, setPaymentBreakdown] = useState<Record<string, { count: number; total: number }>>({})
  const [finalizedPaymentBreakdown, setFinalizedPaymentBreakdown] = useState<Record<string, { count: number; total: number }>>({})
  const [totalDay, setTotalDay] = useState(0)
  const [totalDeliveryFees, setTotalDeliveryFees] = useState(0)
  const [totalDeliveries, setTotalDeliveries] = useState(0)
  const [finalizedTotal, setFinalizedTotal] = useState(0)
  const [loading, setLoading] = useState(false)

  // Modos de Visualização
  const [mainView, setMainView] = useState<'caixas' | 'pedidos'>('caixas')
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null)
  const [sessionActiveTab, setSessionActiveTab] = useState<Record<string, 'pedidos' | 'movimentacoes'>>({})

  // Filtros de Pedidos
  const [selectedChannel, setSelectedChannel] = useState<'all' | 'delivery' | 'comanda' | 'rapido'>('all')
  const [orderSearch, setOrderSearch] = useState('')
  const [selectedWaiterFilter, setSelectedWaiterFilter] = useState<string>('all')
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)

  // Modal de Configuração de Motivos
  const [showReasonsModal, setShowReasonsModal] = useState(false)
  const [reasons, setReasons] = useState<CashierReason[]>([])
  const [newReasonType, setNewReasonType] = useState<'entrada' | 'retirada'>('entrada')
  const [newReasonTitle, setNewReasonTitle] = useState('')
  const [isSavingReason, setIsSavingReason] = useState(false)

  const fetchCaixaGeral = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/summary?date=${date}`)
      if (res.ok) {
        const data = await res.json()
        const incomingOrders: OrderSummary[] = data.orders || []
        const incomingSessions: CashierSessionData[] = data.sessions || []

        setOrders(incomingOrders)
        setSessions(incomingSessions)
        setWaiterAudit(data.waiterAudit || [])
        setPaymentBreakdown(data.paymentBreakdown || {})
        setFinalizedPaymentBreakdown(data.finalizedPaymentBreakdown || {})
        setTotalDay(data.total || 0)
        setTotalDeliveryFees(data.totalDeliveryFees || 0)
        setTotalDeliveries(data.totalDeliveries || 0)
        setFinalizedTotal(data.finalizedTotal || 0)

        // Se a data não possui turnos/caixas cadastrados (dias anteriores ou histórico),
        // alternar automaticamente para visualização de pedidos para não ficar vazio.
        if (incomingSessions.length === 0) {
          setMainView('pedidos')
        } else {
          setMainView('caixas')
          // Expandir por padrão a sessão aberta ou a mais recente
          const openSession = incomingSessions.find((s) => s.status === 'aberto')
          if (openSession) {
            setExpandedSessionId(openSession.id)
          } else {
            setExpandedSessionId(incomingSessions[incomingSessions.length - 1].id)
          }
        }
      }
    } catch {
      toast.error('Erro ao carregar dados do Caixa Geral')
    } finally {
      setLoading(false)
    }
  }, [date])

  const fetchReasons = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/cashier/reasons')
      if (res.ok) {
        setReasons(await res.json())
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchCaixaGeral()
  }, [fetchCaixaGeral])

  useEffect(() => {
    if (showReasonsModal) {
      fetchReasons()
    }
  }, [showReasonsModal, fetchReasons])

  const handleCreateReason = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newReasonTitle.trim()) return
    setIsSavingReason(true)
    try {
      const res = await fetch('/api/admin/cashier/reasons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: newReasonType,
          title: newReasonTitle.trim(),
        }),
      })
      if (res.ok) {
        toast.success('Motivo criado com sucesso!')
        setNewReasonTitle('')
        fetchReasons()
      } else {
        toast.error('Erro ao criar motivo')
      }
    } catch {
      toast.error('Erro de conexão')
    } finally {
      setIsSavingReason(false)
    }
  }

  const handleDeleteReason = async (id: string) => {
    if (!confirm('Deseja excluir este motivo?')) return
    try {
      const res = await fetch(`/api/admin/cashier/reasons?id=${id}`, { method: 'DELETE' })
      if (res.ok) {
        toast.success('Motivo removido')
        fetchReasons()
      }
    } catch {
      toast.error('Erro ao remover motivo')
    }
  }

  const handleToggleReasonActive = async (reason: CashierReason) => {
    try {
      const res = await fetch('/api/admin/cashier/reasons', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: reason.id, active: !reason.active }),
      })
      if (res.ok) {
        toast.success(reason.active ? 'Motivo desativado' : 'Motivo ativado')
        fetchReasons()
      }
    } catch {
      toast.error('Erro ao atualizar motivo')
    }
  }

  // Filtragem de pedidos gerais
  const filteredOrders = orders.filter((o) => {
    // Filtro por Canal
    if (selectedChannel === 'delivery' && o.type !== 'delivery') return false
    const isComanda = Boolean(o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa'))
    if (selectedChannel === 'comanda' && !isComanda) return false
    if (selectedChannel === 'rapido' && (o.type === 'delivery' || isComanda)) return false

    // Filtro por Garçom / Operador
    if (selectedWaiterFilter !== 'all') {
      const wName = o.operatorName || o.user?.name || 'Não identificado / Balcão'
      if ((o.userId || wName) !== selectedWaiterFilter) return false
    }

    // Busca textual
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase()
      const matchNum = String(o.orderNumber).includes(q.replace('#', ''))
      const matchName = (o.customerName || '').toLowerCase().includes(q)
      const matchPhone = (o.customerPhone || '').includes(q)
      const matchAddress = (o.customerAddress || '').toLowerCase().includes(q)
      return matchNum || matchName || matchPhone || matchAddress
    }

    return true
  })

  // Identificar pedidos que não pertencem a nenhuma sessão de caixa
  const sessionOrderIds = new Set(sessions.flatMap((s) => s.orders.map((o) => o.id)))
  const unassignedOrders = orders.filter((o) => !sessionOrderIds.has(o.id))

  // Renderizador unificado do Card de Pedido
  const renderOrderCard = (order: OrderSummary) => {
    const isExpanded = expandedOrderId === order.id
    const mins = deliveryMinutes(order)
    const isComandaOrder = Boolean(order.comandaId || order.comanda || order.customerName?.toLowerCase().includes('mesa'))
    const comandaNum = order.comanda?.number || order.customerName.match(/#(\d+)/)?.[1] || null
    const cleanObs = order.observations?.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim() || null
    const itemsWithObs = (order.items || []).filter((item) => item.observations && item.observations.trim())
    const hasObservations = Boolean(cleanObs || itemsWithObs.length > 0)
    const waiter = order.operatorName || order.user?.name || 'Balcão / Sistema'

    return (
      <div
        key={order.id}
        onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
        className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer space-y-3"
      >
        {/* Header do Pedido */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-base text-gray-900 dark:text-white">
              #{order.orderNumber}
            </span>
            <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${statusColor(order.status)}`}>
              {getOrderStatusLabel(order.status)}
            </span>

            {/* Tipo / Canal */}
            {order.type === 'delivery' ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 flex items-center gap-1">
                <Truck className="w-3 h-3" /> Delivery
              </span>
            ) : order.type === 'retirada' ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800 flex items-center gap-1">
                <ShoppingBag className="w-3 h-3" /> Retirada
              </span>
            ) : isComandaOrder ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                <Utensils className="w-3 h-3" /> Mesa {comandaNum ? `#${comandaNum}` : ''}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center gap-1">
                <Zap className="w-3 h-3" /> Balcão
              </span>
            )}

            {/* Atendente / Garçom */}
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
              👤 {waiter}
            </span>

            {/* Forma de Pagamento */}
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
              {order.paymentMethod === 'pix' ? '📱 PIX' : order.paymentMethod === 'dinheiro' ? '💵 Dinheiro' : order.paymentMethod === 'cartao_debito' ? '💳 Débito' : '💳 Crédito'}
            </span>

            {/* Taxa de Entrega */}
            {order.type === 'delivery' && order.deliveryFee > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800">
                Taxa: {formatCurrency(order.deliveryFee)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center">
            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
              {formatCurrency(order.total)}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-5 h-5 text-gray-400" />
            ) : (
              <ChevronDown className="w-5 h-5 text-gray-400" />
            )}
          </div>
        </div>

        {/* Cliente e Contato */}
        <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs">
          <span className="font-bold text-gray-900 dark:text-white">
            {order.customerName}
          </span>
          {order.customerPhone && (
            <span className="text-gray-500 dark:text-gray-400 flex items-center gap-1">
              <Phone className="w-3.5 h-3.5 text-gray-400" />
              {formatPhone(order.customerPhone)}
            </span>
          )}
          {order.customerAddress && (
            <span className="text-gray-500 dark:text-gray-400 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-gray-400" />
              {order.customerAddress}{order.addressNumber ? `, ${order.addressNumber}` : ''}{order.reference ? ` (${order.reference})` : ''}
            </span>
          )}
        </div>

        {/* Horários e Entregador */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" /> Pedido: {formatDate(order.createdAt)}
          </span>
          {order.deliveredAt && (
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3 h-3" /> Entregue: {formatDate(order.deliveredAt)}
            </span>
          )}
          {mins !== null && (
            <span className="text-blue-500 font-bold">⏱ {mins} min</span>
          )}
          {order.driver && (
            <span className="flex items-center gap-1 text-indigo-500 font-medium">
              <Truck className="w-3 h-3" /> Motoboy: {order.driver.name}
            </span>
          )}
        </div>

        {/* Observações sempre visíveis */}
        {hasObservations && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs"
          >
            <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200 mb-1">
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              <span>Observações:</span>
            </div>
            {cleanObs && (
              <p className="text-xs text-amber-900 dark:text-amber-100 font-medium whitespace-pre-line">
                {cleanObs}
              </p>
            )}
            {itemsWithObs.length > 0 && (
              <div className={`space-y-1 ${cleanObs ? 'mt-2 pt-2 border-t border-amber-200 dark:border-amber-800/60' : ''}`}>
                {itemsWithObs.map((item, idx) => (
                  <p key={idx} className="text-xs text-amber-900 dark:text-amber-200 flex items-start gap-1.5">
                    <ChefHat className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <span>
                      <strong>{item.quantity}x {item.product?.name || 'Item'}:</strong>{' '}
                      <span className="italic">{item.observations}</span>
                    </span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Detalhes expandidos */}
        {isExpanded && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3 cursor-default"
          >
            <div>
              <p className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5" /> Itens do Pedido ({order.items?.length || 0})
              </p>
              <div className="space-y-2 bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 border border-gray-200 dark:border-gray-800">
                {(order.items || []).map((item, i) => (
                  <div key={i} className="text-xs space-y-1 pb-2 border-b border-gray-200/60 dark:border-gray-700/60 last:border-0 last:pb-0">
                    <div className="flex justify-between font-bold text-gray-900 dark:text-white">
                      <span>{item.quantity}x {item.product?.name || 'Produto'}</span>
                      <span>{formatCurrency(item.totalPrice)}</span>
                    </div>
                    {item.extras && item.extras.length > 0 && item.extras.map((ex, j) => (
                      <div key={j} className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400 pl-4">
                        <span>+ {ex.quantity}x {ex.extra?.name || 'Adicional'}</span>
                        <span>{formatCurrency(ex.price)}</span>
                      </div>
                    ))}
                    {item.observations && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 pl-4 italic flex items-center gap-1">
                        <ChefHat className="w-3 h-3 shrink-0" /> {item.observations}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Discriminativo Financeiro */}
            <div className="bg-gray-50 dark:bg-gray-800/40 rounded-xl p-3 space-y-1.5 text-xs border border-gray-200 dark:border-gray-800">
              <div className="flex justify-between text-gray-600 dark:text-gray-400">
                <span>Subtotal dos itens</span>
                <span className="font-semibold">{formatCurrency(order.subtotal)}</span>
              </div>
              {order.deliveryFee > 0 && (
                <div className="flex justify-between text-gray-600 dark:text-gray-400">
                  <span>Taxa de entrega</span>
                  <span className="font-semibold">{formatCurrency(order.deliveryFee)}</span>
                </div>
              )}
              {order.changeFor && order.changeFor > order.total && (
                <div className="flex justify-between text-amber-600 dark:text-amber-400 text-[11px]">
                  <span>Troco para: {formatCurrency(order.changeFor)}</span>
                  <span className="font-bold">Devolver: {formatCurrency(order.changeFor - order.total)}</span>
                </div>
              )}
              <div className="flex justify-between font-black text-sm text-gray-900 dark:text-white border-t border-gray-200 dark:border-gray-700 pt-1.5">
                <span>Total do Pedido</span>
                <span className="text-emerald-600 dark:text-emerald-400">{formatCurrency(order.total)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
              Caixa Geral & Turnos
            </h1>
            {sessions.some((s) => s.status === 'aberto') && (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 animate-pulse">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                Caixa Aberto em Tempo Real
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Gestão consolidada de turnos, operadores, entradas, sangrias e auditoria de pedidos
          </p>
        </div>

        {/* ABAS SUBPÁGINA */}
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 p-1.5 rounded-2xl">
          <Link
            href="/admin/resumo"
            className="px-4 py-2 rounded-xl text-xs font-bold transition-all bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm flex items-center gap-2"
          >
            📊 Resumo Diário
          </Link>
          <Link
            href="/admin/resumo/caixas"
            className="px-4 py-2 rounded-xl text-xs font-bold transition-all text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white flex items-center gap-2"
          >
            🗂️ Todos os Caixas
          </Link>
        </div>
      </div>

      {/* BARRA DE AÇÕES DO RESUMO DIÁRIO */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-bold text-gray-500 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-indigo-500" /> Resumo Consolidado por Data
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Seletor de Data */}
          <div className="flex items-center gap-2 bg-white dark:bg-gray-900 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm text-xs">
            <Calendar className="w-4 h-4 text-gray-400" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="bg-transparent text-gray-900 dark:text-white focus:outline-none font-medium cursor-pointer"
            />
          </div>

          {/* Botão de Atualizar */}
          <button
            onClick={() => fetchCaixaGeral()}
            disabled={loading}
            className="p-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors shadow-sm disabled:opacity-50"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* Botão de Configuração de Motivos */}
          <button
            onClick={() => setShowReasonsModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-gray-900 hover:bg-black text-white dark:bg-gray-800 dark:hover:bg-gray-700 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95 border border-gray-700"
          >
            <Settings className="w-3.5 h-3.5 text-indigo-400" />
            <span>Configurar Motivos</span>
          </button>
        </div>
      </div>

      {/* CARDS COM TOTAIS DO DIA */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400">Total Faturado no Dia</p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{formatCurrency(totalDay)}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">{orders.filter((o) => o.status !== 'cancelado').length} pedidos confirmados</p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400">Caixas / Turnos no Dia</p>
          <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">{sessions.length}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {sessions.filter((s) => s.status === 'aberto').length} aberto • {sessions.filter((s) => s.status === 'fechado').length} fechados
          </p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400">Total Taxas de Entrega</p>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">{formatCurrency(totalDeliveryFees)}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">{totalDeliveries} entregas realizadas</p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-4 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <p className="text-xs font-bold text-gray-500 dark:text-gray-400">Vendas Finalizadas</p>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{formatCurrency(finalizedTotal)}</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Entregues ou Prontos no Balcão</p>
        </div>
      </div>

      {/* DISCRIMINAÇÃO GERAL DE FORMAS DE PAGAMENTO DO DIA */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white dark:bg-gray-900 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <span>💵</span> Dinheiro
          </div>
          <p className="text-base font-black text-gray-900 dark:text-white mt-1">
            {formatCurrency(paymentBreakdown['dinheiro']?.total || 0)}
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {paymentBreakdown['dinheiro']?.count || 0} pedido(s)
          </p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <span>📱</span> PIX
          </div>
          <p className="text-base font-black text-gray-900 dark:text-white mt-1">
            {formatCurrency(paymentBreakdown['pix']?.total || 0)}
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {paymentBreakdown['pix']?.count || 0} pedido(s)
          </p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <span>💳</span> Cartão de Débito
          </div>
          <p className="text-base font-black text-gray-900 dark:text-white mt-1">
            {formatCurrency(paymentBreakdown['cartao_debito']?.total || 0)}
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {paymentBreakdown['cartao_debito']?.count || 0} pedido(s)
          </p>
        </div>

        <div className="bg-white dark:bg-gray-900 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex items-center gap-1.5 text-gray-400 font-medium">
            <span>💳</span> Cartão de Crédito
          </div>
          <p className="text-base font-black text-gray-900 dark:text-white mt-1">
            {formatCurrency(paymentBreakdown['cartao_credito']?.total || 0)}
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {paymentBreakdown['cartao_credito']?.count || 0} pedido(s)
          </p>
        </div>
      </div>

      {/* ABAS DE NAVEGAÇÃO: TURNOS DE CAIXA vs TODOS OS PEDIDOS */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMainView('caixas')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              mainView === 'caixas'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Turnos de Caixa ({sessions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMainView('pedidos')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              mainView === 'pedidos'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Todos os Pedidos da Data ({orders.length})</span>
          </button>
        </div>

        {/* Resumo rápido à direita */}
        <span className="text-xs text-gray-400">
          Data selecionada: <strong>{new Date(date + 'T12:00:00').toLocaleDateString('pt-BR')}</strong>
        </span>
      </div>

      {/* VISÃO 1: TURNOS DE CAIXA */}
      {mainView === 'caixas' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-indigo-600" />
              Caixas e Turnos de Atendimento
            </h2>
            <span className="text-xs text-gray-400 font-medium">{sessions.length} turno(s) registrado(s)</span>
          </div>

          {sessions.length === 0 ? (
            <div className="space-y-4">
              <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm flex items-start gap-4">
                <div className="p-3 bg-amber-500/10 rounded-xl text-amber-600 dark:text-amber-400 shrink-0">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-gray-900 dark:text-white text-sm">
                    Nenhum caixa individual registrado para esta data
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                    Esta data pertence ao período anterior à criação de turnos individuais de caixa. Todos os{' '}
                    <strong>{orders.length} pedidos realizados</strong> nesta data estão listados e disponíveis abaixo com todos os detalhes:
                  </p>
                </div>
              </div>

              {/* Exibir os pedidos da data diretamente para nunca deixar o usuário no escuro */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-2">
                  <button
                    onClick={() => setSelectedChannel('all')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      selectedChannel === 'all'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    Todos ({orders.length})
                  </button>
                  <button
                    onClick={() => setSelectedChannel('delivery')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      selectedChannel === 'delivery'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    <span>🛵</span> Delivery ({orders.filter((o) => o.type === 'delivery').length})
                  </button>
                  <button
                    onClick={() => setSelectedChannel('comanda')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      selectedChannel === 'comanda'
                        ? 'bg-purple-600 text-white shadow-md'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    <span>🍽️</span> Mesas ({orders.filter((o) => o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa')).length})
                  </button>
                  <button
                    onClick={() => setSelectedChannel('rapido')}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      selectedChannel === 'rapido'
                        ? 'bg-amber-600 text-white shadow-md'
                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-800'
                    }`}
                  >
                    <span>⚡</span> Balcão ({orders.filter((o) => o.type !== 'delivery' && !o.comandaId && !o.comanda && !o.customerName?.toLowerCase().includes('mesa')).length})
                  </button>
                </div>

                {filteredOrders.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-8">Nenhum pedido encontrado com os filtros aplicados.</p>
                ) : (
                  filteredOrders.map(renderOrderCard)
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {sessions.map((session) => {
                const isExpanded = expandedSessionId === session.id
                const activeTab = sessionActiveTab[session.id] || 'pedidos'

                const sessionFilteredOrders = session.orders.filter((o) => {
                  if (selectedWaiterFilter !== 'all') {
                    const wName = o.operatorName || o.user?.name || 'Não identificado / Balcão'
                    if ((o.userId || wName) !== selectedWaiterFilter) return false
                  }
                  if (orderSearch.trim()) {
                    const q = orderSearch.toLowerCase()
                    const matchNum = String(o.orderNumber).includes(q.replace('#', ''))
                    const matchName = (o.customerName || '').toLowerCase().includes(q)
                    return matchNum || matchName
                  }
                  return true
                })

                return (
                  <div
                    key={session.id}
                    className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden transition-all"
                  >
                    {/* CABEÇALHO DO CAIXA */}
                    <div
                      onClick={() => setExpandedSessionId(isExpanded ? null : session.id)}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-gray-50/50 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base shadow-sm shrink-0 ${
                            session.status === 'aberto'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          #{session.sessionNumber}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-gray-900 dark:text-white">
                              Caixa #{session.sessionNumber}
                            </h3>
                            <span
                              className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                                session.status === 'aberto'
                                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                                  : 'bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-400'
                              }`}
                            >
                              {session.status === 'aberto' ? '🟢 Aberto' : '🔒 Fechado'}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-2">
                            <span>
                              👤 Operador: <strong>{session.operatorName}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              🕒 Abertura: {new Date(session.openedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {session.closedAt && (
                              <>
                                <span>•</span>
                                <span>
                                  Fechamento: {new Date(session.closedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      {/* INDICADORES RÁPIDOS NO HEADER DO CARD */}
                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                        <div className="text-right">
                          <span className="text-gray-400 block text-[10px] font-bold uppercase">Fundo Inicial</span>
                          <span className="text-gray-900 dark:text-white font-black text-sm">
                            {formatCurrency(session.initialAmount)}
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="text-emerald-500 block text-[10px] font-bold uppercase">Entradas</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-black text-sm">
                            +{formatCurrency(session.totalInflows)}
                          </span>
                        </div>

                        <div className="text-right">
                          <span className="text-red-500 block text-[10px] font-bold uppercase">Retiradas</span>
                          <span className="text-red-600 dark:text-red-400 font-black text-sm">
                            -{formatCurrency(session.totalOutflows)}
                          </span>
                        </div>

                        <div className="text-right bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800">
                          <span className="text-indigo-600 dark:text-indigo-400 block text-[10px] font-bold uppercase">
                            Saldo em Dinheiro
                          </span>
                          <span className="text-indigo-700 dark:text-indigo-300 font-black text-base">
                            {formatCurrency(session.currentCashBalance)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* CONTEÚDO EXPANDIDO DO TURNO */}
                    {isExpanded && (
                      <div className="border-t border-gray-100 dark:border-gray-800 p-5 bg-gray-50/50 dark:bg-gray-950/40 space-y-5">
                        {/* GRID DE DETALHES DE PAGAMENTO DO CAIXA */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div className="bg-white dark:bg-gray-900 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
                            <span className="text-gray-400 font-medium">💵 Vendas em Dinheiro</span>
                            <p className="text-base font-bold text-gray-900 dark:text-white mt-0.5">
                              {formatCurrency(session.cashSales)}
                            </p>
                          </div>

                          <div className="bg-white dark:bg-gray-900 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
                            <span className="text-gray-400 font-medium">📱 Vendas em PIX</span>
                            <p className="text-base font-bold text-gray-900 dark:text-white mt-0.5">
                              {formatCurrency(session.summary?.paymentBreakdown?.pix?.total || 0)}
                            </p>
                          </div>

                          <div className="bg-white dark:bg-gray-900 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
                            <span className="text-gray-400 font-medium">💳 Cartão de Crédito</span>
                            <p className="text-base font-bold text-gray-900 dark:text-white mt-0.5">
                              {formatCurrency(session.summary?.paymentBreakdown?.cartao_credito?.total || 0)}
                            </p>
                          </div>

                          <div className="bg-white dark:bg-gray-900 p-3 rounded-xl border border-gray-200 dark:border-gray-800">
                            <span className="text-gray-400 font-medium">💳 Cartão de Débito</span>
                            <p className="text-base font-bold text-gray-900 dark:text-white mt-0.5">
                              {formatCurrency(session.summary?.paymentBreakdown?.cartao_debito?.total || 0)}
                            </p>
                          </div>
                        </div>

                        {/* ABAS INTERNAS DO CAIXA (PEDIDOS vs MOVIMENTAÇÕES) */}
                        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSessionActiveTab((prev) => ({ ...prev, [session.id]: 'pedidos' }))}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'pedidos'
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                              }`}
                            >
                              📦 Pedidos do Turno ({session.orders.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setSessionActiveTab((prev) => ({ ...prev, [session.id]: 'movimentacoes' }))}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'movimentacoes'
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                              }`}
                            >
                              💸 Entradas e Sangrias ({session.transactions.length})
                            </button>
                          </div>

                          {activeTab === 'pedidos' && (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={orderSearch}
                                onChange={(e) => setOrderSearch(e.target.value)}
                                placeholder="Buscar pedido ou cliente..."
                                className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </div>
                          )}
                        </div>

                        {/* ABA 1: PEDIDOS DO TURNO */}
                        {activeTab === 'pedidos' && (
                          <div className="space-y-3">
                            {sessionFilteredOrders.length === 0 ? (
                              <p className="text-xs text-gray-400 text-center py-6">Nenhum pedido encontrado neste turno.</p>
                            ) : (
                              sessionFilteredOrders.map(renderOrderCard)
                            )}
                          </div>
                        )}

                        {/* ABA 2: MOVIMENTAÇÕES (ENTRADAS & SANGRIA) */}
                        {activeTab === 'movimentacoes' && (
                          <div className="space-y-2">
                            {session.transactions.length === 0 ? (
                              <p className="text-xs text-gray-400 text-center py-6">
                                Nenhuma movimentação avulsa de sangria ou suprimento registrada neste caixa.
                              </p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-400 uppercase tracking-wider text-[10px]">
                                      <th className="py-2.5 px-3">Tipo</th>
                                      <th className="py-2.5 px-3">Horário</th>
                                      <th className="py-2.5 px-3">Motivo da Operação</th>
                                      <th className="py-2.5 px-3">Descrição / Justificativa</th>
                                      <th className="py-2.5 px-3">Operador</th>
                                      <th className="py-2.5 px-3 text-right">Valor</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-medium">
                                    {session.transactions.map((t) => (
                                      <tr key={t.id} className="hover:bg-white dark:hover:bg-gray-900/60 transition-colors">
                                        <td className="py-2 px-3 font-bold">
                                          {String(t.type || '').toLowerCase() === 'entrada' ? (
                                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-800">
                                              <TrendingUp className="w-3 h-3" /> Entrada
                                            </span>
                                          ) : (
                                            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 rounded-md border border-red-300 dark:border-red-800">
                                              <TrendingDown className="w-3 h-3" /> Retirada (Sangria)
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-gray-500">
                                          {new Date(t.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                        </td>
                                        <td className="py-2 px-3 font-bold text-gray-900 dark:text-white">
                                          {t.reason}
                                        </td>
                                        <td className="py-2 px-3 text-gray-500">
                                          {t.description || '—'}
                                        </td>
                                        <td className="py-2 px-3 text-gray-700 dark:text-gray-300 font-bold">
                                          {t.operatorName}
                                        </td>
                                        <td
                                          className={`py-2 px-3 text-right font-black text-sm ${
                                            String(t.type || '').toLowerCase() === 'entrada' ? 'text-emerald-600' : 'text-red-600'
                                          }`}
                                        >
                                          {String(t.type || '').toLowerCase() === 'entrada' ? '+' : '-'}{formatCurrency(t.amount)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* SE HOUVER PEDIDOS AVULSOS FORA DOS TURNOS REGISTRADOS */}
              {unassignedOrders.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4 text-amber-500" />
                        Pedidos Fora de Turno / Lançamentos Avulsos ({unassignedOrders.length})
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        Pedidos efetuados online ou antes da abertura de caixa vinculada.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      Total: {formatCurrency(unassignedOrders.reduce((sum, o) => sum + o.total, 0))}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {unassignedOrders.map(renderOrderCard)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VISÃO 2: TODOS OS PEDIDOS DA DATA (VISUALIZAÇÃO COMPLETA / HISTÓRICO) */}
      {mainView === 'pedidos' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-indigo-600" />
                Listagem Completa de Pedidos da Data
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Exibindo todos os {orders.length} pedido(s) registrados na data selecionada
              </p>
            </div>

            {/* Campo de Busca Rápida */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Buscar por #nº, cliente, fone..."
                className="w-full text-xs pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm"
              />
            </div>
          </div>

          {/* Filtros por Canal de Venda */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              onClick={() => setSelectedChannel('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                selectedChannel === 'all'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
              }`}
            >
              Todos ({orders.length})
            </button>
            <button
              onClick={() => setSelectedChannel('delivery')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                selectedChannel === 'delivery'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
              }`}
            >
              <span>🛵</span> Delivery ({orders.filter((o) => o.type === 'delivery').length})
            </button>
            <button
              onClick={() => setSelectedChannel('comanda')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                selectedChannel === 'comanda'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
              }`}
            >
              <span>🍽️</span> Mesas / Comandas ({orders.filter((o) => o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa')).length})
            </button>
            <button
              onClick={() => setSelectedChannel('rapido')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                selectedChannel === 'rapido'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200 dark:border-gray-800'
              }`}
            >
              <span>⚡</span> Balcão / Rápido ({orders.filter((o) => o.type !== 'delivery' && !o.comandaId && !o.comanda && !o.customerName?.toLowerCase().includes('mesa')).length})
            </button>
          </div>

          {/* LISTA DOS PEDIDOS EXPANSÍVEIS */}
          <div className="space-y-3">
            {filteredOrders.length === 0 ? (
              <div className="bg-white dark:bg-gray-900 rounded-2xl p-10 text-center border border-gray-200 dark:border-gray-800">
                <ShoppingBag className="w-10 h-10 text-gray-400 mx-auto mb-3 opacity-60" />
                <h3 className="font-bold text-gray-900 dark:text-white">Nenhum pedido encontrado</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Não há pedidos correspondentes aos filtros selecionados nesta data.
                </p>
              </div>
            ) : (
              filteredOrders.map(renderOrderCard)
            )}
          </div>
        </div>
      )}

      {/* SEÇÃO 3: AUDITORIA POR GARÇOM / ATENDENTE */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              Auditoria de Vendas por Garçom & Atendente
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Produtividade individual de vendas e discriminação de recebimentos
            </p>
          </div>
          <span className="text-xs text-gray-400 font-medium">{waiterAudit.length} atendente(s)</span>
        </div>

        {waiterAudit.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-6">Nenhum lançamento vinculado a garçons nesta data.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {waiterAudit.map((item, idx) => (
              <div
                key={idx}
                className="bg-gray-50 dark:bg-gray-800/40 rounded-xl p-4 border border-gray-200 dark:border-gray-800 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-xs">
                      {item.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-gray-900 dark:text-white">{item.name}</h4>
                      <p className="text-[11px] text-gray-400">
                        {item.orderCount} pedido(s) lançado(s)
                        {item.name === 'Não identificado / Balcão' && (
                          <span className="block text-[10px] text-amber-500 dark:text-amber-400 font-normal mt-0.5">
                            (Vendas online, balcão ou antes do login de garçons)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-black text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(item.totalRevenue)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-gray-200/60 dark:border-gray-700/60 grid grid-cols-2 gap-2 text-[11px] text-gray-500">
                  <div>💵 Dinheiro: <strong>{formatCurrency(item.paymentBreakdown?.dinheiro?.total || 0)}</strong></div>
                  <div>📱 PIX: <strong>{formatCurrency(item.paymentBreakdown?.pix?.total || 0)}</strong></div>
                  <div>💳 Débito: <strong>{formatCurrency(item.paymentBreakdown?.cartao_debito?.total || 0)}</strong></div>
                  <div>💳 Crédito: <strong>{formatCurrency(item.paymentBreakdown?.cartao_credito?.total || 0)}</strong></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL DE CONFIGURAÇÃO DE MOTIVOS DE ENTRADA E RETIRADA */}
      {showReasonsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-lg p-6 border border-gray-200 dark:border-gray-800 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-gray-900 dark:text-white">
                  Configurar Motivos de Caixa
                </h3>
              </div>
              <button
                onClick={() => setShowReasonsModal(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FORMULÁRIO DE NOVO MOTIVO */}
            <form onSubmit={handleCreateReason} className="space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNewReasonType('entrada')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    newReasonType === 'entrada'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                  }`}
                >
                  + Entrada (Suprimento)
                </button>
                <button
                  type="button"
                  onClick={() => setNewReasonType('retirada')}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    newReasonType === 'retirada'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                  }`}
                >
                  - Retirada (Sangria)
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newReasonTitle}
                  onChange={(e) => setNewReasonTitle(e.target.value)}
                  placeholder={`Ex: ${newReasonType === 'entrada' ? 'Aporte de Troco Inicial' : 'Pagamento de Fornecedor'}`}
                  className="flex-1 input text-xs"
                  required
                />
                <button
                  type="submit"
                  disabled={isSavingReason}
                  className="btn-primary text-xs px-4"
                >
                  <Plus className="w-4 h-4 mr-1" /> Adicionar
                </button>
              </div>
            </form>

            {/* LISTA DE MOTIVOS CONFIGURADOS */}
            <div className="max-h-60 overflow-y-auto space-y-2 pt-2">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Motivos Cadastrados</h4>
              {reasons.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-4">Nenhum motivo configurado.</p>
              ) : (
                reasons.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          r.type === 'entrada'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400'
                        }`}
                      >
                        {r.type === 'entrada' ? '+ Entrada' : '- Retirada'}
                      </span>
                      <span className={`font-bold ${r.active ? 'text-gray-900 dark:text-white' : 'text-gray-400 line-through'}`}>
                        {r.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleReasonActive(r)}
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                          r.active
                            ? 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {r.active ? 'Desativar' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReason(r.id)}
                        className="text-gray-400 hover:text-red-600 p-1"
                        title="Excluir motivo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowReasonsModal(false)}
                className="btn-secondary text-xs px-4 py-2"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
