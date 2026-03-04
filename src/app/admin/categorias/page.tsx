'use client'

import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'

interface Category {
  id: string
  name: string
  slug: string
  order: number
  active: boolean
  _count: { products: number }
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [name, setName] = useState('')
  const [order, setOrder] = useState(0)
  const [active, setActive] = useState(true)

  useEffect(() => { fetchCategories() }, [])

  const fetchCategories = async () => {
    const res = await fetch('/api/admin/categories')
    if (res.ok) setCategories(await res.json())
  }

  const resetForm = () => { setName(''); setOrder(0); setActive(true); setEditing(null); setShowForm(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const url = editing ? `/api/admin/categories/${editing.id}` : '/api/admin/categories'
    const method = editing ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, order, active }),
    })
    if (res.ok) {
      toast.success(editing ? 'Categoria atualizada' : 'Categoria criada')
      resetForm()
      fetchCategories()
    } else {
      const data = await res.json()
      toast.error(data.error || 'Erro ao salvar')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir esta categoria?')) return
    const res = await fetch(`/api/admin/categories/${id}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Categoria excluída'); fetchCategories() }
    else toast.error('Erro ao excluir')
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Categorias</h1>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" /> Nova Categoria
        </button>
      </div>

      {showForm && (
        <div className="card mb-6">
          <form onSubmit={handleSubmit} className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <label className="label">Nome</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" required />
            </div>
            <div className="w-24">
              <label className="label">Ordem</label>
              <input type="number" value={order} onChange={(e) => setOrder(Number(e.target.value))} className="input" />
            </div>
            <label className="flex items-center gap-2 text-sm pb-2">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" />
              Ativa
            </label>
            <button type="submit" className="btn-primary">
              {editing ? 'Salvar' : 'Criar'}
            </button>
            <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
          </form>
        </div>
      )}

      <div className="card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b dark:border-gray-700 text-left">
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Nome</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Ordem</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Produtos</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Status</th>
              <th className="pb-3 font-medium text-gray-500 dark:text-gray-400 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y dark:divide-gray-700">
            {categories.map((cat) => (
              <tr key={cat.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="py-3 font-medium text-gray-900 dark:text-white">{cat.name}</td>
                <td className="py-3 text-gray-600 dark:text-gray-400">{cat.order}</td>
                <td className="py-3 text-gray-600 dark:text-gray-400">{cat._count.products}</td>
                <td className="py-3">
                  <span className={`badge ${cat.active ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
                    {cat.active ? 'Ativa' : 'Inativa'}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <button onClick={() => { setEditing(cat); setName(cat.name); setOrder(cat.order); setActive(cat.active); setShowForm(true) }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded">
                    <Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                  </button>
                  <button onClick={() => handleDelete(cat.id)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded">
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
