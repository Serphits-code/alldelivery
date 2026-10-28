import { prisma } from '@/lib/db'
import { roundMoney } from '@/lib/utils'
import bcrypt from 'bcryptjs'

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
  totalChangeGiven: number
  grossCashInflow: number
} {
  const breakdown: Record<string, PaymentBreakdownItem> = {
    dinheiro: { count: 0, total: 0 },
    pix: { count: 0, total: 0 },
    cartao_debito: { count: 0, total: 0 },
    cartao_credito: { count: 0, total: 0 },
  }

  let totalSum = 0
  let totalChangeGiven = 0
  let grossCashInflow = 0

  for (const o of ordersList) {
    if (o.status === 'cancelado') continue
    if (o.observations && o.observations.includes('Liberada sem baixa de pagamento')) continue

    const orderTotal = roundMoney(o.total)
    totalSum = roundMoney(totalSum + orderTotal)
    let parsedSuccessfully = false

    if (o.observations && o.observations.includes('Baixa Múltipla:')) {
      const matchSection = o.observations.split('Baixa Múltipla:')[1]
      const regex = /R\$\s*([\d.,]+)\s*\[([^\]]+)\]/g
      let mMatch
      const slices: Array<{ amount: number; method: string; changeFor?: number | null }> = []

      while ((mMatch = regex.exec(matchSection)) !== null) {
        const rawAmt = mMatch[1].replace(',', '.')
        const amount = roundMoney(parseFloat(rawAmt) || 0)
        const rawMethod = mMatch[2].toLowerCase()
        let normMethod = 'dinheiro'
        if (rawMethod.includes('pix')) normMethod = 'pix'
        else if (rawMethod.includes('crédito') || rawMethod.includes('credito')) normMethod = 'cartao_credito'
        else if (rawMethod.includes('débito') || rawMethod.includes('debito')) normMethod = 'cartao_debito'
        else if (rawMethod.includes('dinheiro')) normMethod = 'dinheiro'
        else if (rawMethod.includes('cartao') || rawMethod.includes('cartão')) normMethod = 'cartao_debito'

        let sliceChangeFor: number | null = null
        const trocoMatch = /troco\s*p\/\s*r\$\s*([\d.,]+)/i.exec(mMatch[2])
        if (trocoMatch) {
          sliceChangeFor = parseFloat(trocoMatch[1].replace(',', '.')) || null
        }

        slices.push({ amount, method: normMethod, changeFor: sliceChangeFor })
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

          if (sl.method === 'dinheiro') {
            if (sl.changeFor && sl.changeFor > sl.amount) {
              const chg = roundMoney(sl.changeFor - sl.amount)
              totalChangeGiven = roundMoney(totalChangeGiven + chg)
              grossCashInflow = roundMoney(grossCashInflow + sl.changeFor)
            } else {
              grossCashInflow = roundMoney(grossCashInflow + sl.amount)
            }
          }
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
      else if (m.includes('cartao') || m.includes('cartão')) m = 'cartao_debito'

      if (!breakdown[m]) breakdown[m] = { count: 0, total: 0 }
      breakdown[m].count += 1
      breakdown[m].total = roundMoney(breakdown[m].total + orderTotal)

      if (m === 'dinheiro') {
        const cFor = o.changeFor ? Number(o.changeFor) : null
        if (cFor && cFor > orderTotal) {
          const chg = roundMoney(cFor - orderTotal)
          totalChangeGiven = roundMoney(totalChangeGiven + chg)
          grossCashInflow = roundMoney(grossCashInflow + cFor)
        } else {
          grossCashInflow = roundMoney(grossCashInflow + orderTotal)
        }
      }
    }
  }

  // Conciliação de arredondamentos para fechar 100% com totalSum
  const breakdownSum = roundMoney(Object.values(breakdown).reduce((s, p) => s + p.total, 0))
  const breakdownDiff = roundMoney(totalSum - breakdownSum)
  if (breakdownDiff !== 0) {
    // Reconciliar micro diferença de centavo no método com centavos fracionados ou no maior método
    const largestMethod = Object.keys(breakdown).reduce((maxM, curM) =>
      breakdown[curM].total > (breakdown[maxM]?.total || 0) ? curM : maxM
    , 'dinheiro')
    if (breakdown[largestMethod]) {
      breakdown[largestMethod].total = roundMoney(breakdown[largestMethod].total + breakdownDiff)
    }
  }

  return {
    breakdown,
    total: totalSum,
    totalChangeGiven: roundMoney(totalChangeGiven),
    grossCashInflow: roundMoney(grossCashInflow),
  }
}

