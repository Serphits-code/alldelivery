import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { PaymentMethod } from '@prisma/client'
import { printSSEBus } from '@/lib/print-events'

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

  const payments = Array.isArray(body.payments) && body.payments.length > 0 ? body.payments : null
  const validMethods: PaymentMethod[] = ['dinheiro', 'pix', 'cartao_debito', 'cartao_credito']
  const now = new Date()

  let primaryMethod: PaymentMethod = 'dinheiro'
  let changeFor: number | null = null
  let paymentSummary = ''

  if (payments && payments.length > 0) {
    const p0 = payments[0]
    primaryMethod = validMethods.includes(p0.method) ? p0.method : 'dinheiro'
    if (p0.changeFor) changeFor = Number(p0.changeFor)

    if (payments.length > 1) {
      paymentSummary = ' | Baixa Múltipla: ' + payments.map((p: any) => {
        const m = p.method === 'pix' ? 'PIX' : p.method === 'dinheiro' ? 'Dinheiro' : p.method === 'cartao_credito' ? 'Crédito' : 'Débito'
        const tr = p.changeFor ? ` (Troco p/ R$ ${Number(p.changeFor).toFixed(2)})` : ''
        return `R$ ${Number(p.amount).toFixed(2)} [${m}${tr}]`
      }).join(' + ')
    }
  } else if (body.paymentMethod) {
    primaryMethod = validMethods.includes(body.paymentMethod) ? body.paymentMethod : 'dinheiro'
    if (body.changeFor) changeFor = Number(body.changeFor)
  }

  const existingObs = order.observations || ''
  const updatedObs = paymentSummary ? `${existingObs.trim()}${paymentSummary}` : existingObs

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: {
      status: 'entregue',
      deliveredAt: now,
      paymentMethod: primaryMethod,
      changeFor,
      observations: updatedObs,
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
