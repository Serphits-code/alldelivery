import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

const RELEASE_MARKER = 'Liberada sem baixa de pagamento'
const RELEASE_MARKER_REGEX = /\s*\|\s*Liberada sem baixa de pagamento\.?\s*$/i

function tagReleasedObservations(observations: string | null): string {
  const clean = (observations || '').replace(RELEASE_MARKER_REGEX, '').trim()
  return clean ? `${clean} | ${RELEASE_MARKER}` : RELEASE_MARKER
}

// Release comanda - close all open orders and set status to livre
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const now = new Date()

  // Pedidos ainda em aberto: precisam ser marcados como liberados sem confirmação de pagamento
  const openOrders = await prisma.order.findMany({
    where: { comandaId: id, status: { notIn: ['entregue', 'cancelado'] } },
    select: { id: true, observations: true },
  })

  const comanda = await prisma.$transaction(async (tx) => {
    for (const order of openOrders) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'entregue',
          pixConfirmed: true,
          deliveredAt: now,
          comandaId: null,
          observations: tagReleasedObservations(order.observations),
        },
      })
    }

    // Desvincula quaisquer outros pedidos remanescentes (já finalizados/cancelados) sem alterar seu status
    await tx.order.updateMany({
      where: { comandaId: id },
      data: { comandaId: null },
    })

    return tx.comanda.update({
      where: { id },
      data: { status: 'livre', responsibleName: null },
    })
  })

  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({ type: 'comanda_updated', comandaId: id })
  } catch {}

  return NextResponse.json(comanda)
}
