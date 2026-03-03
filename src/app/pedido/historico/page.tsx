'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { PublicLayout } from '@/components/public/public-layout'
import { useOrderHistoryStore } from '@/store/order-history'
import { getOrderStatusLabel, getOrderStatusColor, formatCurrency, formatDate } from '@/lib/utils'
import { Clock, Package } from 'lucide-react'

export default function OrderHistoryPage() {
  const { orders, updateStatus, getLatestOrder } = useOrderHistoryStore()
  const latest = getLatestOrder()

  // Poll for status updates
  useEffect(() => {
    if (orders.length === 0) return

    const fetchStatuses = async () => {
      try {
        const ids = orders.map((o) => o.orderId).join(',')
        const res = await fetch(`/api/public/orders/statuses?ids=${ids}`)
        if (res.ok) {
          const data = await res.json()
          Object.entries(data).forEach(([id, info]) => {
            const statusInfo = info as { status: string; pixConfirmed?: boolean }
            updateStatus(id, statusInfo.status)
          })
        }
      } catch {
        // silently fail
      }
    }

    fetchStatuses()
    const interval = setInterval(fetchStatuses, 30000)
    return () => clearInterval(interval)
  }, [orders.length])

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-6">Meus Pedidos</h1>

        {orders.length === 0 ? (
          <div className="text-center py-12 text-gray-500 dark:text-gray-400">
            <Package className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
            <p>Você ainda não tem pedidos</p>
            <Link href="/" className="btn-primary mt-4 inline-flex">
              Ver Cardápio
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Latest order highlighted */}
            {latest && (
              <Link href={`/pedido/${latest.orderId}`}>
                <div className="card border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/20 hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-primary-600 dark:text-primary-400 font-medium mb-1">
                        Pedido mais recente
                      </p>
                      <p className="font-bold text-gray-900 dark:text-gray-100">
                        Pedido #{latest.orderNumber}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1 mt-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDate(latest.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={`badge ${getOrderStatusColor(latest.status)}`}>
                        {getOrderStatusLabel(latest.status)}
                      </span>
                      <p className="font-bold text-gray-900 dark:text-gray-100 mt-2">
                        {formatCurrency(latest.total)}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            )}

            {/* Other orders */}
            {orders.slice(1).map((order) => (
              <Link key={order.orderId} href={`/pedido/${order.orderId}`}>
                <div className="card hover:shadow-md transition-shadow">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-gray-900 dark:text-gray-100">
                        Pedido #{order.orderNumber}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {formatDate(order.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className={`badge ${getOrderStatusColor(order.status)}`}>
                        {getOrderStatusLabel(order.status)}
                      </span>
                      <p className="font-medium text-gray-700 dark:text-gray-300 mt-1">
                        {formatCurrency(order.total)}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
