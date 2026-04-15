'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { formatCurrency, formatDate, formatPhone, getOrderStatusLabel, getPaymentMethodLabel } from '@/lib/utils'
import { Phone, MapPin, Clock, X, ToggleLeft, ToggleRight, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'

interface OrderItem {
  id: string
  quantity: number
  totalPrice: number
  observations: string | null
  flavors: string | null
  product: { name: string }
  extras: { quantity: number; price: number; extra: { name: string } }[]
  complements: { complement: { name: string } }[]
}

interface Order {
  id: string
  orderNumber: number
  status: string
  type: string
  customerName: string
  customerPhone: string
  customerAddress: string | null
  observations: string | null
  paymentMethod: string
  pixConfirmed: boolean
  changeFor: number | null
  subtotal: number
  deliveryFee: number
  total: number
  comandaId: string | null
  comanda: { number: number } | null
  createdAt: string
  items: OrderItem[]
}

const columns = [
  { key: 'novo', label: 'Novos Pedidos', color: 'border-blue-500' },
  { key: 'em_preparo', label: 'Em Preparo', color: 'border-yellow-500' },
  { key: 'em_rota', label: 'Em Rota', color: 'border-purple-500' },
  { key: 'entregue', label: 'Entregues', color: 'border-green-500' },
]

export default function OrdersKanbanPage() {
  const router = useRouter()
  const [orders, setOrders] = useState<Order[]>([])
  const [deliveryOpen, setDeliveryOpen] = useState(false)
  const [showCloseModal, setShowCloseModal] = useState(false)

  // Drag state
  const [draggingId,  setDraggingId]  = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<string | null>(null)
  const dragSourceStatus = useRef<string | null>(null)

  const fetchOrders = useCallback(async () => {
    try {
      const [ordersRes, settingsRes] = await Promise.all([
        fetch('/api/admin/orders'),
        fetch('/api/admin/settings'),
      ])
      if (ordersRes.ok) setOrders(await ordersRes.json())
      if (settingsRes.ok) {
        const settings = await settingsRes.json()
        setDeliveryOpen(settings.delivery_enabled === 'true')
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchOrders()
    const interval = setInterval(fetchOrders, 5000)
    return () => clearInterval(interval)
  }, [fetchOrders])

  const updateStatus = async (orderId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      if (res.ok) {
        toast.success(`Status atualizado para ${getOrderStatusLabel(newStatus)}`)
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao atualizar status')
    }
  }

  const cancelOrder = async (orderId: string) => {
    if (!confirm('Tem certeza que deseja cancelar este pedido?')) return
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelado' }),
      })
      if (res.ok) {
        toast.success('Pedido cancelado')
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao cancelar pedido')
    }
  }

  const toggleDelivery = () => {
    if (deliveryOpen) {
      setShowCloseModal(true)
    } else {
      confirmOpenDelivery()
    }
  }

  const confirmOpenDelivery = async () => {
    try {
      const res = await fetch('/api/admin/settings/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      })
      if (res.ok) {
        setDeliveryOpen(true)
        toast.success('Delivery aberto')
      }
    } catch {
      toast.error('Erro ao alterar status do delivery')
    }
  }

  const confirmCloseDelivery = async () => {
    try {
      const res = await fetch('/api/admin/settings/delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      })
      if (res.ok) {
        setDeliveryOpen(false)
        setShowCloseModal(false)
        toast.success('Delivery fechado')
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao alterar status do delivery')
    }
  }

  const confirmPix = async (orderId: string) => {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/pix`, { method: 'PATCH' })
      if (res.ok) {
        toast.success('PIX confirmado')
        fetchOrders()
      }
    } catch {
      toast.error('Erro ao confirmar PIX')
    }
  }

  // ── Drag & Drop ──────────────────────────────────────────────────────────
  const handleDragStart = (e: React.DragEvent, order: Order) => {
    setDraggingId(order.id)
    dragSourceStatus.current = order.status
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('orderId', order.id)
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    setDragOverCol(null)
    dragSourceStatus.current = null
  }

  const handleDragOver = (e: React.DragEvent, colKey: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverCol(colKey)
  }

  const handleDrop = (e: React.DragEvent, colKey: string) => {
    e.preventDefault()
    const orderId = e.dataTransfer.getData('orderId')
    setDraggingId(null)
    setDragOverCol(null)
    if (!orderId || dragSourceStatus.current === colKey) return
    // Optimistic update
    setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: colKey } : o))
    updateStatus(orderId, colKey)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Pedidos</h1>
        <button
          onClick={toggleDelivery}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
            deliveryOpen
              ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 hover:bg-green-200 dark:hover:bg-green-900/50'
              : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50'
          }`}
        >
          {deliveryOpen ? (
            <>
              <ToggleRight className="w-5 h-5" /> Delivery Aberto
            </>
          ) : (
            <>
              <ToggleLeft className="w-5 h-5" /> Delivery Fechado
            </>
          )}
        </button>
      </div>

      {/* Kanban Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {columns.map((col) => {
          const columnOrders = orders.filter((o) => o.status === col.key)
          const isOver = dragOverCol === col.key
          return (
            <div
              key={col.key}
              className={`rounded-xl p-4 transition-colors duration-150 ${
                isOver ? 'bg-blue-50 dark:bg-blue-900/20 ring-2 ring-blue-300' : 'bg-gray-50 dark:bg-gray-800/50'
              }`}
              onDragOver={(e) => handleDragOver(e, col.key)}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={(e) => handleDrop(e, col.key)}
            >
              <div className={`border-b-2 ${col.color} pb-3 mb-4`}>
                <h2 className="font-bold text-gray-800 dark:text-gray-100 flex items-center justify-between">
                  {col.label}
                  <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded-full">
                    {columnOrders.length}
                  </span>
                </h2>
              </div>

              <div className="space-y-3 max-h-[calc(100vh-220px)] overflow-y-auto">
                {columnOrders.map((order) => (
                  <div
                    key={order.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, order)}
                    onDragEnd={handleDragEnd}
                    className={`bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 p-4 shadow-sm cursor-grab active:cursor-grabbing select-none transition-opacity duration-150 ${
                      draggingId === order.id ? 'opacity-40 scale-95' : 'opacity-100'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-gray-900 dark:text-white">#{order.orderNumber}</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {/* Payment method badge (always shown) */}
                        <span className={`badge text-xs ${
                          order.paymentMethod === 'pix' ? (order.pixConfirmed ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400' : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 animate-pulse') :
                          order.paymentMethod === 'dinheiro' ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400' :
                          'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400'
                        }`}>
                          {order.paymentMethod === 'pix' && !order.pixConfirmed && 'PIX ⏳'}
                          {order.paymentMethod === 'pix' && order.pixConfirmed && 'PIX ✓'}
                          {order.paymentMethod === 'dinheiro' && '💵 Dinheiro'}
                          {order.paymentMethod === 'cartao_credito' && '💳 Crédito'}
                          {order.paymentMethod === 'cartao_debito' && '💳 Débito'}
                        </span>
                        {order.type === 'local' && (
                          <span className="badge bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400">Local</span>
                        )}
                        {order.type === 'retirada' && (
                          <span className="badge bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400">📦 Retirada</span>
                        )}
                        {order.comanda && (
                          <span className="badge bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-400">
                            Mesa #{order.comanda.number}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Troco info for dinheiro */}
                    {order.paymentMethod === 'dinheiro' && order.changeFor && order.changeFor > order.total && (
                      <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-1.5 mb-2 text-xs">
                        <span className="text-amber-700 dark:text-amber-400">Troco para {formatCurrency(order.changeFor)}</span>
                        <span className="font-bold text-amber-900 dark:text-amber-300 ml-1">
                          → Dar {formatCurrency(order.changeFor - order.total)} de troco
                        </span>
                      </div>
                    )}

                    {/* Customer */}
                    <p className="font-medium text-sm text-gray-900 dark:text-white">{order.customerName}</p>
                    {order.customerPhone && (
                      <button
                        onClick={() => router.push(`/admin/whatsapp?phone=${encodeURIComponent(order.customerPhone)}`)}
                        className="text-xs text-green-600 hover:underline flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" />
                        {formatPhone(order.customerPhone)}
                      </button>
                    )}
                    {order.customerAddress && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-start gap-1">
                        <MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />
                        {order.customerAddress}
                      </p>
                    )}
                    {order.observations && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 italic mt-1">
                        Obs: {order.observations}
                      </p>
                    )}

                    {/* Items */}
                    <div className="mt-3 pt-3 border-t dark:border-gray-700 space-y-1">
                      {order.items.map((item) => (
                        <div key={item.id} className="text-xs flex justify-between items-start gap-2">
                          <div className="flex-1">
                          <span className="text-gray-800 dark:text-gray-200">
                            {item.quantity}x {item.product.name}
                          </span>
                          {item.flavors && (() => {
                            try {
                              const fl = JSON.parse(item.flavors)
                              return fl.length > 0 ? (
                                <span className="text-purple-600 dark:text-purple-400 block ml-3">
                                  Sabores: {fl.join(', ')}
                                </span>
                              ) : null
                            } catch { return null }
                          })()}
                          {item.extras.map((e, i) => (
                            <span key={i} className="text-gray-500 dark:text-gray-400 block ml-3">
                              + {e.quantity}x {e.extra.name}
                            </span>
                          ))}
                          {item.complements && item.complements.length > 0 && (
                            <span className="text-teal-600 dark:text-teal-400 block ml-3">
                              🧩 {item.complements.map((c) => c.complement.name).join(', ')}
                            </span>
                          )}
                          {item.observations && (
                            <span className="text-gray-400 dark:text-gray-500 block ml-3 italic">
                              {item.observations}
                            </span>
                          )}
                          </div>
                          <span className="text-gray-600 dark:text-gray-300 font-medium whitespace-nowrap">
                            {formatCurrency(item.totalPrice)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Totals */}
                    <div className="mt-3 pt-3 border-t dark:border-gray-700 text-xs space-y-0.5">
                      <div className="flex justify-between text-gray-500 dark:text-gray-400">
                        <span>Subtotal</span>
                        <span>{formatCurrency(order.subtotal)}</span>
                      </div>
                      {order.deliveryFee > 0 && (
                        <div className="flex justify-between text-gray-500 dark:text-gray-400">
                          <span>Entrega</span>
                          <span>{formatCurrency(order.deliveryFee)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-gray-900 dark:text-white text-sm">
                        <span>Total</span>
                        <span>{formatCurrency(order.total)}</span>
                      </div>
                    </div>

                    {/* Time */}
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-2 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(order.createdAt)}
                    </p>

                    {/* Actions */}
                    <div className="mt-3 pt-3 border-t dark:border-gray-700 flex items-center justify-between">
                      <span className="text-xs text-gray-400 dark:text-gray-500 select-none">
                        ⠿ Arraste para mudar status
                      </span>
                      <button
                        onClick={() => cancelOrder(order.id)}
                        className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                        title="Cancelar pedido"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {columnOrders.length === 0 && (
                  <p className={`text-center text-sm py-8 transition-colors ${
                    isOver ? 'text-blue-400' : 'text-gray-400'
                  }`}>
                    {isOver ? '↓ Soltar aqui' : 'Nenhum pedido'}
                  </p>
                )}
                {columnOrders.length > 0 && isOver && (
                  <div className="border-2 border-dashed border-blue-300 rounded-lg h-16 flex items-center justify-center text-blue-400 text-sm">
                    ↓ Soltar aqui
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Close Delivery Confirmation Modal */}
      {showCloseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Fechar Delivery?</h2>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
              Ao fechar o delivery, o site ficará indisponível para novos pedidos.
            </p>
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3 mb-5">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300 mb-1">As seguintes listas serão limpas:</p>
              <ul className="text-sm text-amber-700 dark:text-amber-400 space-y-0.5 list-disc list-inside">
                <li>Novos Pedidos</li>
                <li>Em Preparo</li>
                <li>Em Rota</li>
                <li>Entregues</li>
              </ul>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowCloseModal(false)}
                className="flex-1 btn-secondary"
              >
                Cancelar
              </button>
              <button
                onClick={confirmCloseDelivery}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-medium py-2 px-4 rounded-lg transition-colors"
              >
                Confirmar Fechamento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
