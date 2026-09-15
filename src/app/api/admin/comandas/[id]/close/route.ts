import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { PaymentMethod } from '@prisma/client'
import { printSSEBus } from '@/lib/print-events'

// Close comanda with full checkout (paymentMethod, changeFor)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  let paymentMethod = 'dinheiro'
  let changeFor: number | null = null

  try {
    const body = await req.json()
    if (body.paymentMethod) paymentMethod = body.paymentMethod
    if (body.changeFor !== undefined && body.changeFor !== null) {
      changeFor = Number(body.changeFor)
    }
  } catch {}

  const comanda = await prisma.comanda.findUnique({
    where: { id },
    include: {
      orders: {
        where: { status: { notIn: ['cancelado'] } },
        include: {
          items: {
            include: {
              product: true,
              extras: { include: { extra: true } },
              complements: { include: { complement: true } },
            },
          },
        },
      },
    },
  })

  if (!comanda) {
    return NextResponse.json({ error: 'Comanda não encontrada' }, { status: 404 })
  }

  const activeOrders = comanda.orders
  const total = activeOrders.reduce((s, o) => s + o.total, 0)
  const now = new Date()

  const validMethods: PaymentMethod[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito']
  const finalPaymentMethod: PaymentMethod = validMethods.includes(paymentMethod as PaymentMethod)
    ? (paymentMethod as PaymentMethod)
    : 'dinheiro'

  // Finalizar todos os pedidos ativos da comanda com a forma de pagamento selecionada
  if (activeOrders.length > 0) {
    await prisma.order.updateMany({
      where: {
        comandaId: id,
        status: { notIn: ['cancelado'] },
      },
      data: {
        status: 'entregue',
        paymentMethod: finalPaymentMethod,
        changeFor: finalPaymentMethod === 'dinheiro' && changeFor ? changeFor : null,
        deliveredAt: now,
        comandaId: null,
      },
    })
  }

  // Liberar a comanda
  const updatedComanda = await prisma.comanda.update({
    where: { id },
    data: {
      status: 'livre',
      responsibleName: null,
    },
  })

  // Disparar evento para o AllDelivery Print e demais terminais
  printSSEBus.publish({
    type: 'comanda_closed',
    comandaId: id,
    comandaNumber: comanda.number,
    total,
    paymentMethod,
    orderCount: activeOrders.length,
  })

  return NextResponse.json({
    ok: true,
    total,
    orderCount: activeOrders.length,
    paymentMethod,
    comanda: updatedComanda,
  })
}

