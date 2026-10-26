import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { addCashierTransaction } from '@/lib/cashier'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const sessionId = searchParams.get('sessionId')

    const where: any = {}
    if (sessionId) {
      where.cashierSessionId = sessionId
    }

    const transactions = await prisma.cashierTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        operator: { select: { id: true, name: true } },
      },
    })

    return NextResponse.json(transactions)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao listar transações de caixa' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { cashierSessionId, type, amount, reason, description, operatorId, operatorName } = body

    if (!type || !['entrada', 'retirada'].includes(type)) {
      return NextResponse.json({ error: 'Tipo deve ser "entrada" ou "retirada"' }, { status: 400 })
    }

    if (!amount || Number(amount) <= 0) {
      return NextResponse.json({ error: 'Valor da operação deve ser maior que zero' }, { status: 400 })
    }

    if (!reason) {
      return NextResponse.json({ error: 'Motivo da operação é obrigatório' }, { status: 400 })
    }

    const result = await addCashierTransaction({
      cashierSessionId,
      type,
      amount: Number(amount),
      reason,
      description,
      operatorId,
      operatorName: operatorName || 'Operador',
    })

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao registrar transação' }, { status: 500 })
  }
}
