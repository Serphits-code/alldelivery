'use client'

import { useEffect, useState, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { PublicLayout } from '@/components/public/public-layout'
import { getOrderStatusLabel, getOrderStatusColor, formatCurrency, formatDate } from '@/lib/utils'
import { Clock, CheckCircle, Truck, ChefHat, Package, MapPin, Bell, BellOff, BellRing, RotateCcw, ShoppingBag, Loader2 } from 'lucide-react'
import { formatOrderAddress } from '@/lib/order-address'
import { useCartStore } from '@/store/cart'
import toast from 'react-hot-toast'

const TrackingMap = dynamic(() => import('@/components/public/TrackingMap'), { ssr: false }) as React.ComponentType<{
  driverLat: number
  driverLng: number
  customerLat: number
  customerLng: number
}>

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) arr[index] = raw.charCodeAt(index)
  return arr
}

type NotificationState = 'checking' | 'idle' | 'subscribing' | 'active' | 'unsupported' | 'denied'

interface OrderData {
  id: string
  orderNumber: number
  status: string
  type: string
  deliveryTrackingEnabled: boolean
  customerName: string
  customerPhone: string
  customerAddress: string
  addressNumber: string | null
  reference: string | null
  customerLat: number | null
  customerLng: number | null
  paymentMethod: string
  subtotal: number
  deliveryFee: number
  total: number
  readyForPickupAt: string | null
  createdAt: string
  items: {
    id: string
    productId?: string
    observations?: string | null
    quantity: number
    totalPrice: number
    product: { id?: string; name: string; price?: number; image?: string | null }
    extras: { extraId?: string; quantity: number; price: number; extra: { id?: string; name: string } }[]
    complements: { complement: { id?: string; name: string } }[]
    flavors: string | null
  }[]
}

interface DriverLocation {
  available: boolean
  trackingEnabled: boolean
  lat?: number
  lng?: number
}

const deliveryStatusSteps = [
  { key: 'novo',       icon: Package,       label: 'Recebido' },
  { key: 'em_preparo', icon: ChefHat,       label: 'Preparo' },
  { key: 'em_rota',    icon: Truck,         label: 'Em Rota' },
  { key: 'entregue',   icon: CheckCircle,   label: 'Entregue' },
]

const pickupStatusSteps = [
  { key: 'novo',             icon: Package,     label: 'Recebido' },
  { key: 'em_preparo',       icon: ChefHat,     label: 'Preparo' },
  { key: 'pronto_retirada',  icon: CheckCircle, label: 'Pronto para Retirada' },
]

