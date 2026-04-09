'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import { ArrowLeft, ArrowRight, MapPin, CreditCard, Navigation, PenLine, Clock, X, ChevronRight } from 'lucide-react'
import { useCartStore } from '@/store/cart'
import { useOrderHistoryStore } from '@/store/order-history'
import { useAddressHistoryStore } from '@/store/address-history'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency } from '@/lib/utils'

const PinConfirmMap = dynamic(() => import('@/components/public/PinConfirmMap'), { ssr: false })

// Estágios do checkout
// 'address'  → seleção/formulário de endereço
// 'pin'      → mapa com pin arrastável para confirmar localização exata
// 'payment'  → dados pessoais + pagamento
type Stage = 'address' | 'pin' | 'payment'
// Sub-modo do estágio 'address'
type AddressMode = 'select' | 'gps' | 'manual'

export default function CheckoutPage() {
  const router = useRouter()
  const { items, getSubtotal, clearCart } = useCartStore()
  const addOrder = useOrderHistoryStore((s) => s.addOrder)
  const { addresses: savedAddresses, saveAddress } = useAddressHistoryStore()

  const [stage, setStage]         = useState<Stage>('address')
  const [addressMode, setAddressMode] = useState<AddressMode>('select')
  const [loading, setLoading]     = useState(false)
  const [pinLoading, setPinLoading] = useState(false)

  // GPS
  const [gpsLoading, setGpsLoading] = useState(false)
  const [fromGPS, setFromGPS] = useState(false)
  const gpsTriggeredRef = useRef(false)

  // Endereço
  const [address,       setAddress]       = useState('')
  const [addressNumber, setAddressNumber] = useState('')
  const [reference,     setReference]     = useState('')
  const [addressError,  setAddressError]  = useState('')

  // Coordenadas (definidas após geocode, refinadas após arrastar o pin)
  const [latitude,  setLatitude]  = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)

  // Zona de entrega (definida após confirmar o pin)
  const [deliveryZone, setDeliveryZone] = useState<{ id: string; name: string; fee: number } | null>(null)

  // Pagamento
  const [name,          setName]          = useState('')
  const [phone,         setPhone]         = useState('')
  const [observations,  setObservations]  = useState('')
  const [paymentMethod, setPaymentMethod] = useState('pix')
  const [changeFor,     setChangeFor]     = useState('')

  // Cidade configurada pelo admin (aparece como aviso no checkout)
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
        // Reverse geocode — apenas sugestão, usuário vai confirmar/editar
        try {
          const res = await fetch(`/api/public/geocode?lat=${lat}&lng=${lng}`)
          if (res.ok) {
            const data = await res.json()
            setAddress(data.short || '')
          }
        } catch { /* ignore */ }
        // Vai direto para o mapa — usuário preenche rua/número lá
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

  // ── Usar endereço salvo ───────────────────────────────────────────────────
  const handleSelectSavedAddress = (saved: (typeof savedAddresses)[0]) => {
    setAddress(saved.address)
    setAddressNumber(saved.addressNumber)
    setReference(saved.reference)
    setLatitude(saved.lat)
    setLongitude(saved.lng)
    setFromGPS(false)
    setStage('pin')
  }

  const subtotal    = getSubtotal()
  const deliveryFee = deliveryZone?.fee ?? 0
  const total       = subtotal + deliveryFee

  if (items.length === 0) {
    router.push('/carrinho')
    return null
  }

  // ── Estágio 'address' → 'pin' ─────────────────────────────────────────────
  // Geocoda o endereço digitado e exibe o mapa de confirmação
  const handleContinueToPin = async () => {
    if (!address.trim()) {
      setAddressError('Digite o endereço')
      return
    }
    setAddressError('')
    setLoading(true)
    try {
      const query = addressNumber ? `${address}, ${addressNumber}` : address
      const res  = await fetch(`/api/public/geocode?address=${encodeURIComponent(query)}`)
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

  // ── Estágio 'pin' → 'payment' ─────────────────────────────────────────────
  // Recebe as coordenadas finais (após arrastar), verifica zona e avança
  const handlePinConfirm = async (lat: number, lng: number) => {
    // Quando vem do GPS, exige nome da rua e número preenchidos
    if (fromGPS) {
      if (!address.trim()) {
        toast.error('Preencha o nome da rua')
        return
      }
      if (!addressNumber.trim()) {
        toast.error('Preencha o número da residência')
        return
      }
    }
    setLatitude(lat)
    setLongitude(lng)
    setPinLoading(true)
    try {
      const res  = await fetch(`/api/public/delivery-zone?lat=${lat}&lng=${lng}`)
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

  // ── Estágio 'payment' → finalizar ─────────────────────────────────────────
  const handleSubmit = async () => {
    if (!name || !phone) {
      toast.error('Preencha nome e telefone')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: name,
          customerPhone: phone,
          customerAddress: address,
          addressNumber,
          reference,
          observations,
          latitude,
          longitude,
          deliveryZoneId: deliveryZone?.id,
          deliveryFee,
          paymentMethod,
          changeFor: paymentMethod === 'dinheiro' && changeFor ? parseFloat(changeFor) : null,
          items: items.map((item) => ({
            productId: item.productId,
            quantity:  item.quantity,
            observations: item.observations,
            extras: item.extras.map((e) => ({ extraId: e.extraId, quantity: e.quantity })),
            flavors: item.flavors?.map((f) => f.name) || [],
          })),
        }),
      })

      const data = await res.json()
      if (res.ok) {
        addOrder({
          orderId:     data.id,
          orderNumber: data.orderNumber,
          status:      'novo',
          total:       data.total,
          createdAt:   new Date().toISOString(),
        })
        // Save address to local history
        if (address && latitude && longitude) {
          saveAddress({
            address,
            addressNumber,
            reference,
            lat: latitude,
            lng: longitude,
            savedAt: new Date().toISOString(),
          })
        }
        clearCart()
        toast.success('Pedido realizado com sucesso!')
        router.push(paymentMethod === 'pix' ? `/pedido/${data.id}/pix` : `/pedido/${data.id}`)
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

  // ── Indicador de progresso (address+pin = passo 1, payment = passo 2) ─────
  const stepNum = stage === 'payment' ? 2 : 1

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* Voltar */}
        <button
          onClick={() => {
            if (stage === 'address') {
              if (addressMode !== 'select') { setAddressMode('select'); return }
              router.back()
            }
            if (stage === 'pin') {
              setStage('address')
              if (fromGPS) {
                // Volta para seleção limpa — GPS será refeito se necessário
                setFromGPS(false)
                setAddress('')
                setAddressNumber('')
                setReference('')
                setLatitude(null)
                setLongitude(null)
                setAddressMode('select')
              }
            }
            if (stage === 'payment') setStage('pin')
          }}
          className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-primary-600 mb-4 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>
            {stage === 'address'
              ? (addressMode !== 'select' ? 'Voltar' : 'Voltar ao carrinho')
              : stage === 'pin'
                ? (fromGPS ? 'Refazer GPS' : 'Editar endereço')
              : 'Ajustar localização'}
          </span>
        </button>

        {/* Steps indicator */}
        <div className="flex items-center gap-3 mb-8">
          {[
            { n: 1, label: 'Endereço' },
            { n: 2, label: 'Pagamento' },
          ].map(({ n, label }, i, arr) => (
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

        {/* ── Estágio 1: Endereço ──────────────────────────────────────────── */}
        {stage === 'address' && (
          <div className="space-y-4">

            {/* ── sub-modo: selecionar ── */}
            {addressMode === 'select' && (
              <>
                {/* Endereços salvos */}
                {savedAddresses.length > 0 && (
                  <div className="card">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-3">
                      <Clock className="w-4 h-4 text-primary-600" />
                      Endereços anteriores
                    </h2>
                    <div className="space-y-2">
                      {savedAddresses.map((saved, i) => (
                        <button
                          key={i}
                          onClick={() => handleSelectSavedAddress(saved)}
                          className="w-full flex items-start gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors text-left group"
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

                {/* Novo endereço */}
                <div className="card">
                  <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-3">
                    <MapPin className="w-4 h-4 text-primary-600" />
                    {savedAddresses.length > 0 ? 'Novo endereço' : 'Endereço de Entrega'}
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      onClick={handleUseGPS}
                      className="flex items-center gap-3 p-4 rounded-xl border-2 border-dashed border-primary-300 dark:border-primary-600 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 hover:border-primary-500 transition-colors text-left"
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

            {/* ── sub-modo: GPS — apenas spinner enquanto busca coordenadas ── */}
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

            {/* ── sub-modo: manual ── */}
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

        {/* ── Estágio 2: Pin no mapa ───────────────────────────────────────── */}
        {stage === 'pin' && latitude !== null && longitude !== null && (
          <div className="space-y-4">

            {fromGPS ? (
              /* ── GPS: o usuário vê o mapa primeiro e preenche o endereço abaixo ── */
              <>
                {/* Aviso GPS */}
                <div className="flex items-center gap-2 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-xl px-4 py-3 text-sm text-green-800 dark:text-green-300">
                  <Navigation className="w-4 h-4 shrink-0" />
                  <span>GPS obtido! Arraste o pin para o local exato e preencha seu endereço abaixo.</span>
                </div>

                {/* Mapa */}
                <PinConfirmMap
                  lat={latitude}
                  lng={longitude}
                  onConfirm={handlePinConfirm}
                  onBack={() => {
                    setStage('address')
                    setFromGPS(false)
                    setAddress('')
                    setAddressNumber('')
                    setReference('')
                    setLatitude(null)
                    setLongitude(null)
                  }}
                  confirming={pinLoading}
                />

                {/* Formulário de endereço — obrigatório para o entregador */}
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
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Ex: Rua das Flores, Av. Boa Vista…"
                        className="input"
                        autoFocus
                      />
                      <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                        Sugerido pelo GPS — confirme ou corrija se necessário
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Número <span className="text-red-500">*</span></label>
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
                          placeholder="Próximo ao…"
                          className="input"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* ── Manual/salvo: resumo do endereço + mapa ── */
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
                  lat={latitude}
                  lng={longitude}
                  onConfirm={handlePinConfirm}
                  onBack={() => setStage('address')}
                  confirming={pinLoading}
                />
              </>
            )}

          </div>
        )}

        {/* ── Estágio 3: Pagamento ─────────────────────────────────────────── */}
        {stage === 'payment' && (
          <div className="space-y-4">
            {/* Resumo do endereço + zona */}
            <div className="card bg-gray-50 dark:bg-gray-800 py-3">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-primary-600 mt-0.5 shrink-0" />
                <div className="text-sm">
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
                <button
                  onClick={() => setStage('pin')}
                  className="ml-auto text-xs text-primary-600 hover:underline shrink-0"
                >
                  Alterar
                </button>
              </div>
            </div>

            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2 mb-4">
                <CreditCard className="w-5 h-5 text-primary-600" />
                Dados e Pagamento
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="label">Nome *</label>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome completo" className="input" />
                </div>
                <div>
                  <label className="label">Telefone *</label>
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                    placeholder="(99) 99999-9999" className="input" />
                </div>
                <div>
                  <label className="label">Observações</label>
                  <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                    placeholder="Alguma observação?" className="input resize-none h-20" />
                </div>
                <div>
                  <label className="label">Forma de Pagamento</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'pix',           label: 'PIX' },
                      { value: 'dinheiro',       label: 'Dinheiro' },
                      { value: 'cartao_credito', label: 'Cartão Crédito' },
                      { value: 'cartao_debito',  label: 'Cartão Débito' },
                    ].map((m) => (
                      <button key={m.value} onClick={() => setPaymentMethod(m.value)}
                        className={`p-3 rounded-lg border text-sm font-medium transition-colors ${
                          paymentMethod === m.value
                            ? 'border-primary-600 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                            : 'border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {paymentMethod === 'dinheiro' && (
                    <div className="mt-3">
                      <label className="label">Troco para</label>
                      <input
                        type="number"
                        value={changeFor}
                        onChange={(e) => setChangeFor(e.target.value)}
                        placeholder={`Ex: ${Math.ceil(total / 10) * 10}`}
                        className="input"
                        min={total}
                        step="0.01"
                      />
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
                    <div key={item.cartKey} className="flex justify-between">
                      <div>
                        <span className="text-gray-600 dark:text-gray-400">{item.quantity}x {item.name}</span>
                        {item.flavors && item.flavors.length > 0 && (
                          <p className="text-xs text-purple-600 dark:text-purple-400">Sabores: {item.flavors.map((f) => f.name).join(', ')}</p>
                        )}
                      </div>
                      <span className="text-gray-900 dark:text-gray-100">{formatCurrency((item.price + extrasTotal) * item.quantity)}</span>
                    </div>
                  )
                })}
                <div className="border-t dark:border-gray-700 pt-2 mt-2 space-y-1">
                  <div className="flex justify-between"><span className="text-gray-600 dark:text-gray-400">Subtotal</span><span className="dark:text-gray-200">{formatCurrency(subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-gray-600 dark:text-gray-400">Taxa de entrega</span><span className="dark:text-gray-200">{formatCurrency(deliveryFee)}</span></div>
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
