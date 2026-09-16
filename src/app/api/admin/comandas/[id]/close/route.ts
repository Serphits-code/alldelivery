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
  let payments: any[] | null = null

  try {
    const body = await req.json()
    if (body.paymentMethod) paymentMethod = body.paymentMethod
    if (body.changeFor !== undefined && body.changeFor !== null) {
      changeFor = Number(body.changeFor)
    }
    if (Array.isArray(body.payments) && body.payments.length > 0) {
      payments = body.payments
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
  const parsedPayments = payments
    ? payments.map((p: any) => ({
        method: validMethods.includes(p.method as PaymentMethod) ? (p.method as PaymentMethod) : 'dinheiro',
        amount: Number(p.amount) || 0,
        changeFor: p.changeFor ? Number(p.changeFor) : null,
      }))
    : null

  // Finalizar todos os pedidos ativos da comanda com a forma de pagamento selecionada ou fracionada
  if (activeOrders.length > 0) {
    if (parsedPayments && parsedPayments.length > 1) {
      for (let i = 0; i < parsedPayments.length; i++) {
        const p = parsedPayments[i]
        if (i < activeOrders.length) {
          await prisma.order.update({
            where: { id: activeOrders[i].id },
            data: {
              status: 'entregue',
              paymentMethod: p.method,
              subtotal: p.amount,
              total: p.amount,
              changeFor: p.method === 'dinheiro' && p.changeFor ? p.changeFor : null,
              deliveredAt: now,
              comandaId: null,
            },
          })
        } else {
          await prisma.order.create({
            data: {
              customerName: comanda.responsibleName
                ? `Mesa #${comanda.number} (${comanda.responsibleName})`
                : `Mesa #${comanda.number}`,
              customerPhone: activeOrders[0]?.customerPhone || '',
              type: 'local',
              status: 'entregue',
              paymentMethod: p.method,
              changeFor: p.method === 'dinheiro' && p.changeFor ? p.changeFor : null,
              subtotal: p.amount,
              deliveryFee: 0,
              total: p.amount,
              deliveredAt: now,
              observations: `Pagamento parcial Mesa #${comanda.number}`,
            },
          })
        }
      }

      if (activeOrders.length > parsedPayments.length) {
        for (let j = parsedPayments.length; j < activeOrders.length; j++) {
          await prisma.order.update({
            where: { id: activeOrders[j].id },
            data: {
              status: 'entregue',
              subtotal: 0,
              total: 0,
              deliveredAt: now,
              comandaId: null,
            },
          })
        }
      }
    } else {
      const finalPaymentMethod: PaymentMethod = parsedPayments && parsedPayments.length === 1
        ? parsedPayments[0].method
        : validMethods.includes(paymentMethod as PaymentMethod)
          ? (paymentMethod as PaymentMethod)
          : 'dinheiro'

      const finalChangeFor = parsedPayments && parsedPayments.length === 1
        ? parsedPayments[0].changeFor
        : finalPaymentMethod === 'dinheiro' && changeFor ? changeFor : null

      await prisma.order.updateMany({
        where: {
          comandaId: id,
          status: { notIn: ['cancelado'] },
        },
        data: {
          status: 'entregue',
          paymentMethod: finalPaymentMethod,
          changeFor: finalChangeFor,
          deliveredAt: now,
          comandaId: null,
        },
      })
    }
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
    paymentMethod: parsedPayments ? parsedPayments.map(p => p.method).join(', ') : paymentMethod,
    orderCount: activeOrders.length,
  })

  // Disparar evento order_status_changed para cada pedido da mesa ir automaticamente para Entregues no Kanban
  for (const o of activeOrders) {
    printSSEBus.publish({
      type: 'order_status_changed',
      order: {
        id: o.id,
        orderNumber: o.orderNumber,
        status: 'entregue',
        type: o.type,
        customerName: o.customerName || `Mesa #${comanda.number}`,
        deliveredAt: now,
        paymentMethod: parsedPayments ? parsedPayments[0]?.method : (paymentMethod || 'dinheiro'),
      } as unknown as Record<string, unknown>,
      newStatus: 'entregue',
      previousStatus: o.status,
    })
  }

  return NextResponse.json({
    ok: true,
    total,
    orderCount: activeOrders.length,
    paymentMethod: parsedPayments ? parsedPayments.map(p => p.method).join(', ') : paymentMethod,
    comanda: updatedComanda,
  })
}

