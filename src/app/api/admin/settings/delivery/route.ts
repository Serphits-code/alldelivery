import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import webpush from 'web-push'

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY!

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  try {
    webpush.setVapidDetails(
      'mailto:contato@almeida.marketing',
      VAPID_PUBLIC,
      VAPID_PRIVATE
    )
  } catch (e) {
    console.warn('[push] Failed to set VAPID details:', e)
  }
}

// Toggle delivery on/off
export async function POST(req: NextRequest) {
  const { enabled } = await req.json()

  await prisma.setting.upsert({
    where: { key: 'delivery_enabled' },
    update: { value: String(enabled) },
    create: { key: 'delivery_enabled', value: String(enabled) },
  })

  let lastClosedAt: string | null = null
  if (!enabled) {
    lastClosedAt = new Date().toISOString()
    await prisma.setting.upsert({
      where: { key: 'delivery_last_closed_at' },
      update: { value: lastClosedAt },
      create: { key: 'delivery_last_closed_at', value: lastClosedAt },
    })
  }

  // When opening delivery, send push to all waiting subscribers
  if (enabled) {
    const subs = await prisma.pushSubscription.findMany({ where: { notified: false } })

    const payload = JSON.stringify({
      title: '🛵 Delivery aberto!',
      body: 'O delivery está aberto agora. Faça seu pedido!',
      url: '/carrinho',
    })

    const results = await Promise.allSettled(
      subs.map(async (sub: any) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload
          )
          await prisma.pushSubscription.update({
            where: { id: sub.id },
            data: { notified: true },
          })
        } catch (err: any) {
          // 410 Gone or 404 = subscription expired, remove it
          if (err.statusCode === 410 || err.statusCode === 404) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } })
          } else {
            console.error('Push send failed:', sub.endpoint, err)
          }
        }
      })
    )

    console.log(`Push notifications sent: ${results.length} subscribers`)
  }

  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'delivery_status_changed',
      enabled,
      lastClosedAt,
    })
  } catch {}

  return NextResponse.json({ ok: true, enabled, lastClosedAt })
}
