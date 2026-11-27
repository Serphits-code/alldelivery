'use client'

import { useMemo, useState } from 'react'
import { Bar, Doughnut, Line } from 'react-chartjs-2'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  Percent,
  Settings2,
  ShoppingBag,
  TrendingUp,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'
import '@/components/admin/reports/ChartSetup'
import { calcDeltaPct, formatBRL, formatPct } from '@/components/admin/reports/ChartSetup'
import type { DailySeriesPoint, ReportsResponse } from '@/lib/reports'

interface Props {
  data: ReportsResponse
  showComparison: boolean
  onOpenMissingCmv: () => void
  onRefresh: () => void
}

type SeriesGranularity = 'daily' | 'weekly' | 'monthly'

function getWeekStart(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const day = dt.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day // Monday start
  dt.setUTCDate(dt.getUTCDate() + diff)
  const yy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(dt.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function aggregateSeries(daily: DailySeriesPoint[], granularity: SeriesGranularity): DailySeriesPoint[] {
  if (granularity === 'daily') return daily

  const buckets = new Map<string, DailySeriesPoint>()
  for (const pt of daily) {
    const key = granularity === 'monthly' ? pt.date.slice(0, 7) : getWeekStart(pt.date)
    const label =
      granularity === 'monthly'
        ? `${pt.date.slice(5, 7)}/${pt.date.slice(0, 4)}`
        : `Sem ${key.slice(8, 10)}/${key.slice(5, 7)}`
    const cur = buckets.get(key) || {
      date: key,
      label,
      orders: 0,
      productRevenue: 0,
      deliveryFees: 0,
      totalRevenue: 0,
      cmvTotal: 0,
      coveredRevenue: 0,
      grossProfit: 0,
      avgTicket: 0,
    }
    cur.orders += pt.orders
    cur.productRevenue += pt.productRevenue
    cur.deliveryFees += pt.deliveryFees
    cur.totalRevenue += pt.totalRevenue
    cur.cmvTotal += pt.cmvTotal
    cur.coveredRevenue += pt.coveredRevenue
    cur.grossProfit += pt.grossProfit
    buckets.set(key, cur)
  }

  return Array.from(buckets.values()).map((b) => ({
    ...b,
    avgTicket: b.orders > 0 ? b.totalRevenue / b.orders : 0,
  }))
}

function DeltaBadge({ current, previous, invert = false }: { current: number; previous: number; invert?: boolean }) {
  const delta = calcDeltaPct(current, previous)
  if (delta === null) return null
  const positive = delta >= 0
  const good = invert ? !positive : positive
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded-full ${
        good
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
          : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
      }`}
    >
      {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {Math.abs(delta).toFixed(1).replace('.', ',')}%
    </span>
  )
}

export function OverviewTab({ data, showComparison, onOpenMissingCmv, onRefresh }: Props) {
  const { kpis, dre, paymentBreakdown, channelBreakdown, dailySeries, categoryBreakdown } = data.overview
  const [granularity, setGranularity] = useState<SeriesGranularity>('daily')
  const [editingFees, setEditingFees] = useState(false)
  const [debitInput, setDebitInput] = useState(String(data.meta.debitFeePct))
  const [creditInput, setCreditInput] = useState(String(data.meta.creditFeePct))
  const [savingFees, setSavingFees] = useState(false)

  const groupedSeries = useMemo(() => aggregateSeries(dailySeries, granularity), [dailySeries, granularity])

  const evolutionChartData = useMemo(
    () => ({
      labels: groupedSeries.map((d) => d.label),
      datasets: [
        {
          label: 'Faturamento Produtos (R$)',
          data: groupedSeries.map((d) => d.productRevenue),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.14)',
          fill: true,
          tension: 0.25,
        },
        {
          label: 'CMV Cadastrado (R$)',
          data: groupedSeries.map((d) => d.cmvTotal),
          borderColor: '#f97316',
          backgroundColor: 'rgba(249, 115, 22, 0.1)',
          fill: false,
          tension: 0.25,
        },
        {
          label: 'Lucro Bruto (itens c/ CMV)',
          data: groupedSeries.map((d) => d.grossProfit),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.15)',
          fill: false,
          tension: 0.25,
        },
      ],
    }),
    [groupedSeries]
  )

  const channelChartData = useMemo(
    () => ({
      labels: ['Mesas (Local)', 'Balcão (Retirada)', 'Delivery'],
      datasets: [
        {
          data: [channelBreakdown.local.revenue, channelBreakdown.retirada.revenue, channelBreakdown.delivery.revenue],
          backgroundColor: ['#f59e0b', '#3b82f6', '#10b981'],
          borderWidth: 0,
        },
      ],
    }),
    [channelBreakdown]
  )

  const paymentChartData = useMemo(
    () => ({
      labels: ['PIX', 'Dinheiro', 'Cartão Débito', 'Cartão Crédito'],
      datasets: [
        {
          data: [
            paymentBreakdown.pix?.revenue || 0,
            paymentBreakdown.dinheiro?.revenue || 0,
            paymentBreakdown.cartao_debito?.revenue || 0,
            paymentBreakdown.cartao_credito?.revenue || 0,
          ],
          backgroundColor: ['#14b8a6', '#22c55e', '#6366f1', '#ec4899'],
          borderWidth: 0,
        },
      ],
    }),
    [paymentBreakdown]
  )

  const categoryChartData = useMemo(
    () => ({
      labels: categoryBreakdown.map((c) => c.name),
      datasets: [
        {
          label: 'Receita (R$)',
          data: categoryBreakdown.map((c) => c.revenue),
          backgroundColor: '#3b82f6',
          borderRadius: 6,
        },
        {
          label: 'Lucro Bruto c/ CMV (R$)',
          data: categoryBreakdown.map((c) => c.grossProfitOnCovered),
          backgroundColor: '#10b981',
          borderRadius: 6,
        },
      ],
    }),
    [categoryBreakdown]
  )

  const handleSaveCardFees = async () => {
    const d = Number(debitInput.replace(',', '.'))
    const c = Number(creditInput.replace(',', '.'))
    if (!Number.isFinite(d) || d < 0 || d > 100 || !Number.isFinite(c) || c < 0 || c > 100) {
      toast.error('Informe percentuais válidos entre 0 e 100')
      return
    }
    setSavingFees(true)
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          card_debit_fee_pct: d.toFixed(2),
          card_credit_fee_pct: c.toFixed(2),
        }),
      })
      if (!res.ok) throw new Error('Falha ao salvar taxas')
      toast.success('Taxas de cartão atualizadas!')
      setEditingFees(false)
      onRefresh()
    } catch {
      toast.error('Erro ao salvar taxas')
    } finally {
      setSavingFees(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Faturamento Bruto Total
              </p>
              <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatBRL(kpis.totalSales)}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Produtos: {formatBRL(kpis.productRevenue)} · Entregas: {formatBRL(kpis.deliveryFees)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <DollarSign className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              {showComparison && <DeltaBadge current={kpis.totalSales} previous={kpis.prevTotalSales} />}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                CMV Total (Custo Cadastrado)
              </p>
              <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatBRL(kpis.cmvTotal)}</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                CMV médio sobre itens c/ custo: <strong>{formatPct(kpis.cmvPct)}</strong>
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="p-2 rounded-lg bg-orange-100 dark:bg-orange-900/30">
                <Percent className="w-5 h-5 text-orange-600 dark:text-orange-400" />
              </div>
              {showComparison && <DeltaBadge current={kpis.cmvTotal} previous={kpis.prevCmvTotal} invert />}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Lucro Bruto (Itens com CMV)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatBRL(kpis.grossProfitOnCovered)}
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Margem Bruta: <strong>{formatPct(kpis.grossMarginPct)}</strong> · Base coberta:{' '}
                {formatBRL(kpis.coveredRevenue)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/30">
                <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              {showComparison && (
                <DeltaBadge current={kpis.grossProfitOnCovered} previous={kpis.prevGrossProfitOnCovered} />
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Pedidos & Ticket Médio
              </p>
              <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {kpis.orderCount.toLocaleString('pt-BR')} <span className="text-base font-medium text-gray-500">pedidos</span>
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Ticket Médio: <strong>{formatBRL(kpis.avgTicket)}</strong> · {kpis.avgItemsPerOrder.toFixed(2).replace('.', ',')}{' '}
                itens/pedido
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
                <ShoppingBag className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              </div>
              {showComparison && <DeltaBadge current={kpis.avgTicket} previous={kpis.prevAvgTicket} />}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Cancelamentos
              </p>
              <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
                {kpis.canceledCount} <span className="text-sm font-normal text-gray-500">({formatPct(kpis.cancellationRate)})</span>
              </p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Valor cancelado: {formatBRL(kpis.canceledRevenue)}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30">
              <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
          </div>
        </div>

        <div className="card">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Cobertura de CMV na Receita
              </p>
              <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">{formatPct(kpis.cmvCoveragePct)}</p>
              <div className="mt-2 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                <div
                  className={`h-full rounded-full ${kpis.cmvCoveragePct >= 90 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  style={{ width: `${Math.min(100, Math.max(4, kpis.cmvCoveragePct))}%` }}
                />
              </div>
              {kpis.cmvCoveragePct < 99.5 && (
                <button
                  type="button"
                  onClick={onOpenMissingCmv}
                  className="mt-2 text-xs font-semibold text-primary-600 hover:text-primary-700 dark:text-primary-400 underline"
                >
                  Cadastrar custos faltantes ({data.productsReport.missingCmvSummary.withoutCmvCount} itens) →
                </button>
              )}
            </div>
            <div
              className={`p-2 rounded-lg ${
                kpis.cmvCoveragePct >= 90
                  ? 'bg-emerald-100 dark:bg-emerald-900/30'
                  : 'bg-amber-100 dark:bg-amber-900/30'
              }`}
            >
              {kpis.cmvCoveragePct >= 90 ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Evolução Diária / Semanal / Mensal + DRE */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                Evolução: Faturamento × CMV × Lucro Bruto
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {data.meta.operatingDaysCount} dias operacionais no período selecionado
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              {[
                { id: 'daily' as const, label: 'Diário' },
                { id: 'weekly' as const, label: 'Semanal' },
                { id: 'monthly' as const, label: 'Mensal' },
              ].map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGranularity(g.id)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    granularity === g.id
                      ? 'bg-primary-600 text-white'
                      : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[320px]">
            {groupedSeries.length > 0 ? (
              <Line
                data={evolutionChartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  interaction: { mode: 'index', intersect: false },
                  plugins: {
                    legend: { position: 'top' },
                    tooltip: {
                      callbacks: {
                        label: (ctx) => `${ctx.dataset.label}: ${formatBRL(Number(ctx.parsed.y || 0))}`,
                      },
                    },
                  },
                  scales: {
                    y: {
                      ticks: {
                        callback: (val) => formatBRL(Number(val)),
                      },
                    },
                  },
                }}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-gray-500">
                Sem movimentação no período selecionado.
              </div>
            )}
          </div>
        </div>

        {/* DRE Simplificado */}
        <div className="card">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">DRE Simplificado</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">Demonstrativo gerencial do período</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDebitInput(String(data.meta.debitFeePct))
                setCreditInput(String(data.meta.creditFeePct))
                setEditingFees((v) => !v)
              }}
              className="btn-secondary text-xs py-1.5 px-2.5"
            >
              <Settings2 className="w-3.5 h-3.5 mr-1" /> Taxas Cartão
            </button>
          </div>

          {editingFees && (
            <div className="mb-4 p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/70 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Débito (%)</label>
                  <input
                    type="text"
                    value={debitInput}
                    onChange={(e) => setDebitInput(e.target.value)}
                    className="input py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 dark:text-gray-300">Crédito (%)</label>
                  <input
                    type="text"
                    value={creditInput}
                    onChange={(e) => setCreditInput(e.target.value)}
                    className="input py-1 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingFees(false)} className="btn-secondary text-xs py-1 px-2">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveCardFees}
                  disabled={savingFees}
                  className="btn-primary text-xs py-1 px-2"
                >
                  {savingFees ? 'Salvando...' : 'Salvar Taxas'}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">(+) Receita de Produtos</span>
              <span className="font-semibold text-gray-900 dark:text-white">{formatBRL(dre.grossProductRevenue)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">(+) Taxas de Entrega</span>
              <span className="font-medium text-gray-900 dark:text-white">{formatBRL(dre.deliveryFees)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t dark:border-gray-700 font-semibold">
              <span className="text-gray-800 dark:text-gray-200">(=) Receita Bruta Total</span>
              <span className="text-gray-900 dark:text-white">{formatBRL(dre.grossTotalRevenue)}</span>
            </div>
            <div className="flex justify-between text-orange-600 dark:text-orange-400">
              <span>(-) CMV Produtos ({formatPct(dre.cmvCoveragePct)} cob.)</span>
              <span>-{formatBRL(dre.cmvProducts)}</span>
            </div>
            {dre.cmvExtras > 0 && (
              <div className="flex justify-between text-orange-600 dark:text-orange-400">
                <span>(-) CMV Adicionais</span>
                <span>-{formatBRL(dre.cmvExtras)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t dark:border-gray-700">
              <span className="font-medium text-gray-800 dark:text-gray-200">(=) Saldo após CMV cadastrado</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {formatBRL(dre.grossTotalRevenue - dre.cmvTotal)}
              </span>
            </div>
            <div className="flex justify-between text-gray-600 dark:text-gray-400 text-xs">
              <span>(-) Taxa Débito ({formatPct(dre.debitFeePct, 2)} s/ {formatBRL(dre.debitRevenue)})</span>
              <span>-{formatBRL(dre.debitFeeAmount)}</span>
            </div>
            <div className="flex justify-between text-gray-600 dark:text-gray-400 text-xs">
              <span>(-) Taxa Crédito ({formatPct(dre.creditFeePct, 2)} s/ {formatBRL(dre.creditRevenue)})</span>
              <span>-{formatBRL(dre.creditFeeAmount)}</span>
            </div>
            <div className="flex justify-between text-red-600 dark:text-red-400">
              <span>(-) Despesas Operacionais do Caixa</span>
              <span>-{formatBRL(dre.cashierExpenses)}</span>
            </div>
            <div className="flex justify-between pt-3 border-t-2 dark:border-gray-600 text-base font-bold">
              <span className="text-gray-900 dark:text-white">(=) Resultado Estimado</span>
              <span className={dre.estimatedNetResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}>
                {formatBRL(dre.estimatedNetResult)}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed pt-1">
              Margem líquida estimada: <strong>{formatPct(dre.estimatedNetMarginPct)}</strong>.{' '}
              {dre.cmvCoveragePct < 99.5
                ? `Atenção: ${formatPct(100 - dre.cmvCoveragePct)} da receita de produtos ainda não tem CMV cadastrado.`
                : '100% da receita de produtos coberta por CMV.'}{' '}
              {dre.cashierSangrias > 0 && `Sangrias/câmbio (${formatBRL(dre.cashierSangrias)}) não entram como despesa.`}
            </p>
          </div>
        </div>
      </div>

      {/* Canais, Pagamentos & Categorias */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4">Receita por Canal</h3>
          <div className="h-[220px]">
            <Doughnut
              data={channelChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom' },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => `${ctx.label}: ${formatBRL(Number(ctx.parsed || 0))}`,
                    },
                  },
                },
              }}
            />
          </div>
          <div className="mt-4 space-y-2 text-xs border-t dark:border-gray-700 pt-3">
            {[
              { key: 'local' as const, label: 'Mesas (Local)' },
              { key: 'retirada' as const, label: 'Balcão (Retirada)' },
              { key: 'delivery' as const, label: 'Delivery' },
            ].map((ch) => {
              const info = channelBreakdown[ch.key]
              return (
                <div key={ch.key} className="flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-400">
                    {ch.label} ({info.count} ped. · TM {formatBRL(info.avgTicket)})
                  </span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {formatBRL(info.revenue)} ({formatPct(info.pctRevenue)})
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4">Formas de Pagamento</h3>
          <div className="h-[220px]">
            <Doughnut
              data={paymentChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom' },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => `${ctx.label}: ${formatBRL(Number(ctx.parsed || 0))}`,
                    },
                  },
                },
              }}
            />
          </div>
          <div className="mt-4 space-y-2 text-xs border-t dark:border-gray-700 pt-3">
            {[
              { key: 'pix', label: 'PIX' },
              { key: 'dinheiro', label: 'Dinheiro' },
              { key: 'cartao_debito', label: 'Cartão de Débito' },
              { key: 'cartao_credito', label: 'Cartão de Crédito' },
            ].map((pm) => {
              const info = paymentBreakdown[pm.key] || { count: 0, revenue: 0, pct: 0 }
              return (
                <div key={pm.key} className="flex items-center justify-between">
                  <span className="text-gray-600 dark:text-gray-400">
                    {pm.label} ({info.count} baixas)
                  </span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {formatBRL(info.revenue)} ({formatPct(info.pct)})
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4">Faturamento & Lucro por Categoria</h3>
          <div className="h-[220px]">
            <Bar
              data={categoryChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom' },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => `${ctx.dataset.label}: ${formatBRL(Number(ctx.parsed.y || 0))}`,
                    },
                  },
                },
                scales: {
                  y: {
                    ticks: {
                      callback: (v) => formatBRL(Number(v)),
                    },
                  },
                },
              }}
            />
          </div>
          <div className="mt-4 space-y-1.5 text-xs border-t dark:border-gray-700 pt-3 max-h-36 overflow-y-auto">
            {categoryBreakdown.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2">
                <span className="text-gray-600 dark:text-gray-400 truncate">
                  {c.name} ({c.units} un.)
                </span>
                <span className="font-semibold text-gray-900 dark:text-white whitespace-nowrap">
                  {formatBRL(c.revenue)} ·{' '}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {c.marginPct != null ? `Marg ${formatPct(c.marginPct)}` : 'Sem CMV'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
