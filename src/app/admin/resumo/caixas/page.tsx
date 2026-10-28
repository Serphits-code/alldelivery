'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import toast from 'react-hot-toast'
import {
  Wallet,
  Calendar,
  Search,
  Filter,
  Eye,
  Wrench,
  TrendingUp,
  TrendingDown,
  Clock,
  User,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  X,
  RefreshCw,
  ShoppingBag,
  ArrowRightLeft,
  FileText,
  ShieldAlert,
} from 'lucide-react'
import { formatCurrency, roundMoney } from '@/lib/utils'

interface CashierTransaction {
  id: string
  type: string
  amount: number
  reason: string
  description?: string | null
  operatorName: string
  createdAt: string
}

interface CashierOrder {
  id: string
  orderNumber: number
  customerName: string
  type: string
  status: string
  paymentMethod: string
  total: number
  createdAt: string
  observations?: string | null
  comanda?: { number: number } | null
  user?: { name: string } | null
  items?: Array<{
    id: string
    quantity: number
    unitPrice: number
    product: { name: string }
    extras?: Array<{ extra: { name: string; price: number } }>
  }>
}

interface CashierSessionItem {
  id: string
  sessionNumber: number
  status: string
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
  totalOrdersValue: number
  orderCount: number
  cashSales: number
  pixSales: number
  debitSales: number
  creditSales: number
  notes?: string | null
  transactionsCount: number
}

interface DetailedCashierSession extends CashierSessionItem {
  orders: CashierOrder[]
  transactions: CashierTransaction[]
  breakdown: Record<string, { count: number; total: number }>
}

interface CashierReason {
  id: string
  type: 'entrada' | 'retirada'
  title: string
  active: boolean
}

