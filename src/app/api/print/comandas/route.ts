import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { PaymentMethod } from '@prisma/client'
import { printSSEBus } from '@/lib/print-events'
import { prepareOrderItems } from '@/lib/order-items'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

const RELEASE_MARKER = 'Liberada sem baixa de pagamento'
const RELEASE_MARKER_REGEX = /\s*\|\s*Liberada sem baixa de pagamento\.?\s*$/i

function tagReleasedObservations(observations: string | null): string {
  const clean = (observations || '').replace(RELEASE_MARKER_REGEX, '').trim()
  return clean ? `${clean} | ${RELEASE_MARKER}` : RELEASE_MARKER
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')

  if (!password) {
    return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
  }

  const comandas = await prisma.comanda.findMany({
    orderBy: { number: 'asc' },
    include: {
      orders: {
        where: { status: { not: 'cancelado' } },
        orderBy: { createdAt: 'asc' },
        include: {
          items: {
            include: {
              product: { select: { id: true, name: true, price: true, image: true } },
              extras: { include: { extra: { select: { name: true, price: true } } } },
              complements: { include: { complement: { select: { name: true } } } },
            },
          },
        },
      },
    },
  })

  const payload = comandas.map((c) => {
    const activeOrders = c.status === 'ocupada' ? c.orders : []
    const total = activeOrders.reduce((sum, o) => sum + o.total, 0)
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      active: c.active,
      responsibleName: c.responsibleName,
      ordersCount: activeOrders.length,
      total,
      orders: activeOrders,
    }
  })

  return NextResponse.json(payload)
}

