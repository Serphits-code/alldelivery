'use client'

import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { WhatsAppPanel } from '@/components/admin/whatsapp/whatsapp-panel'
import { QuickOrderPanel } from '@/components/admin/whatsapp/quick-order-panel'
import { MessageCircle, ShoppingBag, ChevronLeft, ChevronRight, CreditCard, Check } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import toast from 'react-hot-toast'

interface PixOrder {
  id: string
  orderNumber: number
  customerName: string
  customerPhone: string
  total: number
  items: {
    quantity: number
    product: { name: string }
    flavors: string | null
    complements: { complement: { name: string } }[]
  }[]
}

function WhatsAppPageContent() {
  const searchParams = useSearchParams()
  const [orderPanelOpen, setOrderPanelOpen] = useState(true)
  const [selectedContact, setSelectedContact] = useState<{
    id: string
    name: string | null
    phone: string
  } | null>(null)
  const [pixOrders, setPixOrders] = useState<PixOrder[]>([])

  // Reference to WhatsAppPanel for programmatic contact selection + message prefill
  const [prefillMessage, setPrefillMessage] = useState('')
  const [prefillPhone, setPrefillPhone] = useState(() => searchParams.get('phone') || '')

  const fetchPixOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/orders?status=novo')
      if (res.ok) {
        const orders = await res.json()
        const pending = orders.filter((o: { paymentMethod: string; pixConfirmed: boolean; type: string }) =>
          o.paymentMethod === 'pix' && !o.pixConfirmed && o.type !== 'retirada'
        )
        setPixOrders(pending)
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchPixOrders()
    const interval = setInterval(fetchPixOrders, 8000)
    return () => clearInterval(interval)
  }, [fetchPixOrders])

  const handlePixCardClick = (order: PixOrder) => {
    const itemsList = order.items.map((i) => {
      let line = `  ${i.quantity}x ${i.product.name}`
      if (i.flavors) {
        try {
          const fl = JSON.parse(i.flavors)
          if (fl.length > 0) line += `\n    Sabores: ${fl.join(', ')}`
        } catch {}
      }
      if (i.complements?.length > 0) {
        line += `\n    Complementos: ${i.complements.map((c) => c.complement.name).join(', ')}`
      }
      return line
    }).join('\n')
    const msg = `Olá *${order.customerName}*! 🧾\n\nSeu pedido *#${order.orderNumber}*:\n${itemsList}\n\n💰 *Total: ${formatCurrency(order.total)}*\n\nPor favor, envie o comprovante PIX para confirmar seu pedido. ✅`

    setPrefillPhone(order.customerPhone)
    setPrefillMessage(msg)
  }

  const handleConfirmPix = async (orderId: string) => {
    try {
      // Confirm PIX
      const pixRes = await fetch(`/api/admin/orders/${orderId}/pix`, { method: 'PATCH' })
      if (!pixRes.ok) { toast.error('Erro ao confirmar PIX'); return }

      // Move to em_preparo
      const statusRes = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'em_preparo' }),
      })
      if (statusRes.ok) {
        toast.success('PIX confirmado — pedido em preparo!')
        setPixOrders((prev) => prev.filter((o) => o.id !== orderId))
      }
    } catch {
      toast.error('Erro ao confirmar PIX')
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col gap-3 xl:h-[calc(100vh-8rem)]">
      {/* PIX Pending Orders Bar */}
      {pixOrders.length > 0 && (
        <div className="flex-shrink-0">
          <div className="flex items-center gap-2 mb-2">
            <CreditCard className="w-4 h-4 text-yellow-600" />
            <span className="text-sm font-bold text-gray-800 dark:text-gray-200">
              PIX Pendentes ({pixOrders.length})
            </span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {pixOrders.map((order) => (
              <div
                key={order.id}
                className="flex-shrink-0 w-64 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-xl p-3 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-gray-900 dark:text-white text-sm">#{order.orderNumber}</span>
                  <span className="badge bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 text-xs animate-pulse">PIX ⏳</span>
                </div>
                <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{order.customerName}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {order.items.map((i) => `${i.quantity}x ${i.product.name}`).join(', ')}
                </p>
                <p className="text-sm font-bold text-primary-600 mt-1">{formatCurrency(order.total)}</p>
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={() => handlePixCardClick(order)}
                    className="flex-1 text-xs py-1.5 px-2 rounded-lg bg-green-600 text-white hover:bg-green-700 transition-colors font-medium"
                  >
                    💬 Cobrar
                  </button>
                  <button
                    onClick={() => handleConfirmPix(order.id)}
                    className="flex-1 text-xs py-1.5 px-2 rounded-lg bg-primary-600 text-white hover:bg-primary-700 transition-colors font-medium flex items-center justify-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Confirmar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main panels */}
      <div className="flex flex-1 min-h-0 flex-col gap-3 lg:flex-row lg:gap-4">
        {/* WhatsApp Panel */}
        <div className={`${orderPanelOpen ? 'lg:flex-1' : 'w-full'} min-w-0 flex flex-col transition-all duration-300`}>
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <MessageCircle className="w-6 h-6 text-green-600" />
              WhatsApp
            </h1>
            <button
              onClick={() => setOrderPanelOpen(!orderPanelOpen)}
              className="btn-secondary text-xs py-1.5"
            >
              {orderPanelOpen ? (
                <>Expandir <ChevronRight className="w-4 h-4 ml-1" /></>
              ) : (
                <><ChevronLeft className="w-4 h-4 mr-1" /> Painel de Pedidos</>
              )}
            </button>
          </div>
          <div className="flex-1 min-h-[30rem] overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 lg:min-h-0">
            <WhatsAppPanel
              onSelectContact={(contact) => setSelectedContact(contact)}
              selectedContactId={selectedContact?.id || null}
              prefillPhone={prefillPhone}
              prefillMessage={prefillMessage}
              onPrefillConsumed={() => { setPrefillPhone(''); setPrefillMessage('') }}
            />
          </div>
        </div>

        {/* Quick Order Panel */}
        {orderPanelOpen && (
          <div className="flex flex-col transition-all duration-300 lg:w-[21rem] lg:flex-none xl:w-[23rem] 2xl:w-[24rem]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-primary-600" />
                Criar Pedido
              </h2>
            </div>
            <div className="flex-1 min-h-[32rem] overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 lg:min-h-0">
              <QuickOrderPanel contact={selectedContact} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function WhatsAppPage() {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <WhatsAppPageContent />
    </Suspense>
  )
}
