import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { status } = await req.json()

  const validStatuses = ['novo', 'em_preparo', 'em_rota', 'entregue', 'cancelado']
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: 'Status inválido' }, { status: 400 })
  }

  // Get previous status before updating
  const previous = await prisma.order.findUnique({ where: { id }, select: { status: true } })
  const previousStatus = previous?.status || 'novo'

  const order = await prisma.order.update({
    where: { id },
    data: { status },
    include: {
      comanda: { select: { number: true } },
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
          complements: { include: { complement: { select: { name: true } } } },
        },
      },
    },
  })

  // Publish print event
  printSSEBus.publish({
    type: 'order_status_changed',
    order: order as unknown as Record<string, unknown>,
    newStatus: status,
    previousStatus,
  })

  return NextResponse.json(order)
}
