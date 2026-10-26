import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { printSSEBus } from '@/lib/print-events'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'
import { prepareOrderItems } from '@/lib/order-items'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status')

  const where: Record<string, unknown> = {}
  if (status) where.status = status
  const phone = searchParams.get('phone')
  if (phone) {
    const digits = phone.replace(/\D/g, '')
    const last8 = digits.slice(-8)
    if (last8) {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM orders WHERE REGEXP_REPLACE("customerPhone", '[^0-9]', '', 'g') LIKE ${'%' + last8}
      `
      where.id = { in: rows.map((r) => r.id) }
    }
  }

  // Only show orders from the current cashier session (after last cashier close or active orders)
  if (!phone) {
    const cashierClosed = await prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } })
    const lastClosedSetting = cashierClosed || await prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } })
    if (lastClosedSetting?.value) {
      const shiftStart = new Date(lastClosedSetting.value)
      where.OR = [
        { createdAt: { gte: shiftStart } },
        { deliveredAt: { gte: shiftStart } },
        { status: { in: ['novo', 'em_preparo', 'em_rota'] } },
      ]
    }
  }

  const orders = await prisma.order.findMany({
    where,
    include: {
      driver: { select: { id: true, name: true } },
      comanda: { select: { number: true } },
      user: { select: { id: true, name: true } },
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
          complements: { include: { complement: { select: { name: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(orders)
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const body = await req.json()
  const {
    customerName,
    customerPhone,
    customerAddress,
    addressNumber,
    reference,
    customerLat,
    customerLng,
    paymentMethod,
    type,
    items,
    deliveryFee = 0,
    observations,
    comandaId,
  } = body

  const preparedOrderItems = await prepareOrderItems(items)
  if ('error' in preparedOrderItems) {
    return NextResponse.json({ error: preparedOrderItems.error }, { status: 400 })
  }

  const { subtotal, orderItems } = preparedOrderItems
  const fee = roundMoney(deliveryFee || 0)
  const total = roundMoney(subtotal + fee)

  const pixModeSetting = await prisma.setting.findUnique({ where: { key: 'pix_mode' } })
  const normalizedPaymentMethod = paymentMethod || 'pix'

  const order = await prisma.order.create({
    data: {
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || '',
      customerAddress: customerAddress || '',
      addressNumber: addressNumber || '',
      reference: reference || '',
      customerLat: customerLat ? parseFloat(customerLat) : null,
      customerLng: customerLng ? parseFloat(customerLng) : null,
      type: type || 'delivery',
      paymentMethod: normalizedPaymentMethod,
      pixConfirmed: shouldAutoConfirmPixOrder(normalizedPaymentMethod, pixModeSetting?.value),
      subtotal,
      deliveryFee: fee,
      total,
      status: (type === 'local' || comandaId) ? 'em_preparo' : 'novo',
      observations: observations || '',
      comandaId: comandaId || null,
      userId: body.userId || session?.user?.id || null,
      operatorName: body.operatorName || session?.user?.name || null,
      cashierSessionId: body.cashierSessionId || (await getOpenCashierSessionId()),
      items: { create: orderItems },
    },
    include: {
      comanda: { select: { number: true } },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              categoryId: true,
              category: { select: { id: true, name: true, slug: true } },
            },
          },
          extras: { include: { extra: { select: { name: true, price: true } } } },
          complements: { include: { complement: { select: { name: true } } } },
        },
      },
    },
  })

  // Publish print event for new order
  printSSEBus.publish({
    type: 'order_status_changed',
    order: order as unknown as Record<string, unknown>,
    newStatus: (type === 'local' || comandaId) ? 'em_preparo' : 'novo',
    previousStatus: '',
  })

  return NextResponse.json(order, { status: 201 })
}
