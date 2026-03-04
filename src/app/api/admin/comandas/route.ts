import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const comandas = await prisma.comanda.findMany({
    include: {
      _count: { select: { orders: true } },
    },
    orderBy: { number: 'asc' },
  })
  return NextResponse.json(comandas)
}

export async function POST(req: NextRequest) {
  const { startNumber, quantity } = await req.json()

  const created = []
  for (let i = 0; i < (quantity || 1); i++) {
    try {
      const comanda = await prisma.comanda.create({
        data: { number: (startNumber || 1) + i, status: 'livre' },
      })
      created.push(comanda)
    } catch {
      // skip if number already exists
    }
  }

  return NextResponse.json(created, { status: 201 })
}
