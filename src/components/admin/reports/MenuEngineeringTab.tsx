'use client'

import { useMemo, useState } from 'react'
import { Scatter } from 'react-chartjs-2'
import type { Plugin } from 'chart.js'
import { HelpCircle, Puzzle, Star, Tractor } from 'lucide-react'
import '@/components/admin/reports/ChartSetup'
import { formatBRL, formatPct } from '@/components/admin/reports/ChartSetup'
import type { MenuEngineeringItem, MenuQuadrant, ReportsResponse } from '@/lib/reports'

interface Props {
  data: ReportsResponse
}

const QUADRANT_META: Record<
  MenuQuadrant,
  { label: string; color: string; bgBadge: string; advice: string }
> = {
  estrela: {
    label: 'Estrela',
    color: '#10b981',
    bgBadge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    advice: 'Alta venda + Alto lucro. Destacar com foto nobre, selo e posição nobre no cardápio.',
  },
  burro_carga: {
    label: 'Burro de Carga',
    color: '#3b82f6',
    bgBadge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
    advice: 'Vende muito, mas lucro/un. abaixo da média. Manter discreto e tentar upsell (adicionais/combos).',
  },
  quebra_cabeca: {
    label: 'Quebra-Cabeça',
    color: '#f59e0b',
    bgBadge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    advice: 'Lucro/un. alto, mas baixa venda. Melhorar descrição, testar foto ou sugestão do garçom.',
  },
  abacaxi: {
    label: 'Abacaxi / Baixo Giro',
    color: '#ef4444',
    bgBadge: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    advice: 'Baixa venda e baixo lucro/un. Candidato a revisão de preço/receita ou retirada do impresso.',
  },
  sem_cmv: {
    label: 'Sem CMV',
    color: '#9ca3af',
    bgBadge: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
    advice: 'Cadastre o custo (CMV) para classificar este item na matriz.',
  },
}

