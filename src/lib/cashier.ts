import { prisma } from '@/lib/db'
import { roundMoney } from '@/lib/utils'

export interface OrderItemForSummary {
  id: string
  quantity: number
  totalPrice?: number | null
  observations: string | null
  product?: { name: string } | null
  extras?: Array<{ quantity: number; price?: number | null; extra?: { name: string; price: number } | null }>
}

export interface OrderForSummary {
  id: string
  orderNumber: number
  status: string
  type: string
  customerName: string
  customerPhone?: string | null
  customerAddress?: string | null
  addressNumber?: string | null
  reference?: string | null
  observations?: string | null
  paymentMethod?: string | null
  pixConfirmed?: boolean | null
  changeFor?: number | null
  subtotal: number
  deliveryFee?: number | null
  total: number
  comandaId?: string | null
  comanda?: { id: string; number: number } | null
  driver?: { id: string; name: string } | null
  preparedAt?: Date | string | null
  sentAt?: Date | string | null
  readyForPickupAt?: Date | string | null
  createdAt: Date | string
  deliveredAt?: Date | string | null
  items?: OrderItemForSummary[]
}

export interface PaymentBreakdownItem {
  count: number
  total: number
}

export interface ChannelBreakdownItem {
  count: number
  total: number
}

export interface ShiftSummaryData {
  total: number
  count: number
  billableCount: number
  finalizedCount: number
  finalizedTotal: number
  unfinalizedCount: number
  unfinalizedTotal: number
  totalDeliveries: number
  totalDeliveryFees: number
  paymentBreakdown: Record<string, PaymentBreakdownItem>
  finalizedPaymentBreakdown: Record<string, PaymentBreakdownItem>
  channelBreakdown: Record<string, ChannelBreakdownItem>
}

export interface CashierSessionSnapshot extends ShiftSummaryData {
  closedAt: string
  shiftStart: string
}

export function parsePaymentBreakdownForOrders(
  ordersList: OrderForSummary[]
): {
  breakdown: Record<string, PaymentBreakdownItem>
  total: number
} {
  const breakdown: Record<string, PaymentBreakdownItem> = {
    dinheiro: { count: 0, total: 0 },
    pix: { count: 0, total: 0 },
    cartao_debito: { count: 0, total: 0 },
    cartao_credito: { count: 0, total: 0 },
  }

  let totalSum = 0

  for (const o of ordersList) {
    const orderTotal = roundMoney(o.total)
    totalSum = roundMoney(totalSum + orderTotal)
    let parsedSuccessfully = false

    if (o.observations && o.observations.includes('Baixa Múltipla:')) {
      const matchSection = o.observations.split('Baixa Múltipla:')[1]
      const regex = /R\$\s*([\d.,]+)\s*\[([^\]]+)\]/g
      let mMatch
      const slices: Array<{ amount: number; method: string }> = []

      while ((mMatch = regex.exec(matchSection)) !== null) {
        const rawAmt = mMatch[1].replace(',', '.')
        const amount = roundMoney(parseFloat(rawAmt) || 0)
        const rawMethod = mMatch[2].toLowerCase()
        let normMethod = 'dinheiro'
        if (rawMethod.includes('pix')) normMethod = 'pix'
        else if (rawMethod.includes('crédito') || rawMethod.includes('credito')) normMethod = 'cartao_credito'
        else if (rawMethod.includes('débito') || rawMethod.includes('debito')) normMethod = 'cartao_debito'
        else if (rawMethod.includes('dinheiro')) normMethod = 'dinheiro'

        slices.push({ amount, method: normMethod })
      }

      const slicesSum = roundMoney(slices.reduce((s, sl) => s + sl.amount, 0))

      if (slices.length > 0 && slicesSum > 0) {
        const diff = roundMoney(orderTotal - slicesSum)
        if (Math.abs(diff) <= 0.05 && diff !== 0) {
          slices[slices.length - 1].amount = roundMoney(slices[slices.length - 1].amount + diff)
        }

        for (const sl of slices) {
          if (!breakdown[sl.method]) breakdown[sl.method] = { count: 0, total: 0 }
          breakdown[sl.method].count += 1
          breakdown[sl.method].total = roundMoney(breakdown[sl.method].total + sl.amount)
        }
        parsedSuccessfully = true
      }
    }

    if (!parsedSuccessfully) {
      let m = (o.paymentMethod || 'dinheiro').toLowerCase()
      if (m.includes('pix')) m = 'pix'
      else if (m.includes('crédito') || m.includes('credito')) m = 'cartao_credito'
      else if (m.includes('débito') || m.includes('debito')) m = 'cartao_debito'
      else if (m.includes('dinheiro')) m = 'dinheiro'

      if (!breakdown[m]) breakdown[m] = { count: 0, total: 0 }
      breakdown[m].count += 1
      breakdown[m].total = roundMoney(breakdown[m].total + orderTotal)
    }
  }

  // Conciliação de arredondamentos para fechar 100% com totalSum
  const breakdownSum = roundMoney(Object.values(breakdown).reduce((s, p) => s + p.total, 0))
  const breakdownDiff = roundMoney(totalSum - breakdownSum)
  if (breakdownDiff !== 0) {
    const largestMethod = Object.keys(breakdown).reduce((maxM, curM) =>
      breakdown[curM].total > (breakdown[maxM]?.total || 0) ? curM : maxM
    , 'dinheiro')
    if (breakdown[largestMethod]) {
      breakdown[largestMethod].total = roundMoney(breakdown[largestMethod].total + breakdownDiff)
    }
  }

  return { breakdown, total: totalSum }
}

