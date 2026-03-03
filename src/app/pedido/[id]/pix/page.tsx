'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { PublicLayout } from '@/components/public/public-layout'
import { formatCurrency, generateWhatsAppLink } from '@/lib/utils'
import { Copy, MessageCircle, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'

interface OrderData {
  id: string
  orderNumber: number
  customerName: string
  total: number
  pixConfirmed: boolean
  items: {
    quantity: number
    totalPrice: number
    observations: string | null
    product: { name: string }
    extras: { quantity: number; extra: { name: string; price: number } }[]
  }[]
}

export default function PixPaymentPage() {
  const params = useParams()
  const router = useRouter()
  const [order, setOrder] = useState<OrderData | null>(null)

  useEffect(() => {
    fetch(`/api/public/orders/${params.id}`)
      .then((r) => r.json())
      .then(setOrder)
  }, [params.id])

  useEffect(() => {
    if (!order) return
    const interval = setInterval(async () => {
      const res = await fetch(`/api/public/orders/${params.id}`)
      const data = await res.json()
      if (data.pixConfirmed) {
        toast.success('Pagamento PIX confirmado!')
        router.push(`/pedido/${params.id}`)
      }
    }, 10000) // check every 10s
    return () => clearInterval(interval)
  }, [order, params.id, router])

  if (!order) {
    return (
      <PublicLayout>
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
        </div>
      </PublicLayout>
    )
  }

  // Build WhatsApp message
  const buildMessage = () => {
    let msg = `*Pedido #${order.orderNumber}*\n`
    msg += `Cliente: ${order.customerName}\n\n`
    msg += `*Itens:*\n`
    order.items.forEach((item) => {
      msg += `${item.quantity}x ${item.product.name} - ${formatCurrency(item.totalPrice)}\n`
      item.extras.forEach((e) => {
        msg += `  + ${e.quantity}x ${e.extra.name}\n`
      })
      if (item.observations) msg += `  _Obs: ${item.observations}_\n`
    })
    msg += `\n*Total: ${formatCurrency(order.total)}*\n`
    msg += `\nPagamento: PIX`
    return msg
  }

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-8">
        <div className="card text-center">
          <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
            {order.pixConfirmed ? (
              <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
            ) : (
              <span className="text-3xl">💲</span>
            )}
          </div>

          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            {order.pixConfirmed ? 'PIX Confirmado!' : 'Pagamento via PIX'}
          </h1>

          <p className="text-gray-600 dark:text-gray-400 mb-4">
            Pedido #{order.orderNumber}
          </p>

          <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4 mb-6">
            <p className="text-3xl font-bold text-primary-600">
              {formatCurrency(order.total)}
            </p>
          </div>

          {!order.pixConfirmed && (
            <>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                Envie o comprovante do PIX via WhatsApp para confirmar seu pedido.
                Estamos aguardando a confirmação do pagamento.
              </p>

              <a
                href={generateWhatsAppLink('', buildMessage())}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary w-full py-3 text-base mb-3"
              >
                <MessageCircle className="w-5 h-5 mr-2" />
                Enviar via WhatsApp
              </a>

              <button
                onClick={() => {
                  navigator.clipboard.writeText(buildMessage())
                  toast.success('Mensagem copiada!')
                }}
                className="btn-secondary w-full"
              >
                <Copy className="w-4 h-4 mr-2" />
                Copiar detalhes
              </button>

              <div className="mt-6 pt-6 border-t dark:border-gray-700">
                <div className="flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-primary-600 border-t-transparent" />
                  Aguardando confirmação...
                </div>
              </div>
            </>
          )}
        </div>

        <button
          onClick={() => router.push(`/pedido/${order.id}`)}
          className="btn-secondary w-full mt-4"
        >
          Acompanhar Pedido
        </button>
      </div>
    </PublicLayout>
  )
}
