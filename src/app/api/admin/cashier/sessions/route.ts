import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { roundMoney } from '@/lib/utils'
import { parsePaymentBreakdownForOrders } from '@/lib/cashier'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const sessionId = searchParams.get('sessionId')
    const operator = searchParams.get('operator')
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const status = searchParams.get('status') // 'all' | 'aberto' | 'fechado'

    // Se buscou uma sessão específica com detalhes completos
    if (sessionId) {
      const targetSession = await prisma.cashierSession.findUnique({
        where: { id: sessionId },
        include: {
          operator: { select: { id: true, name: true, email: true, role: true } },
          transactions: {
            orderBy: { createdAt: 'desc' },
            include: { operator: { select: { id: true, name: true } } },
          },
          orders: {
            where: { status: { not: 'cancelado' } },
            orderBy: { createdAt: 'desc' },
            include: {
              items: {
                include: {
                  product: { select: { name: true } },
                  extras: { include: { extra: { select: { name: true, price: true } } } },
                },
              },
              comanda: { select: { number: true } },
              user: { select: { id: true, name: true } },
            },
          },
        },
      })

      if (!targetSession) {
        return NextResponse.json({ error: 'Sessão de caixa não encontrada' }, { status: 404 })
      }

      // Se a sessão ainda está aberta, incluir pedidos avulsos que ocorreram durante a vigência dela
      let allOrders = [...targetSession.orders]
      if (targetSession.status === 'aberto') {
        const unassigned = await prisma.order.findMany({
          where: {
            cashierSessionId: null,
            createdAt: { gte: targetSession.openedAt },
            status: { not: 'cancelado' },
          },
          orderBy: { createdAt: 'desc' },
          include: {
            items: {
              include: {
                product: { select: { name: true } },
                extras: { include: { extra: { select: { name: true, price: true } } } },
              },
            },
            comanda: { select: { number: true } },
            user: { select: { id: true, name: true } },
          },
        })
        allOrders = [...allOrders, ...unassigned]
      }

      // Calcular Inflows e Outflows
      let totalInflows = 0
      let totalOutflows = 0
      for (const t of targetSession.transactions) {
        const tType = String(t.type || '').toLowerCase().trim()
        if (tType === 'entrada') totalInflows = roundMoney(totalInflows + t.amount)
        else if (tType === 'retirada') totalOutflows = roundMoney(totalOutflows + t.amount)
      }

      // Vendas
      const billableOrders = allOrders.filter(
        (o) => o.status !== 'cancelado' && !(o.observations && o.observations.includes('Liberada sem baixa de pagamento'))
      )
      const finalizedOrders = billableOrders.filter((o) => o.status === 'entregue')

      const { breakdown, total: totalOrdersValue, totalChangeGiven, grossCashInflow } = parsePaymentBreakdownForOrders(billableOrders as any)
      const { breakdown: finalizedBreakdown } = parsePaymentBreakdownForOrders(finalizedOrders as any)
      const cashSales = roundMoney(finalizedBreakdown.dinheiro?.total || 0)
      const pixSales = roundMoney(finalizedBreakdown.pix?.total || 0)
      const debitSales = roundMoney(finalizedBreakdown.cartao_debito?.total || 0)
      const creditSales = roundMoney(finalizedBreakdown.cartao_credito?.total || 0)
      const cardSales = roundMoney(debitSales + creditSales)
      const totalSales = roundMoney(cashSales + pixSales + debitSales + creditSales)

      const initialAmount = roundMoney(targetSession.initialAmount || 0)
      const currentOrExpectedCash = roundMoney(initialAmount + totalInflows - totalOutflows + cashSales)

      return NextResponse.json({
        ...targetSession,
        orders: allOrders,
        totalInflows,
        totalOutflows,
        totalOrdersValue,
        cashSales,
        pixSales,
        debitSales,
        creditSales,
        cardSales,
        totalSales,
        breakdown,
        finalizedBreakdown,
        expectedCash: targetSession.status === 'fechado' ? (targetSession.expectedCash ?? currentOrExpectedCash) : currentOrExpectedCash,
        currentCashBalance: currentOrExpectedCash,
      })
    }

    // Listagem com Filtros
    const where: any = {}

    if (status && status !== 'all') {
      where.status = status
    }

    if (operator && operator.trim()) {
      where.OR = [
        { operatorName: { contains: operator.trim(), mode: 'insensitive' } },
        { operator: { name: { contains: operator.trim(), mode: 'insensitive' } } },
      ]
    }

    if (startDate || endDate) {
      where.openedAt = {}
      if (startDate) {
        const s = new Date(startDate)
        s.setHours(0, 0, 0, 0)
        where.openedAt.gte = s
      }
      if (endDate) {
        const e = new Date(endDate)
        e.setHours(23, 59, 59, 999)
        where.openedAt.lte = e
      }
    }

    const sessions = await prisma.cashierSession.findMany({
      where,
      orderBy: { openedAt: 'desc' },
      include: {
        operator: { select: { id: true, name: true, email: true } },
        transactions: {
          select: { id: true, type: true, amount: true, reason: true, description: true, operatorName: true, createdAt: true },
        },
        orders: {
          where: { status: { not: 'cancelado' } },
          select: {
            id: true,
            total: true,
            status: true,
            paymentMethod: true,
            observations: true,
          },
        },
      },
    })

    const formattedSessions = sessions.map((s) => {
      let totalInflows = 0
      let totalOutflows = 0
      for (const t of s.transactions) {
        const tType = String(t.type || '').toLowerCase().trim()
        if (tType === 'entrada') totalInflows = roundMoney(totalInflows + t.amount)
        else if (tType === 'retirada') totalOutflows = roundMoney(totalOutflows + t.amount)
      }

      const billable = s.orders.filter(
        (o) => o.status !== 'cancelado' && !(o.observations && o.observations.includes('Liberada sem baixa de pagamento'))
      )
      const finalized = billable.filter((o) => o.status === 'entregue')
      const { breakdown: finalizedBreakdown } = parsePaymentBreakdownForOrders(finalized as any)
      const { breakdown, total: totalOrdersValue } = parsePaymentBreakdownForOrders(billable as any)
      const cashSales = roundMoney(finalizedBreakdown.dinheiro?.total || 0)
      const pixSales = roundMoney(finalizedBreakdown.pix?.total || 0)
      const debitSales = roundMoney(finalizedBreakdown.cartao_debito?.total || 0)
      const creditSales = roundMoney(finalizedBreakdown.cartao_credito?.total || 0)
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
        totalOrdersValue,
        orderCount: s.orders.length,
        cashSales,
        pixSales,
        debitSales,
        creditSales,
        cardSales,
        totalSales,
        notes: s.notes,
        transactionsCount: s.transactions.length,
      }
    })

    return NextResponse.json(formattedSessions)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao carregar caixas' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    // Regra estrita solicitada: Apenas Administradores podem corrigir ou operar caixa pela web
    if ((session.user as any).role !== 'admin') {
      return NextResponse.json({ error: 'Apenas administradores têm permissão para corrigir caixa.' }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const { action, sessionId, type, amount, reason, description, finalAmount, notes } = body

    if (!sessionId) {
      return NextResponse.json({ error: 'ID do caixa é obrigatório' }, { status: 400 })
    }

    const targetSession = await prisma.cashierSession.findUnique({
      where: { id: sessionId },
      include: { transactions: true, orders: true },
    })

    if (!targetSession) {
      return NextResponse.json({ error: 'Caixa não encontrado' }, { status: 404 })
    }

    // ─────────────────────────────────────────────────────────────
    // 1. CORREÇÃO: ADICIONAR ENTRADA OU RETIRADA NO CAIXA
    // ─────────────────────────────────────────────────────────────
    if (action === 'transaction') {
      if (!type || !amount || !reason) {
        return NextResponse.json({ error: 'Dados da movimentação incompletos (tipo, valor e motivo são obrigatórios)' }, { status: 400 })
      }

      const normType = String(type).toLowerCase().trim() === 'retirada' ? 'retirada' : 'entrada'
      const val = roundMoney(Math.max(0.01, Number(amount) || 0))
      const adminName = (session.user as any).name || 'Administrador'
      const adminId = (session.user as any).id || null

      const transaction = await prisma.cashierTransaction.create({
        data: {
          cashierSessionId: sessionId,
          type: normType,
          amount: val,
          reason: reason.trim(),
          description: description?.trim() ? `[Correção Web]: ${description.trim()}` : `[Correção efetuada por ${adminName}]`,
          operatorId: adminId,
          operatorName: `${adminName} (Admin)`,
          createdAt: new Date(),
        },
      })

      // Se o caixa estiver fechado, atualizar também o expectedCash recalculado
      if (targetSession.status === 'fechado') {
        const allTransactions = await prisma.cashierTransaction.findMany({
          where: { cashierSessionId: sessionId },
        })
        let totalIn = 0
        let totalOut = 0
        for (const t of allTransactions) {
          const tType = String(t.type || '').toLowerCase().trim()
          if (tType === 'entrada') totalIn = roundMoney(totalIn + t.amount)
          else if (tType === 'retirada') totalOut = roundMoney(totalOut + t.amount)
        }
        const finalized = (targetSession.orders || []).filter(
          (o) => o.status === 'entregue' && !(o.observations && o.observations.includes('Liberada sem baixa de pagamento'))
        )
        const { breakdown } = parsePaymentBreakdownForOrders(finalized as any)
        const cashSales = roundMoney(breakdown.dinheiro?.total || 0)
        const newExpected = roundMoney((targetSession.initialAmount || 0) + totalIn - totalOut + cashSales)

        await prisma.cashierSession.update({
          where: { id: sessionId },
          data: { expectedCash: newExpected },
        })
      }

      // Notificar SSE
      try {
        const { printSSEBus } = await import('@/lib/print-events')
        printSSEBus.publish({
          type: 'cashier_transaction',
          transaction,
          sessionId,
        })
      } catch {}

      return NextResponse.json({ ok: true, transaction })
    }

    // ─────────────────────────────────────────────────────────────
    // 2. CORREÇÃO: ATUALIZAR SALDO EM DINHEIRO / CONTAGEM FINAL
    // ─────────────────────────────────────────────────────────────
    if (action === 'adjust-balance') {
      if (finalAmount === undefined || isNaN(Number(finalAmount))) {
        return NextResponse.json({ error: 'Informe um valor de saldo válido' }, { status: 400 })
      }

      const val = roundMoney(Number(finalAmount))
      const adminName = (session.user as any).name || 'Administrador'

      const existingNotes = targetSession.notes ? `${targetSession.notes}\n` : ''
      const updatedNotes = `${existingNotes}[Ajuste Admin por ${adminName} em ${new Date().toLocaleString('pt-BR')}]: Saldo corrigido para R$ ${val.toFixed(2).replace('.', ',')}.${notes?.trim() ? ` Justificativa: ${notes.trim()}` : ''}`

      const updated = await prisma.cashierSession.update({
        where: { id: sessionId },
        data: {
          finalAmount: val,
          notes: updatedNotes,
        },
      })

      return NextResponse.json({ ok: true, session: updated })
    }

    return NextResponse.json({ error: 'Ação não reconhecida' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao processar correção de caixa' }, { status: 500 })
  }
}