export function computeShiftSummary(orders: OrderForSummary[]): ShiftSummaryData {
  // Regra de negócio: todo pedido entregue tem seu PIX confirmado
  for (const o of orders) {
    if (o.status === 'entregue') {
      o.pixConfirmed = true
    }
  }

  const billableOrders = orders.filter(
    (o) => o.status !== 'cancelado' && !(o.observations && o.observations.includes('Liberada sem baixa de pagamento'))
  )
  const total = roundMoney(billableOrders.reduce((s, o) => s + roundMoney(o.total), 0))
  const totalDeliveries = billableOrders.filter((o) => o.type === 'delivery').length
  const totalDeliveryFees = roundMoney(
    billableOrders
      .filter((o) => o.type === 'delivery')
      .reduce((s, o) => s + roundMoney(o.deliveryFee || 0), 0)
  )

  const finalizedOrders = billableOrders.filter((o) => o.status === 'entregue')
  const finalizedCount = finalizedOrders.length
  const finalizedTotal = roundMoney(finalizedOrders.reduce((s, o) => s + roundMoney(o.total), 0))

  const unfinalizedOrders = billableOrders.filter((o) => o.status !== 'entregue')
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

// ==========================================
// RELATIONAL CASHIER SESSIONS & TRANSACTIONS
// ==========================================

export async function getOpenCashierSessionId(): Promise<string | null> {
  try {
    const session = await prisma.cashierSession.findFirst({
      where: { status: 'aberto' },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    })
    return session?.id || null
  } catch {
    return null
  }
}

export async function getActiveCashierSession() {
  const session = await prisma.cashierSession.findFirst({
    where: { status: 'aberto' },
    include: {
      transactions: { orderBy: { createdAt: 'asc' } },
      orders: {
        where: {
          status: { not: 'cancelado' },
        },
        include: {
          items: {
            include: {
              product: { select: { name: true } },
              extras: { include: { extra: { select: { name: true, price: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { openedAt: 'desc' },
  })

  if (!session) {
    return {
      session: null,
      isOpen: false,
      currentCashBalance: 0,
      totalInflows: 0,
      totalOutflows: 0,
      cashSales: 0,
      totalChangeGiven: 0,
      grossCashInflow: 0,
    }
  }

  // Also include unassigned finalized orders that occurred since openedAt
  const unassignedOrders = await prisma.order.findMany({
    where: {
      cashierSessionId: null,
      createdAt: { gte: session.openedAt },
      status: { not: 'cancelado' },
    },
    include: {
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  const allSessionOrders = [...session.orders, ...unassignedOrders]

  // Filter billable orders (excluding cancelados e mesas liberadas sem baixa de pagamento)
  const billableOrders = allSessionOrders.filter(
    (o) => o.status !== 'cancelado' && !(o.observations && o.observations.includes('Liberada sem baixa de pagamento'))
  )

  // Pedidos efetivamente finalizados que geraram entrada de dinheiro real na gaveta
  const finalizedOrders = billableOrders.filter((o) => o.status === 'entregue')

  // Calculate Inflows & Outflows
  let totalInflows = 0
  let totalOutflows = 0
  for (const t of session.transactions) {
    const tType = String(t.type || '').toLowerCase().trim()
    if (tType === 'entrada') {
      totalInflows = roundMoney(totalInflows + t.amount)
    } else if (tType === 'retirada') {
      totalOutflows = roundMoney(totalOutflows + t.amount)
    }
  }

  // Calculate cash sales from finalized orders (apenas o que foi pago e entrou na gaveta)
  const { breakdown: finalizedBreakdown, totalChangeGiven, grossCashInflow } = parsePaymentBreakdownForOrders(finalizedOrders as any)
  const cashSales = roundMoney(finalizedBreakdown.dinheiro?.total || 0)
  const pixSales = roundMoney(finalizedBreakdown.pix?.total || 0)
  const debitSales = roundMoney(finalizedBreakdown.cartao_debito?.total || 0)
  const creditSales = roundMoney(finalizedBreakdown.cartao_credito?.total || 0)
  const cardSales = roundMoney(debitSales + creditSales)
  const totalSales = roundMoney(cashSales + pixSales + debitSales + creditSales)

  // Faturamento total do turno (incluindo pedidos ainda em preparo/rota)
  const { total: totalOrdersValue } = parsePaymentBreakdownForOrders(billableOrders as any)

  const currentCashBalance = roundMoney(
    Number(session.initialAmount || 0) + totalInflows - totalOutflows + cashSales
  )

  return {
    session: {
      ...session,
      orders: allSessionOrders,
    },
    isOpen: true,
    currentCashBalance,
    totalInflows,
    totalOutflows,
    cashSales,
    pixSales,
    debitSales,
    creditSales,
    cardSales,
    totalSales,
    totalOrdersValue,
    totalChangeGiven,
    grossCashInflow,
    initialAmount: session.initialAmount,
    operatorName: session.operatorName,
    operatorId: session.operatorId,
  }
}

export async function openCashierSession({
  operatorId,
  operatorName,
  initialAmount,
  password,
}: {
  operatorId?: string | null
  operatorName: string
  initialAmount: number
  password?: string
}) {
  // Check if there is already an open session
  const existing = await prisma.cashierSession.findFirst({
    where: { status: 'aberto' },
  })

  if (existing) {
    return {
      ok: false,
      error: `Já existe um caixa aberto (#${existing.sessionNumber} - Operador ${existing.operatorName}). Feche-o antes de abrir um novo.`,
      session: existing,
    }
  }

  // Validate operator password if operatorId and password provided
  if (operatorId && password) {
    const user = await prisma.user.findUnique({ where: { id: operatorId } })
    if (!user) {
      return { ok: false, error: 'Operador não encontrado.' }
    }
    const isPasswordValid = await bcrypt.compare(password, user.password)
    if (!isPasswordValid) {
      return { ok: false, error: 'Senha incorreta do operador.' }
    }
  }

  const initial = roundMoney(Math.max(0, Number(initialAmount) || 0))

  const session = await prisma.cashierSession.create({
    data: {
      status: 'aberto',
      operatorId: operatorId || null,
      operatorName: operatorName.trim() || 'Operador',
      initialAmount: initial,
      openedAt: new Date(),
    },
    include: {
      transactions: true,
    },
  })

  // Disparar SSE
  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'cashier_opened',
      session,
      currentCashBalance: initial,
    })
  } catch {}

  return {
    ok: true,
    session,
    currentCashBalance: initial,
  }
}

export async function addCashierTransaction({
  cashierSessionId,
  type,
  amount,
  reason,
  description,
  operatorId,
  operatorName,
}: {
  cashierSessionId?: string
  type: 'entrada' | 'retirada'
  amount: number
  reason: string
  description?: string
  operatorId?: string | null
  operatorName: string
}) {
  let sessionId = cashierSessionId
  if (!sessionId) {
    const active = await prisma.cashierSession.findFirst({
      where: { status: 'aberto' },
      orderBy: { openedAt: 'desc' },
    })
    if (!active) {
      return { ok: false, error: 'Nenhum caixa está aberto no momento. Abra o caixa antes de realizar movimentações.' }
    }
    sessionId = active.id
  }

  const val = roundMoney(Math.max(0.01, Number(amount) || 0))
  const normType = String(type || '').toLowerCase().trim() === 'retirada' ? 'retirada' : 'entrada'

  const transaction = await prisma.cashierTransaction.create({
    data: {
      cashierSessionId: sessionId,
      type: normType,
      amount: val,
      reason: reason.trim(),
      description: description ? description.trim() : null,
      operatorId: operatorId || null,
      operatorName: operatorName.trim() || 'Operador',
      createdAt: new Date(),
    },
  })

  // Calculate new current balance
  const activeData = await getActiveCashierSession()

  // Disparar SSE
  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'cashier_transaction',
      transaction,
      currentCashBalance: activeData.currentCashBalance,
    })
  } catch {}

  return {
    ok: true,
    transaction,
    currentCashBalance: activeData.currentCashBalance,
  }
}

export async function closeCashierSession({
  sessionId,
  finalAmount,
  notes,
  operatorName,
}: {
  sessionId?: string
  finalAmount?: number | null
  notes?: string | null
  operatorName?: string
}) {
  let session = sessionId
    ? await prisma.cashierSession.findUnique({
        where: { id: sessionId },
        include: {
          transactions: true,
          orders: true,
        },
      })
    : await prisma.cashierSession.findFirst({
        where: { status: 'aberto' },
        include: {
          transactions: true,
          orders: true,
        },
        orderBy: { openedAt: 'desc' },
      })

  if (!session) {
    // Fallback: run processCashierClose for legacy
    const legacyRes = await processCashierClose()
    return { ok: true, closedAt: legacyRes.closedAt, session: null, snapshot: legacyRes.snapshot }
  }

  const closedAtDate = new Date()
  const closedAt = closedAtDate.toISOString()

  // Vincular todos os pedidos não vinculados que foram gerados entre openedAt e closedAt
  await prisma.order.updateMany({
    where: {
      cashierSessionId: null,
      createdAt: { gte: session.openedAt, lte: closedAtDate },
    },
    data: {
      cashierSessionId: session.id,
    },
  })

  // Recalcular saldo esperado em dinheiro
  let totalInflows = 0
  let totalOutflows = 0
  for (const t of session.transactions) {
    const tType = String(t.type || '').toLowerCase().trim()
    if (tType === 'entrada') totalInflows = roundMoney(totalInflows + t.amount)
    else if (tType === 'retirada') totalOutflows = roundMoney(totalOutflows + t.amount)
  }

  // Apenas pedidos finalizados que não foram cancelados nem liberados sem pagamento
  const finalizedOrders = await prisma.order.findMany({
    where: {
      cashierSessionId: session.id,
      status: 'entregue',
      NOT: {
        observations: { contains: 'Liberada sem baixa de pagamento' },
      },
    },
  })
  const { breakdown, total: finalizedTotal, totalChangeGiven, grossCashInflow } = parsePaymentBreakdownForOrders(finalizedOrders as any)
  const cashSales = roundMoney(breakdown.dinheiro?.total || 0)
  const pixSales = roundMoney(breakdown.pix?.total || 0)
  const debitSales = roundMoney(breakdown.cartao_debito?.total || 0)
  const creditSales = roundMoney(breakdown.cartao_credito?.total || 0)
  const cardSales = roundMoney(debitSales + creditSales)

  const expectedCash = roundMoney(
    Number(session.initialAmount || 0) + totalInflows - totalOutflows + cashSales
  )

  const finalVal = finalAmount != null ? roundMoney(Number(finalAmount)) : expectedCash

  const updatedSession = await prisma.cashierSession.update({
    where: { id: session.id },
    data: {
      status: 'fechado',
      closedAt: closedAtDate,
      finalAmount: finalVal,
      expectedCash,
      notes: notes || null,
    },
    include: {
      transactions: { orderBy: { createdAt: 'asc' } },
      orders: {
        include: {
          items: {
            include: {
              product: { select: { name: true } },
              extras: { include: { extra: { select: { name: true, price: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  // Também roda o snapshot legado para sincronia com relatórios anteriores
  const legacy = await processCashierClose()

  const enrichedSession = {
    ...updatedSession,
    cashSales,
    pixSales,
    debitSales,
    creditSales,
    cardSales,
    totalSales: finalizedTotal,
    totalInflows,
    totalOutflows,
    totalChangeGiven,
    grossCashInflow,
  }

  const enrichedSnapshot = {
    ...legacy.snapshot,
    cashSales,
    dinheiro: cashSales,
    pixSales,
    pix: pixSales,
    cardSales,
    cartao: cardSales,
    inflows: totalInflows,
    entradas: totalInflows,
    outflows: totalOutflows,
    retiradas: totalOutflows,
    expectedCash,
    finalAmount: finalVal,
    totalSales: finalizedTotal,
    totalChangeGiven,
    grossCashInflow,
  }

  // Disparar SSE
  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'cashier_closed',
      closedAt,
      session: enrichedSession,
      snapshot: enrichedSnapshot,
    })
  } catch {}

  return {
    ok: true,
    closedAt,
    session: enrichedSession,
    snapshot: enrichedSnapshot,
  }
}

