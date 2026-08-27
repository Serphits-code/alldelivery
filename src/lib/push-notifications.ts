import webpush from 'web-push'
import { prisma } from '@/lib/db'

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:contato@almeida.marketing'

let vapidConfigured = false

export function normalizeCustomerPhone(phone: string | null | undefined) {
  return String(phone || '').replace(/\D/g, '')
}

function ensureWebPushConfigured() {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    console.warn('[push] VAPID keys are not configured')
    return false
  }

  if (!vapidConfigured) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE)
    vapidConfigured = true
  }

  return true
}

function getPushErrorStatus(error: unknown) {
  if (typeof error === 'object' && error && 'statusCode' in error) {
    const statusCode = Number((error as { statusCode?: unknown }).statusCode)
    return Number.isFinite(statusCode) ? statusCode : null
  }

  return null
}

interface OrderNotificationTarget {
  id: string
  orderNumber: number
  customerPhone: string | null
  type: string
}

function getOrderStatusPayload(order: OrderNotificationTarget, status: string) {
  if (order.type === 'retirada' && status === 'pronto_retirada') {
    return {
      title: `Pedido #${order.orderNumber} pronto`,
      body: 'Seu pedido esta pronto para retirada no balcao.',
      url: `/pedido/${order.id}`,
    }
  }

  if (order.type === 'delivery' && status === 'em_rota') {
    return {
      title: `Pedido #${order.orderNumber} saiu para entrega`,
      body: 'Seu pedido esta em rota de entrega.',
      url: `/pedido/${order.id}`,
    }
  }

  return null
}

export async function notifyCustomerOrderStatus(
  order: OrderNotificationTarget,
  status: string,
  previousStatus?: string | null
) {
  if (previousStatus === status) return { attempted: 0, sent: 0 }

  const payload = getOrderStatusPayload(order, status)
  if (!payload) return { attempted: 0, sent: 0 }

  const customerPhone = normalizeCustomerPhone(order.customerPhone)
  if (!customerPhone) return { attempted: 0, sent: 0 }
  if (!ensureWebPushConfigured()) return { attempted: 0, sent: 0 }

  const subscriptions = await prisma.customerPushSubscription.findMany({
    where: { customerPhone },
  })

  let sent = 0
  await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          JSON.stringify(payload)
        )
        sent += 1
      } catch (error) {
        const statusCode = getPushErrorStatus(error)
        if (statusCode === 404 || statusCode === 410) {
          await prisma.customerPushSubscription.deleteMany({ where: { id: subscription.id } })
          return
        }

        console.error('[push] Failed to send order notification:', subscription.endpoint, error)
      }
    })
  )

  return { attempted: subscriptions.length, sent }
}
