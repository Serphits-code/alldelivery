import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Close comanda - calculate total of all orders
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  const orders = await prisma.order.findMany({
    where: { comandaId: id },
    select: { total: true },
  })

  const total = orders.reduce((s, o) => s + o.total, 0)

  return NextResponse.json({ total, orderCount: orders.length })
}
