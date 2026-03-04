'use client'

import { useEffect, useState, useRef } from 'react'
import { Save, Globe, Palette, MapPin, Image as ImageIcon, Sun, Moon, Upload, X } from 'lucide-react'
import toast from 'react-hot-toast'
import Image from 'next/image'

const ESTADOS_BR = [
  { sigla: 'AC', nome: 'Acre' }, { sigla: 'AL', nome: 'Alagoas' }, { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' }, { sigla: 'BA', nome: 'Bahia' }, { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' }, { sigla: 'ES', nome: 'Espírito Santo' },
  { sigla: 'GO', nome: 'Goiás' }, { sigla: 'MA', nome: 'Maranhão' }, { sigla: 'MT', nome: 'Mato Grosso' },
  { sigla: 'MS', nome: 'Mato Grosso do Sul' }, { sigla: 'MG', nome: 'Minas Gerais' },
  { sigla: 'PA', nome: 'Pará' }, { sigla: 'PB', nome: 'Paraíba' }, { sigla: 'PR', nome: 'Paraná' },
  { sigla: 'PE', nome: 'Pernambuco' }, { sigla: 'PI', nome: 'Piauí' }, { sigla: 'RJ', nome: 'Rio de Janeiro' },
  { sigla: 'RN', nome: 'Rio Grande do Norte' }, { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' }, { sigla: 'RR', nome: 'Roraima' }, { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' }, { sigla: 'SE', nome: 'Sergipe' }, { sigla: 'TO', nome: 'Tocantins' },
]

const COLOR_PRESETS = [
  { name: 'Azul', value: '#3b82f6' },
  { name: 'Vermelho', value: '#ef4444' },
  { name: 'Verde', value: '#22c55e' },
  { name: 'Laranja', value: '#f97316' },
  { name: 'Roxo', value: '#8b5cf6' },
  { name: 'Rosa', value: '#ec4899' },
  { name: 'Teal', value: '#14b8a6' },
  { name: 'Âmbar', value: '#f59e0b' },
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
  store_logo: string
  theme_mode: string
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
    store_logo: '',
    theme_mode: 'light',
  })
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/admin/settings')
      .then((r) => r.json())
      .then((data) => setSettings((prev) => ({ ...prev, ...data })))
  }, [])

  const handleSave = async () => {
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    })
    if (res.ok) toast.success('Configurações salvas!')
    else { const d = await res.json().catch(() => ({})); toast.error(d.error || 'Erro ao salvar') }
  }

  const update = (key: keyof Settings, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/upload', { method: 'POST', body: fd })
      if (res.ok) {
        const data = await res.json()
        update('store_logo', data.url)
        toast.success('Logo enviado!')
      } else {
        toast.error('Erro ao enviar logo')
      }
    } catch {
      toast.error('Erro ao enviar logo')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Configurações</h1>
        <button onClick={handleSave} className="btn-primary">
          <Save className="w-4 h-4 mr-2" /> Salvar
        </button>
      </div>

      <div className="space-y-6">
        {/* Store info */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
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

        {/* Logo */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-primary-600" /> Logo do Estabelecimento
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            A logo aparecerá no cardápio, checkout e em todas as páginas visíveis ao cliente.
          </p>
          <div className="flex items-center gap-6">
            {settings.store_logo ? (
              <div className="relative group">
                <div className="w-24 h-24 rounded-xl overflow-hidden border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 relative">
                  <Image src={settings.store_logo} alt="Logo" fill className="object-contain" />
                </div>
                <button
                  onClick={() => update('store_logo', '')}
                  className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="w-24 h-24 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 flex items-center justify-center">
                <ImageIcon className="w-8 h-8 text-gray-300 dark:text-gray-600" />
              </div>
            )}
            <div>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="btn-secondary"
              >
                <Upload className="w-4 h-4 mr-2" />
                {uploading ? 'Enviando...' : settings.store_logo ? 'Trocar Logo' : 'Enviar Logo'}
              </button>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">Qualquer formato — será convertida para WebP automaticamente</p>
            </div>
          </div>
        </div>

        {/* Appearance */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary-600" /> Aparência
          </h2>

          {/* Color */}
          <div className="mb-6">
            <label className="label mb-3">Cor Principal</label>
            <div className="flex flex-wrap gap-3 mb-3">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  onClick={() => update('primary_color', preset.value)}
                  className={`w-10 h-10 rounded-xl border-2 transition-all ${
                    settings.primary_color === preset.value
                      ? 'border-gray-900 dark:border-white scale-110 shadow-lg'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: preset.value }}
                  title={preset.name}
                />
              ))}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.primary_color}
                onChange={(e) => update('primary_color', e.target.value)}
                className="w-12 h-10 rounded cursor-pointer border-0"
              />
              <input
                type="text"
                value={settings.primary_color}
                onChange={(e) => update('primary_color', e.target.value)}
                className="input w-32"
                placeholder="#3b82f6"
              />
              <div className="flex-1 h-10 rounded-lg" style={{ backgroundColor: settings.primary_color }} />
            </div>
          </div>

          {/* Theme */}
          <div>
            <label className="label mb-3">Tema do Sistema</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => update('theme_mode', 'light')}
                className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${
                  settings.theme_mode === 'light'
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-white border border-gray-200 dark:border-gray-600 flex items-center justify-center">
                  <Sun className="w-5 h-5 text-yellow-500" />
                </div>
                <div className="text-left">
                  <p className="font-medium text-gray-900 dark:text-white">Light</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Tema claro</p>
                </div>
              </button>
              <button
                onClick={() => update('theme_mode', 'dark')}
                className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${
                  settings.theme_mode === 'dark'
                    ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-gray-900 flex items-center justify-center">
                  <Moon className="w-5 h-5 text-yellow-300" />
                </div>
                <div className="text-left">
                  <p className="font-medium text-gray-900 dark:text-white">Dark</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Tema escuro</p>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* City */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-primary-600" /> Cidade de Operação
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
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
            <p className="mt-3 text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 rounded-lg px-3 py-2">
              ✓ Os endereços serão geocodificados como:{' '}
              <strong>
                {'{endereço}'}, {settings.city_name} - {settings.city_state}
              </strong>
            </p>
          )}
        </div>

        {/* System info */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4">Informações do Sistema</h2>
          <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
            <p><strong>Runtime:</strong> Bun + Next.js 15</p>
            <p><strong>Database:</strong> PostgreSQL + Prisma</p>
            <p><strong>Versão:</strong> 1.0.0</p>
          </div>
        </div>
      </div>
    </div>
  )
}
