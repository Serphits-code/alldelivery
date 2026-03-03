'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import { ArrowLeft, ArrowRight, MapPin, CreditCard } from 'lucide-react'
import { useCartStore } from '@/store/cart'
import { useOrderHistoryStore } from '@/store/order-history'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency } from '@/lib/utils'

const PinConfirmMap = dynamic(() => import('@/components/public/PinConfirmMap'), { ssr: false })

// Estágios do checkout
// 'address'  → formulário de endereço
// 'pin'      → mapa com pin arrastável para confirmar localização exata
// 'payment'  → dados pessoais + pagamento
type Stage = 'address' | 'pin' | 'payment'

export default function CheckoutPage() {
  const router = useRouter()
  const { items, getSubtotal, clearCart } = useCartStore()
  const addOrder = useOrderHistoryStore((s) => s.addOrder)

  const [stage, setStage]   = useState<Stage>('address')
  const [loading, setLoading] = useState(false)
  const [pinLoading, setPinLoading] = useState(false)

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
          items: items.map((item) => ({
            productId: item.productId,
            quantity:  item.quantity,
            observations: item.observations,
            extras: item.extras.map((e) => ({ extraId: e.extraId, quantity: e.quantity })),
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
            if (stage === 'address')  router.back()
            if (stage === 'pin')      setStage('address')
            if (stage === 'payment')  setStage('pin')
          }}
          className="flex items-center gap-2 text-gray-600 hover:text-primary-600 mb-4 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>
            {stage === 'address' ? 'Voltar ao carrinho' :
             stage === 'pin'     ? 'Editar endereço' :
                                   'Ajustar localização'}
          </span>
        </button>

        {/* Steps indicator */}
        <div className="flex items-center gap-3 mb-8">
          {[
            { n: 1, label: 'Endereço' },
            { n: 2, label: 'Pagamento' },
          ].map(({ n, label }, i, arr) => (
            <div key={n} className="flex items-center gap-3 flex-1 last:flex-none">
              <div className={`flex items-center gap-2 ${stepNum >= n ? 'text-primary-600' : 'text-gray-400'}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                  stepNum >= n ? 'bg-primary-600 text-white' : 'bg-gray-200 text-gray-500'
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
            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 mb-4">
                <MapPin className="w-5 h-5 text-primary-600" />
                Endereço de Entrega
              </h2>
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
                  />
                  {cityContext && (
                    <p className="mt-1.5 text-xs text-gray-400 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      Cidade de entrega: <strong className="text-gray-500">{cityContext}</strong> — não precisa digitar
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

        {/* ── Estágio 2: Pin no mapa ───────────────────────────────────────── */}
        {stage === 'pin' && latitude !== null && longitude !== null && (
          <div className="space-y-4">
            <div className="card">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 mb-1">
                <MapPin className="w-5 h-5 text-primary-600" />
                Confirmar Localização
              </h2>
              <p className="text-sm text-gray-500 mb-4">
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
          </div>
        )}

        {/* ── Estágio 3: Pagamento ─────────────────────────────────────────── */}
        {stage === 'payment' && (
          <div className="space-y-4">
            {/* Resumo do endereço + zona */}
            <div className="card bg-gray-50 py-3">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-primary-600 mt-0.5 shrink-0" />
                <div className="text-sm">
                  <p className="font-medium text-gray-800">
                    {address}{addressNumber ? `, ${addressNumber}` : ''}
                    {reference ? ` — ${reference}` : ''}
                  </p>
                  {deliveryZone && (
                    <p className="text-gray-500 mt-0.5">
                      Zona <span className="font-medium text-gray-700">{deliveryZone.name}</span>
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
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2 mb-4">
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
                            ? 'border-primary-600 bg-primary-50 text-primary-700'
                            : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                        }`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Resumo do pedido */}
            <div className="card">
              <h3 className="font-bold text-gray-900 mb-3">Resumo do Pedido</h3>
              <div className="space-y-2 text-sm">
                {items.map((item) => {
                  const extrasTotal = item.extras.reduce((s, e) => s + e.price * e.quantity, 0)
                  return (
                    <div key={item.cartKey} className="flex justify-between">
                      <span className="text-gray-600">{item.quantity}x {item.name}</span>
                      <span className="text-gray-900">{formatCurrency((item.price + extrasTotal) * item.quantity)}</span>
                    </div>
                  )
                })}
                <div className="border-t pt-2 mt-2 space-y-1">
                  <div className="flex justify-between"><span className="text-gray-600">Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-gray-600">Taxa de entrega</span><span>{formatCurrency(deliveryFee)}</span></div>
                  <div className="flex justify-between font-bold text-lg mt-1">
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
