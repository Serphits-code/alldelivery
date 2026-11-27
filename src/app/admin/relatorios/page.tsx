'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  BarChart3,
  Download,
  Layers,
  LayoutGrid,
  Printer,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { getLocalDateString } from '@/lib/date-utils'
import type { ReportChannelFilter, ReportsResponse } from '@/lib/reports'
import { OverviewTab } from '@/components/admin/reports/OverviewTab'
import { ProductsTab } from '@/components/admin/reports/ProductsTab'
import { MenuEngineeringTab } from '@/components/admin/reports/MenuEngineeringTab'
import { ChannelsUpsellTab } from '@/components/admin/reports/ChannelsUpsellTab'
import { CashierTeamTab } from '@/components/admin/reports/CashierTeamTab'
import { MissingCmvModal } from '@/components/admin/reports/MissingCmvModal'

type ActiveTab = 'overview' | 'products' | 'engineering' | 'channels' | 'cashier'
type QuickPreset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'lastMonth' | 'all' | 'custom'

function getPresetDates(preset: Exclude<QuickPreset, 'custom' | 'all'>): { from: string; to: string } {
  const now = new Date()
  const today = getLocalDateString(now)

  if (preset === 'today') return { from: today, to: today }
  if (preset === 'yesterday') {
    const y = new Date(now)
    y.setDate(y.getDate() - 1)
    const ys = getLocalDateString(y)
    return { from: ys, to: ys }
  }
  if (preset === '7d') {
    const d = new Date(now)
    d.setDate(d.getDate() - 6)
    return { from: getLocalDateString(d), to: today }
  }
  if (preset === '30d') {
    const d = new Date(now)
    d.setDate(d.getDate() - 29)
    return { from: getLocalDateString(d), to: today }
  }
  if (preset === 'month') {
    const [yy, mm] = today.split('-')
    return { from: `${yy}-${mm}-01`, to: today }
  }
  // lastMonth
  const [yyStr, mmStr] = today.split('-')
  const year = Number(yyStr)
  const month = Number(mmStr)
  const prevMonthEnd = new Date(year, month - 1, 0)
  const prevMonthStart = new Date(prevMonthEnd.getFullYear(), prevMonthEnd.getMonth(), 1)
  return { from: getLocalDateString(prevMonthStart), to: getLocalDateString(prevMonthEnd) }
}

