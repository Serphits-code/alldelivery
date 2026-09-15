import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  const comanda = await prisma.comanda.findUnique({
    where: { id },
    include: {
      orders: {
        where: { status: { notIn: ['cancelado'] } },
        orderBy: { createdAt: 'asc' },
        include: {
          items: {
            include: {
              product: { select: { id: true, name: true, price: true } },
              extras: { include: { extra: { select: { name: true, price: true } } } },
              complements: { include: { complement: { select: { name: true } } } },
            },
          },
        },
      },
    },
  })

  if (!comanda) {
    return NextResponse.json({ error: 'Comanda não encontrada' }, { status: 404 })
  }

  // Consolidar todos os itens da comanda
  const allItems: any[] = []
  let totalComanda = 0

  for (const order of comanda.orders) {
    totalComanda += order.total
    for (const it of order.items) {
      allItems.push({
        ...it,
        orderNumber: order.orderNumber,
      })
    }
  }

  // Publicar evento de impressão de conferência para o AllDelivery Print
  printSSEBus.publish({
    type: 'comanda_bill_print',
    comandaId: comanda.id,
    comandaNumber: comanda.number,
    responsibleName: comanda.responsibleName,
    items: allItems,
    total: totalComanda,
    orderCount: comanda.orders.length,
    printedAt: new Date().toISOString(),
  })

  return NextResponse.json({
    ok: true,
    comandaNumber: comanda.number,
    responsibleName: comanda.responsibleName,
    total: totalComanda,
    itemsCount: allItems.length,
  })
}
