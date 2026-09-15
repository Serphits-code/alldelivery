import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getLocalDateRange } from '@/lib/date-utils'

const orderInclude = {
  driver: { select: { id: true, name: true } },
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
  const { start, end, date } = getLocalDateRange(searchParams.get('date'))

  const [orders, lastClosedSetting] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: orderInclude,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
  ])

  const { start: todayStart } = getLocalDateRange()

  let stalledDeliveryAlert: { lastClosedAt: string | null; orders: typeof orders } = {
    lastClosedAt: null,
    orders: [],
  }

  if (lastClosedSetting?.value) {
    const lastClosedAt = new Date(lastClosedSetting.value)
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

  const total = orders.filter((o) => o.status !== 'cancelado').reduce((s, o) => s + o.total, 0)

  return NextResponse.json({ date, orders, total, count: orders.length, stalledDeliveryAlert })
}