export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')

  if (!password) {
    return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
  }

  const body = await req.json()
  const { action = 'close', comandaId } = body

  // ACTION 1: DELETE ITEM FROM COMANDA
  if (action === 'delete-item') {
    const { orderItemId } = body
    if (!orderItemId) {
      return NextResponse.json({ error: 'orderItemId obrigatório' }, { status: 400 })
    }

    const orderItem = await prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: {
        extras: true,
        order: {
          include: { items: true },
        },
      },
    })

    if (!orderItem) {
      return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
    }

    const order = orderItem.order
    const parentComandaId = order.comandaId

    const itemExtrasPrice = orderItem.extras.reduce(
      (total, ext) => total + ext.price * (ext.quantity || 1),
      0
    )
    const itemPriceTotal = (orderItem.unitPrice + itemExtrasPrice) * orderItem.quantity

    await prisma.orderItem.delete({
      where: { id: orderItemId },
    })

    const remainingItemsCount = order.items.filter((item) => item.id !== orderItemId).length

    if (remainingItemsCount === 0) {
      await prisma.order.delete({
        where: { id: order.id },
      })
    } else {
      await prisma.order.update({
        where: { id: order.id },
        data: {
          subtotal: { decrement: itemPriceTotal },
          total: { decrement: itemPriceTotal },
        },
      })
    }

    if (parentComandaId) {
      const activeOrdersCount = await prisma.order.count({
        where: {
          comandaId: parentComandaId,
          status: { not: 'cancelado' },
        },
      })

      if (activeOrdersCount === 0) {
        await prisma.comanda.update({
          where: { id: parentComandaId },
          data: { status: 'livre', responsibleName: null },
        })
      }
      printSSEBus.publish({ type: 'comanda_updated', comandaId: parentComandaId })
    }

    return NextResponse.json({ ok: true, deleted: true })
  }

  // ACTION 2: ADD ITEMS / CREATE ORDER ON COMANDA
  if (action === 'add-order') {
    const { items, operatorName, waiterName, userId } = body
    if (!comandaId || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'comandaId e itens são obrigatórios' }, { status: 400 })
    }

    const comanda = await prisma.comanda.findUnique({ where: { id: comandaId } })
    if (!comanda) {
      return NextResponse.json({ error: 'Comanda não encontrada' }, { status: 404 })
    }

    const preparedOrderItems = await prepareOrderItems(items)
    if ('error' in preparedOrderItems) {
      return NextResponse.json({ error: preparedOrderItems.error }, { status: 400 })
    }

    const { subtotal, orderItems } = preparedOrderItems
    const activeCashierId = await getOpenCashierSessionId()

    const order = await prisma.order.create({
      data: {
        customerName: `Mesa #${comanda.number}`,
        customerPhone: '',
        customerAddress: '',
        addressNumber: '',
        reference: '',
        observations: '',
        type: 'local',
        paymentMethod: 'dinheiro',
        subtotal,
        deliveryFee: 0,
        total: subtotal,
        status: 'em_preparo',
        comandaId: comanda.id,
        userId: userId || null,
        operatorName: operatorName || waiterName || null,
        cashierSessionId: activeCashierId,
        items: { create: orderItems },
      },
      include: {
        comanda: { select: { number: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                categoryId: true,
                category: { select: { id: true, name: true, slug: true } },
              },
            },
            extras: { include: { extra: { select: { name: true, price: true } } } },
            complements: { include: { complement: { select: { name: true } } } },
          },
        },
      },
    })

    // Mark comanda ocupada
    await prisma.comanda.update({
      where: { id: comanda.id },
      data: { status: 'ocupada' },
    })

    printSSEBus.publish({
      type: 'order_status_changed',
      order: order as unknown as Record<string, unknown>,
      newStatus: 'em_preparo',
      previousStatus: '',
    })

    printSSEBus.publish({ type: 'comanda_updated', comandaId: comanda.id })

    return NextResponse.json({ ok: true, order }, { status: 201 })
  }

  // ACTION 3: UPDATE RESPONSIBLE NAME
  if (action === 'update-responsible') {
    const { responsibleName } = body
    if (!comandaId) {
      return NextResponse.json({ error: 'comandaId obrigatório' }, { status: 400 })
    }

    const updated = await prisma.comanda.update({
      where: { id: comandaId },
      data: {
        responsibleName: responsibleName ? String(responsibleName).trim() : null,
      },
    })

    printSSEBus.publish({ type: 'comanda_updated', comandaId })
    return NextResponse.json({ ok: true, comanda: updated })
  }

  // ACTION 4: RELEASE COMANDA (LIBERAR MESA)
  if (action === 'release') {
    if (!comandaId) {
      return NextResponse.json({ error: 'comandaId obrigatório' }, { status: 400 })
    }

    const now = new Date()
    const openOrders = await prisma.order.findMany({
      where: { comandaId, status: { notIn: ['entregue', 'cancelado'] } },
      select: { id: true, observations: true },
    })

    const updated = await prisma.$transaction(async (tx) => {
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
        where: { comandaId },
        data: { comandaId: null },
      })

      return tx.comanda.update({
        where: { id: comandaId },
        data: { status: 'livre', responsibleName: null },
      })
    })

    printSSEBus.publish({ type: 'comanda_updated', comandaId })
    return NextResponse.json({ ok: true, comanda: updated })
  }

  // ACTION: TOGGLE ACTIVE
  if (action === 'toggle-active') {
    if (!comandaId) {
      return NextResponse.json({ error: 'comandaId obrigatório' }, { status: 400 })
    }
    const current = await prisma.comanda.findUnique({ where: { id: comandaId } })
    if (!current) return NextResponse.json({ error: 'Comanda não encontrada' }, { status: 404 })
    const updated = await prisma.comanda.update({
      where: { id: comandaId },
      data: { active: !current.active },
    })
    printSSEBus.publish({ type: 'comanda_updated', comandaId })
    return NextResponse.json({ ok: true, comanda: updated })
  }

  // ACTION: DELETE COMANDA
  if (action === 'delete-comanda') {
    if (!comandaId) {
      return NextResponse.json({ error: 'comandaId obrigatório' }, { status: 400 })
    }
    await prisma.order.updateMany({
      where: { comandaId },
      data: { comandaId: null },
    })
    await prisma.comanda.delete({ where: { id: comandaId } })
    printSSEBus.publish({ type: 'comanda_updated', comandaId })
    return NextResponse.json({ ok: true, deleted: true })
  }


  // ACTION 5: MIGRATE ITEM BETWEEN COMANDAS
  if (action === 'migrate-item') {
    const { orderItemId, targetComandaId } = body
    if (!orderItemId || !targetComandaId) {
      return NextResponse.json({ error: 'orderItemId e targetComandaId obrigatórios' }, { status: 400 })
    }

    const orderItem = await prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: {
        extras: true,
        order: {
          include: {
            items: {
              include: { extras: true },
            },
          },
        },
      },
    })

    if (!orderItem) {
      return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
    }

    const sourceOrder = orderItem.order
    const sourceComandaId = sourceOrder.comandaId

    const targetComanda = await prisma.comanda.findUnique({
      where: { id: targetComandaId },
    })

    if (!targetComanda) {
      return NextResponse.json({ error: 'Comanda de destino não encontrada' }, { status: 404 })
    }

    const itemExtrasPrice = orderItem.extras.reduce((tot, ext) => tot + ext.price * (ext.quantity || 1), 0)
    const itemPriceTotal = (orderItem.unitPrice + itemExtrasPrice) * orderItem.quantity

    let targetOrder = await prisma.order.findFirst({
      where: {
        comandaId: targetComandaId,
        status: { notIn: ['cancelado', 'entregue'] },
      },
    })

    if (!targetOrder) {
      targetOrder = await prisma.order.create({
        data: {
          customerName: `Mesa #${targetComanda.number}`,
          customerPhone: '',
          customerAddress: '',
          type: 'local',
          paymentMethod: 'dinheiro',
          status: 'em_preparo',
          subtotal: 0,
          deliveryFee: 0,
          total: 0,
          comandaId: targetComandaId,
        },
      })
    }

    await prisma.orderItem.update({
      where: { id: orderItemId },
      data: { orderId: targetOrder.id },
    })

    await prisma.order.update({
      where: { id: targetOrder.id },
      data: {
        subtotal: { increment: itemPriceTotal },
        total: { increment: itemPriceTotal },
      },
    })

    await prisma.comanda.update({
      where: { id: targetComandaId },
      data: { status: 'ocupada' },
    })

    const sourceRemainingItems = sourceOrder.items.filter((item) => item.id !== orderItemId)

    if (sourceRemainingItems.length === 0) {
      await prisma.order.delete({
        where: { id: sourceOrder.id },
      })
    } else {
      await prisma.order.update({
        where: { id: sourceOrder.id },
        data: {
          subtotal: { decrement: itemPriceTotal },
          total: { decrement: itemPriceTotal },
        },
      })
    }

    if (sourceComandaId) {
      const activeOrdersCount = await prisma.order.count({
        where: {
          comandaId: sourceComandaId,
          status: { notIn: ['cancelado', 'entregue'] },
        },
      })

      if (activeOrdersCount === 0) {
        await prisma.comanda.update({
          where: { id: sourceComandaId },
          data: { status: 'livre', responsibleName: null },
        })
      }
      printSSEBus.publish({ type: 'comanda_updated', comandaId: sourceComandaId })
    }

    printSSEBus.publish({ type: 'comanda_updated', comandaId: targetComandaId })
    return NextResponse.json({ ok: true, migrated: true })
  }

  // ACTION 6: CLOSE COMANDA (DEFAULT)
  const { paymentMethod = 'dinheiro', changeFor, payments } = body

  if (!comandaId) {
    return NextResponse.json({ error: 'comandaId obrigatório' }, { status: 400 })
  }

  const comanda = await prisma.comanda.findUnique({
    where: { id: comandaId },
    include: {
      orders: {
        where: { status: { notIn: ['cancelado'] } },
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
  const parsedPayments = Array.isArray(payments) && payments.length > 0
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

      // Reconciliar centavo se houver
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
          where: { id: comandaId },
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
          where: { id: comandaId },
          data: {
            status: 'livre',
            responsibleName: null,
          },
        })
      })
    }
  } else {
    updatedComanda = await prisma.comanda.update({
      where: { id: comandaId },
      data: {
        status: 'livre',
        responsibleName: null,
      },
    })
  }

  printSSEBus.publish({
    type: 'comanda_closed',
    comandaId,
    comandaNumber: comanda.number,
    total,
    paymentMethod: parsedPayments ? parsedPayments.map(p => p.method).join(', ') : paymentMethod,
    orderCount: activeOrders.length,
  })
  printSSEBus.publish({ type: 'comanda_updated', comandaId })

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
    comanda: updatedComanda,
    total,
    paymentMethod: parsedPayments ? parsedPayments.map(p => p.method).join(', ') : paymentMethod,
  })
}

