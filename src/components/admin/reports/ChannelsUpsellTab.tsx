'use client'

import { useMemo, useState } from 'react'
import { Bar } from 'react-chartjs-2'
import '@/components/admin/reports/ChartSetup'
import { formatBRL, formatPct } from '@/components/admin/reports/ChartSetup'
import type { ReportsResponse } from '@/lib/reports'

interface Props {
  data: ReportsResponse
}

export function ChannelsUpsellTab({ data }: Props) {
  const { conversionByChannel, hourly, weekdays, topPairs, topFlavors } = data.channelsAndUpsell
  const [weekdayMode, setWeekdayMode] = useState<'avg' | 'total'>('avg')

  const weekdayChartData = useMemo(
    () => ({
      labels: weekdays.map((w) => w.label),
      datasets: [
        {
          label: weekdayMode === 'avg' ? 'Receita Média / Dia (R$)' : 'Receita Total (R$)',
          data: weekdays.map((w) => (weekdayMode === 'avg' ? w.avgRevenue : w.revenue)),
          backgroundColor: '#3b82f6',
          borderRadius: 6,
        },
      ],
    }),
    [weekdays, weekdayMode]
  )

  const activeHours = useMemo(() => hourly.filter((h) => h.orders > 0), [hourly])
  const hourlyChartData = useMemo(
    () => ({
      labels: activeHours.map((h) => `${String(h.hour).padStart(2, '0')}h`),
      datasets: [
        {
          label: 'Hambúrgueres',
          data: activeHours.map((h) => h.burgers),
          backgroundColor: '#f59e0b',
        },
        {
          label: 'Lanches & Salgados',
          data: activeHours.map((h) => h.lanches),
          backgroundColor: '#3b82f6',
        },
        {
          label: 'Sucos & Refris',
          data: activeHours.map((h) => h.sucos + h.refris),
          backgroundColor: '#10b981',
        },
        {
          label: 'Doces',
          data: activeHours.map((h) => h.doces),
          backgroundColor: '#ec4899',
        },
      ],
    }),
    [activeHours]
  )

  const channelRows = [
    { key: 'local' as const, label: 'Consumo Local (Mesas)' },
    { key: 'retirada' as const, label: 'Balcão / Retirada' },
    { key: 'delivery' as const, label: 'Delivery' },
    { key: 'ALL' as const, label: 'Média Geral' },
  ]

  return (
    <div className="space-y-6">
      {/* Funil / Conversão de Upsell por Canal */}
      <div className="card overflow-x-auto">
        <div className="mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            Taxas de Conversão & Upsell por Canal (Impacto do Cardápio)
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Acompanhe a evolução de bebidas, sobremesas, batata-frita e adicionais nas Mesas e no Balcão em relação ao Delivery.
          </p>
        </div>

        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
              <th className="pb-2.5 font-medium">Canal</th>
              <th className="pb-2.5 font-medium">Pedidos</th>
              <th className="pb-2.5 font-medium">Itens / Ped.</th>
              <th className="pb-2.5 font-medium">2+ Itens %</th>
              <th className="pb-2.5 font-medium">Adesão Bebida</th>
              <th className="pb-2.5 font-medium">Adesão Doce</th>
              <th className="pb-2.5 font-medium">Extra c/ Burger</th>
              <th className="pb-2.5 font-medium">Batata c/ Burger</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-gray-700">
            {channelRows.map((row) => {
              const c = conversionByChannel[row.key]
              return (
                <tr
                  key={row.key}
                  className={row.key === 'ALL' ? 'bg-gray-50 dark:bg-gray-800/60 font-semibold' : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'}
                >
                  <td className="py-2.5 text-gray-900 dark:text-white">{row.label}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{c.orders}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{c.avgItemsPerOrder.toFixed(2).replace('.', ',')}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{formatPct(c.multiItemPct)}</td>
                  <td className="py-2.5 font-medium text-blue-600 dark:text-blue-400">{formatPct(c.drinkAttachPct)}</td>
                  <td className="py-2.5 font-medium text-pink-600 dark:text-pink-400">{formatPct(c.sweetAttachPct)}</td>
                  <td className="py-2.5 font-medium text-amber-600 dark:text-amber-400">{formatPct(c.burgerExtraPct)}</td>
                  <td className="py-2.5 font-medium text-emerald-600 dark:text-emerald-400">{formatPct(c.batataBurgerPct)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Dias da semana & Horários */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Desempenho por Dia da Semana</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">Identifique dias fortes e dias para promoções</p>
            </div>
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setWeekdayMode('avg')}
                className={`px-2.5 py-1 text-xs font-medium ${
                  weekdayMode === 'avg' ? 'bg-primary-600 text-white' : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300'
                }`}
              >
                Média/Dia
              </button>
              <button
                type="button"
                onClick={() => setWeekdayMode('total')}
                className={`px-2.5 py-1 text-xs font-medium ${
                  weekdayMode === 'total' ? 'bg-primary-600 text-white' : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300'
                }`}
              >
                Acumulado
              </button>
            </div>
          </div>
          <div className="h-[280px]">
            <Bar
              data={weekdayChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => formatBRL(Number(ctx.parsed.y || 0)),
                    },
                  },
                },
                scales: {
                  y: { ticks: { callback: (v) => formatBRL(Number(v)) } },
                },
              }}
            />
          </div>
        </div>

        <div className="card">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Consumo por Horário e Categoria</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Unidades vendidas por hora (evidencia a virada do turno da tarde para a noite)
            </p>
          </div>
          <div className="h-[280px]">
            <Bar
              data={hourlyChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                  x: { stacked: true },
                  y: { stacked: true },
                },
              }}
            />
          </div>
        </div>
      </div>

      {/* Top Combinações & Sabores */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">Top 15 Pares Mais Comprados Juntos</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">Base para criação de combos e ofertas casadas</p>
          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {topPairs.map((pair, idx) => (
              <div
                key={`${pair.a}-${pair.b}`}
                className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 dark:bg-gray-800/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-primary-600 mr-2">#{idx + 1}</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {pair.a} + {pair.b}
                  </span>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                    Mesa: {pair.local} · Balcão: {pair.retirada} · Delivery: {pair.delivery}
                  </p>
                </div>
                <span className="font-bold text-gray-900 dark:text-white whitespace-nowrap">{pair.count}x</span>
              </div>
            ))}
            {topPairs.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400">Sem combinações registradas no período.</p>
            )}
          </div>
        </div>

        <div className="card">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">Sabores Mais Vendidos (Itens Variáveis)</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Ranking de preferência para orientar estoque de polpas e refrigerantes
          </p>
          <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
            {topFlavors.map((prod) => (
              <div key={prod.productName} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-sm text-gray-900 dark:text-white">{prod.productName}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{prod.totalUnits} un.</span>
                </div>
                <div className="space-y-1.5">
                  {prod.flavors.slice(0, 5).map((fl) => (
                    <div key={fl.name} className="flex items-center gap-2 text-xs">
                      <span className="w-28 truncate text-gray-700 dark:text-gray-300">{fl.name}</span>
                      <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full bg-primary-500 rounded-full" style={{ width: `${Math.max(6, fl.pct)}%` }} />
                      </div>
                      <span className="w-24 text-right text-gray-600 dark:text-gray-400">
                        {fl.units} ({formatPct(fl.pct)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {topFlavors.length === 0 && (
              <p className="text-sm text-gray-500 dark:text-gray-400">Sem sabores registrados no período.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
