'use client'

import { useEffect, useState, useRef } from 'react'
import { useParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import { PublicLayout } from '@/components/public/public-layout'
import { getOrderStatusLabel, getOrderStatusColor, formatCurrency, formatDate } from '@/lib/utils'
import { Clock, CheckCircle, Truck, ChefHat, Package, MapPin } from 'lucide-react'

const TrackingMap = dynamic(() => import('@/components/public/TrackingMap'), { ssr: false }) as React.ComponentType<{
  driverLat: number
  driverLng: number
  customerLat: number
  customerLng: number
}>

interface OrderData {
  id: string
  orderNumber: number
  status: string
  deliveryTrackingEnabled: boolean
  customerName: string
  customerAddress: string
  customerLat: number | null
  customerLng: number | null
  paymentMethod: string
  subtotal: number
  deliveryFee: number
  total: number
  createdAt: string
  items: {
    id: string
    quantity: number
    totalPrice: number
    product: { name: string }
    extras: { quantity: number; price: number; extra: { name: string } }[]
    complements: { complement: { name: string } }[]
    flavors: string | null
  }[]
}

interface DriverLocation {
  available: boolean
  trackingEnabled: boolean
  lat?: number
  lng?: number
}

const statusSteps = [
  { key: 'novo',       icon: Package,       label: 'Recebido' },
  { key: 'em_preparo', icon: ChefHat,       label: 'Preparo' },
  { key: 'em_rota',    icon: Truck,         label: 'Em Rota' },
  { key: 'entregue',   icon: CheckCircle,   label: 'Entregue' },
]

export default function OrderTrackingPage() {
  const params = useParams()
  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)
  const [driverLocation, setDriverLocation] = useState<DriverLocation>({ available: false, trackingEnabled: true })
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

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

  const currentStepIndex = statusSteps.findIndex((s) => s.key === order.status)
  const isEmRota = order.status === 'em_rota'
  const showTrackingCard = isEmRota && order.deliveryTrackingEnabled
  const hasDriverPos = showTrackingCard && driverLocation.available && driverLocation.lat && driverLocation.lng
  const hasCustomerPos = !!order.customerLat && !!order.customerLng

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
        </div>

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
            {order.customerAddress && (
              <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-400 flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 text-gray-400 dark:text-gray-500 shrink-0" />
                {order.customerAddress}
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
            <div className="flex justify-between">
              <span className="text-gray-600 dark:text-gray-400">Taxa de entrega</span>
              <span className="dark:text-gray-200">{formatCurrency(order.deliveryFee)}</span>
            </div>
            <div className="flex justify-between font-bold text-base mt-2 text-gray-900 dark:text-gray-100">
              <span>Total</span>
              <span className="text-primary-600">{formatCurrency(order.total)}</span>
            </div>
          </div>
        </div>

      </div>
    </PublicLayout>
  )
}
