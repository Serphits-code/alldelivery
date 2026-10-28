import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getLocalDateRange } from '@/lib/date-utils'
import { computeShiftSummary, parsePaymentBreakdownForOrders } from '@/lib/cashier'
import { roundMoney } from '@/lib/utils'

const orderInclude = {
  driver: { select: { id: true, name: true } },
  comanda: { select: { id: true, number: true } },
  user: { select: { id: true, name: true, role: true } },
  items: {
    include: {
      product: { select: { name: true } },
      extras: { include: { extra: { select: { name: true, price: true } } } },
    },
  },
}

const activeDeliveryStatuses = ['novo', 'em_preparo', 'em_rota'] as const

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const isCurrentShift = searchParams.get('shift') === 'current'
    const { start: dateStart, end: dateEnd, date } = getLocalDateRange(searchParams.get('date'))

    const [cashierSetting, lastClosedDeliverySetting] = await Promise.all([
      prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } }),
      prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
    ])

    let start = dateStart
    let end = dateEnd

    if (isCurrentShift) {
      const lastClosedSetting = cashierSetting || lastClosedDeliverySetting
      if (lastClosedSetting?.value) {
        start = new Date(lastClosedSetting.value)
      }
      end = new Date()
    }

    const where = isCurrentShift
      ? {
          OR: [
            { createdAt: { gte: start, lte: end } },
            { deliveredAt: { gte: start, lte: end } },
            { status: { in: [...activeDeliveryStatuses] } },
          ],
        }
      : {
          OR: [
            { createdAt: { gte: start, lte: end } },
            { deliveredAt: { gte: start, lte: end } },
          ],
        }

    const orders = await prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: 'asc' },
    })

    // Regra de negócio: todo pedido entregue tem seu PIX confirmado
    for (const o of orders) {
      if (o.status === 'entregue' || o.status === 'pronto_retirada') {
        o.pixConfirmed = true
      }
    }

    const { start: todayStart } = getLocalDateRange()

    let stalledDeliveryAlert: { lastClosedAt: string | null; orders: typeof orders } = {
      lastClosedAt: null,
      orders: [],
    }

    if (lastClosedDeliverySetting?.value) {
      const lastClosedAt = new Date(lastClosedDeliverySetting.value)
      if (!Number.isNaN(lastClosedAt.getTime()) && lastClosedAt < todayStart) {
        const stalledOrders = await prisma.order.findMany({
          where: {
            type: 'delivery',
            status: { in: [...activeDeliveryStatuses] },
            createdAt: { lte: lastClosedAt },
          },
          include: orderInclude,
          orderBy: { createdAt: 'asc' },
        })

        stalledDeliveryAlert = {
          lastClosedAt: lastClosedAt.toISOString(),
          orders: stalledOrders,
        }
      }
    }

    // ─────────────────────────────────────────────────────────────
    // SESSÕES DE CAIXA DO DIA (CAIXA GERAL)
    // ─────────────────────────────────────────────────────────────
    const sessions = await prisma.cashierSession.findMany({
      where: {
        OR: [
          { openedAt: { gte: dateStart, lte: dateEnd } },
          { closedAt: { gte: dateStart, lte: dateEnd } },
          { status: 'aberto' },
        ],
      },
      include: {
        operator: { select: { id: true, name: true, email: true } },
        transactions: {
          include: { operator: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
        orders: {
          include: orderInclude,
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { openedAt: 'asc' },
    })

    // Montar estrutura detalhada de cada sessão de caixa
    const sessionDetails = sessions.map((s) => {
      let totalInflows = 0
      let totalOutflows = 0
      for (const t of s.transactions) {
        const tType = String(t.type || '').toLowerCase().trim()
        if (tType === 'entrada') totalInflows = roundMoney(totalInflows + t.amount)
        else if (tType === 'retirada') totalOutflows = roundMoney(totalOutflows + t.amount)
      }

      // Se a sessão está aberta, anexar pedidos que ocorreram após a abertura sem session vinculada
      const unassignedForThisSession = s.status === 'aberto'
        ? orders.filter((o) => !o.cashierSessionId && new Date(o.createdAt) >= s.openedAt)
        : []
      
      const allSessionOrders = [...s.orders, ...unassignedForThisSession]
      for (const o of allSessionOrders) {
        if (o.status === 'entregue' || o.status === 'pronto_retirada') {
          o.pixConfirmed = true
        }
      }

      const sessionSummary = computeShiftSummary(allSessionOrders as any)
      const cashSales = roundMoney(sessionSummary.finalizedPaymentBreakdown?.dinheiro?.total || 0)
      const pixSales = roundMoney(sessionSummary.finalizedPaymentBreakdown?.pix?.total || 0)
      const debitSales = roundMoney(sessionSummary.finalizedPaymentBreakdown?.cartao_debito?.total || 0)
      const creditSales = roundMoney(sessionSummary.finalizedPaymentBreakdown?.cartao_credito?.total || 0)
      const cardSales = roundMoney(debitSales + creditSales)
      const totalSales = roundMoney(cashSales + pixSales + debitSales + creditSales)
      const initialAmount = roundMoney(s.initialAmount || 0)
      const currentOrExpectedCash = roundMoney(initialAmount + totalInflows - totalOutflows + cashSales)

      return {
        id: s.id,
        sessionNumber: s.sessionNumber,
        status: s.status,
        operatorId: s.operatorId,
        operatorName: s.operatorName,
        openedAt: s.openedAt.toISOString(),
        closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        initialAmount,
        finalAmount: s.finalAmount != null ? roundMoney(s.finalAmount) : null,
        expectedCash: s.status === 'fechado' ? (s.expectedCash ?? currentOrExpectedCash) : currentOrExpectedCash,
        currentCashBalance: currentOrExpectedCash,
        totalInflows,
        totalOutflows,
        cashSales,
        pixSales,
        debitSales,
        creditSales,
        cardSales,
        totalSales,
        notes: s.notes,
        summary: sessionSummary,
        transactions: s.transactions,
        orders: allSessionOrders,
      }
    })

    // ─────────────────────────────────────────────────────────────
    // AUDITORIA POR GARÇOM / OPERADOR (TODOS OS PEDIDOS DO DIA)
    // ─────────────────────────────────────────────────────────────
    const waiterAuditMap: Record<string, {
      userId: string | null
      name: string
      orderCount: number
      totalRevenue: number
      paymentBreakdown: Record<string, { count: number; total: number }>
    }> = {}

    for (const o of orders) {
      if (o.status === 'cancelado' || (o.observations && o.observations.includes('Liberada sem baixa de pagamento'))) continue
      const waiterName = o.operatorName || o.user?.name || 'Não identificado / Balcão'
      const key = o.userId || waiterName

      if (!waiterAuditMap[key]) {
        waiterAuditMap[key] = {
          userId: o.userId || null,
          name: waiterName,
          orderCount: 0,
          totalRevenue: 0,
          paymentBreakdown: {
            dinheiro: { count: 0, total: 0 },
            pix: { count: 0, total: 0 },
            cartao_debito: { count: 0, total: 0 },
            cartao_credito: { count: 0, total: 0 },
          },
        }
      }

      waiterAuditMap[key].orderCount += 1
      waiterAuditMap[key].totalRevenue = roundMoney(waiterAuditMap[key].totalRevenue + o.total)
      const { breakdown: pBreakdown } = parsePaymentBreakdownForOrders([o as any])
      for (const [pm, item] of Object.entries(pBreakdown)) {
        if (!waiterAuditMap[key].paymentBreakdown[pm]) {
          waiterAuditMap[key].paymentBreakdown[pm] = { count: 0, total: 0 }
        }
        waiterAuditMap[key].paymentBreakdown[pm].count += item.count
        waiterAuditMap[key].paymentBreakdown[pm].total = roundMoney(
          waiterAuditMap[key].paymentBreakdown[pm].total + item.total
        )
      }
    }

    const waiterAudit = Object.values(waiterAuditMap).sort((a, b) => b.totalRevenue - a.totalRevenue)

    const summary = computeShiftSummary(orders as any)

    return NextResponse.json({
      date,
      orders,
      ...summary,
      sessions: sessionDetails,
      waiterAudit,
      stalledDeliveryAlert,
      cashierLastClosedAt: cashierSetting?.value || null,
    })
  } catch (err: any) {
    console.error('[summary GET]', err)
    return NextResponse.json({ error: err.message || 'Erro ao carregar resumo do caixa geral' }, { status: 500 })
  }
}
