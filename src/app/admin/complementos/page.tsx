'use client'

import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface Complement {
  id: string
  name: string
  active: boolean
  _count: { products: number }
}

export default function ComplementsPage() {
  const [items, setItems] = useState<Complement[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Complement | null>(null)
  const [name, setName] = useState('')

  useEffect(() => { fetchItems() }, [])

  const fetchItems = async () => {
    const res = await fetch('/api/admin/complements')
    if (res.ok) setItems(await res.json())
  }

  const resetForm = () => { setName(''); setEditing(null); setShowForm(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const url = editing ? `/api/admin/complements/${editing.id}` : '/api/admin/complements'
    const method = editing ? 'PATCH' : 'POST'
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
    if (res.ok) { toast.success(editing ? 'Atualizado' : 'Criado'); resetForm(); fetchItems() }
    else { const d = await res.json(); toast.error(d.error || 'Erro') }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir este complemento?')) return
    const res = await fetch(`/api/admin/complements/${id}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Excluído'); fetchItems() }
  }

  const handleToggleActive = async (item: Complement) => {
    const res = await fetch(`/api/admin/complements/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !item.active }),
    })

    if (res.ok) {
      toast.success(item.active ? 'Complemento marcado como indisponível' : 'Complemento marcado como disponível')
      fetchItems()
      return
    }

    const data = await res.json().catch(() => ({}))
    toast.error(data.error || 'Erro ao atualizar disponibilidade')
  }

  const renderToggle = (checked: boolean, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-green-500' : 'bg-gray-400 dark:bg-gray-600'}`}
      aria-label={checked ? 'Marcar como indisponível' : 'Marcar como disponível'}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : 'translate-x-1'}`}
      />
    </button>
  )

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Complementos</h1>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" /> Novo Complemento
        </button>
      </div>
      {showForm && (
        <div className="card mb-6">
          <form onSubmit={handleSubmit} className="flex gap-4 items-end">
            <div className="flex-1">
              <label className="label">Nome</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" required autoFocus />
            </div>
            <button type="submit" className="btn-primary">{editing ? 'Salvar' : 'Criar'}</button>
            <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
          </form>
        </div>
      )}
      <div className="card">
        <table className="w-full text-sm">
          <thead><tr className="border-b dark:border-gray-700 text-left">
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Nome</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Produtos</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Disponível</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400 text-right">Ações</th>
          </tr></thead>
          <tbody className="divide-y dark:divide-gray-700">
            {items.length === 0 && (
              <tr><td colSpan={4} className="py-6 text-center text-gray-400 dark:text-gray-500">Nenhum complemento cadastrado</td></tr>
            )}
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="py-3 font-medium text-gray-900 dark:text-white">{item.name}</td>
                <td className="py-3 text-gray-600 dark:text-gray-400">{item._count.products}</td>
                <td className="py-3">
                  <div className="flex items-center gap-3">
                    {renderToggle(item.active, () => handleToggleActive(item))}
                    <span className={`text-xs font-medium ${item.active ? 'text-green-600 dark:text-green-400' : 'text-gray-500 dark:text-gray-400'}`}>
                      {item.active ? 'Disponível' : 'Indisponível'}
                    </span>
                  </div>
                </td>
                <td className="py-3 text-right">
                  <button onClick={() => { setEditing(item); setName(item.name); setShowForm(true) }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"><Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" /></button>
                  <button onClick={() => handleDelete(item.id)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"><Trash2 className="w-4 h-4 text-red-500" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
