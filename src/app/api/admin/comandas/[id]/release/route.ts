import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Release comanda - close all open orders and set status to livre
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  // Close and unlink all orders on this comanda
  await prisma.order.updateMany({
    where: { comandaId: id, status: { notIn: ['entregue', 'cancelado'] } },
    data: { status: 'entregue', comandaId: null },
  })

  // Ensure any other orders on this comanda are also unlinked
  await prisma.order.updateMany({
    where: { comandaId: id },
    data: { comandaId: null },
  })

  const comanda = await prisma.comanda.update({
    where: { id },
    data: { status: 'livre', responsibleName: null },
  })

  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({ type: 'comanda_updated', comandaId: id })
  } catch {}

  return NextResponse.json(comanda)
}