export function computeShiftSummary(orders: OrderForSummary[]): ShiftSummaryData {
  // Regra de negócio: todo pedido entregue ou pronto para retirada tem seu PIX confirmado
  for (const o of orders) {
    if (o.status === 'entregue' || o.status === 'pronto_retirada') {
      o.pixConfirmed = true
    }
  }

  const billableOrders = orders.filter((o) => o.status !== 'cancelado')
  const total = roundMoney(billableOrders.reduce((s, o) => s + roundMoney(o.total), 0))
  const totalDeliveries = billableOrders.filter((o) => o.type === 'delivery').length
  const totalDeliveryFees = roundMoney(
    billableOrders
      .filter((o) => o.type === 'delivery')
      .reduce((s, o) => s + roundMoney(o.deliveryFee || 0), 0)
  )

  const finalizedOrders = billableOrders.filter((o) => ['entregue', 'pronto_retirada'].includes(o.status))
  const finalizedCount = finalizedOrders.length
  const finalizedTotal = roundMoney(finalizedOrders.reduce((s, o) => s + roundMoney(o.total), 0))

  const unfinalizedOrders = billableOrders.filter((o) => !['entregue', 'pronto_retirada'].includes(o.status))
  const unfinalizedCount = unfinalizedOrders.length
  const unfinalizedTotal = roundMoney(unfinalizedOrders.reduce((s, o) => s + roundMoney(o.total), 0))

  const { breakdown: paymentBreakdown } = parsePaymentBreakdownForOrders(billableOrders)
  const { breakdown: finalizedPaymentBreakdown } = parsePaymentBreakdownForOrders(finalizedOrders)

  // Discriminação por Canal (Delivery, Comanda/Mesa, Pedido Rápido/Balcão)
  const channelBreakdown: Record<string, ChannelBreakdownItem> = {
    delivery: { count: 0, total: 0 },
    comanda: { count: 0, total: 0 },
    rapido: { count: 0, total: 0 },
  }

  for (const o of billableOrders) {
    let ch = 'rapido'
    if (o.type === 'delivery') {
      ch = 'delivery'
    } else if (o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa')) {
      ch = 'comanda'
    }
    if (!channelBreakdown[ch]) channelBreakdown[ch] = { count: 0, total: 0 }
    channelBreakdown[ch].count += 1
    channelBreakdown[ch].total = roundMoney(channelBreakdown[ch].total + roundMoney(o.total))
  }

  const channelSum = roundMoney(Object.values(channelBreakdown).reduce((s, c) => s + c.total, 0))
  const channelDiff = roundMoney(total - channelSum)
  if (channelDiff !== 0) {
    const largestChannel = Object.keys(channelBreakdown).reduce((maxC, curC) =>
      channelBreakdown[curC].total > (channelBreakdown[maxC]?.total || 0) ? curC : maxC
    , 'rapido')
    if (channelBreakdown[largestChannel]) {
      channelBreakdown[largestChannel].total = roundMoney(channelBreakdown[largestChannel].total + channelDiff)
    }
  }

  return {
    total,
    count: orders.length,
    billableCount: billableOrders.length,
    finalizedCount,
    finalizedTotal,
    unfinalizedCount,
    unfinalizedTotal,
    totalDeliveries,
    totalDeliveryFees,
    paymentBreakdown,
    finalizedPaymentBreakdown,
    channelBreakdown,
  }
}

export async function processCashierClose(): Promise<{
  ok: boolean
  closedAt: string
  snapshot: CashierSessionSnapshot
}> {
  const closedAtDate = new Date()
  const closedAt = closedAtDate.toISOString()

  const [cashierSetting, deliverySetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } }),
    prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
  ])

  const lastClosedSetting = cashierSetting || deliverySetting
  const shiftStart = lastClosedSetting?.value ? new Date(lastClosedSetting.value) : new Date(0)

  // Selecionar todos os pedidos do turno atual
  const orders = await prisma.order.findMany({
    where: {
      OR: [
        { createdAt: { gte: shiftStart, lte: closedAtDate } },
        { deliveredAt: { gte: shiftStart, lte: closedAtDate } },
        { status: { in: ['novo', 'em_preparo', 'em_rota'] } },
      ],
    },
    include: {
      driver: { select: { id: true, name: true } },
      comanda: { select: { id: true, number: true } },
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  const summary = computeShiftSummary(orders)
  const snapshot: CashierSessionSnapshot = {
    ...summary,
    closedAt,
    shiftStart: shiftStart.toISOString(),
  }

  const snapshotJson = JSON.stringify(snapshot)

  // Salvar snapshot congelado do fechamento e atualizar timestamp
  await prisma.$transaction(async (tx) => {
    await tx.setting.upsert({
      where: { key: 'cashier_last_session_summary' },
      update: { value: snapshotJson },
      create: { key: 'cashier_last_session_summary', value: snapshotJson },
    })

    await tx.setting.upsert({
      where: { key: 'cashier_last_closed_at' },
      update: { value: closedAt },
      create: { key: 'cashier_last_closed_at', value: closedAt },
    })

    // Histórico dos últimos 30 fechamentos
    const historySetting = await tx.setting.findUnique({ where: { key: 'cashier_session_history' } })
    let history: CashierSessionSnapshot[] = []
    if (historySetting?.value) {
      try {
        history = JSON.parse(historySetting.value)
      } catch {}
    }
    history.unshift(snapshot)
    if (history.length > 30) history = history.slice(0, 30)

    await tx.setting.upsert({
      where: { key: 'cashier_session_history' },
      update: { value: JSON.stringify(history) },
      create: { key: 'cashier_session_history', value: JSON.stringify(history) },
    })
  })

  // Disparar SSE
  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'cashier_closed',
      closedAt,
      snapshot,
    })
  } catch {}

  return { ok: true, closedAt, snapshot }
}
