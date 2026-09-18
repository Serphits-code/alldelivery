'use client'

import { useState, useEffect } from 'react'
import { Minus, Plus, Trash2, ArrowLeft, ShoppingBag, Bell, BellOff, Store, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCartStore } from '@/store/cart'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency } from '@/lib/utils'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

export default function CartPage() {
  const router = useRouter()
  const { items, updateQuantity, removeItem, clearCart, getSubtotal } = useCartStore()
  const subtotal = getSubtotal()

  const [deliveryOpen, setDeliveryOpen] = useState<boolean | null>(null)
  const [houseOpen, setHouseOpen] = useState<boolean | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [productImages, setProductImages] = useState<Record<string, string>>({})

  // Busca fotos dos produtos se algum item estiver sem foto no carrinho persistido
  useEffect(() => {
    const idsToFetch = Array.from(
      new Set(items.filter((i) => !i.image).map((i) => i.productId))
    ).filter((id) => !productImages[id])
    if (idsToFetch.length === 0) return

    fetch(`/api/public/products-images?ids=${idsToFetch.join(',')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          setProductImages((prev) => ({ ...prev, ...data }))
        }
      })
      .catch(() => {})
  }, [items, productImages])

  // Check delivery and house status
  useEffect(() => {
    fetch('/api/public/delivery-status')
      .then((r) => r.json())
      .then((d) => {
        setDeliveryOpen(d.deliveryOpen ?? d.open)
        setHouseOpen(d.houseOpen ?? true)
      })
      .catch(() => {
        setDeliveryOpen(true)
        setHouseOpen(true)
      })
  }, [])

  async function handleNotifyMe() {
    if (subscribing) return
    setSubscribing(true)
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        alert('Seu navegador não suporta notificações push.')
        return
      }

      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        alert('Você precisa permitir as notificações para ser avisado.')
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
    } catch (err) {
      console.error('Push subscription error:', err)
      alert('Não foi possível ativar as notificações. Tente novamente.')
    } finally {
      setSubscribing(false)
    }
  }

  if (items.length === 0) {
    return (
      <PublicLayout>
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <ShoppingBag className="w-16 h-16 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-700 dark:text-gray-200">
            Seu carrinho está vazio
          </h2>
          <p className="text-gray-500 dark:text-gray-400 mt-2">Adicione itens do nosso cardápio</p>
          <Link href="/" className="btn-primary mt-6 inline-flex">
            Ver Cardápio
          </Link>
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6">
        <button
          onClick={() => router.back()}
          className="flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-primary-600 mb-4 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Continuar comprando</span>
        </button>

        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Carrinho</h1>
          <button
            onClick={clearCart}
            className="text-sm text-red-600 hover:text-red-700"
          >
            Limpar tudo
          </button>
        </div>

        {/* Items */}
        <div className="space-y-4">
          {items.map((item) => {
            const extrasTotal = item.extras.reduce(
              (s, e) => s + e.price * e.quantity,
              0
            )
            const itemTotal = (item.price + extrasTotal) * item.quantity
            const imgUrl = item.image || productImages[item.productId]

            return (
              <div
                key={item.cartKey}
                className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 shadow-sm"
              >
                <div className="flex gap-3.5 sm:gap-4 items-start">
                  {/* Foto do produto */}
                  <div className="relative w-20 h-20 sm:w-24 sm:h-24 aspect-square rounded-2xl overflow-hidden bg-gray-50 dark:bg-gray-800/90 border border-gray-200/80 dark:border-gray-700/80 shrink-0 flex items-center justify-center p-1.5 shadow-sm">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={item.name}
                        className="w-full h-full object-contain transition-transform duration-200 hover:scale-105"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 dark:text-gray-500">
                        <span className="text-2xl sm:text-3xl select-none">🍔</span>
                      </div>
                    )}
                  </div>

                  {/* Detalhes do produto */}
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start gap-2">
                      <h3 className="font-bold text-gray-950 dark:text-white text-base leading-snug">
                        {item.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.cartKey)}
                        title="Remover item"
                        className="p-1 text-gray-400 hover:text-red-500 dark:text-gray-500 dark:hover:text-red-400 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-xs sm:text-sm font-semibold text-gray-500 dark:text-gray-400 mt-0.5">
                      {formatCurrency(item.price)} cada
                    </p>

                    {/* Flavors */}
                    {item.flavors && item.flavors.length > 0 && (
                      <div className="mt-1">
                        <p className="text-xs font-semibold text-purple-600 dark:text-purple-400">
                          Sabores: {item.flavors.map((f) => f.name).join(', ')}
                        </p>
                      </div>
                    )}

                    {/* Extras */}
                    {item.extras.length > 0 && (
                      <div className="mt-1.5 space-y-0.5">
                        {item.extras.map((extra) => (
                          <p key={extra.extraId} className="text-xs text-gray-600 dark:text-gray-300">
                            + {extra.quantity}x {extra.name} ({formatCurrency(extra.price)})
                          </p>
                        ))}
                      </div>
                    )}

                    {/* Complements */}
                    {item.complements && item.complements.length > 0 && (
                      <div className="mt-1">
                        <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                          Complementos: {item.complements.join(', ')}
                        </p>
                      </div>
                    )}

                    {/* Observations */}
                    {item.observations && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 italic mt-1.5 bg-gray-50 dark:bg-gray-800/60 p-2 rounded-lg border border-gray-100 dark:border-gray-800">
                        Obs: {item.observations}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.cartKey, item.quantity - 1)
                      }
                      className="w-8 h-8 rounded-xl border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 transition active:scale-95 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                    <span className="w-8 text-center font-black text-gray-950 dark:text-white text-sm">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.cartKey, item.quantity + 1)
                      }
                      className="w-8 h-8 rounded-xl border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 transition active:scale-95 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                  </div>
                  <span className="text-base font-black text-gray-950 dark:text-white tracking-tight">
                    {formatCurrency(itemTotal)}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Summary */}
        <div className="mt-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
          <div className="flex justify-between items-center text-lg font-bold text-gray-900 dark:text-gray-100">
            <span>Subtotal</span>
            <span className="text-primary-600">{formatCurrency(subtotal)}</span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Taxa de entrega calculada no checkout
          </p>
        </div>

        {/* Checkout button or notify */}
        {deliveryOpen === false && houseOpen === false ? (
          <div className="mt-5 space-y-3">
            <div className="bg-red-50 dark:bg-red-950/40 border-2 border-red-200 dark:border-red-800/80 rounded-2xl p-4 text-center">
              <div className="flex items-center justify-center gap-2 text-red-700 dark:text-red-300 font-bold text-base">
                <span>🔒 Estabelecimento fechado no momento</span>
              </div>
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                Atendimento presencial e delivery encerrados. Não é possível realizar pedidos agora.
              </p>

              <div className="mt-3">
                {subscribed ? (
                  <div className="inline-flex items-center justify-center gap-2 py-2 px-3.5 bg-green-100 dark:bg-green-950/60 border border-green-300 dark:border-green-800 rounded-xl text-xs text-green-800 dark:text-green-300 font-semibold">
                    <BellOff className="w-4 h-4 text-green-600 dark:text-green-400" />
                    <span>✅ Você será avisado quando abrirmos!</span>
                  </div>
                ) : (
                  <button
                    onClick={handleNotifyMe}
                    disabled={subscribing}
                    className="inline-flex items-center justify-center gap-2 py-2 px-4 bg-amber-500 hover:bg-amber-600 active:scale-95 disabled:bg-amber-400 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    <span>{subscribing ? 'Ativando...' : '🔔 Me notifique quando abrir'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : deliveryOpen === false ? (
          <div className="mt-5 space-y-3">
            {/* Aviso de delivery fechado com notificação */}
            <div className="bg-red-50 dark:bg-red-950/40 border-2 border-red-200 dark:border-red-800/80 rounded-2xl p-4 text-center">
              <div className="flex items-center justify-center gap-2 text-red-700 dark:text-red-300 font-bold text-base">
                <span>🔒 Delivery fechado no momento</span>
              </div>
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                Envios no endereço pausados. Você ainda pode fazer seu pedido para <strong>Retirada no Balcão</strong>!
              </p>

              <div className="mt-3">
                {subscribed ? (
                  <div className="inline-flex items-center justify-center gap-2 py-2 px-3.5 bg-green-100 dark:bg-green-950/60 border border-green-300 dark:border-green-800 rounded-xl text-xs text-green-800 dark:text-green-300 font-semibold">
                    <BellOff className="w-4 h-4 text-green-600 dark:text-green-400" />
                    <span>✅ Você será avisado quando abrir!</span>
                  </div>
                ) : (
                  <button
                    onClick={handleNotifyMe}
                    disabled={subscribing}
                    className="inline-flex items-center justify-center gap-2 py-2 px-4 bg-amber-500 hover:bg-amber-600 active:scale-95 disabled:bg-amber-400 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                  >
                    <Bell className="w-4 h-4" />
                    <span>{subscribing ? 'Ativando...' : '🔔 Me notifique quando o delivery abrir'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Botão de Retirada Habilitado (Casa Aberta) */}
            <Link
              href="/checkout?type=retirada"
              className="w-full py-4 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-bold text-base rounded-2xl flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all"
            >
              <Store className="w-5 h-5" />
              <span>Continuar com Retirada no Balcão</span>
              <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        ) : (
          <Link
            href="/checkout"
            className="btn-primary w-full mt-4 py-3 text-base"
          >
            Finalizar Pedido
          </Link>
        )}
      </div>
    </PublicLayout>
  )
}
