import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Get statuses for multiple orders (used by order history polling)
export async function POST(req: NextRequest) {
  const { ids } = await req.json()

  if (!ids?.length) return NextResponse.json({})

  const orders = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, type: true, pixConfirmed: true },
  })

  const map: Record<string, { status: string; type: string; pixConfirmed: boolean }> = {}
  orders.forEach((o) => (map[o.id] = { status: o.status, type: o.type, pixConfirmed: o.pixConfirmed }))

  return NextResponse.json(map)
}

// GET handler — accepts ?ids=id1,id2,... (used by order history page)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const idsParam = searchParams.get('ids') || ''
  const ids = idsParam.split(',').filter(Boolean)

  if (!ids.length) return NextResponse.json({})

  const orders = await prisma.order.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true, type: true, pixConfirmed: true },
  })

  const map: Record<string, { status: string; type: string; pixConfirmed: boolean }> = {}
  orders.forEach((o) => (map[o.id] = { status: o.status, type: o.type, pixConfirmed: o.pixConfirmed }))

  return NextResponse.json(map)
}
