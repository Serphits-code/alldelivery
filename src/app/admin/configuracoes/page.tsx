'use client'

import { useEffect, useState } from 'react'
import { Save, Globe, Palette, MapPin } from 'lucide-react'
import toast from 'react-hot-toast'

const ESTADOS_BR = [
  { sigla: 'AC', nome: 'Acre' },
  { sigla: 'AL', nome: 'Alagoas' },
  { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' },
  { sigla: 'BA', nome: 'Bahia' },
  { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' },
  { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' },
  { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' },
  { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' },
  { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' },
  { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' },
  { sigla: 'RR', nome: 'Roraima' },
  { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' },
  { sigla: 'SE', nome: 'Sergipe' },
  { sigla: 'TO', nome: 'Tocantins' },
]

interface Settings {
  primary_color: string
  store_name: string
  store_phone: string
  store_address: string
  delivery_open: string
  city_name: string
  city_state: string
  city_lat: string
  city_lng: string
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>({
    primary_color: '#3b82f6',
    store_name: '',
    store_phone: '',
    store_address: '',
    delivery_open: 'false',
    city_name: '',
    city_state: '',
    city_lat: '',
    city_lng: '',
  })

  useEffect(() => {
    fetch('/api/admin/settings')
      .then((r) => r.json())
      .then(setSettings)
  }, [])

  const handleSave = async () => {
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    })
    if (res.ok) toast.success('Configurações salvas')
    else { const d = await res.json().catch(() => ({})); toast.error(d.error || 'Erro ao salvar') }
  }

  const update = (key: keyof Settings, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Configurações</h1>
        <button onClick={handleSave} className="btn-primary">
          <Save className="w-4 h-4 mr-2" /> Salvar
        </button>
      </div>

      <div className="space-y-6">
        <div className="card">
          <h2 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Globe className="w-5 h-5 text-primary-600" /> Dados do Estabelecimento
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Nome do Estabelecimento</label>
              <input type="text" value={settings.store_name} onChange={(e) => update('store_name', e.target.value)} className="input" />
            </div>
            <div>
              <label className="label">Telefone</label>
              <input type="text" value={settings.store_phone} onChange={(e) => update('store_phone', e.target.value)} className="input" />
            </div>
            <div className="md:col-span-2">
              <label className="label">Endereço</label>
              <input type="text" value={settings.store_address} onChange={(e) => update('store_address', e.target.value)} className="input" />
            </div>
          </div>
        </div>

        <div className="card">
          <h2 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary-600" /> Aparência
          </h2>
          <div>
            <label className="label">Cor Principal</label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.primary_color}
                onChange={(e) => update('primary_color', e.target.value)}
                className="w-12 h-10 rounded cursor-pointer"
              />
              <input
                type="text"
                value={settings.primary_color}
                onChange={(e) => update('primary_color', e.target.value)}
                className="input w-32"
              />
            </div>
          </div>
        </div>

        <div className="card">
          <h2 className="font-bold text-gray-900 mb-1 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-primary-600" /> Cidade de Operação
          </h2>
          <p className="text-sm text-gray-500 mb-4">
            Os clientes não precisam digitar a cidade — ela será adicionada automaticamente ao buscar o endereço.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Estado</label>
              <select
                value={settings.city_state}
                onChange={(e) => update('city_state', e.target.value)}
                className="input"
              >
                <option value="">Selecione o estado</option>
                {ESTADOS_BR.map((e) => (
                  <option key={e.sigla} value={e.sigla}>
                    {e.nome} ({e.sigla})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Cidade</label>
              <input
                type="text"
                value={settings.city_name}
                onChange={(e) => update('city_name', e.target.value)}
                placeholder="Ex: Cachoeirinha"
                className="input"
              />
            </div>
          </div>
          {settings.city_name && settings.city_state && (
            <p className="mt-3 text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
              ✓ Os endereços serão geocodificados como:{' '}
              <strong>
                {'{endereço}'}, {settings.city_name} - {settings.city_state}
              </strong>
            </p>
          )}
        </div>

        <div className="card">
          <h2 className="font-bold text-gray-900 mb-4">Informações do Sistema</h2>
          <div className="text-sm text-gray-600 space-y-1">
            <p><strong>Runtime:</strong> Bun + Next.js 15</p>
            <p><strong>Database:</strong> PostgreSQL + Prisma</p>
            <p><strong>Versão:</strong> 1.0.0</p>
          </div>
        </div>
      </div>
    </div>
  )
}
