import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const complements = await prisma.complement.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(complements)
}

export async function POST(req: NextRequest) {
  const { name, active } = await req.json()
  const complement = await prisma.complement.create({ data: { name, active: active ?? true } })
  return NextResponse.json(complement, { status: 201 })
}
