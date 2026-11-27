'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState, useRef } from 'react'
import { Save, Globe, Palette, MapPin, Image as ImageIcon, Sun, Moon, Upload, X, Printer, Copy, RefreshCw, Truck, CreditCard, Download, Monitor, Wifi, Layers } from 'lucide-react'
import toast from 'react-hot-toast'
import { normalizePixMode, type PixMode } from '@/lib/pix-mode'

const AdminMapPicker = dynamic<{
  lat: number
  lng: number
  onChange: (lat: number, lng: number) => void
}>(() => import('@/components/admin/whatsapp/AdminMapPicker'), { ssr: false })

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

const PIX_MODE_OPTIONS: Array<{
  value: PixMode
  label: string
  description: string
  badge?: string
}> = [
  {
    value: 'manual',
    label: 'Manual',
    description: 'Mantém o fluxo atual com confirmação do PIX via WhatsApp.',
  },
  {
    value: 'maquineta',
    label: 'Maquineta',
    description: 'O entregador leva a maquineta para receber o PIX na entrega.',
  },
  {
    value: 'gateway',
    label: 'Gateway de Pagamento',
    description: 'Preparação para integração futura com pagamento online.',
    badge: 'Em breve',
  },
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
  print_enabled: string
  print_api_password: string
  delivery_tracking_enabled: string
  pix_mode: PixMode
  card_debit_fee_pct: string
  card_credit_fee_pct: string
  vroom_depot_lat: string
  vroom_depot_lng: string
}

function getBrazilianPhoneDigits(value: string): string {
  let digits = value.replace(/\D/g, '')

  if (digits.length > 11 && digits.startsWith('55')) {
    digits = digits.slice(2)
  }

  return digits.slice(0, 11)
}

function formatBrazilianPhoneInput(value: string): string {
  const digits = getBrazilianPhoneDigits(value)

  if (!digits) return ''
  if (digits.length <= 2) return `(${digits}`

  const ddd = digits.slice(0, 2)
  const number = digits.slice(2)

  if (digits.length <= 6) {
    return `(${ddd}) ${number}`
  }

  if (digits.length <= 10) {
    const firstPart = number.slice(0, 4)
    const secondPart = number.slice(4)
    return secondPart ? `(${ddd}) ${firstPart}-${secondPart}` : `(${ddd}) ${firstPart}`
  }

  return `(${ddd}) ${number.slice(0, 5)}-${number.slice(5)}`
}

function isValidBrazilianPhone(value: string): boolean {
  const digits = getBrazilianPhoneDigits(value)
  return digits.length === 10 || digits.length === 11
}

