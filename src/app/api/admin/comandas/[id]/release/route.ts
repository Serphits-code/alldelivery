import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Release comanda - close all open orders and set status to livre
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  // Close all pending orders on this comanda
  await prisma.order.updateMany({
    where: { comandaId: id, status: { notIn: ['entregue', 'cancelado'] } },
    data: { status: 'entregue' },
  })

  const comanda = await prisma.comanda.update({
    where: { id },
    data: { status: 'livre' },
  })

  return NextResponse.json(comanda)
}
