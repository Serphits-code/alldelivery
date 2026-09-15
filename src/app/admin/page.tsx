'use client'

import { useEffect, useState } from 'react'
import { BarChart3, ChevronLeft, Clock, CreditCard, DollarSign, Package, ShoppingBag, Store, TrendingUp, Truck } from 'lucide-react'
import { formatCurrency, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'
import { getLocalDateString } from '@/lib/date-utils'

interface KPIs {
  totalSales: number
  orderCount: number
  averageTicket: number
  itemsSold: number
  deliveryFees: number
  activeOrders: number
  canceledOrders: number
  cancellationRate: number
}

interface TopProduct {
  name: string
  totalSold: number
  revenue: number
}

interface IngredientFavorite {
  name: string
  totalUsed: number
  baseUses: number
  extraUses: number
}

interface BreakdownItem {
  count: number
  revenue: number
}

interface HourlySale {
  hour: number
  orders: number
  revenue: number
}

interface WeekdaySale {
  weekday: number
  label: string
  occurrences: number
  totalOrders: number
  totalRevenue: number
  averageOrders: number
  averageRevenue: number
}

interface AverageStatusTimes {
  novo: number | null
  em_preparo: number | null
  em_rota: number | null
  pronto_retirada: number | null
  total_delivery: number | null
  ate_balcao: number | null
}

interface DashboardData {
  kpis: KPIs
  topProducts: TopProduct[]
  ingredientFavorites: IngredientFavorite[]
  totalIngredientUses: number
  statusCounts: Record<string, number>
  typeBreakdown: Record<string, BreakdownItem>
  paymentBreakdown: Record<string, BreakdownItem>
  weekdaySales: WeekdaySale[]
  hourlySales: HourlySale[]
  selectedWeekday?: number | null
  averageStatusTimes: AverageStatusTimes
}

function formatMinutes(value: number | null | undefined) {
  if (value == null) return '—'
  if (value < 1) return '<1min'
  if (value < 60) return `${value}min`
  const hours = Math.floor(value / 60)
  const minutes = value % 60
  return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`
}

function formatPercent(value: number | null | undefined) {
  if (value == null) return '—'
  return `${value.toFixed(1).replace('.', ',')}%`
}

function formatMovementAverage(value: number) {
  if (value === 0) return '0'
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(1).replace('.', ',')
}

function getOrderTypeLabel(type: string) {
  if (type === 'retirada') return 'Retirada'
  if (type === 'local') return 'Local'
  return 'Delivery'
}

function StatusMetric({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-bold text-gray-900 dark:text-white">{formatMinutes(value)}</p>
    </div>
  )
}

export default function AdminDashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return getLocalDateString(d)
  })
  const [dateTo, setDateTo] = useState(() => getLocalDateString())
  const [selectedMovementWeekday, setSelectedMovementWeekday] = useState<number | null>(null)

  useEffect(() => {
    fetchData()
  }, [dateFrom, dateTo, selectedMovementWeekday])

  const fetchData = async () => {
    try {
      const params = new URLSearchParams({ from: dateFrom, to: dateTo })
      if (selectedMovementWeekday !== null) params.set('weekday', String(selectedMovementWeekday))

      const res = await fetch(`/api/admin/dashboard?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        setDashboard(data)
      }
    } catch {
      // silently fail
    }
  }

  const kpis = dashboard?.kpis
  const topProducts = dashboard?.topProducts || []
  const ingredientFavorites = dashboard?.ingredientFavorites || []
  const totalIngredientUses = dashboard?.totalIngredientUses || 0
  const statusCounts = dashboard?.statusCounts || {}
  const typeBreakdown = dashboard?.typeBreakdown || {}
  const paymentBreakdown = dashboard?.paymentBreakdown || {}
  const weekdaySales = dashboard?.weekdaySales || []
  const hourlySales = dashboard?.hourlySales || []
  const averageStatusTimes = dashboard?.averageStatusTimes
  const selectedWeekdayLabel = weekdaySales.find((item) => item.weekday === selectedMovementWeekday)?.label
  const peakHour = hourlySales.reduce<HourlySale | null>((best, item) => {
    if (!best || item.orders > best.orders) return item
    return best
  }, null)
  const maxHourlyOrders = Math.max(1, ...hourlySales.map((item) => item.orders))
  const maxWeekdayAverage = Math.max(1, ...weekdaySales.map((item) => item.averageOrders))
  const maxIngredientUses = Math.max(1, ...ingredientFavorites.map((item) => item.totalUsed))

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setSelectedMovementWeekday(null)
            }}
            className="input w-auto"
          />
          <span className="text-gray-400 dark:text-gray-500">até</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setSelectedMovementWeekday(null)
            }}
            className="input w-auto"
          />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-green-100 dark:bg-green-900/30 rounded-lg">
              <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total de Vendas</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis ? formatCurrency(kpis.totalSales) : '—'}
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
              <ShoppingBag className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Pedidos</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis?.orderCount ?? '—'}
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-purple-100 dark:bg-purple-900/30 rounded-lg">
              <TrendingUp className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Ticket Médio</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis ? formatCurrency(kpis.averageTicket) : '—'}
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
              <Package className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Itens Vendidos</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis?.itemsSold ?? '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
              <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Pedidos Ativos</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{kpis?.activeOrders ?? '—'}</p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-100 dark:bg-cyan-900/30 rounded-lg">
              <Truck className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Taxas de Entrega</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis ? formatCurrency(kpis.deliveryFees) : '—'}
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-100 dark:bg-red-900/30 rounded-lg">
              <BarChart3 className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Cancelamentos</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {kpis ? `${kpis.canceledOrders} (${formatPercent(kpis.cancellationRate)})` : '—'}
              </p>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
              <Store className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Retiradas</p>
              <p className="text-xl font-bold text-gray-900 dark:text-white">
                {typeBreakdown.retirada?.count ?? 0}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Média de Tempo por Status</h2>
          {peakHour && peakHour.orders > 0 && (
            <span className="text-sm text-gray-500 dark:text-gray-400">
              Pico: {String(peakHour.hour).padStart(2, '0')}h com {formatMovementAverage(peakHour.orders)} pedidos
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <StatusMetric label="Novo" value={averageStatusTimes?.novo} />
          <StatusMetric label="Em preparo" value={averageStatusTimes?.em_preparo} />
          <StatusMetric label="Em rota" value={averageStatusTimes?.em_rota} />
          <StatusMetric label="Até balcão" value={averageStatusTimes?.ate_balcao} />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-8">
        <div className="card xl:col-span-1">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Status dos Pedidos</h2>
          <div className="space-y-3">
            {['novo', 'em_preparo', 'em_rota', 'pronto_retirada', 'entregue', 'cancelado'].map((status) => (
              <div key={status} className="flex items-center justify-between gap-3">
                <span className="text-sm text-gray-600 dark:text-gray-400">{getOrderStatusLabel(status)}</span>
                <span className="font-bold text-gray-900 dark:text-white">{statusCounts[status] || 0}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card xl:col-span-1">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Canais de Pedido</h2>
          <div className="space-y-3">
            {Object.entries(typeBreakdown).map(([type, item]) => (
              <div key={type} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{getOrderTypeLabel(type)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{item.count} pedidos</p>
                </div>
                <span className="font-bold text-gray-900 dark:text-white">{formatCurrency(item.revenue)}</span>
              </div>
            ))}
            {Object.keys(typeBreakdown).length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">Sem pedidos no período</p>}
          </div>
        </div>

        <div className="card xl:col-span-1">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Pagamentos</h2>
          <div className="space-y-3">
            {Object.entries(paymentBreakdown).map(([method, item]) => (
              <div key={method} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-gray-400" />
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{getPaymentMethodLabel(method)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{item.count} pedidos</p>
                  </div>
                </div>
                <span className="font-bold text-gray-900 dark:text-white">{formatCurrency(item.revenue)}</span>
              </div>
            ))}
            {Object.keys(paymentBreakdown).length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">Sem pagamentos no período</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Horários de Movimento</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {selectedMovementWeekday !== null ? `Média por hora de ${selectedWeekdayLabel || 'dia da semana'}` : 'Média geral por dia da semana'}
              </p>
            </div>
            {selectedMovementWeekday !== null && (
              <button
                type="button"
                onClick={() => setSelectedMovementWeekday(null)}
                className="inline-flex items-center rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <ChevronLeft className="mr-1 h-4 w-4" /> Semana
              </button>
            )}
          </div>

          {selectedMovementWeekday !== null ? (
            <div className="space-y-2">
              {hourlySales.filter((item) => item.orders > 0).map((item) => (
                <div key={item.hour} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">{String(item.hour).padStart(2, '0')}h</span>
                  <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <div
                      className="h-full rounded-full bg-primary-500"
                      style={{ width: `${Math.max(8, (item.orders / maxHourlyOrders) * 100)}%` }}
                    />
                  </div>
                  <span className="text-right font-medium text-gray-900 dark:text-white">{formatMovementAverage(item.orders)}</span>
                </div>
              ))}
              {hourlySales.every((item) => item.orders === 0) && (
                <p className="text-sm text-gray-500 dark:text-gray-400">Nenhum movimento médio por horário nesse dia da semana</p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {weekdaySales.map((item) => (
                <button
                  key={item.weekday}
                  type="button"
                  onClick={() => setSelectedMovementWeekday(item.weekday)}
                  className="grid w-full grid-cols-[5rem_1fr_auto] items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <span className="font-medium text-gray-600 dark:text-gray-300">{item.label}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                    <div
                      className="h-full rounded-full bg-primary-500"
                      style={{ width: `${Math.max(8, (item.averageOrders / maxWeekdayAverage) * 100)}%` }}
                    />
                  </div>
                  <span className="text-right">
                    <span className="block font-medium text-gray-900 dark:text-white">{formatMovementAverage(item.averageOrders)}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">média/dia</span>
                  </span>
                </button>
              ))}
              {weekdaySales.length === 0 && (
                <p className="text-sm text-gray-500 dark:text-gray-400">Nenhum movimento no período</p>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Top 6 Produtos Mais Vendidos</h2>
          {topProducts.length > 0 ? (
            <div className="space-y-3">
              {topProducts.map((product, index) => (
                <div key={product.name} className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 flex items-center justify-center text-sm font-bold">
                    {index + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-gray-900 dark:text-white truncate">{product.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {product.totalSold} vendidos - {formatCurrency(product.revenue)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500 dark:text-gray-400 text-sm">Nenhum dado disponível para o período</p>
          )}
        </div>

        <div className="card">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Ingredientes Favoritos</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">{totalIngredientUses} saídas de ingredientes no período</p>
            </div>
          </div>

          {ingredientFavorites.length > 0 ? (
            <div className="space-y-3">
              {ingredientFavorites.map((ingredient, index) => (
                <div key={ingredient.name} className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800">
                  <div className="mb-2 flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                      {index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{ingredient.name}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {ingredient.totalUsed} saídas
                        {ingredient.baseUses > 0 ? ` • base ${ingredient.baseUses}` : ''}
                        {ingredient.extraUses > 0 ? ` • extras ${ingredient.extraUses}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${Math.max(10, (ingredient.totalUsed / maxIngredientUses) * 100)}%` }}
                      />
                    </div>
                    <span className="text-sm font-bold text-gray-900 dark:text-white">{ingredient.totalUsed}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500 dark:text-gray-400 text-sm">Nenhum ingrediente consumido no período</p>
          )}
        </div>
      </div>
    </div>
  )
}
