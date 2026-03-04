'use client'

import { useEffect, useState } from 'react'
import { DollarSign, ShoppingBag, TrendingUp, Package } from 'lucide-react'
import { formatCurrency, formatDateShort } from '@/lib/utils'

interface KPIs {
  totalSales: number
  orderCount: number
  averageTicket: number
  itemsSold: number
}

interface TopProduct {
  name: string
  totalSold: number
  revenue: number
}

export default function AdminDashboardPage() {
  const [kpis, setKpis] = useState<KPIs | null>(null)
  const [topProducts, setTopProducts] = useState<TopProduct[]>([])
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return d.toISOString().split('T')[0]
  })
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split('T')[0])

  useEffect(() => {
    fetchData()
  }, [dateFrom, dateTo])

  const fetchData = async () => {
    try {
      const res = await fetch(`/api/admin/dashboard?from=${dateFrom}&to=${dateTo}`)
      if (res.ok) {
        const data = await res.json()
        setKpis(data.kpis)
        setTopProducts(data.topProducts)
      }
    } catch {
      // silently fail
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="input w-auto"
          />
          <span className="text-gray-400 dark:text-gray-500">até</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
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

      {/* Top Products */}
      <div className="card">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
          Top 6 Produtos Mais Vendidos
        </h2>
        {topProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {topProducts.map((product, index) => (
              <div
                key={product.name}
                className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg"
              >
                <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 flex items-center justify-center text-sm font-bold">
                  {index + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm text-gray-900 dark:text-white truncate">
                    {product.name}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {product.totalSold} vendidos — {formatCurrency(product.revenue)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-gray-500 dark:text-gray-400 text-sm">Nenhum dado disponível para o período</p>
        )}
      </div>
    </div>
  )
}
