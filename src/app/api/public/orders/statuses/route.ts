import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Get statuses for multiple orders (used by order history polling)
export async function POST(req: NextRequest) {
  const { ids } = await req.json()

  if (!ids?.length) return NextResponse.json({})

  const orders = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, pixConfirmed: true },
  })

  const map: Record<string, { status: string; pixConfirmed: boolean }> = {}
  orders.forEach((o) => (map[o.id] = { status: o.status, pixConfirmed: o.pixConfirmed }))

  return NextResponse.json(map)
}
