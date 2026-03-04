import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const start = searchParams.get('start')
  const end = searchParams.get('end')

  const where: Record<string, unknown> = { status: { not: 'cancelado' } }

  if (start && end) {
    where.createdAt = {
      gte: new Date(start),
      lte: new Date(end + 'T23:59:59.999Z'),
    }
  } else if (searchParams.get('from') && searchParams.get('to')) {
    const from = searchParams.get('from')!
    const to = searchParams.get('to')!
    where.createdAt = {
      gte: new Date(from),
      lte: new Date(to + 'T23:59:59.999Z'),
    }
  } else {
    // Default: today
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    where.createdAt = { gte: today, lt: tomorrow }
  }

  const [orders, topProducts] = await Promise.all([
    prisma.order.findMany({ where, select: { total: true } }),
    prisma.orderItem.groupBy({
      by: ['productId'],
      _sum: { quantity: true },
      where: { order: where },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 6,
    }),
  ])

  const totalSales = orders.reduce((s, o) => s + o.total, 0)
  const totalOrders = orders.length
  const avgTicket = totalOrders > 0 ? totalSales / totalOrders : 0

  // Get product names + revenue for top-selling products
  const productIds = topProducts.map((p) => p.productId)
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, price: true },
  })

  const topProductsList = topProducts.map((tp) => {
    const prod = products.find((p) => p.id === tp.productId)
    const qty = tp._sum.quantity || 0
    return {
      name: prod?.name || 'Desconhecido',
      totalSold: qty,
      revenue: qty * (prod?.price || 0),
    }
  })

  return NextResponse.json({
    kpis: {
      totalSales: totalSales,
      orderCount: totalOrders,
      averageTicket: avgTicket,
      itemsSold: topProducts.reduce((s, tp) => s + (tp._sum.quantity || 0), 0),
    },
    topProducts: topProductsList,
  })
}
