import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const comandas = await prisma.comanda.findMany({
    include: {
      orders: {
        where: { status: { not: 'entregue' } },
        include: {
          items: { include: { product: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
    orderBy: { number: 'asc' },
  })
  return NextResponse.json(comandas)
}

export async function POST(req: NextRequest) {
  const { count } = await req.json()

  // Get the max existing number
  const maxComanda = await prisma.comanda.findFirst({ orderBy: { number: 'desc' } })
  const startNumber = (maxComanda?.number || 0) + 1

  const created = []
  for (let i = 0; i < (count || 1); i++) {
    const comanda = await prisma.comanda.create({
      data: { number: startNumber + i, status: 'livre' },
    })
    created.push(comanda)
  }

  return NextResponse.json(created, { status: 201 })
}
