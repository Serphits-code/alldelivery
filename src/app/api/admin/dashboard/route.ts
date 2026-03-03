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

  // Get product names for top-selling products
  const productIds = topProducts.map((p) => p.productId)
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true },
  })

  const topProductsList = topProducts.map((tp) => ({
    name: products.find((p) => p.id === tp.productId)?.name || 'Desconhecido',
    quantity: tp._sum.quantity || 0,
  }))

  return NextResponse.json({
    totalSales,
    totalOrders,
    avgTicket,
    totalItems: orders.length,
    topProducts: topProductsList,
  })
}