export default function OrderTrackingPage() {
  const params = useParams()
  const router = useRouter()
  const { addItem } = useCartStore()
  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)
  const [reordering, setReordering] = useState(false)
  const [driverLocation, setDriverLocation] = useState<DriverLocation>({ available: false, trackingEnabled: true })
  const [notificationState, setNotificationState] = useState<NotificationState>('checking')
  const [notificationMessage, setNotificationMessage] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const handleReorder = () => {
    if (!order || !order.items || order.items.length === 0) return
    setReordering(true)
    try {
      let addedCount = 0
      for (const item of order.items) {
        if (!item.product) continue

        let flavors: { name: string; price: number | null }[] = []
        if (item.flavors) {
          try {
            const parsed = JSON.parse(item.flavors)
            if (Array.isArray(parsed)) flavors = parsed.map((name: string) => ({ name, price: null }))
          } catch {}
        }

        const extras = Array.isArray(item.extras)
          ? item.extras.map((e) => ({
              extraId: e.extraId || e.extra?.id || '',
              name: e.extra?.name || 'Adicional',
              price: e.price || 0,
              quantity: e.quantity || 1,
            }))
          : []

        const complements = Array.isArray(item.complements)
          ? item.complements.map((c) => c.complement?.name || '').filter(Boolean)
          : []

        addItem({
          productId: item.productId || item.product?.id || '',
          name: item.product.name,
          price: item.product.price || (item.totalPrice / (item.quantity || 1)),
          image: item.product.image || null,
          quantity: item.quantity || 1,
          observations: item.observations || '',
          extras,
          flavors,
          complements,
        })
        addedCount += item.quantity || 1
      }
      toast.success(`${addedCount} ite${addedCount > 1 ? 'ns' : 'm'} adicionado ao seu carrinho!`)
      router.push('/carrinho')
    } catch {
      toast.error('Erro ao repetir pedido')
    } finally {
      setReordering(false)
    }
  }

  const fetchOrder = async () => {
    try {
      const res = await fetch(`/api/public/orders/${params.id}`)
      if (res.ok) setOrder(await res.json())
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  const fetchDriverLocation = async () => {
    try {
      const res = await fetch(`/api/public/driver-location?orderId=${params.id}&t=${Date.now()}`)
      if (res.ok) {
        const data = await res.json() as DriverLocation
        setDriverLocation(data)
        if (data.trackingEnabled === false) {
          setOrder((prev) => prev ? { ...prev, deliveryTrackingEnabled: false } : prev)
        }
      }
    } catch {
      // ignore
    }
  }

  const registerOrderSubscription = async (subscription: PushSubscription) => {
    const subscriptionJson = subscription.toJSON()
    if (!subscriptionJson.endpoint || !subscriptionJson.keys?.p256dh || !subscriptionJson.keys?.auth) {
      throw new Error('Subscription invalida')
    }

    const res = await fetch('/api/public/order-notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: params.id,
        endpoint: subscriptionJson.endpoint,
        keys: subscriptionJson.keys,
      }),
    })

    if (!res.ok) {
      const data = await res.json().catch(() => null)
      throw new Error(data?.error || 'Erro ao registrar notificacao')
    }
  }

  const enableOrderNotifications = async () => {
    if (notificationState === 'subscribing') return
    setNotificationState('subscribing')
    setNotificationMessage('')

    try {
      if (!VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        setNotificationState('unsupported')
        setNotificationMessage('Este navegador nao suporta notificacoes push.')
        return
      }

      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setNotificationState(permission === 'denied' ? 'denied' : 'idle')
        setNotificationMessage('As notificacoes nao foram ativadas.')
        return
      }

      const registration = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready

      const existingSubscription = await registration.pushManager.getSubscription()
      const subscription = existingSubscription || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      })

      await registerOrderSubscription(subscription)
      setNotificationState('active')
      setNotificationMessage('Avisos ativados para este pedido.')
    } catch (error) {
      console.error('[order notifications]', error)
      setNotificationState('idle')
      setNotificationMessage('Nao foi possivel ativar as notificacoes agora.')
    }
  }

  useEffect(() => {
    fetchOrder()

    // Poll order status every 5s
    pollRef.current = setInterval(async () => {
      await fetchOrder()
    }, 5000)

    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  useEffect(() => {
    if (!order) return

    let cancelled = false

    const checkSubscription = async () => {
      if (!VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (!cancelled) setNotificationState('unsupported')
        return
      }

      if (Notification.permission === 'denied') {
        if (!cancelled) setNotificationState('denied')
        return
      }

      if (Notification.permission !== 'granted') {
        if (!cancelled) setNotificationState('idle')
        return
      }

      try {
        const registration = await navigator.serviceWorker.getRegistration('/sw.js')
        const subscription = await registration?.pushManager.getSubscription()
        if (!subscription) {
          if (!cancelled) setNotificationState('idle')
          return
        }

        await registerOrderSubscription(subscription)
        if (!cancelled) setNotificationState('active')
      } catch {
        if (!cancelled) setNotificationState('idle')
      }
    }

    checkSubscription()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id])

  // Poll driver location every 3s when em_rota (faster for better tracking UX)
  useEffect(() => {
    if (!order || order.status !== 'em_rota') {
      setDriverLocation((prev) => ({ ...prev, available: false }))
      return
    }
    if (!order.deliveryTrackingEnabled) {
      setDriverLocation({ available: false, trackingEnabled: false })
      return
    }

    fetchDriverLocation()
    const iv = setInterval(fetchDriverLocation, 3000)
    return () => clearInterval(iv)
  }, [order?.status, order?.deliveryTrackingEnabled])

  if (loading) {
    return (
      <PublicLayout>
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
        </div>
      </PublicLayout>
    )
  }

  if (!order) {
    return (
      <PublicLayout>
        <div className="text-center py-20 text-gray-500 dark:text-gray-400">Pedido não encontrado</div>
      </PublicLayout>
    )
  }

  const statusSteps = order.type === 'retirada' ? pickupStatusSteps : deliveryStatusSteps
  const currentStepIndex = Math.max(0, statusSteps.findIndex((s) => s.key === order.status))
  const isEmRota = order.status === 'em_rota'
  const isReadyForPickup = order.status === 'pronto_retirada'
  const showTrackingCard = isEmRota && order.deliveryTrackingEnabled
  const hasDriverPos = showTrackingCard && driverLocation.available && driverLocation.lat && driverLocation.lng
  const hasCustomerPos = !!order.customerLat && !!order.customerLng
  const deliveryAddress = formatOrderAddress(order.customerAddress, order.addressNumber)
  const showNotificationCard = order.status !== 'em_rota'
    && order.status !== 'pronto_retirada'
    && order.status !== 'entregue'
    && order.status !== 'cancelado'

  return (
    <PublicLayout>
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">

        {/* Status card */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">Pedido #{order.orderNumber}</h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">{formatDate(order.createdAt)}</p>
            </div>
            <span className={`badge ${getOrderStatusColor(order.status)}`}>
              {getOrderStatusLabel(order.status)}
            </span>
          </div>

          {/* Timeline */}
          {order.status !== 'cancelado' && (
            <div className="flex items-center justify-between mt-6 gap-0 overflow-hidden">
              {statusSteps.map((step, index) => {
                const isActive = index <= currentStepIndex
                const Icon = step.icon
                return (
                  <div key={step.key} className="flex flex-col items-center flex-1 min-w-0">
                    <div className="relative flex items-center justify-center w-full">
                      {index > 0 && (
                        <div className={`absolute left-0 right-1/2 h-0.5 ${isActive ? 'bg-primary-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
                      )}
                      {index < statusSteps.length - 1 && (
                        <div className={`absolute left-1/2 right-0 h-0.5 ${index < currentStepIndex ? 'bg-primary-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
                      )}
                      <div className={`relative z-10 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center ${isActive ? 'bg-primary-600 text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500'}`}>
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                    </div>
                    <span className={`text-[10px] sm:text-xs mt-1.5 text-center leading-tight ${isActive ? 'text-primary-600 font-medium' : 'text-gray-400 dark:text-gray-500'}`}>
                      {step.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {isReadyForPickup && (
            <div className="mt-5 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-200">
              Seu pedido está pronto para retirada no balcão.
              {order.readyForPickupAt && (
                <span className="block text-xs text-orange-600 dark:text-orange-300 mt-1">
                  Pronto desde {formatDate(order.readyForPickupAt)}
                </span>
              )}
            </div>
          )}
        </div>

        {showNotificationCard && (
          <div className="card flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${notificationState === 'active'
                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                : notificationState === 'denied' || notificationState === 'unsupported'
                  ? 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                  : 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'}`}
              >
                {notificationState === 'active' ? <BellRing className="h-5 w-5" /> : notificationState === 'denied' || notificationState === 'unsupported' ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
              </div>
              <div>
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  {notificationState === 'active' ? 'Notificacoes ativas' : 'Receber aviso do pedido'}
                </p>
                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {order.type === 'retirada'
                    ? 'Avisaremos quando estiver pronto para retirada.'
                    : 'Avisaremos quando sair para entrega.'}
                </p>
                {notificationMessage && (
                  <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{notificationMessage}</p>
                )}
              </div>
            </div>
            {notificationState !== 'active' && notificationState !== 'unsupported' && notificationState !== 'denied' && (
              <button
                type="button"
                onClick={enableOrderNotifications}
                disabled={notificationState === 'subscribing' || notificationState === 'checking'}
                className="btn-secondary shrink-0 text-sm disabled:opacity-60"
              >
                {notificationState === 'subscribing' ? 'Ativando...' : 'Ativar'}
              </button>
            )}
          </div>
        )}

        {/* Em rota: live tracking */}
        {showTrackingCard && (
          <div className="card p-0 overflow-hidden">
            {/* Header */}
            <div className="bg-blue-600 text-white px-4 py-3 flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">🛵</span>
                <div>
                  <p className="font-bold text-sm">Motorista em rota de entrega</p>
                  <p className="text-xs text-blue-200">
                    {hasDriverPos
                      ? 'Rastreamento em tempo real ativo'
                      : 'Aguardando posição do motorista…'}
                  </p>
                </div>
              </div>
              {hasDriverPos && (
                <span className="ml-auto flex items-center gap-1 text-xs text-green-300">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse inline-block" />
                  Ao vivo
                </span>
              )}
            </div>

            {/* Map */}
            {hasDriverPos && hasCustomerPos ? (
              <div style={{ height: 320 }}>
                <TrackingMap
                  driverLat={driverLocation.lat!}
                  driverLng={driverLocation.lng!}
                  customerLat={order.customerLat!}
                  customerLng={order.customerLng!}
                />
              </div>
            ) : hasCustomerPos ? (
              <div className="flex items-center justify-center gap-2 py-10 text-gray-400 dark:text-gray-500 text-sm">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-400" />
                Aguardando localização do motorista…
              </div>
            ) : (
              <div className="flex items-center gap-2 px-4 py-6 text-gray-400 dark:text-gray-500 text-sm">
                <MapPin className="w-4 h-4" />
                Mapa não disponível para este endereço
              </div>
            )}

            {/* Address */}
            {deliveryAddress && (
              <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-400 flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 text-gray-400 dark:text-gray-500 shrink-0" />
                <span>
                  {deliveryAddress}
                  {order.reference && <span className="block text-xs text-gray-400 dark:text-gray-500 mt-0.5">Ref: {order.reference}</span>}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Order items */}
        <div className="card">
          <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-3">Itens do Pedido</h3>
          <div className="space-y-2 text-sm divide-y divide-gray-200 dark:divide-gray-700">
            {order.items.map((item) => (
              <div key={item.id} className="py-2 first:pt-0">
                <div className="flex justify-between">
                  <span className="text-gray-800 dark:text-gray-200">{item.quantity}x {item.product.name}</span>
                  <span className="font-medium text-gray-900 dark:text-gray-100">{formatCurrency(item.totalPrice)}</span>
                </div>
                {item.flavors && (() => {
                  try {
                    const fl = JSON.parse(item.flavors)
                    return fl.length > 0 ? (
                      <p className="text-xs text-purple-600 dark:text-purple-400 ml-4">Sabores: {fl.join(', ')}</p>
                    ) : null
                  } catch { return null }
                })()}
                {item.extras.map((e, i) => (
                  <p key={i} className="text-xs text-gray-500 dark:text-gray-400 ml-4">+ {e.quantity}x {e.extra.name}</p>
                ))}
                {item.complements && item.complements.length > 0 && (
                  <p className="text-xs text-teal-600 dark:text-teal-400 ml-4">🧩 {item.complements.map((c) => c.complement.name).join(', ')}</p>
                )}
              </div>
            ))}
          </div>

          <div className="border-t dark:border-gray-700 mt-3 pt-3 space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">Subtotal</span>
              <span className="dark:text-gray-200">{formatCurrency(order.subtotal)}</span>
            </div>
            {order.deliveryFee > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-600 dark:text-gray-400">Taxa de entrega</span>
                <span className="dark:text-gray-200">{formatCurrency(order.deliveryFee)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base mt-2 text-gray-900 dark:text-gray-100">
              <span>Total</span>
              <span className="text-primary-600">{formatCurrency(order.total)}</span>
            </div>
          </div>
        </div>

        {/* Ações rápidas */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <button
            type="button"
            onClick={handleReorder}
            disabled={reordering}
            className="flex-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-gray-950 py-3 font-black flex items-center justify-center gap-2 shadow-sm active:scale-95 transition cursor-pointer"
          >
            {reordering ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RotateCcw className="w-4 h-4 stroke-[2.5]" />
            )}
            <span>Pedir Novamente</span>
          </button>
          <Link
            href="/pedido/historico"
            className="btn-secondary py-3 font-bold flex items-center justify-center gap-2 active:scale-95 transition"
          >
            <Package className="w-4 h-4" />
            <span>Meus Pedidos</span>
          </Link>
          <Link
            href="/"
            className="btn-secondary py-3 font-bold flex items-center justify-center gap-2 active:scale-95 transition"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Cardápio</span>
          </Link>
        </div>

      </div>
    </PublicLayout>
  )
}
