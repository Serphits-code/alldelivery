import { NextRequest, NextResponse } from 'next/server'
import { getActiveCashierSession, openCashierSession, closeCashierSession } from '@/lib/cashier'

export async function GET() {
  try {
    const data = await getActiveCashierSession()
    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao obter sessão de caixa' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { action = 'open', operatorId, operatorName, initialAmount, password, finalAmount, notes, sessionId } = body

    if (action === 'open') {
      if (!operatorName) {
        return NextResponse.json({ error: 'Nome do operador é obrigatório para abrir o caixa' }, { status: 400 })
      }
      const result = await openCashierSession({
        operatorId,
        operatorName,
        initialAmount: Number(initialAmount) || 0,
        password,
      })
      if (!result.ok) {
        return NextResponse.json({ error: result.error, session: result.session }, { status: 400 })
      }
      return NextResponse.json(result)
    }

    if (action === 'close') {
      const result = await closeCashierSession({
        sessionId,
        finalAmount: finalAmount != null ? Number(finalAmount) : null,
        notes,
        operatorName,
      })
      return NextResponse.json(result)
    }

    return NextResponse.json({ error: 'Ação desconhecida' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erro ao processar sessão de caixa' }, { status: 500 })
  }
}
