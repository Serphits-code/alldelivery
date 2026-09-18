'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import {
  ArrowLeft, ArrowRight, MapPin, CreditCard, Navigation,
  PenLine, Clock, X, ChevronRight, Phone, User, Store, Truck, Bell, BellOff
} from 'lucide-react'
import { useCartStore } from '@/store/cart'
import { useOrderHistoryStore } from '@/store/order-history'
import { useAddressHistoryStore } from '@/store/address-history'
import { useCustomerProfileStore } from '@/store/customer-profile'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency } from '@/lib/utils'
import { normalizePixMode, pixUsesWhatsappConfirmation, type PixMode } from '@/lib/pix-mode'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

const PinConfirmMap = dynamic(() => import('@/components/public/PinConfirmMap'), { ssr: false })

// Máscara de telefone brasileiro: (XX) X XXXX-XXXX
function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits.length ? `(${digits}` : ''
  if (digits.length <= 3) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3, 7)}-${digits.slice(7)}`
}

// Estágios do checkout
// 'orderType' → retirada ou entrega
// 'identify'  → telefone + identificação do cliente
// 'address'   → seleção/formulário de endereço
// 'pin'       → mapa com pin arrastável para confirmar localização exata
// 'payment'   → pagamento + resumo (sem nome/telefone)
type Stage = 'orderType' | 'identify' | 'address' | 'pin' | 'payment'
type AddressMode = 'select' | 'gps' | 'manual'
type OrderTypeChoice = 'delivery' | 'retirada'

interface LookedUpAddress {
  address: string
  addressNumber: string
  reference: string
  lat: number
  lng: number
}

export default function CheckoutPage() {
  const router = useRouter()
  const { items, getSubtotal, clearCart } = useCartStore()
  const addOrder = useOrderHistoryStore((s) => s.addOrder)
  const { addresses: savedAddresses, saveAddress } = useAddressHistoryStore()
  const customerProfile = useCustomerProfileStore()

  const [stage, setStage] = useState<Stage>('orderType')
  const [orderType, setOrderType] = useState<OrderTypeChoice>('delivery')
  const [deliveryOpen, setDeliveryOpen] = useState<boolean | null>(null)
  const [houseOpen, setHouseOpen] = useState<boolean | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [addressMode, setAddressMode] = useState<AddressMode>('select')
  const [loading, setLoading] = useState(false)
  const [pinLoading, setPinLoading] = useState(false)

  // Status de delivery e preferência inicial
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search)
      if (urlParams.get('type') === 'retirada') {
        setOrderType('retirada')
      }
    }

    fetch('/api/public/delivery-status')
      .then((r) => r.json())
      .then((d) => {
        const dOpen = Boolean(d.deliveryOpen ?? d.open)
        const hOpen = Boolean(d.houseOpen ?? true)
        setDeliveryOpen(dOpen)
        setHouseOpen(hOpen)
        if (!dOpen && hOpen) {
          setOrderType('retirada')
        }
      })
      .catch(() => {
        setDeliveryOpen(true)
        setHouseOpen(true)
      })
  }, [])

  async function handleNotifyMe() {
    if (subscribing) return
    if (!VAPID_PUBLIC_KEY) {
      toast.error('Notificações push não configuradas neste dispositivo.')
      return
    }
    setSubscribing(true)
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        toast.error('Seu navegador não suporta notificações push.')
        return
      }

      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        toast.error('Permita as notificações no navegador para ser avisado.')
        return
      }

      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      })

      const subJson = sub.toJSON()
      await fetch('/api/public/push-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: subJson.keys,
        }),
      })

      setSubscribed(true)
      toast.success('Pronto! Você será avisado quando o delivery abrir.')
    } catch (err) {
      console.error('Push subscription error:', err)
      toast.error('Não foi possível ativar as notificações.')
    } finally {
      setSubscribing(false)
    }
  }

  // Identificação
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupDone, setLookupDone] = useState(false)
  const [isReturning, setIsReturning] = useState(false)
  const [serverAddresses, setServerAddresses] = useState<LookedUpAddress[]>([])

  // GPS
  const [gpsLoading, setGpsLoading] = useState(false)
  const [fromGPS, setFromGPS] = useState(false)
  const gpsTriggeredRef = useRef(false)
  const isSubmittedRef = useRef(false)

  // Pin position tracked from PinConfirmMap drag events
  const [pinLat, setPinLat] = useState<number | null>(null)
  const [pinLng, setPinLng] = useState<number | null>(null)

  // Endereço
  const [address, setAddress] = useState('')
  const [addressNumber, setAddressNumber] = useState('')
  const [reference, setReference] = useState('')
  const [addressError, setAddressError] = useState('')

  // Coordenadas
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)

  // Zona de entrega
  const [deliveryZone, setDeliveryZone] = useState<{ id: string; name: string; fee: number } | null>(null)

  // Pagamento
  const [observations, setObservations] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('pix')
  const [changeFor, setChangeFor] = useState('')
  const [pixMode, setPixMode] = useState<PixMode>('manual')

  // Cidade configurada pelo admin
  const [cityContext, setCityContext] = useState('')
  useEffect(() => {
    fetch('/api/public/city')
      .then((r) => r.json())
      .then((d) => {
        if (d.city_name && d.city_state) setCityContext(`${d.city_name} - ${d.city_state}`)
        else if (d.city_name) setCityContext(d.city_name)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/public/pix-mode')
      .then((r) => r.json())
      .then((d) => setPixMode(normalizePixMode(d.pixMode)))
      .catch(() => {})
  }, [])

  // ── Lookup customer by phone ──────────────────────────────────────────────
  const doPhoneLookup = useCallback(async (rawDigits: string) => {
    if (rawDigits.length < 10) return
    setLookupLoading(true)
    try {
      const res = await fetch(`/api/public/customer-lookup?phone=${rawDigits}`)
      const data = await res.json()
      if (data.found) {
        setName(data.name)
        setIsReturning(true)
        setServerAddresses(data.addresses || [])
        customerProfile.setProfile(rawDigits, data.name)
      } else {
        setIsReturning(false)
        setServerAddresses([])
      }
      setLookupDone(true)
    } catch {
      setLookupDone(true)
      setIsReturning(false)
    } finally {
      setLookupLoading(false)
    }
  }, [customerProfile])

  // ── Auto-fill from localStorage profile on mount ──────────────────────────
  const autoLookupDone = useRef(false)
  useEffect(() => {
    if (autoLookupDone.current) return
    autoLookupDone.current = true
    if (customerProfile.phone) {
      setPhone(formatPhone(customerProfile.phone))
      setName(customerProfile.name)
      doPhoneLookup(customerProfile.phone)
    }
  }, [customerProfile.phone, customerProfile.name, doPhoneLookup])

  // ── Avançar da identificação ────────────────────────────────────────────────
  const handleIdentifyContinue = () => {
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) {
      toast.error('Digite um telefone válido')
      return
    }
    if (!name.trim()) {
      toast.error('Digite seu nome')
      return
    }
    customerProfile.setProfile(digits, name.trim())
    if (orderType === 'retirada') {
      setStage('payment')
    } else {
      setStage('address')
    }
  }

  // ── GPS: pegar localização atual ──────────────────────────────────────────
  const handleUseGPS = () => {
    setAddressMode('gps')
    gpsTriggeredRef.current = false
  }

  useEffect(() => {
    if (addressMode !== 'gps' || gpsTriggeredRef.current) return
    gpsTriggeredRef.current = true
    if (!navigator.geolocation) {
      toast.error('GPS não disponível neste dispositivo')
      setAddressMode('select')
      return
    }
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setLatitude(lat)
        setLongitude(lng)
        try {
          const res = await fetch(`/api/public/geocode?lat=${lat}&lng=${lng}`)
          if (res.ok) {
            const data = await res.json()
            const suggested = data.short || ''
            const looksLikeCityOnly = suggested && !suggested.includes(',') &&
              !/\b(rua|av|avenida|travessa|beco|estrada|rodovia|alameda|praça|r\.)\b/i.test(suggested)
            setAddress(looksLikeCityOnly ? '' : suggested)
          }
        } catch { /* ignore */ }
        setGpsLoading(false)
        setFromGPS(true)
        setAddressMode('select')
        setStage('pin')
      },
      (err) => {
        console.warn('GPS error:', err)
        toast.error('Não foi possível obter sua localização. Ative o GPS ou digite o endereço.')
        setAddressMode('select')
        setGpsLoading(false)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }, [addressMode])

  // ── Usar endereço salvo ou do servidor ────────────────────────────────────
  const handleSelectSavedAddress = (saved: { address: string; addressNumber: string; reference: string; lat: number; lng: number }) => {
    setAddress(saved.address)
    setAddressNumber(saved.addressNumber)
    setReference(saved.reference)
    setLatitude(saved.lat)
    setLongitude(saved.lng)
    setFromGPS(false)
    setStage('pin')
  }

  const subtotal = getSubtotal()
  const deliveryFee = orderType === 'retirada' ? 0 : (deliveryZone?.fee ?? 0)
  const total = subtotal + deliveryFee

  useEffect(() => {
    if (items.length === 0 && !isSubmittedRef.current) {
      router.replace('/carrinho')
    }
  }, [items.length, router])

  if (items.length === 0 && !isSubmittedRef.current) {
    return null
  }

  // ── Geocode address e ir para pin ─────────────────────────────────────────
  const handleContinueToPin = async () => {
    if (!address.trim()) { setAddressError('Digite o endereço'); return }
    setAddressError('')
    setLoading(true)
    try {
      const query = addressNumber ? `${address}, ${addressNumber}` : address
      const res = await fetch(`/api/public/geocode?address=${encodeURIComponent(query)}`)
      const data = await res.json()
      if (data.lat && data.lng) {
        setLatitude(data.lat)
        setLongitude(data.lng)
        setStage('pin')
      } else {
        setAddressError('Endereço não encontrado. Tente incluir o nome do bairro.')
      }
    } catch {
      setAddressError('Erro ao buscar endereço. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  // ── Pin → payment ─────────────────────────────────────────────────────────
  const handlePinConfirm = async (lat: number, lng: number) => {
    if (fromGPS) {
      if (!address.trim()) { toast.error('Preencha o nome da rua'); return }
      if (!addressNumber.trim()) { toast.error('Preencha o número da residência'); return }
    }
    setLatitude(lat)
    setLongitude(lng)
    setPinLoading(true)
    try {
      const res = await fetch(`/api/public/delivery-zone?lat=${lat}&lng=${lng}`)
      const data = await res.json()
      if (data.zone) {
        setDeliveryZone(data.zone)
        setStage('payment')
      } else {
        toast.error('Este local está fora da área de entrega. Ajuste o pin no mapa.')
      }
    } catch {
      toast.error('Erro ao verificar zona de entrega.')
    } finally {
      setPinLoading(false)
    }
  }

  // ── Finalizar pedido ──────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const parsedChangeFor = Number(changeFor)

    if (paymentMethod === 'dinheiro') {
      if (!changeFor.trim()) {
        toast.error('Informe o valor para troco')
        return
      }

      if (!Number.isFinite(parsedChangeFor) || parsedChangeFor < total) {
        toast.error('O valor para troco deve ser maior ou igual ao total')
        return
      }
    }

    if (orderType === 'delivery' && deliveryOpen === false) {
      toast.error('O Delivery está fechado no momento. Selecione Retirada.')
      setStage('orderType')
      return
    }

    if (orderType === 'retirada' && houseOpen === false) {
      toast.error('A casa está fechada para retirada no momento.')
      setStage('orderType')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerPhone: phone.replace(/\D/g, ''),
          customerAddress: orderType === 'retirada' ? '' : address,
          addressNumber: orderType === 'retirada' ? '' : addressNumber,
          reference: orderType === 'retirada' ? '' : reference,
          observations,
          latitude: orderType === 'retirada' ? null : latitude,
          longitude: orderType === 'retirada' ? null : longitude,
          deliveryZoneId: orderType === 'retirada' ? null : deliveryZone?.id,
          deliveryFee,
          type: orderType,
          paymentMethod,
          changeFor: paymentMethod === 'dinheiro' ? parsedChangeFor : null,
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            observations: item.observations,
            extras: item.extras.map((e) => ({ extraId: e.extraId, quantity: e.quantity })),
            flavors: item.flavors?.map((f) => f.name) || [],
            complements: item.complements || [],
          })),
        }),
      })
      const data = await res.json()
      if (res.ok) {
        isSubmittedRef.current = true
        addOrder({
          orderId: data.id,
          orderNumber: data.orderNumber,
          status: 'novo',
          type: orderType,
          total: data.total,
          createdAt: new Date().toISOString(),
        })
        if (address && latitude && longitude) {
          saveAddress({ address, addressNumber, reference, lat: latitude, lng: longitude, savedAt: new Date().toISOString() })
        }
        customerProfile.setProfile(phone.replace(/\D/g, ''), name)
        clearCart()
        toast.success('Pedido realizado com sucesso!')
        const targetUrl =
          paymentMethod === 'pix' && pixUsesWhatsappConfirmation(pixMode)
            ? `/pedido/${data.id}/pix`
            : `/pedido/${data.id}`
        router.replace(targetUrl)
      } else {
        toast.error(data.error || 'Erro ao criar pedido')
      }
    } catch (err) {
      console.error('[checkout handleSubmit]', err)
      toast.error('Erro ao processar pedido')
    } finally {
      setLoading(false)
    }
  }

  // ── Steps indicator ───────────────────────────────────────────────────────
  const stepLabels = orderType === 'retirada'
    ? [
        { n: 1, label: 'Tipo' },
        { n: 2, label: 'Identificação' },
        { n: 3, label: 'Pagamento' },
      ]
    : [
        { n: 1, label: 'Tipo' },
        { n: 2, label: 'Identificação' },
        { n: 3, label: 'Endereço' },
        { n: 4, label: 'Pagamento' },
      ]

  const stepNum = (() => {
    if (stage === 'orderType') return 1
    if (stage === 'identify') return 2
    if (stage === 'address' || stage === 'pin') return 3
    // payment
    return orderType === 'retirada' ? 3 : 4
  })()

  // Merge endereços: server (DB) + localStorage, sem duplicatas
  const allAddresses = (() => {
    const merged: { address: string; addressNumber: string; reference: string; lat: number; lng: number }[] = []
    const seen = new Set<string>()
    for (const a of serverAddresses) {
      const key = `${a.address}|${a.addressNumber}`
      if (!seen.has(key) && a.lat && a.lng) { seen.add(key); merged.push(a) }
    }
    for (const a of savedAddresses) {
      const key = `${a.address}|${a.addressNumber}`
      if (!seen.has(key)) { seen.add(key); merged.push(a) }
    }
    return merged.slice(0, 5)
  })()

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* Voltar */}
        <button
          onClick={() => {
            if (stage === 'orderType') { router.back(); return }
            if (stage === 'identify') { setStage('orderType'); return }
            if (stage === 'address') {
              if (addressMode !== 'select') { setAddressMode('select'); return }
              setStage('identify')
              return
            }
            if (stage === 'pin') {
              setStage('address')
              if (fromGPS) {
                setFromGPS(false); setAddress(''); setAddressNumber(''); setReference('')
                setLatitude(null); setLongitude(null); setAddressMode('select')
              }
              return
            }
            if (stage === 'payment') {
              if (orderType === 'retirada') { setStage('identify'); return }
              setStage('pin')
              return
            }
          }}
          className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-primary-600 mb-4 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>
            {stage === 'orderType' ? 'Voltar ao carrinho'
              : stage === 'identify' ? 'Voltar'
              : stage === 'address' ? 'Voltar'
              : stage === 'pin' ? (fromGPS ? 'Refazer GPS' : 'Editar endereço')
              : orderType === 'retirada' ? 'Voltar' : 'Ajustar localização'}
          </span>
        </button>

        {/* Steps indicator */}
        <div className="flex items-center gap-3 mb-8">
          {stepLabels.map(({ n, label }, i, arr) => (
            <div key={n} className="flex items-center gap-3 flex-1 last:flex-none">
              <div className={`flex items-center gap-2 ${stepNum >= n ? 'text-primary-600' : 'text-gray-400 dark:text-gray-500'}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                  stepNum >= n ? 'bg-primary-600 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                }`}>{n}</div>
                <span className="text-sm font-medium hidden sm:block">{label}</span>
              </div>
              {i < arr.length - 1 && (
                <div className="flex-1 h-0.5 bg-gray-200 mx-1">
                  <div className={`h-full transition-all duration-300 bg-primary-600 ${stepNum > n ? 'w-full' : 'w-0'}`} />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* ═════════════════════════════════════════════════════════════════
            ESTÁGIO 0: TIPO DO PEDIDO (entrega ou retirada)
        ═════════════════════════════════════════════════════════════════ */}
        {stage === 'orderType' && (
          <div className="space-y-4">
            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-4">
                <Store className="w-5 h-5 text-primary-600" />
                Como você quer receber?
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Opção Entrega / Delivery */}
                {deliveryOpen === false ? (
                  <div className="flex flex-col justify-between p-5 rounded-2xl border-2 border-red-300 dark:border-red-800/80 bg-red-50/80 dark:bg-red-950/40 text-left transition-all relative shadow-sm">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0 mt-0.5 border border-red-200 dark:border-red-800">
                        <Truck className="w-6 h-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-gray-900 dark:text-gray-100">Entrega</span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-red-600 text-white tracking-wider uppercase">
                            Fechado
                          </span>
                        </div>
                        <p className="text-sm font-bold text-red-700 dark:text-red-400 mt-1">
                          Delivery fechado no momento
                        </p>
                        <p className="text-xs text-red-600/90 dark:text-red-300/80 mt-0.5">
                          Envios no endereço temporariamente pausados
                        </p>
                      </div>
                    </div>

                    {/* Notificação push quando abrir */}
                    <div className="mt-4 pt-3 border-t border-red-200/80 dark:border-red-800/60">
                      {subscribed ? (
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-100/90 dark:bg-emerald-950/50 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800">
                          <BellOff className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>✅ Você será avisado quando abrir!</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleNotifyMe()
                          }}
                          disabled={subscribing}
                          className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 disabled:bg-amber-400 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
                        >
                          <Bell className="w-4 h-4 shrink-0" />
                          <span>{subscribing ? 'Ativando...' : '🔔 Me notifique quando abrir'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setOrderType('delivery'); setStage('identify') }}
                    className="flex items-center gap-4 p-5 rounded-2xl border-2 border-dashed border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-gray-800 hover:bg-primary-100 dark:hover:bg-gray-700 hover:border-primary-500 transition-colors text-left cursor-pointer"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-primary-600 flex items-center justify-center shrink-0 text-white shadow-sm">
                      <Truck className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-base font-bold text-primary-700 dark:text-primary-300">Entrega</p>
                      <p className="text-sm text-primary-500 dark:text-primary-400">Receber no meu endereço</p>
                    </div>
                  </button>
                )}

                {/* Opção Retirada */}
                {houseOpen === false ? (
                  <div className="flex flex-col justify-between p-5 rounded-2xl border-2 border-red-300 dark:border-red-800/80 bg-red-50/80 dark:bg-red-950/40 text-left transition-all relative shadow-sm">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0 mt-0.5 border border-red-200 dark:border-red-800">
                        <Store className="w-6 h-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-gray-900 dark:text-gray-100">Retirada</span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-red-600 text-white tracking-wider uppercase">
                            Fechado
                          </span>
                        </div>
                        <p className="text-sm font-bold text-red-700 dark:text-red-400 mt-1">
                          Casa fechada no momento
                        </p>
                        <p className="text-xs text-red-600/90 dark:text-red-300/80 mt-0.5">
                          Atendimento no balcão encerrado
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setOrderType('retirada'); setStage('identify') }}
                    className={`flex flex-col justify-between p-5 rounded-2xl border-2 transition-all text-left cursor-pointer shadow-sm ${
                      deliveryOpen === false
                        ? 'border-emerald-500 bg-emerald-50/70 hover:bg-emerald-100/90 dark:border-emerald-500 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50 ring-2 ring-emerald-400/30'
                        : 'border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-700 hover:border-gray-400'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 text-white shadow-sm ${
                          deliveryOpen === false ? 'bg-emerald-600' : 'bg-gray-600 dark:bg-gray-500'
                        }`}
                      >
                        <Store className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-base font-bold ${
                              deliveryOpen === false
                                ? 'text-emerald-950 dark:text-emerald-100'
                                : 'text-gray-700 dark:text-gray-200'
                            }`}
                          >
                            Retirada
                          </p>
                          {deliveryOpen === false && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-600 text-white tracking-wider uppercase">
                              Disponível
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-sm mt-1 ${
                            deliveryOpen === false
                              ? 'font-semibold text-emerald-800 dark:text-emerald-300'
                              : 'text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          Vou buscar no local
                        </p>
                        <p
                          className={`text-xs mt-0.5 ${
                            deliveryOpen === false
                              ? 'text-emerald-700/80 dark:text-emerald-400/80'
                              : 'text-gray-400 dark:text-gray-500'
                          }`}
                        >
                          Sem taxa de entrega • Retirada rápida no balcão
                        </p>
                      </div>
                    </div>

                    {deliveryOpen === false && (
                      <div className="mt-4 pt-3 border-t border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        <span>Continuar com Retirada</span>
                        <ArrowRight className="w-4 h-4" />
                      </div>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            ESTÁGIO 1: IDENTIFICAÇÃO (telefone → lookup → nome)
        ═════════════════════════════════════════════════════════════════ */}
        {stage === 'identify' && (
          <div className="space-y-4">
            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-4">
                <Phone className="w-5 h-5 text-primary-600" />
                Seu Telefone
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="label">Telefone *</label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(formatPhone(e.target.value))
                        setLookupDone(false)
                        setIsReturning(false)
                      }}
                      onBlur={() => {
                        const d = phone.replace(/\D/g, '')
                        if (d.length >= 10 && !lookupDone) doPhoneLookup(d)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const d = phone.replace(/\D/g, '')
                          if (d.length >= 10 && !lookupDone) doPhoneLookup(d)
                        }
                      }}
                      placeholder="(99) 9 9999-9999"
                      className="input flex-1"
                      inputMode="numeric"
                      autoFocus
                    />
                    {!lookupDone && phone.replace(/\D/g, '').length >= 10 && (
                      <button
                        onClick={() => doPhoneLookup(phone.replace(/\D/g, ''))}
                        disabled={lookupLoading}
                        className="btn-primary px-4 shrink-0 disabled:opacity-60"
                      >
                        {lookupLoading ? '...' : 'Buscar'}
                      </button>
                    )}
                  </div>
                </div>

                {lookupLoading && (
                  <div className="flex items-center gap-2 py-3 text-sm text-gray-500 dark:text-gray-400">
                    <div className="w-4 h-4 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
                    Buscando seus dados...
                  </div>
                )}

                {/* Cliente retornante — boas-vindas */}
                {lookupDone && isReturning && (
                  <>
                    <div className="bg-primary-50 dark:bg-gray-800 border border-primary-200 dark:border-primary-700 rounded-xl px-4 py-3">
                      <p className="text-sm font-semibold text-primary-700 dark:text-white">
                        Estávamos te esperando, {name}! 👋
                      </p>
                      <p className="text-xs text-primary-500 dark:text-primary-200 mt-1">
                        Seus dados foram preenchidos automaticamente
                      </p>
                    </div>
                    <div className="text-sm text-gray-600 dark:text-gray-400 flex items-center gap-2">
                      <User className="w-4 h-4" />
                      <span>{name}</span>
                      <button
                        onClick={() => { setIsReturning(false); setName('') }}
                        className="text-xs text-primary-600 hover:underline ml-auto"
                      >
                        Não sou eu
                      </button>
                    </div>
                  </>
                )}

                {/* Cliente novo — pede o nome */}
                {lookupDone && !isReturning && (
                  <div>
                    <label className="label">
                      <User className="w-3.5 h-3.5 inline mr-1" />
                      Nome *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleIdentifyContinue()}
                      placeholder="Seu nome completo"
                      className="input"
                    />
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                      Primeira vez? Sem problemas! Preencha seu nome para continuar.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {lookupDone && (
              <button
                onClick={handleIdentifyContinue}
                disabled={!name.trim() || phone.replace(/\D/g, '').length < 10}
                className="btn-primary w-full py-3 text-base flex items-center justify-center gap-2 disabled:opacity-60"
              >
                Continuar <ArrowRight className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            ESTÁGIO 2: ENDEREÇO
        ═════════════════════════════════════════════════════════════════ */}
        {stage === 'address' && (
          <div className="space-y-4">

            {addressMode === 'select' && (
              <>
                {isReturning && (
                  <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 mb-1">
                    <User className="w-4 h-4 text-primary-600" />
                    <span>Olá, <strong className="text-gray-800 dark:text-gray-200">{name}</strong>! Onde vamos entregar?</span>
                  </div>
                )}

                {allAddresses.length > 0 && (
                  <div className="card">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-3">
                      <Clock className="w-4 h-4 text-primary-600" />
                      Endereços anteriores
                    </h2>
                    <div className="space-y-2">
                      {allAddresses.map((saved, i) => (
                        <button
                          key={i}
                          onClick={() => handleSelectSavedAddress(saved)}
                          className="w-full flex items-start gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-primary-400 hover:bg-primary-50 dark:hover:bg-gray-800 transition-colors text-left group"
                        >
                          <MapPin className="w-4 h-4 text-gray-400 dark:text-gray-500 group-hover:text-primary-500 mt-0.5 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                              {saved.address}{saved.addressNumber ? `, ${saved.addressNumber}` : ''}
                            </p>
                            {saved.reference && (
                              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{saved.reference}</p>
                            )}
                          </div>
                          <ChevronRight className="w-4 h-4 text-gray-300 dark:text-gray-600 group-hover:text-primary-400 shrink-0 mt-0.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="card">
                  <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-3">
                    <MapPin className="w-4 h-4 text-primary-600" />
                    {allAddresses.length > 0 ? 'Novo endereço' : 'Endereço de Entrega'}
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      onClick={handleUseGPS}
                      className="flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-gray-800 hover:bg-primary-100 dark:hover:bg-gray-700 hover:border-primary-500 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full bg-primary-600 flex items-center justify-center shrink-0">
                        <Navigation className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-primary-700 dark:text-primary-300">Usar minha localização</p>
                        <p className="text-xs text-primary-500 dark:text-primary-400">GPS atual do celular</p>
                      </div>
                    </button>
                    <button
                      onClick={() => setAddressMode('manual')}
                      className="flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 hover:border-gray-400 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full bg-gray-600 dark:bg-gray-500 flex items-center justify-center shrink-0">
                        <PenLine className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">Digitar endereço</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Rua, número e referência</p>
                      </div>
                    </button>
                  </div>
                </div>
              </>
            )}

            {addressMode === 'gps' && (
              <div className="space-y-4">
                <div className="card">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                      <Navigation className="w-4 h-4 text-primary-600" />
                      Obtendo localização…
                    </h2>
                    <button onClick={() => { setAddressMode('select'); setGpsLoading(false) }}
                      className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="flex flex-col items-center justify-center py-8 gap-3">
                    <div className="w-12 h-12 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                      <Navigation className="w-6 h-6 text-primary-600 animate-pulse" />
                    </div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Obtendo sua localização GPS…</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Aguarde ou permita o acesso à localização</p>
                  </div>
                </div>
              </div>
            )}

            {addressMode === 'manual' && (
              <div className="space-y-4">
                <div className="card">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                      <PenLine className="w-4 h-4 text-primary-600" />
                      Digitar Endereço
                    </h2>
                    <button onClick={() => setAddressMode('select')}
                      className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="label">Endereço</label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleContinueToPin()}
                        placeholder="Ex: Av. Boa Vista, Jardim Eldorado"
                        className="input"
                        autoFocus
                      />
                      {cityContext && (
                        <p className="mt-1.5 text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          Cidade de entrega: <strong className="text-gray-500 dark:text-gray-400">{cityContext}</strong> — não precisa digitar
                        </p>
                      )}
                      {addressError && (
                        <p className="text-sm text-red-600 mt-1">{addressError}</p>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Número</label>
                        <input
                          type="text"
                          value={addressNumber}
                          onChange={(e) => setAddressNumber(e.target.value)}
                          placeholder="818"
                          className="input"
                        />
                      </div>
                      <div>
                        <label className="label">Ponto de Referência</label>
                        <input
                          type="text"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          placeholder="Próximo ao..."
                          className="input"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleContinueToPin}
                  disabled={loading}
                  className="btn-primary w-full py-3 text-base flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? 'Buscando endereço...' : (<>Continuar <ArrowRight className="w-5 h-5" /></>)}
                </button>
              </div>
            )}

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            ESTÁGIO 3: PIN NO MAPA
        ═════════════════════════════════════════════════════════════════ */}
        {stage === 'pin' && latitude !== null && longitude !== null && (
          <div className="space-y-4">

            {fromGPS ? (
              <>
                <div className="flex items-center gap-2 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-xl px-4 py-3 text-sm text-green-800 dark:text-green-300">
                  <Navigation className="w-4 h-4 shrink-0" />
                  <span>GPS obtido! Arraste o pin para o local exato e preencha seu endereço abaixo.</span>
                </div>

                <PinConfirmMap
                  lat={latitude} lng={longitude}
                  onConfirm={handlePinConfirm}
                  onBack={() => {
                    setStage('address'); setFromGPS(false); setAddress(''); setAddressNumber(''); setReference('')
                    setLatitude(null); setLongitude(null)
                  }}
                  confirming={pinLoading}
                  hideButtons
                  onDragEnd={(lat, lng) => { setPinLat(lat); setPinLng(lng) }}
                />

                <div className="card">
                  <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-3">
                    <MapPin className="w-4 h-4 text-primary-600" />
                    Confirme seu endereço
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                    O GPS posicionou o pin no mapa, mas preencha o endereço correto para o entregador.
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className="label">Nome da rua <span className="text-red-500">*</span></label>
                      <input
                        type="text" value={address} onChange={(e) => setAddress(e.target.value)}
                        placeholder="Ex: Rua das Flores, Av. Boa Vista…" className="input" autoFocus
                      />
                      {!address.trim() && (
                        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                          ⚠ O GPS não encontrou o nome da rua. Digite o endereço completo.
                        </p>
                      )}
                      {address.trim() && (
                        <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                          Sugerido pelo GPS — confirme ou corrija se necessário
                        </p>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Número <span className="text-red-500">*</span></label>
                        <input type="text" value={addressNumber} onChange={(e) => setAddressNumber(e.target.value)}
                          placeholder="818" className="input" />
                      </div>
                      <div>
                        <label className="label">Ponto de Referência</label>
                        <input type="text" value={reference} onChange={(e) => setReference(e.target.value)}
                          placeholder="Próximo ao…" className="input" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => handlePinConfirm(pinLat ?? latitude!, pinLng ?? longitude!)}
                    disabled={pinLoading}
                    className="btn-primary w-full py-3 text-base disabled:opacity-60"
                  >
                    {pinLoading ? 'Verificando zona...' : 'Confirmar localização →'}
                  </button>
                  <button
                    onClick={() => {
                      setStage('address'); setFromGPS(false); setAddress(''); setAddressNumber(''); setReference('')
                      setLatitude(null); setLongitude(null)
                    }}
                    disabled={pinLoading}
                    className="btn-secondary w-full py-2 text-sm"
                  >
                    ← Editar endereço
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="card">
                  <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-1">
                    <MapPin className="w-5 h-5 text-primary-600" />
                    Confirmar Localização
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                    {address}{addressNumber ? `, ${addressNumber}` : ''}
                  </p>
                </div>
                <PinConfirmMap
                  lat={latitude} lng={longitude}
                  onConfirm={handlePinConfirm}
                  onBack={() => setStage('address')}
                  confirming={pinLoading}
                />
              </>
            )}

          </div>
        )}

        {/* ═════════════════════════════════════════════════════════════════
            ESTÁGIO 4: PAGAMENTO (sem nome/telefone — já identificado)
        ═════════════════════════════════════════════════════════════════ */}
        {stage === 'payment' && (
          <div className="space-y-4">
            {/* Resumo: quem + onde */}
            <div className="card bg-gray-50 dark:bg-gray-800 py-3">
              <div className="flex items-start gap-2 mb-2">
                <User className="w-4 h-4 text-primary-600 mt-0.5 shrink-0" />
                <div className="text-sm flex-1">
                  <p className="font-medium text-gray-800 dark:text-gray-200">{name}</p>
                  <p className="text-gray-500 dark:text-gray-400 text-xs">{phone}</p>
                </div>
                <button onClick={() => setStage('identify')}
                  className="text-xs text-primary-600 hover:underline shrink-0">Alterar</button>
              </div>

              {orderType === 'retirada' ? (
                <div className="flex items-start gap-2">
                  <Store className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                  <div className="text-sm flex-1">
                    <p className="font-medium text-amber-700 dark:text-amber-300">📦 Retirada no local</p>
                    <p className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">Sem taxa de entrega</p>
                  </div>
                  <button onClick={() => setStage('orderType')}
                    className="text-xs text-primary-600 hover:underline shrink-0">Alterar</button>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-primary-600 mt-0.5 shrink-0" />
                  <div className="text-sm flex-1">
                    <p className="font-medium text-gray-800 dark:text-gray-200">
                      {address}{addressNumber ? `, ${addressNumber}` : ''}
                      {reference ? ` — ${reference}` : ''}
                    </p>
                    {deliveryZone && (
                      <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                        Zona <span className="font-medium text-gray-700 dark:text-gray-300">{deliveryZone.name}</span>
                        {' • '}Taxa {formatCurrency(deliveryZone.fee)}
                      </p>
                    )}
                  </div>
                  <button onClick={() => setStage('pin')}
                    className="text-xs text-primary-600 hover:underline shrink-0">Alterar</button>
                </div>
              )}
            </div>

            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-4">
                <CreditCard className="w-5 h-5 text-primary-600" />
                Pagamento
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="label">Observações</label>
                  <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                    placeholder="Alguma observação?" className="input resize-none h-20" />
                </div>
                <div>
                  <label className="label">Forma de Pagamento</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'pix', label: 'PIX' },
                      { value: 'dinheiro', label: 'Dinheiro' },
                      { value: 'cartao_credito', label: 'Cartão Crédito' },
                      { value: 'cartao_debito', label: 'Cartão Débito' },
                    ].map((m) => (
                      <button key={m.value} onClick={() => setPaymentMethod(m.value)}
                        className={`p-3 rounded-lg border text-sm font-medium transition-colors ${
                          paymentMethod === m.value
                            ? 'border-primary-600 bg-primary-50 dark:bg-gray-800 text-primary-700 dark:text-primary-300'
                            : 'border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {paymentMethod === 'pix' && (
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                      {pixMode === 'maquineta'
                        ? 'PIX na maquineta: o entregador leva a maquineta para receber na entrega.'
                        : pixMode === 'gateway'
                          ? 'Gateway em breve. Por enquanto, a confirmação do PIX continua pelo WhatsApp.'
                          : 'Após finalizar o pedido, envie o comprovante via WhatsApp para confirmar o PIX.'}
                    </p>
                  )}
                  {paymentMethod === 'dinheiro' && (
                    <div className="mt-3">
                      <label className="label">Troco para *</label>
                      <input
                        type="number" value={changeFor} onChange={(e) => setChangeFor(e.target.value)}
                        placeholder={`Ex: ${Math.ceil(total / 10) * 10}`} className="input"
                        min={total} step="0.01" required
                      />
                      {!changeFor && (
                        <p className="text-xs text-red-500 mt-1">Informe o valor para troco para continuar.</p>
                      )}
                      {changeFor && parseFloat(changeFor) > total && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                          Troco: <span className="font-bold text-primary-600">{formatCurrency(parseFloat(changeFor) - total)}</span>
                        </p>
                      )}
                      {changeFor && parseFloat(changeFor) <= total && (
                        <p className="text-xs text-green-600 mt-1">Sem troco necessário</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Resumo do pedido */}
            <div className="card">
              <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">Resumo do Pedido</h3>
              <div className="space-y-2 text-sm">
                {items.map((item) => {
                  const extrasTotal = item.extras.reduce((s, e) => s + e.price * e.quantity, 0)
                  return (
                    <div key={item.cartKey} className="flex justify-between items-center gap-3 py-1">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.image ? (
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shrink-0 p-0.5 flex items-center justify-center">
                            <img src={item.image} alt={item.name} className="w-full h-full object-contain" />
                          </div>
                        ) : (
                          <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shrink-0 flex items-center justify-center text-base">
                            🍔
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {item.quantity}x {item.name}
                          </p>
                          {item.flavors && item.flavors.length > 0 && (
                            <p className="text-xs text-purple-600 dark:text-purple-400">Sabores: {item.flavors.map((f) => f.name).join(', ')}</p>
                          )}
                          {item.complements && item.complements.length > 0 && (
                            <p className="text-xs text-teal-600 dark:text-teal-400">Complementos: {item.complements.join(', ')}</p>
                          )}
                        </div>
                      </div>
                      <span className="text-gray-950 dark:text-white font-bold shrink-0">{formatCurrency((item.price + extrasTotal) * item.quantity)}</span>
                    </div>
                  )
                })}
                <div className="border-t dark:border-gray-700 pt-2 mt-2 space-y-1">
                  <div className="flex justify-between"><span className="text-gray-600 dark:text-gray-400">Subtotal</span><span className="dark:text-gray-200">{formatCurrency(subtotal)}</span></div>
                  {orderType !== 'retirada' && (
                    <div className="flex justify-between"><span className="text-gray-600 dark:text-gray-400">Taxa de entrega</span><span className="dark:text-gray-200">{formatCurrency(deliveryFee)}</span></div>
                  )}
                  <div className="flex justify-between font-bold text-lg mt-1 text-gray-900 dark:text-gray-100">
                    <span>Total</span>
                    <span className="text-primary-600">{formatCurrency(total)}</span>
                  </div>
                </div>
              </div>
            </div>

            <button onClick={handleSubmit} disabled={loading}
              className="btn-primary w-full py-3 text-base disabled:opacity-60">
              {loading ? 'Processando...' : `Confirmar Pedido — ${formatCurrency(total)}`}
            </button>
          </div>
        )}
      </div>
    </PublicLayout>
  )
}