export function MenuEngineeringTab({ data }: Props) {
  const categories = data.menuEngineering.categories
  const [selectedCatId, setSelectedCatId] = useState<string>(() => categories[0]?.categoryId || '')

  const activeCategory = useMemo(
    () => categories.find((c) => c.categoryId === selectedCatId) || categories[0] || null,
    [categories, selectedCatId]
  )

  const scatterData = useMemo(() => {
    if (!activeCategory) return { datasets: [] }
    const groups: Record<MenuQuadrant, Array<{ x: number; y: number; item: MenuEngineeringItem }>> = {
      estrela: [],
      burro_carga: [],
      quebra_cabeca: [],
      abacaxi: [],
      sem_cmv: [],
    }
    for (const item of activeCategory.items) {
      if (item.quadrant === 'sem_cmv' || item.unitProfit == null) continue
      groups[item.quadrant].push({
        x: item.popularityPct,
        y: item.unitProfit,
        item,
      })
    }

    const keys: Array<Exclude<MenuQuadrant, 'sem_cmv'>> = ['estrela', 'burro_carga', 'quebra_cabeca', 'abacaxi']
    return {
      datasets: keys.map((q) => ({
        label: QUADRANT_META[q].label,
        data: groups[q],
        backgroundColor: QUADRANT_META[q].color,
        pointRadius: 8,
        pointHoverRadius: 10,
      })),
    }
  }, [activeCategory])

  const thresholdPlugin = useMemo<Plugin<'scatter'>>(() => {
    const popLine = activeCategory?.popThresholdPct ?? 0
    const profitLine = activeCategory?.avgUnitProfit ?? 0
    return {
      id: 'menuEngineeringLines',
      afterDraw(chart) {
        if (!activeCategory) return
        const { ctx, chartArea, scales } = chart
        if (!chartArea || !scales.x || !scales.y) return
        const xPos = scales.x.getPixelForValue(popLine)
        const yPos = scales.y.getPixelForValue(profitLine)

        ctx.save()
        ctx.strokeStyle = 'rgba(156, 163, 175, 0.7)'
        ctx.lineWidth = 1.5
        ctx.setLineDash([5, 5])

        if (xPos >= chartArea.left && xPos <= chartArea.right) {
          ctx.beginPath()
          ctx.moveTo(xPos, chartArea.top)
          ctx.lineTo(xPos, chartArea.bottom)
          ctx.stroke()
        }
        if (yPos >= chartArea.top && yPos <= chartArea.bottom) {
          ctx.beginPath()
          ctx.moveTo(chartArea.left, yPos)
          ctx.lineTo(chartArea.right, yPos)
          ctx.stroke()
        }
        ctx.restore()
      },
    }
  }, [activeCategory])

  if (!activeCategory) {
    return (
      <div className="card text-center py-12 text-sm text-gray-500 dark:text-gray-400">
        Sem vendas suficientes no período para gerar a Engenharia de Cardápio.
      </div>
    )
  }

  const hasClassifiedItems = activeCategory.items.some((i) => i.quadrant !== 'sem_cmv')

  return (
    <div className="space-y-6">
      {/* Category Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            Engenharia de Cardápio (Matriz Popularidade × Lucro Real)
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Corte de popularidade (regra 70%): <strong>{formatPct(activeCategory.popThresholdPct)}</strong> · Lucro
            médio ponderado da categoria: <strong>{formatBRL(activeCategory.avgUnitProfit)}/un</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat.categoryId}
              type="button"
              onClick={() => setSelectedCatId(cat.categoryId)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                activeCategory.categoryId === cat.categoryId
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}
            >
              {cat.categoryName} ({cat.totalUnits})
            </button>
          ))}
        </div>
      </div>

      {/* 4 Quadrant Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card border-l-4 border-l-emerald-500">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-gray-900 dark:text-white">Estrelas</span>
            <Star className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {activeCategory.counts.estrela}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{QUADRANT_META.estrela.advice}</p>
        </div>
        <div className="card border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-gray-900 dark:text-white">Burros de Carga</span>
            <Tractor className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">
            {activeCategory.counts.burro_carga}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{QUADRANT_META.burro_carga.advice}</p>
        </div>
        <div className="card border-l-4 border-l-amber-500">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-gray-900 dark:text-white">Quebra-Cabeças</span>
            <Puzzle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
            {activeCategory.counts.quebra_cabeca}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{QUADRANT_META.quebra_cabeca.advice}</p>
        </div>
        <div className="card border-l-4 border-l-red-500">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-gray-900 dark:text-white">Abacaxis / Baixo Giro</span>
            <HelpCircle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
            {activeCategory.counts.abacaxi}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{QUADRANT_META.abacaxi.advice}</p>
        </div>
      </div>

      {/* Scatter Plot */}
      <div className="card">
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">
          Mapa Visual: {activeCategory.categoryName}
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          Eixo X = Participação nas vendas da categoria (%) · Eixo Y = Lucro Bruto Unitário (R$)
        </p>
        <div className="h-[340px]">
          {hasClassifiedItems ? (
            <Scatter
              key={activeCategory.categoryId}
              data={scatterData}
              plugins={[thresholdPlugin]}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'top' },
                  tooltip: {
                    callbacks: {
                      label: (ctx) => {
                        const raw = ctx.raw as { x: number; y: number; item: MenuEngineeringItem }
                        const it = raw.item
                        return `${it.name}: ${it.units} un (${formatPct(it.popularityPct)}) · Lucro ${formatBRL(
                          it.unitProfit || 0
                        )}/un · CMV ${formatPct(it.cmvPct)}`
                      },
                    },
                  },
                },
                scales: {
                  x: {
                    title: { display: true, text: 'Popularidade (% das unidades na categoria)' },
                    ticks: { callback: (v) => `${v}%` },
                  },
                  y: {
                    title: { display: true, text: 'Lucro Bruto Unitário (R$)' },
                    ticks: { callback: (v) => formatBRL(Number(v)) },
                  },
                },
              }}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-gray-500 dark:text-gray-400">
              Cadastre o CMV nos itens de {activeCategory.categoryName} para plotar a matriz desta categoria.
            </div>
          )}
        </div>
      </div>

      {/* Detailed Items Table */}
      <div className="card overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
              <th className="pb-2.5 font-medium">Quadrante</th>
              <th className="pb-2.5 font-medium">Produto</th>
              <th className="pb-2.5 font-medium">Unid.</th>
              <th className="pb-2.5 font-medium">Popularidade</th>
              <th className="pb-2.5 font-medium">Venda Média</th>
              <th className="pb-2.5 font-medium">CMV</th>
              <th className="pb-2.5 font-medium">Lucro / Un.</th>
              <th className="pb-2.5 font-medium">Lucro Total</th>
              <th className="pb-2.5 font-medium">Ação Recomendada</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-gray-700">
            {activeCategory.items.map((item) => {
              const meta = QUADRANT_META[item.quadrant]
              return (
                <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                  <td className="py-2.5">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${meta.bgBadge}`}>
                      {meta.label}
                    </span>
                  </td>
                  <td className="py-2.5 font-medium text-gray-900 dark:text-white">{item.name}</td>
                  <td className="py-2.5 text-gray-900 dark:text-white">{item.units}</td>
                  <td className="py-2.5 text-gray-600 dark:text-gray-400">{formatPct(item.popularityPct)}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{formatBRL(item.price)}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">
                    {item.costPrice != null ? formatBRL(item.costPrice) : '—'}
                  </td>
                  <td className="py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">
                    {item.unitProfit != null ? formatBRL(item.unitProfit) : '—'}
                  </td>
                  <td className="py-2.5 font-semibold text-gray-900 dark:text-white">
                    {item.unitProfit != null ? formatBRL(item.totalProfit) : '—'}
                  </td>
                  <td className="py-2.5 text-xs text-gray-500 dark:text-gray-400 max-w-xs">{meta.advice}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
