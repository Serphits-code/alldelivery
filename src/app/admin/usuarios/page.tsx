'use client'

import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useSession } from 'next-auth/react'
import toast from 'react-hot-toast'

interface User {
  id: string
  name: string
  email: string
  role: string
  active: boolean
}

export default function UsersPage() {
  const { data: session } = useSession()
  const [users, setUsers] = useState<User[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('admin')
  const [active, setActive] = useState(true)

  useEffect(() => { fetchUsers() }, [])

  const fetchUsers = async () => {
    const res = await fetch('/api/admin/users')
    if (res.ok) setUsers(await res.json())
  }

  const resetForm = () => { setName(''); setEmail(''); setPassword(''); setRole('admin'); setActive(true); setEditing(null); setShowForm(false) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const body: any = { name, email, role, active }
    if (password) body.password = password
    const url = editing ? `/api/admin/users/${editing.id}` : '/api/admin/users'
    const method = editing ? 'PATCH' : 'POST'
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (res.ok) { toast.success(editing ? 'Atualizado' : 'Criado'); resetForm(); fetchUsers() }
    else { const d = await res.json().catch(() => ({})); toast.error(d.error || 'Erro ao salvar') }
  }

  const handleDelete = async (user: User) => {
    if (user.id === (session?.user as any)?.id) { toast.error('Não pode excluir a si mesmo'); return }
    if (!confirm('Excluir este usuário?')) return
    const res = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Excluído'); fetchUsers() }
  }

  const roleLabels: Record<string, string> = { admin: 'Admin', garcom: 'Garçom', entregador: 'Entregador', operador: 'Operador de Caixa' }
  const roleColors: Record<string, string> = { admin: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400', garcom: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400', entregador: 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400', operador: 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Usuários</h1>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="btn-primary">
          <Plus className="w-4 h-4 mr-2" /> Novo Usuário
        </button>
      </div>
      {showForm && (
        <div className="card mb-6">
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="label">Nome</label><input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input" required /></div>
            <div><label className="label">Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" required /></div>
            <div><label className="label">Senha {editing && '(deixe vazio para manter)'}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" {...(!editing ? { required: true } : {})} /></div>
            <div><label className="label">Papel</label>
              <select value={role} onChange={(e) => setRole(e.target.value)} className="input">
                <option value="admin">Admin</option>
                <option value="operador">Operador de Caixa</option>
                <option value="garcom">Garçom</option>
                <option value="entregador">Entregador</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="rounded" /> Ativo</label>
            <div className="flex gap-3 sm:col-span-2">
              <button type="submit" className="btn-primary">{editing ? 'Salvar' : 'Criar'}</button>
              <button type="button" onClick={resetForm} className="btn-secondary">Cancelar</button>
            </div>
          </form>
        </div>
      )}
      <div className="card">
        <table className="w-full text-sm">
          <thead><tr className="border-b dark:border-gray-700 text-left">
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Nome</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Email</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Papel</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400">Status</th>
            <th className="pb-3 font-medium text-gray-500 dark:text-gray-400 text-right">Ações</th>
          </tr></thead>
          <tbody className="divide-y dark:divide-gray-700">
            {users.map((user) => (
              <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="py-3 font-medium text-gray-900 dark:text-white">{user.name}</td>
                <td className="py-3 text-gray-600 dark:text-gray-400">{user.email}</td>
                <td className="py-3"><span className={`badge ${roleColors[user.role] || ''}`}>{roleLabels[user.role] || user.role}</span></td>
                <td className="py-3"><span className={`badge ${user.active ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>{user.active ? 'Ativo' : 'Inativo'}</span></td>
                <td className="py-3 text-right">
                  <button onClick={() => { setEditing(user); setName(user.name); setEmail(user.email); setRole(user.role); setActive(user.active); setPassword(''); setShowForm(true) }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"><Pencil className="w-4 h-4 text-gray-500 dark:text-gray-400" /></button>
                  <button onClick={() => handleDelete(user)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"><Trash2 className="w-4 h-4 text-red-500" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
