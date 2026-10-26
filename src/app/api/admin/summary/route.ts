import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getLocalDateRange } from '@/lib/date-utils'
import { computeShiftSummary } from '@/lib/cashier'

const orderInclude = {
  driver: { select: { id: true, name: true } },
  comanda: { select: { id: true, number: true } },
  items: {
    include: {
      product: { select: { name: true } },
      extras: { include: { extra: { select: { name: true, price: true } } } },
    },
  },
}

const activeDeliveryStatuses = ['novo', 'em_preparo', 'em_rota'] as const

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const isCurrentShift = searchParams.get('shift') === 'current'
  const { start: dateStart, end: dateEnd, date } = getLocalDateRange(searchParams.get('date'))

  const [cashierSetting, lastClosedDeliverySetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } }),
    prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
  ])

  let start = dateStart
  let end = dateEnd

  if (isCurrentShift) {
    const lastClosedSetting = cashierSetting || lastClosedDeliverySetting
    if (lastClosedSetting?.value) {
      start = new Date(lastClosedSetting.value)
    }
    end = new Date()
  }

  const where = isCurrentShift
    ? {
        OR: [
          { createdAt: { gte: start, lte: end } },
          { deliveredAt: { gte: start, lte: end } },
          { status: { in: [...activeDeliveryStatuses] } },
        ],
      }
    : {
        OR: [
          { createdAt: { gte: start, lte: end } },
          { deliveredAt: { gte: start, lte: end } },
        ],
      }

  const orders = await prisma.order.findMany({
    where,
    include: orderInclude,
    orderBy: { createdAt: 'asc' },
  })

  // Regra de negócio: todo pedido entregue tem seu PIX confirmado
  for (const o of orders) {
    if (o.status === 'entregue' || o.status === 'pronto_retirada') {
      o.pixConfirmed = true
    }
  }

  const { start: todayStart } = getLocalDateRange()

  let stalledDeliveryAlert: { lastClosedAt: string | null; orders: typeof orders } = {
    lastClosedAt: null,
    orders: [],
  }

  if (lastClosedDeliverySetting?.value) {
    const lastClosedAt = new Date(lastClosedDeliverySetting.value)
    if (!Number.isNaN(lastClosedAt.getTime()) && lastClosedAt < todayStart) {
      const stalledOrders = await prisma.order.findMany({
        where: {
          type: 'delivery',
          status: { in: [...activeDeliveryStatuses] },
          createdAt: { lte: lastClosedAt },
        },
        include: orderInclude,
        orderBy: { createdAt: 'asc' },
      })

      stalledDeliveryAlert = {
        lastClosedAt: lastClosedAt.toISOString(),
        orders: stalledOrders,
      }
    }
  }

  const summary = computeShiftSummary(orders as any)

  return NextResponse.json({
    date,
    orders,
    ...summary,
    stalledDeliveryAlert,
    cashierLastClosedAt: cashierSetting?.value || null,
  })
}
