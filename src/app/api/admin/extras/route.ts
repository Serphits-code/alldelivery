import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const extras = await prisma.extra.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(extras)
}

export async function POST(req: NextRequest) {
  const { name, price, active } = await req.json()
  const extra = await prisma.extra.create({
    data: { name, price: parseFloat(price), active: active ?? true },
  })
  return NextResponse.json(extra, { status: 201 })
}
