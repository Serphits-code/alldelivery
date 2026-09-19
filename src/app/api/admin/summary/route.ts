import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getLocalDateRange } from '@/lib/date-utils'

const orderInclude = {
  driver: { select: { id: true, name: true } },
  comanda: { select: { id: true, number: true } },
  items: {
    include: {
      product: { select: { name: true } },
      extras: { include: { extra: { select: { name: true, price: true } } } },
    },
  },
}

const activeDeliveryStatuses = ['novo', 'em_preparo', 'em_rota'] as const

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const { start, end, date } = getLocalDateRange(searchParams.get('date'))

  const [orders, lastClosedSetting] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: orderInclude,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } }),
  ])

  const { start: todayStart } = getLocalDateRange()

  let stalledDeliveryAlert: { lastClosedAt: string | null; orders: typeof orders } = {
    lastClosedAt: null,
    orders: [],
  }

  if (lastClosedSetting?.value) {
    const lastClosedAt = new Date(lastClosedSetting.value)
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

  const billableOrders = orders.filter((o) => o.status !== 'cancelado')
  const total = billableOrders.reduce((s, o) => s + o.total, 0)
  const totalDeliveries = billableOrders.filter((o) => o.type === 'delivery').length
  const totalDeliveryFees = billableOrders
    .filter((o) => o.type === 'delivery')
    .reduce((s, o) => s + (o.deliveryFee || 0), 0)

  // Discriminação por Forma de Pagamento (Dinheiro, PIX, Cartão Débito, Cartão Crédito) com suporte a baixas múltiplas
  const paymentBreakdown = billableOrders.reduce<Record<string, { count: number; total: number }>>((acc, o) => {
    if (o.observations && o.observations.includes('Baixa Múltipla:')) {
      const matchSection = o.observations.split('Baixa Múltipla:')[1]
      const regex = /R\$\s*([\d.]+)\s*\[([^\]]+)\]/g
      let mMatch
      let hasParsed = false
      while ((mMatch = regex.exec(matchSection)) !== null) {
        const amount = parseFloat(mMatch[1])
        const rawMethod = mMatch[2].toLowerCase()
        let normMethod = 'dinheiro'
        if (rawMethod.includes('pix')) normMethod = 'pix'
        else if (rawMethod.includes('crédito') || rawMethod.includes('credito')) normMethod = 'cartao_credito'
        else if (rawMethod.includes('débito') || rawMethod.includes('debito')) normMethod = 'cartao_debito'
        else if (rawMethod.includes('dinheiro')) normMethod = 'dinheiro'

        if (!acc[normMethod]) acc[normMethod] = { count: 0, total: 0 }
        acc[normMethod].count += 1
        acc[normMethod].total = Math.round((acc[normMethod].total + amount) * 100) / 100
        hasParsed = true
      }
      if (hasParsed) return acc
    }

    const m = o.paymentMethod || 'dinheiro'
    if (!acc[m]) acc[m] = { count: 0, total: 0 }
    acc[m].count += 1
    acc[m].total = Math.round((acc[m].total + o.total) * 100) / 100
    return acc
  }, {})

  // Discriminação por Canal (Delivery, Comanda/Mesa, Pedido Rápido/Balcão)
  const channelBreakdown = billableOrders.reduce<Record<string, { count: number; total: number }>>((acc, o) => {
    let ch = 'rapido'
    if (o.type === 'delivery') {
      ch = 'delivery'
    } else if (o.comandaId || o.comanda || o.customerName?.toLowerCase().includes('mesa')) {
      ch = 'comanda'
    }
    if (!acc[ch]) acc[ch] = { count: 0, total: 0 }
    acc[ch].count += 1
    acc[ch].total += o.total
    return acc
  }, {})

  return NextResponse.json({
    date,
    orders,
    total,
    count: orders.length,
    billableCount: billableOrders.length,
    totalDeliveries,
    totalDeliveryFees,
    paymentBreakdown,
    channelBreakdown,
    stalledDeliveryAlert,
  })
}
