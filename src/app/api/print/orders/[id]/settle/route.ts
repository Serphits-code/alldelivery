import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { PaymentMethod } from '@prisma/client'
import { printSSEBus } from '@/lib/print-events'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')

  if (!password) {
    return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
  }

  const enabledSetting = await prisma.setting.findUnique({ where: { key: 'print_enabled' } })
  if (enabledSetting?.value !== 'true') {
    return NextResponse.json({ error: 'Impressão não está habilitada' }, { status: 403 })
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
  }

  const { id } = await params
  const body = await req.json()

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  })

  if (!order) {
    return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
  }

  const rawPayments = Array.isArray(body.payments) && body.payments.length > 0 ? body.payments : null
  const validMethods: PaymentMethod[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito']
  const now = new Date()

  let primaryMethod: PaymentMethod = 'dinheiro'
  let changeFor: number | null = null
  let paymentSummary = ''

  if (rawPayments && rawPayments.length > 0) {
    const orderTotal = roundMoney(order.total)
    const parsedPayments = rawPayments.map((p: any) => {
      const rawAmt = typeof p.amount === 'string' ? parseFloat(p.amount.replace(',', '.')) : Number(p.amount)
      return {
        method: validMethods.includes(p.method) ? (p.method as PaymentMethod) : 'dinheiro',
        amount: roundMoney(rawAmt || 0),
        changeFor: p.changeFor ? Number(p.changeFor) : null,
      }
    })

    const paymentsSum = roundMoney(parsedPayments.reduce((s: number, p: { amount: number }) => s + p.amount, 0))
    const diff = roundMoney(orderTotal - paymentsSum)

    if (Math.abs(diff) > 0.05) {
      return NextResponse.json(
        { error: `O valor pago (R$ ${paymentsSum.toFixed(2)}) não confere com o total do pedido (R$ ${orderTotal.toFixed(2)})` },
        { status: 400 }
      )
    }

    // Reconciliar micro diferença de centavo se houver no último pagamento
    if (diff !== 0 && parsedPayments.length > 0) {
      parsedPayments[parsedPayments.length - 1].amount = roundMoney(
        parsedPayments[parsedPayments.length - 1].amount + diff
      )
    }

    const p0 = parsedPayments[0]
    primaryMethod = p0.method
    if (p0.changeFor) changeFor = Number(p0.changeFor)

    if (parsedPayments.length > 1) {
      paymentSummary = ' | Baixa Múltipla: ' + parsedPayments.map((p: { method: PaymentMethod; amount: number; changeFor: number | null }) => {
        const m = p.method === 'pix' ? 'PIX' : p.method === 'dinheiro' ? 'Dinheiro' : p.method === 'cartao_credito' ? 'Crédito' : 'Débito'
        const tr = p.changeFor ? ` (Troco p/ R$ ${Number(p.changeFor).toFixed(2)})` : ''
        return `R$ ${p.amount.toFixed(2)} [${m}${tr}]`
      }).join(' + ')
    }
  } else if (body.paymentMethod) {
    primaryMethod = validMethods.includes(body.paymentMethod) ? body.paymentMethod : 'dinheiro'
    if (body.changeFor) changeFor = Number(body.changeFor)
  }

  // Limpar qualquer Baixa Múltipla prévia para evitar duplicidade
  const cleanObs = (order.observations || '').replace(/\s*\|\s*Baixa Múltipla:.*$/i, '').trim()
  const updatedObs = paymentSummary ? `${cleanObs}${paymentSummary}` : cleanObs

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: {
      status: 'entregue',
      deliveredAt: now,
      paymentMethod: primaryMethod,
      changeFor,
      observations: updatedObs,
      cashierSessionId: order.cashierSessionId || (await getOpenCashierSessionId()),
    },
    include: {
      driver: { select: { id: true, name: true } },
      comanda: { select: { number: true } },
      user: { select: { id: true, name: true } },
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
          complements: { include: { complement: { select: { name: true } } } },
        },
      },
    },
  })

  // Publicar SSE
  printSSEBus.publish({
    type: 'order_status_changed',
    order: updatedOrder as unknown as Record<string, unknown>,
    newStatus: 'entregue',
    previousStatus: order.status,
  })

  return NextResponse.json({ ok: true, order: updatedOrder })
}
