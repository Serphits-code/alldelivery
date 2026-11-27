import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { parseOptionalCost } from '@/lib/utils'

export async function GET() {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'

  const extras = await prisma.extra.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: 'asc' },
  })
  if (!isAdmin) {
    return NextResponse.json(extras.map(({ costPrice: _c, ...rest }) => rest))
  }
  return NextResponse.json(extras)
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === 'admin'
  const { name, price, costPrice, active } = await req.json()
  const extra = await prisma.extra.create({
    data: {
      name,
      price: parseFloat(price),
      costPrice: isAdmin && costPrice !== undefined ? parseOptionalCost(costPrice) : null,
      active: active ?? true,
    },
  })
  return NextResponse.json(extra, { status: 201 })
}