export default function TodosOsCaixasPage() {
  const { data: session } = useSession()
  const isAdmin = (session?.user as any)?.role === 'admin'

  const [sessions, setSessions] = useState<CashierSessionItem[]>([])
  const [loading, setLoading] = useState(false)

  // Filtros
  const [operatorSearch, setOperatorSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'aberto' | 'fechado'>('all')

  // Modal Visualização
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [detailedSession, setDetailedSession] = useState<DetailedCashierSession | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [detailsTab, setDetailsTab] = useState<'resumo' | 'pedidos' | 'movimentacoes'>('resumo')

  // Modal Correção (Admin)
  const [correctionSession, setCorrectionSession] = useState<CashierSessionItem | null>(null)
  const [correctionTab, setCorrectionTab] = useState<'entrada' | 'retirada' | 'saldo'>('entrada')
  const [reasons, setReasons] = useState<CashierReason[]>([])
  const [loadingReasons, setLoadingReasons] = useState(false)

  // Form Movimentação
  const [transAmount, setTransAmount] = useState('')
  const [transReason, setTransReason] = useState('')
  const [transDesc, setTransDesc] = useState('')
  const [isSubmittingTrans, setIsSubmittingTrans] = useState(false)

  // Form Ajuste de Saldo
  const [adjustAmount, setAdjustAmount] = useState('')
  const [adjustNotes, setAdjustNotes] = useState('')
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false)

  const fetchSessions = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (operatorSearch.trim()) params.set('operator', operatorSearch.trim())
      if (startDate) params.set('startDate', startDate)
      if (endDate) params.set('endDate', endDate)
      if (statusFilter !== 'all') params.set('status', statusFilter)

      const res = await fetch(`/api/admin/cashier/sessions?${params.toString()}`)
      if (res.ok) {
        setSessions(await res.json())
      } else {
        toast.error('Erro ao carregar lista de caixas')
      }
    } catch {
      toast.error('Erro de conexão ao carregar caixas')
    } finally {
      setLoading(false)
    }
  }, [operatorSearch, startDate, endDate, statusFilter])

  useEffect(() => {
    fetchSessions()
  }, [fetchSessions])

  // Carregar detalhes de um caixa
  const handleOpenDetails = async (sessionId: string) => {
    setSelectedSessionId(sessionId)
    setLoadingDetails(true)
    setDetailsTab('resumo')
    try {
      const res = await fetch(`/api/admin/cashier/sessions?sessionId=${sessionId}`)
      if (res.ok) {
        setDetailedSession(await res.json())
      } else {
        toast.error('Erro ao carregar detalhes do caixa')
      }
    } catch {
      toast.error('Erro de conexão ao buscar caixa')
    } finally {
      setLoadingDetails(false)
    }
  }

  // Carregar motivos para modal de correção
  const fetchReasonsForCorrection = async (type: 'entrada' | 'retirada') => {
    setLoadingReasons(true)
    try {
      const res = await fetch(`/api/admin/cashier/reasons?type=${type}`)
      if (res.ok) {
        setReasons(await res.json())
      }
    } catch {
    } finally {
      setLoadingReasons(false)
    }
  }

  const handleOpenCorrection = (item: CashierSessionItem) => {
    setCorrectionSession(item)
    setCorrectionTab('entrada')
    setTransAmount('')
    setTransReason('')
    setTransDesc('')
    setAdjustAmount(item.finalAmount != null ? String(item.finalAmount) : String(item.currentCashBalance || 0))
    setAdjustNotes('')
    fetchReasonsForCorrection('entrada')
  }

  const handleSwitchCorrectionTab = (tab: 'entrada' | 'retirada' | 'saldo') => {
    setCorrectionTab(tab)
    setTransReason('')
    if (tab === 'entrada' || tab === 'retirada') {
      fetchReasonsForCorrection(tab)
    }
  }

  // Enviar correção de movimentação (Entrada / Retirada)
  const handleSubmitTransactionCorrection = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!correctionSession) return
    const amountVal = parseFloat(transAmount.replace(',', '.'))
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error('Informe um valor válido maior que zero')
      return
    }
    if (!transReason) {
      toast.error('Selecione um motivo padronizado')
      return
    }

    setIsSubmittingTrans(true)
    try {
      const res = await fetch('/api/admin/cashier/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transaction',
          sessionId: correctionSession.id,
          type: correctionTab,
          amount: amountVal,
          reason: transReason,
          description: transDesc,
        }),
      })

      const data = await res.json()
      if (res.ok) {
        toast.success(`Correção de ${correctionTab === 'entrada' ? 'Entrada' : 'Retirada'} registrada com sucesso!`)
        setTransAmount('')
        setTransDesc('')
        setTransReason('')
        setCorrectionSession(null)
        fetchSessions()
        if (selectedSessionId === correctionSession.id) {
          handleOpenDetails(correctionSession.id)
        }
      } else {
        toast.error(data.error || 'Erro ao registrar correção')
      }
    } catch {
      toast.error('Erro de conexão ao enviar correção')
    } finally {
      setIsSubmittingTrans(false)
    }
  }

  // Enviar ajuste do saldo em dinheiro
  const handleSubmitAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!correctionSession) return
    const val = parseFloat(adjustAmount.replace(',', '.'))
    if (isNaN(val) || val < 0) {
      toast.error('Informe um saldo válido (maior ou igual a zero)')
      return
    }

    setIsSubmittingAdjust(true)
    try {
      const res = await fetch('/api/admin/cashier/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust-balance',
          sessionId: correctionSession.id,
          finalAmount: val,
          notes: adjustNotes,
        }),
      })

      const data = await res.json()
      if (res.ok) {
        toast.success('Saldo em dinheiro corrigido com sucesso!')
        setCorrectionSession(null)
        fetchSessions()
        if (selectedSessionId === correctionSession.id) {
          handleOpenDetails(correctionSession.id)
        }
      } else {
        toast.error(data.error || 'Erro ao ajustar saldo')
      }
    } catch {
      toast.error('Erro de conexão ao ajustar saldo')
    } finally {
      setIsSubmittingAdjust(false)
    }
  }

  // Métricas consolidadas dos caixas filtrados
  const totalVolumeVendas = sessions.reduce((acc, s) => acc + (s.totalOrdersValue || 0), 0)
  const totalSuprimentos = sessions.reduce((acc, s) => acc + (s.totalInflows || 0), 0)
  const totalSangrias = sessions.reduce((acc, s) => acc + (s.totalOutflows || 0), 0)

  return (
    <div className="space-y-6">
      {/* NAVEGAÇÃO PRINCIPAL DAS SUBPÁGINAS DO CAIXA GERAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            Caixa Geral & Turnos
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Gestão multi-turnos, histórico de todos os caixas abertos e fechados e correções administrativas.
          </p>
        </div>

        {/* ABAS SUBPÁGINA */}
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 p-1.5 rounded-2xl">
          <Link
            href="/admin/resumo"
            className="px-4 py-2 rounded-xl text-xs font-bold transition-all text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white flex items-center gap-2"
          >
            📊 Resumo Diário
          </Link>
          <Link
            href="/admin/resumo/caixas"
            className="px-4 py-2 rounded-xl text-xs font-bold transition-all bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-400 shadow-sm flex items-center gap-2"
          >
            🗂️ Todos os Caixas
          </Link>
        </div>
      </div>

      {/* MÉTRICAS RÁPIDAS DO PERÍODO */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-gray-400 uppercase block">Caixas Listados</span>
            <span className="text-xl font-black text-gray-900 dark:text-white">{sessions.length} turnos</span>
          </div>
        </div>

        <div className="card p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-gray-400 uppercase block">Vendas dos Turnos</span>
            <span className="text-xl font-black text-blue-600 dark:text-blue-400">{formatCurrency(totalVolumeVendas)}</span>
          </div>
        </div>

        <div className="card p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-gray-400 uppercase block">Total de Entradas</span>
            <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(totalSuprimentos)}</span>
          </div>
        </div>

        <div className="card p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <TrendingDown className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-bold text-gray-400 uppercase block">Total de Retiradas</span>
            <span className="text-xl font-black text-rose-600 dark:text-rose-400">{formatCurrency(totalSangrias)}</span>
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase">
          <Filter className="w-4 h-4 text-indigo-500" /> Filtros de Pesquisa
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Busca por Operador */}
          <div>
            <label className="text-[11px] font-bold text-gray-500 block mb-1">Operador</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={operatorSearch}
                onChange={(e) => setOperatorSearch(e.target.value)}
                placeholder="Nome do operador..."
                className="input pl-9 text-xs"
              />
            </div>
          </div>

          {/* Data Inicial */}
          <div>
            <label className="text-[11px] font-bold text-gray-500 block mb-1">Abertura a partir de</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input text-xs"
            />
          </div>

          {/* Data Final */}
          <div>
            <label className="text-[11px] font-bold text-gray-500 block mb-1">Abertura até</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input text-xs"
            />
          </div>

          {/* Status */}
          <div>
            <label className="text-[11px] font-bold text-gray-500 block mb-1">Status do Turno</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="input text-xs font-bold"
            >
              <option value="all">Todos os Status</option>
              <option value="aberto">🟢 Apenas Abertos</option>
              <option value="fechado">🔒 Apenas Fechados</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={() => {
              setOperatorSearch('')
              setStartDate('')
              setEndDate('')
              setStatusFilter('all')
            }}
            className="btn-secondary text-xs px-3 py-1.5"
          >
            Limpar Filtros
          </button>
          <button
            onClick={fetchSessions}
            className="btn-primary text-xs px-4 py-1.5 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {/* TABELA DE TODOS OS CAIXAS */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-600 dark:text-gray-300 uppercase tracking-wider font-bold border-b dark:border-gray-800">
              <tr>
                <th className="p-3.5">Caixa</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Operador</th>
                <th className="p-3.5">Abertura</th>
                <th className="p-3.5">Fechamento</th>
                <th className="p-3.5 text-right">Fundo Inicial</th>
                <th className="p-3.5 text-right">Dinheiro Vendas</th>
                <th className="p-3.5 text-right">Entradas (+)</th>
                <th className="p-3.5 text-right">Retiradas (-)</th>
                <th className="p-3.5 text-right">Saldo Gaveta</th>
                <th className="p-3.5 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800 font-medium">
              {loading && sessions.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Carregando caixas...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-gray-400">
                    Nenhum caixa encontrado com os filtros selecionados.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const isOpen = s.status === 'aberto'
                  const diff = s.finalAmount != null ? roundMoney(s.finalAmount - s.expectedCash) : 0

                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      <td className="p-3.5 font-black text-indigo-600 dark:text-indigo-400">
                        #{s.sessionNumber}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isOpen
                              ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                              : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                          }`}
                        >
                          {isOpen ? <Unlock className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5" />}
                          {isOpen ? 'Aberto' : 'Fechado'}
                        </span>
                      </td>
                      <td className="p-3.5 font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-gray-400" />
                        {s.operatorName}
                      </td>
                      <td className="p-3.5 text-gray-600 dark:text-gray-300">
                        {new Date(s.openedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}{' '}
                        <span className="text-[11px] text-gray-400 font-bold">
                          {new Date(s.openedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>
                      <td className="p-3.5 text-gray-600 dark:text-gray-300">
                        {s.closedAt ? (
                          <>
                            {new Date(s.closedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}{' '}
                            <span className="text-[11px] text-gray-400 font-bold">
                              {new Date(s.closedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </>
                        ) : (
                          <span className="text-amber-500 font-bold">Em andamento</span>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-mono text-gray-700 dark:text-gray-300 font-bold">
                        {formatCurrency(s.initialAmount)}
                      </td>
                      <td className="p-3.5 text-right font-mono text-blue-600 dark:text-blue-400 font-bold">
                        {formatCurrency(s.cashSales)}
                      </td>
                      <td className="p-3.5 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        +{formatCurrency(s.totalInflows)}
                      </td>
                      <td className="p-3.5 text-right font-mono text-rose-600 dark:text-rose-400 font-bold">
                        -{formatCurrency(s.totalOutflows)}
                      </td>
                      <td className="p-3.5 text-right font-mono font-black text-sm">
                        <span className={isOpen ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-white'}>
                          {formatCurrency(s.finalAmount != null ? s.finalAmount : s.currentCashBalance)}
                        </span>
                        {!isOpen && s.finalAmount != null && Math.abs(diff) > 0.05 && (
                          <span
                            className={`block text-[10px] font-bold ${
                              diff > 0 ? 'text-emerald-500' : 'text-red-500'
                            }`}
                          >
                            {diff > 0 ? `Sobra: +${formatCurrency(diff)}` : `Falta: ${formatCurrency(diff)}`}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenDetails(s.id)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 transition flex items-center gap-1"
                            title="Visualizar Detalhes do Caixa"
                          >
                            <Eye className="w-3.5 h-3.5" /> Ver
                          </button>

                          {isAdmin && (
                            <button
                              onClick={() => handleOpenCorrection(s)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 hover:bg-amber-100 transition flex items-center gap-1"
                              title="Correção Administrativa de Caixa"
                            >
                              <Wrench className="w-3.5 h-3.5" /> Corrigir
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================== */}
      {/* MODAL: VISUALIZAR CAIXA COMPLETO                                */}
      {/* ============================================================== */}
      {selectedSessionId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 max-w-4xl w-full p-6 shadow-2xl space-y-6 my-8 max-h-[90vh] flex flex-col">
            {/* Header Modal */}
            <div className="flex items-center justify-between pb-3 border-b dark:border-gray-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black">
                  #{detailedSession?.sessionNumber || '...'}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    Caixa #{detailedSession?.sessionNumber}
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                        detailedSession?.status === 'aberto'
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {detailedSession?.status === 'aberto' ? '🟢 Aberto' : '🔒 Fechado'}
                    </span>
                  </h2>
                  <p className="text-xs text-gray-400">
                    Operador: <strong className="text-gray-700 dark:text-gray-300">{detailedSession?.operatorName}</strong> • Aberto em:{' '}
                    {detailedSession?.openedAt && new Date(detailedSession.openedAt).toLocaleString('pt-BR')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isAdmin && detailedSession && (
                  <button
                    onClick={() => handleOpenCorrection(detailedSession)}
                    className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5 text-amber-600 dark:text-amber-400"
                  >
                    <Wrench className="w-3.5 h-3.5" /> Corrigir Caixa
                  </button>
                )}
                <button
                  onClick={() => {
                    setSelectedSessionId(null)
                    setDetailedSession(null)
                  }}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {loadingDetails || !detailedSession ? (
              <div className="p-12 text-center text-gray-400">
                <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-indigo-500" />
                Carregando detalhes completos do caixa...
              </div>
            ) : (
              <div className="space-y-6 overflow-y-auto flex-1 pr-1">
                {/* CARDS RESUMO DO TURNO */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-gray-50 dark:bg-gray-800/40 p-3 rounded-2xl border dark:border-gray-800">
                    <span className="text-[10px] font-bold text-gray-400 uppercase block">Fundo Inicial</span>
                    <span className="text-base font-black text-gray-900 dark:text-white">
                      {formatCurrency(detailedSession.initialAmount)}
                    </span>
                  </div>

                  <div className="bg-gray-50 dark:bg-gray-800/40 p-3 rounded-2xl border dark:border-gray-800">
                    <span className="text-[10px] font-bold text-gray-400 uppercase block">Vendas Dinheiro</span>
                    <span className="text-base font-black text-blue-600 dark:text-blue-400">
                      {formatCurrency(detailedSession.cashSales)}
                    </span>
                  </div>

                  <div className="bg-gray-50 dark:bg-gray-800/40 p-3 rounded-2xl border dark:border-gray-800">
                    <span className="text-[10px] font-bold text-gray-400 uppercase block">Suprimentos (+)</span>
                    <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      +{formatCurrency(detailedSession.totalInflows)}
                    </span>
                  </div>

                  <div className="bg-gray-50 dark:bg-gray-800/40 p-3 rounded-2xl border dark:border-gray-800">
                    <span className="text-[10px] font-bold text-gray-400 uppercase block">Sangrias (-)</span>
                    <span className="text-base font-black text-rose-600 dark:text-rose-400">
                      -{formatCurrency(detailedSession.totalOutflows)}
                    </span>
                  </div>
                </div>

                {/* COMPARATIVO DE SALDO */}
                <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider block">
                      Saldo Calculado em Dinheiro (Gaveta)
                    </span>
                    <span className="text-2xl font-black text-indigo-900 dark:text-indigo-200">
                      {formatCurrency(detailedSession.currentCashBalance)}
                    </span>
                  </div>

                  {detailedSession.finalAmount != null && (
                    <div className="text-right">
                      <span className="text-[11px] font-extrabold text-gray-500 uppercase tracking-wider block">
                        Saldo Apurado na Contagem Física
                      </span>
                      <span className="text-2xl font-black text-gray-900 dark:text-white">
                        {formatCurrency(detailedSession.finalAmount)}
                      </span>
                      {Math.abs(detailedSession.finalAmount - detailedSession.expectedCash) > 0.05 && (
                        <span
                          className={`text-xs font-black block mt-0.5 ${
                            detailedSession.finalAmount > detailedSession.expectedCash
                              ? 'text-emerald-600'
                              : 'text-red-600'
                          }`}
                        >
                          {detailedSession.finalAmount > detailedSession.expectedCash
                            ? `Sobra: +${formatCurrency(detailedSession.finalAmount - detailedSession.expectedCash)}`
                            : `Falta: ${formatCurrency(detailedSession.finalAmount - detailedSession.expectedCash)}`}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* ABAS INTERNAS: PEDIDOS vs MOVIMENTAÇÕES */}
                <div className="flex items-center gap-2 border-b dark:border-gray-800 pb-2">
                  <button
                    onClick={() => setDetailsTab('resumo')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      detailsTab === 'resumo'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    📊 Vendas por Pagamento
                  </button>
                  <button
                    onClick={() => setDetailsTab('pedidos')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      detailsTab === 'pedidos'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" /> Pedidos do Turno ({detailedSession.orders.length})
                  </button>
                  <button
                    onClick={() => setDetailsTab('movimentacoes')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      detailsTab === 'movimentacoes'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" /> Entradas & Sangrias ({detailedSession.transactions.length})
                  </button>
                </div>

                {/* CONTEÚDO DA ABA: VENDAS POR PAGAMENTO */}
                {detailsTab === 'resumo' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="card p-3 border dark:border-gray-800">
                      <span className="text-[10px] font-bold text-gray-400 block uppercase">💵 Dinheiro</span>
                      <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(detailedSession.cashSales)}
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        {detailedSession.breakdown?.dinheiro?.count || 0} pedidos
                      </span>
                    </div>

                    <div className="card p-3 border dark:border-gray-800">
                      <span className="text-[10px] font-bold text-gray-400 block uppercase">⚡ PIX</span>
                      <span className="text-lg font-black text-cyan-600 dark:text-cyan-400">
                        {formatCurrency(detailedSession.pixSales)}
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        {detailedSession.breakdown?.pix?.count || 0} pedidos
                      </span>
                    </div>

                    <div className="card p-3 border dark:border-gray-800">
                      <span className="text-[10px] font-bold text-gray-400 block uppercase">💳 Cartão Débito</span>
                      <span className="text-lg font-black text-blue-600 dark:text-blue-400">
                        {formatCurrency(detailedSession.debitSales)}
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        {detailedSession.breakdown?.cartao_debito?.count || 0} pedidos
                      </span>
                    </div>

                    <div className="card p-3 border dark:border-gray-800">
                      <span className="text-[10px] font-bold text-gray-400 block uppercase">💳 Cartão Crédito</span>
                      <span className="text-lg font-black text-purple-600 dark:text-purple-400">
                        {formatCurrency(detailedSession.creditSales)}
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        {detailedSession.breakdown?.cartao_credito?.count || 0} pedidos
                      </span>
                    </div>
                  </div>
                )}

                {/* CONTEÚDO DA ABA: PEDIDOS */}
                {detailsTab === 'pedidos' && (
                  <div className="border dark:border-gray-800 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 uppercase font-bold text-[10px]">
                        <tr>
                          <th className="p-2.5">Pedido</th>
                          <th className="p-2.5">Horário</th>
                          <th className="p-2.5">Cliente</th>
                          <th className="p-2.5">Canal</th>
                          <th className="p-2.5">Pagamento</th>
                          <th className="p-2.5 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {detailedSession.orders.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-gray-400">
                              Nenhum pedido processado neste turno.
                            </td>
                          </tr>
                        ) : (
                          detailedSession.orders.map((o) => (
                            <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                              <td className="p-2.5 font-bold text-indigo-600">#{o.orderNumber}</td>
                              <td className="p-2.5 text-gray-400">
                                {new Date(o.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                              </td>
                              <td className="p-2.5 font-medium text-gray-900 dark:text-white">
                                {o.customerName || 'Cliente Balcão'}
                              </td>
                              <td className="p-2.5">
                                <span className="badge bg-gray-100 dark:bg-gray-800 text-[10px]">
                                  {o.type === 'delivery' ? '🛵 Delivery' : o.comanda ? `🍽️ Mesa #${o.comanda.number}` : '⚡ Balcão'}
                                </span>
                              </td>
                              <td className="p-2.5 uppercase font-bold text-[10px] text-gray-500">
                                {o.paymentMethod.replace('_', ' ')}
                              </td>
                              <td className="p-2.5 text-right font-black font-mono">
                                {formatCurrency(o.total)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* CONTEÚDO DA ABA: MOVIMENTAÇÕES */}
                {detailsTab === 'movimentacoes' && (
                  <div className="border dark:border-gray-800 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 uppercase font-bold text-[10px]">
                        <tr>
                          <th className="p-2.5">Tipo</th>
                          <th className="p-2.5">Horário</th>
                          <th className="p-2.5">Motivo</th>
                          <th className="p-2.5">Justificativa / Descrição</th>
                          <th className="p-2.5">Operador</th>
                          <th className="p-2.5 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {detailedSession.transactions.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-gray-400">
                              Nenhuma movimentação avulsa registrada neste turno.
                            </td>
                          </tr>
                        ) : (
                          detailedSession.transactions.map((t) => {
                            const isEntrada = String(t.type || '').toLowerCase().trim() === 'entrada'
                            return (
                              <tr key={t.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
                                <td className="p-2.5">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                                      isEntrada
                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400'
                                    }`}
                                  >
                                    {isEntrada ? '+ Entrada' : '- Sangria'}
                                  </span>
                                </td>
                                <td className="p-2.5 text-gray-400">
                                  {new Date(t.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </td>
                                <td className="p-2.5 font-bold text-gray-900 dark:text-white">{t.reason}</td>
                                <td className="p-2.5 text-gray-500 max-w-xs truncate">{t.description || '—'}</td>
                                <td className="p-2.5 font-medium text-gray-600 dark:text-gray-300">{t.operatorName}</td>
                                <td
                                  className={`p-2.5 text-right font-black font-mono ${
                                    isEntrada ? 'text-emerald-600' : 'text-rose-600'
                                  }`}
                                >
                                  {isEntrada ? '+' : '-'}{formatCurrency(t.amount)}
                                </td>
                              </tr>
                            )
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* NOTAS DE AUDITORIA */}
                {detailedSession.notes && (
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-2xl border dark:border-gray-800">
                    <span className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1 mb-1">
                      <FileText className="w-3.5 h-3.5" /> Histórico de Observações & Auditoria
                    </span>
                    <pre className="text-xs text-gray-700 dark:text-gray-300 font-sans whitespace-pre-wrap">
                      {detailedSession.notes}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: CORREÇÃO DE CAIXA (ADMINISTRADOR)                       */}
      {/* ============================================================== */}
      {correctionSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 max-w-md w-full p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b dark:border-gray-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    Correção de Caixa #{correctionSession.sessionNumber}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    Operador: {correctionSession.operatorName} • {correctionSession.status === 'aberto' ? '🟢 Aberto' : '🔒 Fechado'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCorrectionSession(null)}
                className="p-1 rounded-xl text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* AVISO DE AUDITORIA */}
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/40 p-2.5 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2 font-medium">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Ação restrita a Administradores. Todas as operações são registradas na auditoria com seu usuário.
              </span>
            </div>

            {/* ABAS DO MODAL DE CORREÇÃO */}
            <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl text-xs font-bold">
              <button
                onClick={() => handleSwitchCorrectionTab('entrada')}
                className={`flex-1 py-1.5 rounded-lg transition ${
                  correctionTab === 'entrada' ? 'bg-emerald-600 text-white shadow-sm' : 'text-gray-500'
                }`}
              >
                ➕ Entrada
              </button>
              <button
                onClick={() => handleSwitchCorrectionTab('retirada')}
                className={`flex-1 py-1.5 rounded-lg transition ${
                  correctionTab === 'retirada' ? 'bg-rose-600 text-white shadow-sm' : 'text-gray-500'
                }`}
              >
                ➖ Sangria
              </button>
              <button
                onClick={() => handleSwitchCorrectionTab('saldo')}
                className={`flex-1 py-1.5 rounded-lg transition ${
                  correctionTab === 'saldo' ? 'bg-indigo-600 text-white shadow-sm' : 'text-gray-500'
                }`}
              >
                💵 Ajustar Saldo
              </button>
            </div>

            {/* FORMULÁRIO DE ENTRADA / RETIRADA */}
            {(correctionTab === 'entrada' || correctionTab === 'retirada') && (
              <form onSubmit={handleSubmitTransactionCorrection} className="space-y-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Valor da Operação (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={transAmount}
                    onChange={(e) => setTransAmount(e.target.value)}
                    placeholder="0,00"
                    className="input font-mono font-bold text-base"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Motivo Padronizado de {correctionTab === 'entrada' ? 'Entrada' : 'Retirada'} *
                  </label>
                  <select
                    value={transReason}
                    onChange={(e) => setTransReason(e.target.value)}
                    className="input text-xs font-medium"
                    required
                  >
                    <option value="">Selecione um motivo...</option>
                    {reasons.map((r) => (
                      <option key={r.id} value={r.title}>
                        {r.title}
                      </option>
                    ))}
                    <option value="Ajuste / Correção de Caixa">Ajuste / Correção de Caixa</option>
                    <option value="Outro">Outro Motivo</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Justificativa / Descrição da Correção
                  </label>
                  <textarea
                    rows={2}
                    value={transDesc}
                    onChange={(e) => setTransDesc(e.target.value)}
                    placeholder="Ex: Correção de valor lançado a menor no balcão..."
                    className="input text-xs"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCorrectionSession(null)}
                    className="btn-secondary flex-1 py-2 text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingTrans}
                    className={`flex-1 py-2 text-xs font-bold text-white rounded-xl shadow-md transition ${
                      correctionTab === 'entrada'
                        ? 'bg-emerald-600 hover:bg-emerald-500'
                        : 'bg-rose-600 hover:bg-rose-500'
                    }`}
                  >
                    {isSubmittingTrans ? 'Processando...' : `Confirmar ${correctionTab === 'entrada' ? 'Entrada' : 'Sangria'}`}
                  </button>
                </div>
              </form>
            )}

            {/* FORMULÁRIO DE AJUSTE DIRETO DO SALDO EM DINHEIRO */}
            {correctionTab === 'saldo' && (
              <form onSubmit={handleSubmitAdjustBalance} className="space-y-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Novo Saldo Físico Apurado em Dinheiro (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    placeholder="0,00"
                    className="input font-mono font-bold text-base"
                    required
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    Saldo atual calculado pelo sistema: <strong>{formatCurrency(correctionSession.expectedCash || correctionSession.currentCashBalance)}</strong>
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                    Justificativa da Retificação *
                  </label>
                  <textarea
                    rows={3}
                    value={adjustNotes}
                    onChange={(e) => setAdjustNotes(e.target.value)}
                    placeholder="Ex: Recontagem física realizada pelo gerente após conferência de envelopes..."
                    className="input text-xs"
                    required
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCorrectionSession(null)}
                    className="btn-secondary flex-1 py-2 text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingAdjust}
                    className="btn-primary flex-1 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-500"
                  >
                    {isSubmittingAdjust ? 'Atualizando...' : 'Retificar Saldo'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
