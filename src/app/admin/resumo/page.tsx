'use client'

import { useState } from 'react'
import { Calendar } from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/utils'

interface OrderSummary {
  id: string
  orderNumber: number
  customerName: string
  total: number
  deliveredAt: string | null
  createdAt: string
  items: { quantity: number; product: { name: string } }[]
}

export default function DailySummaryPage() {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [totalDay, setTotalDay] = useState(0)
  const [loading, setLoading] = useState(false)

  const fetchSummary = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/summary?date=${date}`)
      if (res.ok) {
        const data = await res.json()
        setOrders(data.orders)
        setTotalDay(data.total)
      }
    } catch {} finally { setLoading(false) }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Resumo Diário</h1>

      <div className="card mb-6">
        <div className="flex gap-4 items-end">
          <div>
            <label className="label">Data</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input w-auto" />
          </div>
          <button onClick={fetchSummary} className="btn-primary" disabled={loading}>
            <Calendar className="w-4 h-4 mr-2" /> Consultar
          </button>
        </div>
      </div>

      {orders.length > 0 && (
        <>
          <div className="card mb-4 bg-primary-50 dark:bg-primary-900/20 border-primary-200 dark:border-primary-800">
            <p className="text-lg font-bold text-primary-700 dark:text-primary-400">
              Total do dia: {formatCurrency(totalDay)}
            </p>
            <p className="text-sm text-primary-600 dark:text-primary-400">{orders.length} pedidos entregues</p>
          </div>

          <div className="space-y-3">
            {orders.map((order) => (
              <div key={order.id} className="card">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <span className="font-bold">#{order.orderNumber}</span>
                    <span className="text-gray-600 dark:text-gray-400 ml-2">{order.customerName}</span>
                  </div>
                  <span className="font-bold text-primary-600">{formatCurrency(order.total)}</span>
                </div>
                <div className="text-sm text-gray-500 dark:text-gray-400 space-y-0.5">
                  {order.items.map((item, i) => (
                    <p key={i}>{item.quantity}x {item.product.name}</p>
                  ))}
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                  {formatDate(order.createdAt)}
                  {order.deliveredAt && ` — Entregue: ${formatDate(order.deliveredAt)}`}
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      {orders.length === 0 && !loading && (
        <p className="text-center text-gray-500 dark:text-gray-400 py-8">Selecione uma data e clique em consultar</p>
      )}
    </div>
  )
}