export default function ReportsPage() {
  const { data: session, status: authStatus } = useSession()
  const role = (session?.user as { role?: string } | undefined)?.role

  const initialDates = getPresetDates('30d')
  const [preset, setPreset] = useState<QuickPreset>('30d')
  const [from, setFrom] = useState(initialDates.from)
  const [to, setTo] = useState(initialDates.to)
  const [channel, setChannel] = useState<ReportChannelFilter>('all')
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview')
  const [data, setData] = useState<ReportsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [showMissingModal, setShowMissingModal] = useState(false)

  const fetchReport = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ channel })
      if (preset === 'all') {
        params.set('period', 'all')
      } else {
        params.set('from', from)
        params.set('to', to)
      }
      const res = await fetch(`/api/admin/reports?${params.toString()}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Erro ao carregar relatórios')
      }
      const json: ReportsResponse = await res.json()
      setData(json)
      if (preset === 'all' && json.meta.from && json.meta.to) {
        setFrom(json.meta.from)
        setTo(json.meta.to)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao carregar relatórios')
    } finally {
      setLoading(false)
    }
  }, [from, to, channel, preset])

  useEffect(() => {
    if (authStatus === 'authenticated' && role === 'admin') {
      fetchReport()
    }
  }, [authStatus, role, fetchReport])

  const handleSelectPreset = (next: Exclude<QuickPreset, 'custom'>) => {
    setPreset(next)
    if (next !== 'all') {
      const range = getPresetDates(next)
      setFrom(range.from)
      setTo(range.to)
    }
  }

  const handleExportCsv = () => {
    if (!data) return
    const sep = ';'
    const lines: string[] = [
      ['Classe ABC', 'Produto', 'Categoria', 'Unidades', 'Preço Médio', 'CMV Unitário', 'Receita Total', 'CMV Total', 'Lucro Bruto', 'CMV %', 'Margem %'].join(sep),
    ]
    for (const r of data.productsReport.rows) {
      lines.push(
        [
          r.abcClass,
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.categoryName.replace(/"/g, '""')}"`,
          r.units,
          r.avgSellingPrice.toFixed(2).replace('.', ','),
          r.costPrice != null ? r.costPrice.toFixed(2).replace('.', ',') : '',
          r.totalRevenue.toFixed(2).replace('.', ','),
          r.cmvTotal.toFixed(2).replace('.', ','),
          r.hasCost ? r.grossProfit.toFixed(2).replace('.', ',') : '',
          r.cmvPct != null ? r.cmvPct.toFixed(1).replace('.', ',') : '',
          r.marginPct != null ? r.marginPct.toFixed(1).replace('.', ',') : '',
        ].join(sep)
      )
    }

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-financeiro-${data.meta.from}_a_${data.meta.to}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Planilha CSV exportada!')
  }

  if (authStatus === 'loading') {
    return <div className="p-8 text-sm text-gray-500">Carregando sessão...</div>
  }

  if (role !== 'admin') {
    return (
      <div className="card text-center py-12">
        <p className="font-semibold text-gray-900 dark:text-white">Acesso restrito a administradores</p>
      </div>
    )
  }

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Visão Geral & DRE', icon: BarChart3 },
    { id: 'products', label: 'Produtos, Lucro & ABC', icon: TrendingUp },
    { id: 'engineering', label: 'Engenharia de Cardápio', icon: LayoutGrid },
    { id: 'channels', label: 'Canais, Horários & Combos', icon: Layers },
    { id: 'cashier', label: 'Caixas & Equipe', icon: Wallet },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Relatórios Financeiros & CMV</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Análise completa de lucro real, CMV, Curva ABC, Engenharia de Cardápio e fechamentos de caixa
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={fetchReport} disabled={loading} className="btn-secondary text-xs py-2 px-3">
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} /> Atualizar
          </button>
          <button type="button" onClick={handleExportCsv} disabled={!data} className="btn-secondary text-xs py-2 px-3">
            <Download className="w-4 h-4 mr-1.5" /> Exportar CSV
          </button>
          <button type="button" onClick={() => window.print()} disabled={!data} className="btn-primary text-xs py-2 px-3">
            <Printer className="w-4 h-4 mr-1.5" /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="card p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'today' as const, label: 'Hoje' },
              { id: 'yesterday' as const, label: 'Ontem' },
              { id: '7d' as const, label: '7 dias' },
              { id: '30d' as const, label: '30 dias' },
              { id: 'month' as const, label: 'Este Mês' },
              { id: 'lastMonth' as const, label: 'Mês Passado' },
              { id: 'all' as const, label: 'Todo o Período' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  preset === p.id
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setPreset('custom')
                setFrom(e.target.value)
              }}
              className="input w-auto py-1.5 text-xs"
            />
            <span className="text-xs text-gray-400">até</span>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setPreset('custom')
                setTo(e.target.value)
              }}
              className="input w-auto py-1.5 text-xs"
            />
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as ReportChannelFilter)}
              className="input w-auto py-1.5 text-xs font-medium"
            >
              <option value="all">Todos os Canais</option>
              <option value="local">Mesas (Local)</option>
              <option value="retirada">Balcão (Retirada)</option>
              <option value="delivery">Delivery</option>
            </select>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-700 pb-2 print:hidden">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Content */}
      {loading && !data ? (
        <div className="card py-16 text-center text-sm text-gray-500 dark:text-gray-400">
          Calculando indicadores financeiros e CMV...
        </div>
      ) : data ? (
        <>
          {activeTab === 'overview' && (
            <OverviewTab
              data={data}
              showComparison={preset !== 'all'}
              onOpenMissingCmv={() => setShowMissingModal(true)}
              onRefresh={fetchReport}
            />
          )}
          {activeTab === 'products' && (
            <ProductsTab data={data} onOpenMissingCmv={() => setShowMissingModal(true)} />
          )}
          {activeTab === 'engineering' && <MenuEngineeringTab data={data} />}
          {activeTab === 'channels' && <ChannelsUpsellTab data={data} />}
          {activeTab === 'cashier' && <CashierTeamTab data={data} />}
        </>
      ) : null}

      {showMissingModal && data && (
        <MissingCmvModal
          items={data.productsReport.missingCmvSummary.topMissing}
          onClose={() => setShowMissingModal(false)}
          onSaved={fetchReport}
        />
      )}
    </div>
  )
}
