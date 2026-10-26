'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import { MapPin, Phone, User, Search, Check, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'

const PinConfirmMap = dynamic(() => import('@/components/public/PinConfirmMap'), { ssr: false })

export interface DeliveryFormData {
  customerName: string
  customerPhone: string
  customerAddress: string
  addressNumber: string
  reference: string
  customerLat: number | null
  customerLng: number | null
  deliveryZoneId: string | null
  deliveryZoneName: string | null
  deliveryFee: number
}

interface DeliveryZoneOption {
  id: string
  name: string
  fee: number
  color?: string
}

interface Props {
  data: DeliveryFormData
  onChange: (updated: Partial<DeliveryFormData>) => void
  disabled?: boolean
}

// Formatar telefone BR: (XX) 9XXXX-XXXX
function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits.length ? `(${digits}` : ''
  if (digits.length <= 3) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3, 7)}-${digits.slice(7)}`
}

export default function DeliveryAddressFormWithMap({ data, onChange, disabled }: Props) {
  const [lookingUpCustomer, setLookingUpCustomer] = useState(false)
  const [savedAddresses, setSavedAddresses] = useState<Array<{ address: string; addressNumber: string; reference: string; lat: number; lng: number }>>([])
  const [zones, setZones] = useState<DeliveryZoneOption[]>([])
  const [showMap, setShowMap] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [verifyingZone, setVerifyingZone] = useState(false)
  const [defaultCityCoords, setDefaultCityCoords] = useState<{ lat: number; lng: number }>({ lat: -29.98, lng: -51.18 })
  const lookupTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Carregar zonas e cidade padrão
  useEffect(() => {
    fetch('/api/public/delivery-zones')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setZones(d)
      })
      .catch(() => {})

    fetch('/api/public/city')
      .then((r) => r.json())
      .then((d) => {
        if (d.lat && d.lng) {
          setDefaultCityCoords({ lat: parseFloat(d.lat), lng: parseFloat(d.lng) })
        }
      })
      .catch(() => {})
  }, [])

  // Verificar zona por coordenadas
  const checkDeliveryZone = useCallback(async (lat: number, lng: number) => {
    setVerifyingZone(true)
    try {
      const res = await fetch(`/api/public/delivery-zone?lat=${lat}&lng=${lng}`)
      if (res.ok) {
        const d = await res.json()
        if (d.found && d.zone) {
          onChange({
            customerLat: lat,
            customerLng: lng,
            deliveryZoneId: d.zone.id,
            deliveryZoneName: d.zone.name,
            deliveryFee: Number(d.zone.fee || 0),
          })
          return
        }
      }
      // Não encontrou zona
      onChange({
        customerLat: lat,
        customerLng: lng,
        deliveryZoneId: null,
        deliveryZoneName: null,
        deliveryFee: 0,
      })
    } catch {} finally {
      setVerifyingZone(false)
    }
  }, [onChange])

  // Lookup de cliente pelo telefone
  const handlePhoneChange = (val: string) => {
    const formatted = formatPhoneInput(val)
    onChange({ customerPhone: formatted })

    const digits = val.replace(/\D/g, '')
    if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current)

    if (digits.length >= 10) {
      lookupTimerRef.current = setTimeout(async () => {
        setLookingUpCustomer(true)
        try {
          const res = await fetch(`/api/public/customer-lookup?phone=${digits}`)
          if (res.ok) {
            const result = await res.json()
            if (result.found) {
              const updates: Partial<DeliveryFormData> = {}
              if (!data.customerName || data.customerName.trim() === '') {
                updates.customerName = result.name || ''
              }
              if (result.addresses && result.addresses.length > 0) {
                setSavedAddresses(result.addresses)
                // Se o formulário não tiver endereço, preenche o mais recente
                if (!data.customerAddress) {
                  const addr0 = result.addresses[0]
                  updates.customerAddress = addr0.address
                  updates.addressNumber = addr0.addressNumber || ''
                  updates.reference = addr0.reference || ''
                  if (addr0.lat && addr0.lng) {
                    updates.customerLat = addr0.lat
                    updates.customerLng = addr0.lng
                    checkDeliveryZone(addr0.lat, addr0.lng)
                  }
                }
              }
              if (Object.keys(updates).length > 0) {
                onChange(updates)
              }
            } else {
              setSavedAddresses([])
            }
          }
        } catch {} finally {
          setLookingUpCustomer(false)
        }
      }, 500)
    } else {
      setSavedAddresses([])
    }
  }

  // Preencher endereço salvo selecionado
  const selectSavedAddress = (addr: { address: string; addressNumber: string; reference: string; lat: number; lng: number }) => {
    onChange({
      customerAddress: addr.address,
      addressNumber: addr.addressNumber || '',
      reference: addr.reference || '',
      customerLat: addr.lat || null,
      customerLng: addr.lng || null,
    })
    if (addr.lat && addr.lng) {
      checkDeliveryZone(addr.lat, addr.lng)
    }
  }

  // Geocodificar endereço digitado
  const geocodeTypedAddress = async () => {
    const fullQuery = [data.customerAddress, data.addressNumber].filter(Boolean).join(', ')
    if (!fullQuery) return
    setGeocoding(true)
    try {
      const res = await fetch(`/api/public/geocode?address=${encodeURIComponent(fullQuery)}`)
      if (res.ok) {
        const d = await res.json()
        if (d.lat && d.lng) {
          setShowMap(true)
          checkDeliveryZone(d.lat, d.lng)
        }
      }
    } catch {} finally {
      setGeocoding(false)
    }
  }

  // Seleção manual de zona
  const handleZoneSelect = (zoneId: string) => {
    if (!zoneId) {
      onChange({ deliveryZoneId: null, deliveryZoneName: null, deliveryFee: 0 })
      return
    }
    const found = zones.find((z) => z.id === zoneId)
    if (found) {
      onChange({
        deliveryZoneId: found.id,
        deliveryZoneName: found.name,
        deliveryFee: Number(found.fee || 0),
      })
    }
  }

  const currentLat = data.customerLat ?? defaultCityCoords.lat
  const currentLng = data.customerLng ?? defaultCityCoords.lng

  return (
    <div className="space-y-4">
      {/* Telefone & Nome */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center justify-between mb-1">
            <span className="flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-emerald-500" /> WhatsApp / Telefone *
            </span>
            {lookingUpCustomer && (
              <span className="text-[10px] text-emerald-600 animate-pulse font-normal">Buscando cadastro...</span>
            )}
          </label>
          <input
            type="tel"
            placeholder="(XX) 9XXXX-XXXX"
            value={data.customerPhone}
            onChange={(e) => handlePhoneChange(e.target.value)}
            disabled={disabled}
            className="input w-full font-mono text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 mb-1">
            <User className="w-3.5 h-3.5 text-indigo-500" /> Nome do Cliente *
          </label>
          <input
            type="text"
            placeholder="Nome do cliente"
            value={data.customerName}
            onChange={(e) => onChange({ customerName: e.target.value })}
            disabled={disabled}
            className="input w-full text-sm"
          />
        </div>
      </div>

      {/* Endereços salvos encontrados */}
      {savedAddresses.length > 0 && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
          <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 mb-1.5 flex items-center gap-1">
            <span>✨</span> Endereços anteriores deste cliente (clique para preencher):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {savedAddresses.map((addr, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => selectSavedAddress(addr)}
                className="text-xs px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-emerald-300 dark:border-emerald-700 text-gray-800 dark:text-gray-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition flex items-center gap-1 text-left"
              >
                <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                <span className="truncate max-w-[200px]">{addr.address}, {addr.addressNumber || 'S/N'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Endereço & Número */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-3">
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1.5 mb-1">
            <MapPin className="w-3.5 h-3.5 text-red-500" /> Rua / Logradouro *
          </label>
          <div className="relative flex items-center">
            <input
              type="text"
              placeholder="Ex: Rua das Flores, Bairro Centro"
              value={data.customerAddress}
              onChange={(e) => onChange({ customerAddress: e.target.value })}
              disabled={disabled}
              className="input w-full text-sm pr-10"
            />
            <button
              type="button"
              onClick={geocodeTypedAddress}
              disabled={geocoding || !data.customerAddress}
              title="Buscar no mapa"
              className="absolute right-1.5 p-1.5 rounded-lg bg-primary-50 hover:bg-primary-100 text-primary-600 dark:bg-primary-950 dark:hover:bg-primary-900 transition disabled:opacity-40"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1 block">
            Número *
          </label>
          <input
            type="text"
            placeholder="Nº ou S/N"
            value={data.addressNumber}
            onChange={(e) => onChange({ addressNumber: e.target.value })}
            disabled={disabled}
            className="input w-full text-sm font-mono"
          />
        </div>
      </div>

      {/* Referência & Complemento */}
      <div>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1 block">
          Ponto de Referência / Complemento
        </label>
        <input
          type="text"
          placeholder="Ex: Apto 102, portão preto, próximo ao mercado"
          value={data.reference}
          onChange={(e) => onChange({ reference: e.target.value })}
          disabled={disabled}
          className="input w-full text-sm"
        />
      </div>

      {/* Taxa de Entrega & Zona de Entrega */}
      <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
            🛵
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-gray-900 dark:text-white">
                Taxa de Entrega:
              </span>
              <span className="text-base font-black text-amber-600 dark:text-amber-400 font-mono">
                {verifyingZone ? 'Calculando...' : formatCurrency(data.deliveryFee)}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {data.deliveryZoneName ? `Zona: ${data.deliveryZoneName}` : 'Selecione a zona ou confirme no mapa'}
            </p>
          </div>
        </div>

        {/* Dropdown manual de zona */}
        <div className="flex items-center gap-2">
          <select
            value={data.deliveryZoneId || ''}
            onChange={(e) => handleZoneSelect(e.target.value)}
            disabled={disabled}
            className="input text-xs py-1.5 max-w-[200px]"
          >
            <option value="">Selecione a Zona...</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name} ({formatCurrency(z.fee)})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowMap(!showMap)}
            className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-300 transition flex items-center gap-1 shrink-0"
          >
            <span>🗺️ Mapa</span>
            {showMap ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Mapa Interativo Expansível */}
      {showMap && (
        <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
              <span>📍</span> Arraste o pin no mapa para a localização exata do cliente
            </span>
            {data.deliveryZoneName && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                ✓ {data.deliveryZoneName} ({formatCurrency(data.deliveryFee)})
              </span>
            )}
          </div>

          <PinConfirmMap
            lat={currentLat}
            lng={currentLng}
            hideButtons={true}
            onDragEnd={(newLat, newLng) => checkDeliveryZone(newLat, newLng)}
            onConfirm={(newLat, newLng) => checkDeliveryZone(newLat, newLng)}
            onBack={() => setShowMap(false)}
          />
        </div>
      )}
    </div>
  )
}
