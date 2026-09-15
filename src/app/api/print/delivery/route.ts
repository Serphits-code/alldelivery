import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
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

async function verifyAuth(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')

  if (!password) return false

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  return passwordSetting?.value === password
}

export async function GET(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const deliverySetting = await prisma.setting.findUnique({ where: { key: 'delivery_enabled' } })
  const enabled = deliverySetting?.value === 'true'

  const lastClosedSetting = await prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } })

  return NextResponse.json({
    ok: true,
    enabled,
    lastClosedAt: lastClosedSetting?.value || null,
  })
}

export async function POST(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const body = await req.json()
  const enabled = Boolean(body.enabled)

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

  // If opening delivery, send webpush to subscribers
  if (enabled) {
    try {
      const subs = await prisma.pushSubscription.findMany({ where: { notified: false } })
      const payload = JSON.stringify({
        title: '🛵 Delivery aberto!',
        body: 'O delivery está aberto agora. Faça seu pedido!',
        url: '/carrinho',
      })

      await Promise.allSettled(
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
            if (err.statusCode === 410 || err.statusCode === 404) {
              await prisma.pushSubscription.delete({ where: { id: sub.id } })
            }
          }
        })
      )
    } catch (err: any) {
      console.warn('[push] Notification send error:', err?.message)
    }
  }

  // Publish event so Electron and other clients know status changed
  printSSEBus.publish({
    type: 'delivery_status_changed',
    enabled,
    lastClosedAt,
  })

  return NextResponse.json({ ok: true, enabled, lastClosedAt })
}
