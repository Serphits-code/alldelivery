import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { PaymentMethod } from '@prisma/client'
import { printSSEBus } from '@/lib/print-events'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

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
  const total = roundMoney(activeOrders.reduce((s, o) => s + roundMoney(o.total), 0))
  const now = new Date()

  const validMethods: PaymentMethod[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito']
  const parsedPayments = payments
    ? payments.map((p: any) => {
        const rawAmt = typeof p.amount === 'string' ? parseFloat(p.amount.replace(',', '.')) : Number(p.amount)
        return {
          method: validMethods.includes(p.method as PaymentMethod) ? (p.method as PaymentMethod) : 'dinheiro',
          amount: roundMoney(rawAmt || 0),
          changeFor: p.changeFor ? Number(p.changeFor) : null,
        }
      })
    : null

  let updatedComanda: any = null

  // Finalizar todos os pedidos ativos da comanda mantendo itens, subtotais e totais intactos
  if (activeOrders.length > 0) {
    if (parsedPayments && parsedPayments.length > 0) {
      const totalPaid = roundMoney(parsedPayments.reduce((s: number, p: { amount: number }) => s + p.amount, 0))
      const diff = roundMoney(total - totalPaid)

      if (Math.abs(diff) > 0.05) {
        return NextResponse.json(
          { error: `O total pago (R$ ${totalPaid.toFixed(2)}) não confere com o total da mesa (R$ ${total.toFixed(2)})` },
          { status: 400 }
        )
      }

      // Reconciliar micro diferença de centavo se houver
      if (diff !== 0 && parsedPayments.length > 0) {
        parsedPayments[parsedPayments.length - 1].amount = roundMoney(
          parsedPayments[parsedPayments.length - 1].amount + diff
        )
      }

      const pool = parsedPayments.map((p) => ({ ...p, remaining: p.amount }))
      let poolIdx = 0

      await prisma.$transaction(async (tx) => {
        for (const o of activeOrders) {
          let orderNeed = roundMoney(o.total)
          const orderSlices: Array<{ method: PaymentMethod; amount: number; changeFor: number | null }> = []

          while (orderNeed > 0.001 && poolIdx < pool.length) {
            const curPayment = pool[poolIdx]
            if (curPayment.remaining <= 0.001) {
              poolIdx++
              continue
            }

            const take = roundMoney(Math.min(orderNeed, curPayment.remaining))
            let sliceChangeFor: number | null = null
            if (curPayment.changeFor != null) {
              if (curPayment.changeFor > curPayment.amount) {
                const realChange = roundMoney(curPayment.changeFor - curPayment.amount)
                sliceChangeFor = roundMoney(take + realChange)
              }
              curPayment.changeFor = null // Consumido para não duplicar troco nos próximos pedidos da comanda
            }

            orderSlices.push({
              method: curPayment.method,
              amount: take,
              changeFor: sliceChangeFor,
            })

            curPayment.remaining = roundMoney(curPayment.remaining - take)
            orderNeed = roundMoney(orderNeed - take)

            if (curPayment.remaining <= 0.001) {
              poolIdx++
            }
          }

          const primaryMethod = orderSlices[0]?.method || 'dinheiro'
          const primaryChangeFor = primaryMethod === 'dinheiro' ? (orderSlices[0]?.changeFor || null) : null
          let paymentSummary = ''

          if (orderSlices.length > 1) {
            paymentSummary = ' | Baixa Múltipla: ' + orderSlices.map((s) => {
              const m = s.method === 'pix' ? 'PIX' : s.method === 'dinheiro' ? 'Dinheiro' : s.method === 'cartao_credito' ? 'Crédito' : 'Débito'
              const changeStr = s.method === 'dinheiro' && s.changeFor && s.changeFor > s.amount
                ? ` (Troco p/ R$ ${s.changeFor.toFixed(2)})`
                : ''
              return `R$ ${s.amount.toFixed(2)} [${m}${changeStr}]`
            }).join(' + ')
          }

          const cleanObs = (o.observations || '').replace(/\s*\|\s*Baixa Múltipla:.*$/i, '').trim()
          const updatedObs = paymentSummary ? (cleanObs ? `${cleanObs}${paymentSummary}` : paymentSummary.replace(/^\s*\|\s*/, '')) : cleanObs

          const activeCashierId = await getOpenCashierSessionId()
          await tx.order.update({
            where: { id: o.id },
            data: {
              status: 'entregue',
              paymentMethod: primaryMethod,
              changeFor: primaryChangeFor,
              deliveredAt: now,
              pixConfirmed: true,
              comandaId: null,
              observations: updatedObs,
              cashierSessionId: o.cashierSessionId || activeCashierId,
            },
          })
        }

        updatedComanda = await tx.comanda.update({
          where: { id },
          data: {
            status: 'livre',
            responsibleName: null,
          },
        })
      })
    } else {
      const finalPaymentMethod: PaymentMethod = validMethods.includes(paymentMethod as PaymentMethod)
        ? (paymentMethod as PaymentMethod)
        : 'dinheiro'

      const rawChangeFor = finalPaymentMethod === 'dinheiro' && changeFor ? Number(changeFor) : null
      const comandaTotal = roundMoney(activeOrders.reduce((s, o) => s + o.total, 0))
      const realChange = rawChangeFor && rawChangeFor > comandaTotal ? roundMoney(rawChangeFor - comandaTotal) : null
      const activeCashierId = await getOpenCashierSessionId()

      await prisma.$transaction(async (tx) => {
        for (let i = 0; i < activeOrders.length; i++) {
          const o = activeOrders[i]
          const orderChangeFor = i === 0 && realChange != null ? roundMoney(o.total + realChange) : null
          await tx.order.update({
            where: { id: o.id },
            data: {
              status: 'entregue',
              paymentMethod: finalPaymentMethod,
              changeFor: orderChangeFor,
              deliveredAt: now,
              pixConfirmed: true,
              comandaId: null,
              cashierSessionId: activeCashierId,
            },
          })
        }

        updatedComanda = await tx.comanda.update({
          where: { id },
          data: {
            status: 'livre',
            responsibleName: null,
          },
        })
      })
    }
  } else {
    updatedComanda = await prisma.comanda.update({
      where: { id },
      data: {
        status: 'livre',
        responsibleName: null,
      },
    })
  }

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

