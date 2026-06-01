import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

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
  const date = searchParams.get('date') || new Date().toISOString().split('T')[0]

  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const end = new Date(date)
  end.setHours(23, 59, 59, 999)

  const [orders, lastClosedSetting] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: orderInclude,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
  ])

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)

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

  const total = orders.reduce((s, o) => s + o.total, 0)

  return NextResponse.json({ date, orders, total, count: orders.length, stalledDeliveryAlert })
}
