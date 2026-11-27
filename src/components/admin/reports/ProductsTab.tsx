'use client'

import { useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import { AlertCircle, ArrowUpDown, Calculator, Search } from 'lucide-react'
import '@/components/admin/reports/ChartSetup'
import { formatBRL, formatPct } from '@/components/admin/reports/ChartSetup'
import type { ProductReportRow, ReportsResponse } from '@/lib/reports'

interface Props {
  data: ReportsResponse
  onOpenMissingCmv: () => void
}

type SortKey = 'totalRevenue' | 'grossProfit' | 'units' | 'cmvPct' | 'marginPct' | 'unitProfit'
type TopChartMode = 'profit' | 'revenue' | 'cmvPct'

export function ProductsTab({ data, onOpenMissingCmv }: Props) {
  const { rows, extrasRows, missingCmvSummary } = data.productsReport
  const [viewMode, setViewMode] = useState<'products' | 'extras'>('products')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [abcFilter, setAbcFilter] = useState<'' | 'A' | 'B' | 'C'>('')
  const [onlyWithCmv, setOnlyWithCmv] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('totalRevenue')
  const [sortAsc, setSortAsc] = useState(false)
  const [chartMode, setChartMode] = useState<TopChartMode>('profit')
  const [targetCmvPct, setTargetCmvPct] = useState('45')

  const filteredProducts = useMemo(() => {
    return rows
      .filter((r) => {
        if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false
        if (categoryId && r.categoryId !== categoryId) return false
        if (abcFilter && r.abcClass !== abcFilter) return false
        if (onlyWithCmv && !r.hasCost) return false
        return true
      })
      .sort((a, b) => {
        const av = (a[sortKey] ?? -Infinity) as number
        const bv = (b[sortKey] ?? -Infinity) as number
        return sortAsc ? av - bv : bv - av
      })
  }, [rows, search, categoryId, abcFilter, onlyWithCmv, sortKey, sortAsc])

  const top10Chart = useMemo(() => {
    const base = rows.filter((r) => (!categoryId || r.categoryId === categoryId) && r.units > 0)
    let sorted: ProductReportRow[] = []
    if (chartMode === 'profit') {
      sorted = base.filter((r) => r.hasCost).sort((a, b) => b.grossProfit - a.grossProfit).slice(0, 10)
    } else if (chartMode === 'revenue') {
      sorted = [...base].sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 10)
    } else {
      sorted = base
        .filter((r) => r.hasCost && r.cmvPct != null)
        .sort((a, b) => (b.cmvPct || 0) - (a.cmvPct || 0))
        .slice(0, 10)
    }

    return {
      labels: sorted.map((r) => r.name),
      datasets: [
        {
          label:
            chartMode === 'profit'
              ? 'Lucro Bruto Total (R$)'
              : chartMode === 'revenue'
                ? 'Faturamento Total (R$)'
                : 'CMV (%) — Alerta de Custo',
          data: sorted.map((r) =>
            chartMode === 'profit' ? r.grossProfit : chartMode === 'revenue' ? r.totalRevenue : r.cmvPct || 0
          ),
          backgroundColor:
            chartMode === 'profit' ? '#10b981' : chartMode === 'revenue' ? '#3b82f6' : '#ef4444',
          borderRadius: 6,
        },
      ],
    }
  }, [rows, categoryId, chartMode])

  const parsedTargetCmv = Number(targetCmvPct.replace(',', '.'))
  const simulatorItems = useMemo(() => {
    if (!Number.isFinite(parsedTargetCmv) || parsedTargetCmv <= 5 || parsedTargetCmv >= 95) return []
    return rows
      .filter((r) => r.hasCost && r.costPrice != null && r.units > 0 && (!categoryId || r.categoryId === categoryId))
      .map((r) => {
        const cost = r.costPrice as number
        const suggestedPrice = cost / (parsedTargetCmv / 100)
        const diffPerUnit = suggestedPrice - r.currentPrice
        const monthlyGain = diffPerUnit * r.units
        return {
          ...r,
          suggestedPrice,
          diffPerUnit,
          monthlyGain,
        }
      })
      .filter((r) => r.diffPerUnit > 0.2)
      .sort((a, b) => b.monthlyGain - a.monthlyGain)
  }, [rows, parsedTargetCmv, categoryId])

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc)
    else {
      setSortKey(key)
      setSortAsc(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Missing CMV Banner */}
      {missingCmvSummary.withoutCmvCount > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                {missingCmvSummary.withCmvCount} de {missingCmvSummary.totalProducts} produtos têm CMV cadastrado
              </p>
              <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                Ainda existem {formatBRL(missingCmvSummary.uncoveredRevenue)} em vendas ({missingCmvSummary.uncoveredUnits} un.)
                sem custo informado. Preencha os campeões de bebidas, doces e salgados para ver 100% do lucro real.
              </p>
            </div>
          </div>
          <button type="button" onClick={onOpenMissingCmv} className="btn-primary text-xs py-2 px-3">
            Preencher Custos Faltantes
          </button>
        </div>
      )}

      {/* Top 10 Chart + Price Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Top 10 Produtos</h2>
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              {[
                { id: 'profit' as const, label: 'Maior Lucro (R$)' },
                { id: 'revenue' as const, label: 'Maior Receita (R$)' },
                { id: 'cmvPct' as const, label: 'Maior CMV (%)' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    chartMode === m.id
                      ? 'bg-primary-600 text-white'
                      : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[320px]">
            {top10Chart.labels.length > 0 ? (
              <Bar
                data={top10Chart}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { display: false },
                    tooltip: {
                      callbacks: {
                        label: (ctx) =>
                          chartMode === 'cmvPct'
                            ? `CMV: ${formatPct(Number(ctx.parsed.x || 0))}`
                            : formatBRL(Number(ctx.parsed.x || 0)),
                      },
                    },
                  },
                  scales: {
                    x: {
                      ticks: {
                        callback: (v) => (chartMode === 'cmvPct' ? `${v}%` : formatBRL(Number(v))),
                      },
                    },
                  },
                }}
              />
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-gray-500">
                Sem dados suficientes para este filtro.
              </div>
            )}
          </div>
        </div>

        {/* Simulador de CMV Alvo */}
        <div className="card flex flex-col">
          <div className="flex items-center gap-2 mb-2">
            <Calculator className="w-5 h-5 text-primary-600" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Simulador de Precificação</h2>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Defina uma meta de CMV (%) para identificar itens com margem apertada e o preço sugerido no novo cardápio.
          </p>
          <div className="flex items-center gap-2 mb-3">
            <label className="text-xs font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">CMV Alvo (%):</label>
            <input
              type="text"
              value={targetCmvPct}
              onChange={(e) => setTargetCmvPct(e.target.value)}
              className="input w-24 py-1.5 text-sm font-semibold text-center"
            />
            <span className="text-xs text-gray-400">
              (Margem alvo: {Number.isFinite(parsedTargetCmv) ? `${(100 - parsedTargetCmv).toFixed(0)}%` : '—'})
            </span>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[250px] space-y-2 pr-1">
            {simulatorItems.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-4 text-center">
                Todos os itens com CMV estão dentro da meta de {targetCmvPct}%.
              </p>
            ) : (
              simulatorItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 text-xs bg-gray-50 dark:bg-gray-800/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-gray-900 dark:text-white truncate">{item.name}</span>
                    <span className="text-red-600 dark:text-red-400 font-semibold whitespace-nowrap">
                      CMV {formatPct(item.cmvPct)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-gray-600 dark:text-gray-400">
                    <span>
                      Atual: {formatBRL(item.currentPrice)} →{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">Sug: {formatBRL(item.suggestedPrice)}</strong>
                    </span>
                    <span className="font-medium text-gray-800 dark:text-gray-200">
                      +{formatBRL(item.monthlyGain)} no período
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('products')}
                className={`px-3 py-1.5 text-xs font-medium ${
                  viewMode === 'products' ? 'bg-primary-600 text-white' : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300'
                }`}
              >
                Produtos ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('extras')}
                className={`px-3 py-1.5 text-xs font-medium ${
                  viewMode === 'extras' ? 'bg-primary-600 text-white' : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300'
                }`}
              >
                Adicionais ({extrasRows.length})
              </button>
            </div>

            {viewMode === 'products' && (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar produto..."
                    className="input pl-8 py-1.5 text-xs w-48"
                  />
                </div>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="input py-1.5 text-xs w-auto"
                >
                  <option value="">Todas categorias</option>
                  {data.meta.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={abcFilter}
                  onChange={(e) => setAbcFilter(e.target.value as '' | 'A' | 'B' | 'C')}
                  className="input py-1.5 text-xs w-auto"
                >
                  <option value="">Curva ABC (Todas)</option>
                  <option value="A">Classe A (Top 80%)</option>
                  <option value="B">Classe B (15%)</option>
                  <option value="C">Classe C (5%)</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyWithCmv}
                    onChange={(e) => setOnlyWithCmv(e.target.checked)}
                    className="rounded"
                  />
                  Somente com CMV
                </label>
              </>
            )}
          </div>
        </div>

        {viewMode === 'products' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
                  <th className="pb-2.5 font-medium">ABC</th>
                  <th className="pb-2.5 font-medium">Produto</th>
                  <th className="pb-2.5 font-medium">Categoria</th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('units')}>
                    <span className="inline-flex items-center gap-1">Unid. <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="pb-2.5 font-medium">Preço</th>
                  <th className="pb-2.5 font-medium">CMV Un.</th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('totalRevenue')}>
                    <span className="inline-flex items-center gap-1">Receita <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('grossProfit')}>
                    <span className="inline-flex items-center gap-1">Lucro Total <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('unitProfit')}>
                    <span className="inline-flex items-center gap-1">Lucro/Un <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('cmvPct')}>
                    <span className="inline-flex items-center gap-1">CMV % <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="pb-2.5 font-medium cursor-pointer" onClick={() => toggleSort('marginPct')}>
                    <span className="inline-flex items-center gap-1">Margem <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-gray-700">
                {filteredProducts.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <td className="py-2.5">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                          r.abcClass === 'A'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : r.abcClass === 'B'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                              : r.abcClass === 'C'
                                ? 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                                : 'text-gray-400'
                        }`}
                      >
                        {r.abcClass}
                      </span>
                    </td>
                    <td className="py-2.5 font-medium text-gray-900 dark:text-white">
                      {r.name}
                      {!r.active && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500">
                          Inativo
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-gray-500 dark:text-gray-400">{r.categoryName}</td>
                    <td className="py-2.5 text-gray-900 dark:text-white font-medium">{r.units}</td>
                    <td className="py-2.5 text-gray-700 dark:text-gray-300">{formatBRL(r.avgSellingPrice)}</td>
                    <td className="py-2.5">
                      {r.hasCost ? (
                        <span className="text-gray-700 dark:text-gray-300">{formatBRL(r.costPrice as number)}</span>
                      ) : (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                          Sem CMV
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 font-medium text-gray-900 dark:text-white">{formatBRL(r.totalRevenue)}</td>
                    <td className="py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      {r.hasCost ? formatBRL(r.grossProfit) : '—'}
                    </td>
                    <td className="py-2.5 text-gray-800 dark:text-gray-200">
                      {r.unitProfit != null ? formatBRL(r.unitProfit) : '—'}
                    </td>
                    <td className="py-2.5">
                      {r.cmvPct != null ? (
                        <span
                          className={`font-semibold ${
                            r.cmvPct <= 40
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : r.cmvPct <= 60
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatPct(r.cmvPct)}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 font-medium text-gray-800 dark:text-gray-200">
                      {r.marginPct != null ? formatPct(r.marginPct) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
                  <th className="pb-2.5 font-medium">Adicional</th>
                  <th className="pb-2.5 font-medium">Preço</th>
                  <th className="pb-2.5 font-medium">Custo (CMV)</th>
                  <th className="pb-2.5 font-medium">Unid. Vendidas</th>
                  <th className="pb-2.5 font-medium">Receita</th>
                  <th className="pb-2.5 font-medium">Lucro Bruto</th>
                  <th className="pb-2.5 font-medium">Margem</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-gray-700">
                {extrasRows.map((ex) => (
                  <tr key={ex.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <td className="py-2.5 font-medium text-gray-900 dark:text-white">{ex.name}</td>
                    <td className="py-2.5 text-gray-700 dark:text-gray-300">{formatBRL(ex.price)}</td>
                    <td className="py-2.5 text-gray-700 dark:text-gray-300">
                      {ex.costPrice != null ? formatBRL(ex.costPrice) : 'Sem CMV'}
                    </td>
                    <td className="py-2.5 font-medium text-gray-900 dark:text-white">{ex.units}</td>
                    <td className="py-2.5 font-medium text-gray-900 dark:text-white">{formatBRL(ex.revenue)}</td>
                    <td className="py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      {ex.grossProfit != null ? formatBRL(ex.grossProfit) : '—'}
                    </td>
                    <td className="py-2.5 text-gray-800 dark:text-gray-200">
                      {ex.marginPct != null ? formatPct(ex.marginPct) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
