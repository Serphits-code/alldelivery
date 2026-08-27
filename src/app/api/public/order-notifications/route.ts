import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { normalizeCustomerPhone } from '@/lib/push-notifications'

export const dynamic = 'force-dynamic'

function invalid(message: string) {
  return NextResponse.json({ error: message }, { status: 400 })
}

export async function POST(req: NextRequest) {
  try {
    const { orderId, endpoint, keys } = await req.json()

    if (!orderId || !endpoint || !keys?.p256dh || !keys?.auth) {
      return invalid('Dados de notificacao invalidos')
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { customerPhone: true },
    })

    if (!order) {
      return NextResponse.json({ error: 'Pedido nao encontrado' }, { status: 404 })
    }

    const customerPhone = normalizeCustomerPhone(order.customerPhone)
    if (!customerPhone) {
      return invalid('Pedido sem telefone para notificacao')
    }

    await prisma.customerPushSubscription.upsert({
      where: {
        customerPhone_endpoint: {
          customerPhone,
          endpoint,
        },
      },
      create: {
        customerPhone,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      update: {
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[order-notifications POST]', error)
    return NextResponse.json({ error: 'Erro ao registrar notificacao' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { orderId, endpoint } = await req.json()

    if (!endpoint) {
      return invalid('Endpoint obrigatorio')
    }

    if (orderId) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { customerPhone: true },
      })
      const customerPhone = normalizeCustomerPhone(order?.customerPhone)

      await prisma.customerPushSubscription.deleteMany({
        where: customerPhone ? { customerPhone, endpoint } : { endpoint },
      })
    } else {
      await prisma.customerPushSubscription.deleteMany({ where: { endpoint } })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[order-notifications DELETE]', error)
    return NextResponse.json({ error: 'Erro ao remover notificacao' }, { status: 500 })
  }
}