const DEFAULT_SETTINGS: Settings = {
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
  print_enabled: 'false',
  print_api_password: '',
  delivery_tracking_enabled: 'true',
  pix_mode: 'manual',
  card_debit_fee_pct: '1.99',
  card_credit_fee_pct: '4.99',
  vroom_depot_lat: '',
  vroom_depot_lng: '',
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loadedSettings, setLoadedSettings] = useState<Settings | null>(null)
  const [loadingSettings, setLoadingSettings] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [showDepotMap, setShowDepotMap] = useState(false)
  const [downloadInfo, setDownloadInfo] = useState<{
    available: boolean
    exe: { filename: string; url: string; sizeFormatted: string } | null
    portable: { filename: string; url: string; sizeFormatted: string } | null
    version: string
  } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const parsedDepotLat = Number.parseFloat(settings.vroom_depot_lat)
  const parsedDepotLng = Number.parseFloat(settings.vroom_depot_lng)
  const parsedCityLat = Number.parseFloat(settings.city_lat)
  const parsedCityLng = Number.parseFloat(settings.city_lng)
  const depotLat = Number.isFinite(parsedDepotLat)
    ? parsedDepotLat
    : Number.isFinite(parsedCityLat)
      ? parsedCityLat
      : -8.485794
  const depotLng = Number.isFinite(parsedDepotLng)
    ? parsedDepotLng
    : Number.isFinite(parsedCityLng)
      ? parsedCityLng
      : -36.236579

  useEffect(() => {
    let cancelled = false

    const loadSettings = async () => {
      try {
        const res = await fetch('/api/admin/settings')
        if (!res.ok) {
          throw new Error('Falha ao carregar configurações')
        }

        const data = await res.json()
        if (cancelled) return

        const nextSettings = {
          ...DEFAULT_SETTINGS,
          ...data,
          pix_mode: normalizePixMode(data.pix_mode),
          store_phone: formatBrazilianPhoneInput(String(data.store_phone ?? '')),
        }
        setSettings(nextSettings)
        setLoadedSettings(nextSettings)
      } catch {
        if (!cancelled) {
          toast.error('Não foi possível carregar as configurações salvas')
        }
      } finally {
        if (!cancelled) {
          setLoadingSettings(false)
        }
      }
    }

    loadSettings()

    fetch('/api/print/download-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!cancelled && info) setDownloadInfo(info)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!showDepotMap) return

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = originalOverflow
    }
  }, [showDepotMap])

  const handleSave = async () => {
    if (!loadedSettings) {
      toast.error('Aguarde o carregamento das configurações antes de salvar')
      return
    }

    if (settings.store_phone && !isValidBrazilianPhone(settings.store_phone)) {
      toast.error('Informe um telefone brasileiro válido com DDD')
      return
    }

    const changedEntries = Object.entries(settings).filter(([key, value]) => {
      return loadedSettings[key as keyof Settings] !== value
    })

    if (changedEntries.length === 0) {
      toast('Nenhuma alteração pendente')
      return
    }

    setSavingSettings(true)

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(changedEntries)),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || 'Erro ao salvar')
        return
      }

      setLoadedSettings(settings)
      toast.success('Configurações salvas!')
    } finally {
      setSavingSettings(false)
    }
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
        <button onClick={handleSave} disabled={loadingSettings || savingSettings || !loadedSettings} className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed">
          <Save className="w-4 h-4 mr-2" /> {savingSettings ? 'Salvando...' : loadingSettings ? 'Carregando...' : 'Salvar'}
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
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={15}
                placeholder="(11) 99999-9999"
                value={settings.store_phone}
                onChange={(e) => update('store_phone', formatBrazilianPhoneInput(e.target.value))}
                className="input"
              />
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
                <div className="w-24 h-24 rounded-xl overflow-hidden border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex items-center justify-center">
                  <img src={settings.store_logo} alt="Logo" className="w-full h-full object-contain" />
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
                    ? 'border-primary-500 bg-primary-50 dark:border-primary-400 dark:bg-primary-900/40'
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
                    ? 'border-primary-500 bg-primary-50 dark:border-primary-400 dark:bg-primary-900/40'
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

        {/* Base V-ROOM */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-2">
            <Truck className="w-5 h-5 text-primary-600" /> Base do V-ROOM
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Defina no mapa onde fica o estabelecimento. Esse ponto passa a ser a base de retorno do V-ROOM,
            para a rota considerar o ciclo completo do entregador.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="label">Latitude da Base</label>
              <input
                type="text"
                value={settings.vroom_depot_lat}
                onChange={(e) => update('vroom_depot_lat', e.target.value)}
                placeholder="Ex: -8.047562"
                className="input"
              />
            </div>
            <div>
              <label className="label">Longitude da Base</label>
              <input
                type="text"
                value={settings.vroom_depot_lng}
                onChange={(e) => update('vroom_depot_lng', e.target.value)}
                placeholder="Ex: -34.877003"
                className="input"
              />
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium text-gray-900 dark:text-white">Selecionar no mapa</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Abra o mapa em uma janela separada para marcar a base sem ocupar toda a página.
                </p>
              </div>
              <button type="button" onClick={() => setShowDepotMap(true)} className="btn-secondary whitespace-nowrap">
                <MapPin className="w-4 h-4 mr-2" /> Abrir mapa da base
              </button>
            </div>
          </div>

          <p className="mt-3 text-sm text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 rounded-lg px-3 py-2">
            {settings.vroom_depot_lat && settings.vroom_depot_lng
              ? `Base configurada em ${settings.vroom_depot_lat}, ${settings.vroom_depot_lng}.`
              : 'Se não houver coordenadas salvas, o mapa usa a cidade configurada apenas como referência visual.'}
          </p>

          {showDepotMap && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <div className="flex h-[min(80vh,640px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-900">
                <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 dark:border-gray-700">
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-white">Base do V-ROOM</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Arraste o pin ou clique no mapa para definir o ponto de saída e retorno do estabelecimento.
                    </p>
                  </div>
                  <button type="button" onClick={() => setShowDepotMap(false)} className="rounded-full p-1 hover:bg-gray-100 dark:hover:bg-gray-800">
                    <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                  </button>
                </div>

                <div className="relative flex-1">
                  <AdminMapPicker
                    lat={depotLat}
                    lng={depotLng}
                    onChange={(lat, lng) => {
                      update('vroom_depot_lat', lat.toFixed(6))
                      update('vroom_depot_lng', lng.toFixed(6))
                    }}
                  />
                </div>

                <div className="border-t border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-700 dark:bg-gray-800">
                  <p className="text-xs font-mono text-gray-500 dark:text-gray-400">
                    {depotLat.toFixed(6)}, {depotLng.toFixed(6)}
                  </p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => setShowDepotMap(false)} className="btn-secondary">
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Entrega */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Truck className="w-5 h-5 text-primary-600" /> Entrega
          </h2>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-gray-900 dark:text-white">Mostrar rota do entregador para o cliente</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Quando o pedido estiver em rota, exibe ou oculta o mapa em tempo real na p&aacute;gina do pedido.
              </p>
            </div>
            <button
              onClick={() => update('delivery_tracking_enabled', settings.delivery_tracking_enabled === 'true' ? 'false' : 'true')}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.delivery_tracking_enabled === 'true' ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600'
              }`}
              aria-pressed={settings.delivery_tracking_enabled === 'true'}
              aria-label="Alternar visualiza\u00e7\u00e3o em tempo real da rota do entregador"
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.delivery_tracking_enabled === 'true' ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* PIX */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary-600" /> PIX
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Defina como os pedidos em PIX devem ser operados no sistema e no fluxo do cliente.
          </p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {PIX_MODE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => update('pix_mode', option.value)}
                className={`rounded-xl border-2 p-4 text-left transition-all ${
                  settings.pix_mode === option.value
                    ? 'border-primary-500 bg-primary-50 dark:border-primary-400 dark:bg-primary-900/40'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-medium text-gray-900 dark:text-white">{option.label}</span>
                  {option.badge && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                      {option.badge}
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">{option.description}</p>
              </button>
            ))}
          </div>

          {settings.pix_mode === 'gateway' && (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
              Enquanto o gateway não for integrado, o checkout continua usando o fluxo manual atual via WhatsApp.
            </p>
          )}
        </div>

        {/* Taxas Financeiras (DRE) */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary-600" /> Taxas de Cartão (DRE / Relatórios)
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Percentuais estimados descontados pelas maquinetas no cálculo do Resultado Líquido na página de Relatórios.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Taxa Débito (%)</label>
              <input
                type="text"
                value={settings.card_debit_fee_pct}
                onChange={(e) => update('card_debit_fee_pct', e.target.value)}
                placeholder="1.99"
                className="input"
              />
            </div>
            <div>
              <label className="label">Taxa Crédito (%)</label>
              <input
                type="text"
                value={settings.card_credit_fee_pct}
                onChange={(e) => update('card_credit_fee_pct', e.target.value)}
                placeholder="4.99"
                className="input"
              />
            </div>
          </div>
        </div>

        {/* Impressão */}
        <div className="card">
          <h2 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Printer className="w-5 h-5 text-primary-600" /> Impressão
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Conecte o aplicativo AllDelivery Print (Electron) para imprimir pedidos automaticamente nas impressoras do seu computador.
          </p>

          {/* Toggle */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="font-medium text-gray-900 dark:text-white">Habilitar Impressão</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">Ativa a API de comunicação com o aplicativo de impressão</p>
            </div>
            <button
              onClick={() => update('print_enabled', settings.print_enabled === 'true' ? 'false' : 'true')}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                settings.print_enabled === 'true' ? 'bg-primary-600' : 'bg-gray-300 dark:bg-gray-600'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  settings.print_enabled === 'true' ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {settings.print_enabled === 'true' && (
            <div className="space-y-4 border-t border-gray-200 dark:border-gray-700 pt-4">
              {/* URL de Conexão */}
              <div>
                <label className="label">URL de Conexão</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={typeof window !== 'undefined' ? `${window.location.origin}/api/print` : '/api/print'}
                    className="input flex-1 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`${window.location.origin}/api/print`)
                      toast.success('URL copiada!')
                    }}
                    className="btn-secondary px-3"
                    title="Copiar URL"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Use esta URL no aplicativo AllDelivery Print para conectar</p>
              </div>

              {/* Senha da API */}
              <div>
                <label className="label">Senha da API</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={settings.print_api_password}
                    onChange={(e) => update('print_api_password', e.target.value)}
                    className="input flex-1 font-mono"
                    placeholder="Clique em gerar para criar uma senha"
                  />
                  <button
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
                      let pwd = ''
                      const arr = new Uint8Array(16)
                      crypto.getRandomValues(arr)
                      for (let i = 0; i < 16; i++) pwd += chars[arr[i] % chars.length]
                      update('print_api_password', pwd)
                      toast.success('Senha gerada!')
                    }}
                    className="btn-secondary px-3"
                    title="Gerar nova senha"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(settings.print_api_password)
                      toast.success('Senha copiada!')
                    }}
                    className="btn-secondary px-3"
                    title="Copiar senha"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Informe esta senha no aplicativo AllDelivery Print para autenticar a conexão</p>
              </div>

              {/* Download do Aplicativo Desktop */}
              <div className="bg-primary-50/70 dark:bg-gray-800/90 border border-primary-200 dark:border-gray-700 rounded-xl p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-primary-600 text-white flex items-center justify-center shadow-md">
                      <Monitor className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 dark:text-white text-base">
                        AllDelivery Print Desktop (Windows)
                      </h3>
                      <p className="text-xs text-gray-600 dark:text-gray-300">
                        {downloadInfo?.exe
                          ? `Instalador oficial pronto (${downloadInfo.exe.sizeFormatted}) • Versão ${downloadInfo.version}`
                          : 'Aplicativo Desktop para impressoras térmicas e ponte local'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                    <a
                      href={downloadInfo?.exe?.url || '/downloads/AllDelivery-Print-Setup.exe'}
                      download
                      className="btn-primary flex items-center justify-center gap-2 w-full sm:w-auto shadow-md text-xs py-2.5 px-4"
                    >
                      <Download className="w-4 h-4" /> Baixar Instalador (.exe)
                    </a>
                    {downloadInfo?.portable && (
                      <a
                        href={downloadInfo.portable.url}
                        download
                        className="btn-secondary flex items-center justify-center gap-2 w-full sm:w-auto text-xs py-2.5 px-4"
                        title="Executável portátil sem necessidade de instalação"
                      >
                        <Monitor className="w-4 h-4" /> Versão Portátil
                      </a>
                    )}
                  </div>
                </div>

                {/* Recursos Principais */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 pt-4 border-t border-primary-200/80 dark:border-gray-700 text-xs">
                  <div className="flex items-start gap-2 text-gray-700 dark:text-gray-300">
                    <Layers className="w-4 h-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-gray-900 dark:text-white">Perfis por Categoria:</strong> Crie cards para impressoras diferentes (hambúrgueres na cozinha, bebidas no bar) com títulos personalizados impressos no cupom.
                    </div>
                  </div>
                  <div className="flex items-start gap-2 text-gray-700 dark:text-gray-300">
                    <Wifi className="w-4 h-4 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-gray-900 dark:text-white">Ponte Local Offline:</strong> Libera acesso local na porta 3333 via cabo. Garçons lançam no Wi-Fi e imprime direto, mesmo se a internet cair.
                    </div>
                  </div>
                </div>
              </div>

              {/* Como Funciona */}
              <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-4 text-xs text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700">
                <p className="font-semibold text-gray-900 dark:text-white mb-2 text-sm flex items-center gap-2">
                  <Printer className="w-4 h-4 text-primary-500" /> Passo a Passo de Instalação:
                </p>
                <ol className="list-decimal list-inside space-y-1.5">
                  <li>Baixe o <strong>AllDelivery-Print-Setup.exe</strong> acima e instale no computador da loja (conectado ao cabo de rede).</li>
                  <li>Insira a <strong>URL de Conexão</strong> e a <strong>Senha da API</strong> gerada acima.</li>
                  <li>No painel do aplicativo, adicione os <strong>Cards de Impressão</strong> e selecione as impressoras térmicas e categorias desejadas.</li>
                  <li>O aplicativo exibirá um <strong>QR Code na tela</strong>: aponte a câmera dos celulares dos garçons para abrir o sistema na rede local com contingência offline automática!</li>
                </ol>
              </div>
            </div>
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
