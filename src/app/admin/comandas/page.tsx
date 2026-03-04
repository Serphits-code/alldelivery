'use client'

import { useEffect, useState } from 'react'
import { Plus, Trash2, Eye, Lock, Unlock, Hash } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'

interface Comanda {
  id: string
  number: number
  status: string
  active: boolean
  _count: { orders: number }
}

interface ComandaDetails {
  id: string
  number: number
  orders: {
    id: string
    orderNumber: number
    status: string
    total: number
    items: { quantity: number; product: { name: string }; totalPrice: number }[]
  }[]
}

export default function ComandasPage() {
  const [comandas, setComandas] = useState<Comanda[]>([])
  const [startNumber, setStartNumber] = useState(1)
  const [quantity, setQuantity] = useState(10)
  const [details, setDetails] = useState<ComandaDetails | null>(null)

  useEffect(() => { fetchComandas() }, [])

  const fetchComandas = async () => {
    const res = await fetch('/api/admin/comandas')
    if (res.ok) setComandas(await res.json())
  }

  const createBatch = async () => {
    const res = await fetch('/api/admin/comandas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ startNumber, quantity }),
    })
    if (res.ok) { toast.success('Comandas criadas'); fetchComandas() }
    else { const d = await res.json(); toast.error(d.error || 'Erro') }
  }

  const toggleActive = async (id: string, active: boolean) => {
    await fetch(`/api/admin/comandas/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !active }),
    })
    fetchComandas()
  }

  const release = async (id: string) => {
    await fetch(`/api/admin/comandas/${id}/release`, { method: 'POST' })
    toast.success('Comanda liberada')
    fetchComandas()
  }

  const closeComanda = async (id: string) => {
    if (!confirm('Fechar esta comanda? Todos os pedidos abertos serão finalizados.')) return
    const res = await fetch(`/api/admin/comandas/${id}/close`, { method: 'POST' })
    if (res.ok) { toast.success('Comanda fechada'); fetchComandas() }
  }

  const viewDetails = async (id: string) => {
    const res = await fetch(`/api/admin/comandas/${id}`)
    if (res.ok) setDetails(await res.json())
  }

  const deleteComanda = async (id: string) => {
    if (!confirm('Excluir comanda?')) return
    const res = await fetch(`/api/admin/comandas/${id}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Excluída'); fetchComandas() }
    else toast.error('Comanda com pedidos abertos não pode ser excluída')
  }

  const statusColors: Record<string, string> = {
    livre: 'bg-green-100 dark:bg-green-900/30 border-green-300 dark:border-green-700 text-green-800 dark:text-green-400',
    ocupada: 'bg-red-100 dark:bg-red-900/30 border-red-300 dark:border-red-700 text-red-800 dark:text-red-400',
    inativa: 'bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400',
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Comandas</h1>
      </div>

      {/* Batch creation */}
      <div className="card mb-6">
        <h2 className="font-bold text-gray-900 dark:text-white mb-3">Gerar Comandas</h2>
        <div className="flex gap-4 items-end">
          <div>
            <label className="label">Número inicial</label>
            <input type="number" value={startNumber} onChange={(e) => setStartNumber(Number(e.target.value))} className="input w-32" />
          </div>
          <div>
            <label className="label">Quantidade</label>
            <input type="number" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="input w-32" />
          </div>
          <button onClick={createBatch} className="btn-primary">
            <Plus className="w-4 h-4 mr-2" /> Gerar
          </button>
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
        {comandas.map((c) => (
          <div
            key={c.id}
            className={`rounded-xl border-2 p-3 text-center cursor-pointer transition-shadow hover:shadow-md ${
              !c.active ? statusColors.inativa : statusColors[c.status]
            }`}
            onClick={() => viewDetails(c.id)}
          >
            <Hash className="w-4 h-4 mx-auto mb-1 opacity-50" />
            <p className="text-lg font-bold">{c.number}</p>
            <p className="text-xs capitalize">{!c.active ? 'Inativa' : c.status}</p>
            {c._count.orders > 0 && (
              <p className="text-xs mt-1">{c._count.orders} pedidos</p>
            )}
          </div>
        ))}
      </div>

      {/* Details modal */}
      {details && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setDetails(null)}>
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-lg w-full max-h-[80vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold dark:text-white mb-4">Comanda #{details.number}</h2>
            {details.orders.length === 0 ? (
              <p className="text-gray-500 dark:text-gray-400">Nenhum pedido aberto</p>
            ) : (
              <div className="space-y-3">
                {details.orders.map((order) => (
                  <div key={order.id} className="border dark:border-gray-700 rounded-lg p-3">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-bold dark:text-white">Pedido #{order.orderNumber}</span>
                      <span className="badge bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400">{order.status}</span>
                    </div>
                    {order.items.map((item, i) => (
                      <p key={i} className="text-sm text-gray-600 dark:text-gray-400">
                        {item.quantity}x {item.product.name} — {formatCurrency(item.totalPrice)}
                      </p>
                    ))}
                    <p className="font-bold text-sm dark:text-white mt-2">Total: {formatCurrency(order.total)}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2 mt-4 pt-4 border-t dark:border-gray-700">
              <button onClick={() => { closeComanda(details.id); setDetails(null) }} className="btn-primary flex-1">Fechar Comanda</button>
              <button onClick={() => { release(details.id); setDetails(null) }} className="btn-secondary flex-1">Liberar</button>
              <button onClick={() => { toggleActive(details.id, true); setDetails(null) }} className="btn-secondary">
                <Lock className="w-4 h-4" />
              </button>
              <button onClick={() => { deleteComanda(details.id); setDetails(null) }} className="btn-danger">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
