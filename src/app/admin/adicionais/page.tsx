'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Pencil, Trash2, ToggleLeft, ToggleRight } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency } from '@/lib/utils'

interface Extra {
  id: string
  name: string
  price: number
  costPrice?: number | null
  active: boolean
}

export default function ExtrasPage() {
  const { data: session } = useSession()
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'

  const [items, setItems] = useState<Extra[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Extra | null>(null)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [active, setActive] = useState(true)

  useEffect(() => { fetchItems() }, [])

  const fetchItems = async () => {
    const res = await fetch('/api/admin/extras')
    if (res.ok) setItems(await res.json())
  }

  const resetForm = () => { setName(''); setPrice(''); setCostPrice(''); setActive(true); setEditing(null); setShowForm(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const url = editing ? `/api/admin/extras/${editing.id}` : '/api/admin/extras'
    const method = editing ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        price: parseFloat(price.replace(',', '.')),
        ...(isAdmin ? { costPrice: costPrice.trim() ? costPrice.replace(',', '.') : null } : {}),
        active,
      }),
    })
    if (res.ok) { toast.success(editing ? 'Atualizado' : 'Criado'); resetForm(); fetchItems() }
    else { const d = await res.json(); toast.error(d.error || 'Erro') }
  }

  const handleToggle = async (item: Extra) => {
    const res = await fetch(`/api/admin/extras/${item.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: item.name, price: item.price, active: !item.active }),
    })
    if (res.ok) fetchItems()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir?')) return
    const res = await fetch(`/api/admin/extras/${id}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Excluído'); fetchItems() }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Adicionais</h1>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" /> Novo Adicional
        </button>
      </div>
      {showForm && (
        <div className="card mb-6">
          <form onSubmit={handleSubmit} className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="label">Nome</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" required />
            </div>
            <div className="w-32">
              <label className="label">Preço (R$)</label>
              <input type="text" value={price} onChange={(e) => setPrice(e.target.value)} className="input" placeholder="0,00" required />
            </div>
            {isAdmin && (
              <div className="w-32">
                <label className="label">Custo / CMV (R$)</label>
                <input type="text" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className="input" placeholder="0,00" />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm pb-2">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" /> Ativo
            </label>
            <button type="submit" className="btn-primary">{editing ? 'Salvar' : 'Criar'}</button>
            <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
          </form>
        </div>
      )}
      <div className="card">
        <table className="w-full text-sm">
          <thead><tr className="border-b dark:border-gray-700 text-left">
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Nome</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Preço</th>
            {isAdmin && <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Custo (CMV)</th>}
            {isAdmin && <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Lucro / Margem</th>}
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Status</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400 text-right">Ações</th>
          </tr></thead>
          <tbody className="divide-y dark:divide-gray-700">
            {items.map((item) => {
              const hasCost = isAdmin && item.costPrice != null
              const profit = hasCost ? item.price - (item.costPrice as number) : null
              const margin = hasCost && item.price > 0 && profit !== null ? (profit / item.price) * 100 : null
              return (
              <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="py-3 font-medium text-gray-900 dark:text-white">{item.name}</td>
                <td className="py-3 text-gray-900 dark:text-white">{formatCurrency(item.price)}</td>
                {isAdmin && (
                  <td className="py-3 text-gray-700 dark:text-gray-300">
                    {hasCost ? formatCurrency(item.costPrice as number) : <span className="text-xs text-gray-400">—</span>}
                  </td>
                )}
                {isAdmin && (
                  <td className="py-3">
                    {hasCost && profit !== null && margin !== null ? (
                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(profit)} ({margin.toFixed(1).replace('.', ',')}%)
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                )}
                <td className="py-3">
                  <button onClick={() => handleToggle(item)}>
                    {item.active ? <ToggleRight className="w-6 h-6 text-green-500" /> : <ToggleLeft className="w-6 h-6 text-gray-400" />}
                  </button>
                </td>
                <td className="py-3 text-right">
                  <button onClick={() => { setEditing(item); setName(item.name); setPrice(item.price.toString().replace('.', ',')); setCostPrice(item.costPrice != null ? item.costPrice.toString().replace('.', ',') : ''); setActive(item.active); setShowForm(true) }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"><Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" /></button>
                  <button onClick={() => handleDelete(item.id)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"><Trash2 className="w-4 h-4 text-red-500" /></button>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
