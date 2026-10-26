'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Lock,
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
  Wallet,
  X,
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

export default function CaixaGeralPage() {
  const [date, setDate] = useState(() => getLocalDateString())
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [sessions, setSessions] = useState<CashierSessionData[]>([])
  const [waiterAudit, setWaiterAudit] = useState<WaiterAuditItem[]>([])
  const [totalDay, setTotalDay] = useState(0)
  const [totalDeliveryFees, setTotalDeliveryFees] = useState(0)
  const [totalDeliveries, setTotalDeliveries] = useState(0)
  const [finalizedTotal, setFinalizedTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null)
  const [sessionActiveTab, setSessionActiveTab] = useState<Record<string, 'pedidos' | 'movimentacoes'>>({})
  const [orderSearch, setOrderSearch] = useState('')
  const [selectedWaiterFilter, setSelectedWaiterFilter] = useState<string>('all')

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
        setOrders(data.orders || [])
        setSessions(data.sessions || [])
        setWaiterAudit(data.waiterAudit || [])
        setTotalDay(data.total || 0)
        setTotalDeliveryFees(data.totalDeliveryFees || 0)
        setTotalDeliveries(data.totalDeliveries || 0)
        setFinalizedTotal(data.finalizedTotal || 0)

        // Expandir por padrão a sessão aberta ou a mais recente
        if (data.sessions && data.sessions.length > 0) {
          const openSession = data.sessions.find((s: CashierSessionData) => s.status === 'aberto')
          if (openSession) {
            setExpandedSessionId(openSession.id)
          } else if (!expandedSessionId) {
            setExpandedSessionId(data.sessions[data.sessions.length - 1].id)
          }
        }
      }
    } catch {
      toast.error('Erro ao carregar dados do Caixa Geral')
    } finally {
      setLoading(false)
    }
  }, [date, expandedSessionId])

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

  return (
    <div className="space-y-6 pb-12">
      {/* CABEÇALHO */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Caixa Geral</h1>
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

      {/* SEÇÃO PRINCIPAL: SESSÕES DE CAIXA AGRUPADAS POR OPERADOR */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-600" />
            Caixas e Turnos de Atendimento
          </h2>
          <span className="text-xs text-gray-400 font-medium">{sessions.length} turno(s) registrado(s)</span>
        </div>

        {sessions.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl p-10 text-center border border-gray-200 dark:border-gray-800">
            <Lock className="w-10 h-10 text-gray-400 mx-auto mb-3 opacity-60" />
            <h3 className="font-bold text-gray-900 dark:text-white">Nenhum caixa registrado para esta data</h3>
            <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
              Para abrir um caixa com operador, senha e fundo inicial, utilize o aplicativo de impressão e PDV no Electron.
            </p>
          </div>
        ) : (
          sessions.map((session) => {
            const isExpanded = expandedSessionId === session.id
            const activeTab = sessionActiveTab[session.id] || 'pedidos'

            // Filtragem de pedidos dentro da sessão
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

                {/* CONTEÚDO EXPANDIDO */}
                {isExpanded && (
                  <div className="border-t border-gray-100 dark:border-gray-800 p-5 bg-gray-50/50 dark:bg-gray-950/40 space-y-5">
                    {/* GRID DE MIGRACÃO / DETALHES DE FORMAS DE PAGAMENTO DO CAIXA */}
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

                      {/* FILTRO DE PESQUISA RÁPIDA DE PEDIDOS */}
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

                    {/* ABA 1: LISTAGEM DE PEDIDOS DO CAIXA */}
                    {activeTab === 'pedidos' && (
                      <div className="space-y-2">
                        {sessionFilteredOrders.length === 0 ? (
                          <p className="text-xs text-gray-400 text-center py-6">Nenhum pedido encontrado neste turno.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-400 uppercase tracking-wider text-[10px]">
                                  <th className="py-2.5 px-3">Pedido</th>
                                  <th className="py-2.5 px-3">Horário</th>
                                  <th className="py-2.5 px-3">Cliente / Tipo</th>
                                  <th className="py-2.5 px-3">Atendente / Garçom</th>
                                  <th className="py-2.5 px-3">Pagamento</th>
                                  <th className="py-2.5 px-3 text-right">Valor Total</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/60 font-medium">
                                {sessionFilteredOrders.map((o) => {
                                  const waiter = o.operatorName || o.user?.name || 'Balcão / Sistema'
                                  return (
                                    <tr key={o.id} className="hover:bg-white dark:hover:bg-gray-900/60 transition-colors">
                                      <td className="py-2 px-3 font-bold text-gray-900 dark:text-white">
                                        #{o.orderNumber}
                                      </td>
                                      <td className="py-2 px-3 text-gray-500">
                                        {new Date(o.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                      </td>
                                      <td className="py-2 px-3">
                                        <span className="font-bold text-gray-800 dark:text-gray-200 block">{o.customerName}</span>
                                        <span className="text-[10px] text-gray-400 uppercase font-semibold">
                                          {o.type === 'delivery' ? '🛵 Delivery' : o.comandaId ? '🍽️ Mesa' : '🛍️ Retirada'}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3">
                                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                                          👤 {waiter}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3">
                                        <span className="capitalize">{getPaymentMethodLabel(o.paymentMethod)}</span>
                                      </td>
                                      <td className="py-2 px-3 text-right font-black text-gray-900 dark:text-white">
                                        {formatCurrency(o.total)}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ABA 2: LISTAGEM DE MOVIMENTAÇÕES (ENTRADAS & SANGRIA) */}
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
                                      {t.type === 'entrada' ? (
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
                                        t.type === 'entrada' ? 'text-emerald-600' : 'text-red-600'
                                      }`}
                                    >
                                      {t.type === 'entrada' ? '+' : '-'}{formatCurrency(t.amount)}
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
          })
        )}
      </div>

      {/* SEÇÃO 3: AUDITORIA POR GARÇOM / ATENDENTE */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            Auditoria de Vendas por Garçom & Atendente
          </h2>
          <span className="text-xs text-gray-400 font-medium">Controle de produtividade e lançamentos</span>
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
                      <p className="text-[11px] text-gray-400">{item.orderCount} pedido(s) lançado(s)</p>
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
