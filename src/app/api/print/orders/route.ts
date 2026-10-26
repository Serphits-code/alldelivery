import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')
  const status = searchParams.get('status')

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

  const where: Record<string, unknown> = {}
  if (status) where.status = status

  // Only show orders from the current cashier session or active
  const cashierClosed = await prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } })
  const lastClosedSetting = cashierClosed || await prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } })
  if (lastClosedSetting?.value) {
    const shiftStart = new Date(lastClosedSetting.value)
    where.OR = [
      { createdAt: { gte: shiftStart } },
      { deliveredAt: { gte: shiftStart } },
      { status: { in: ['novo', 'em_preparo', 'em_rota'] } },
    ]
  }

  const orders = await prisma.order.findMany({
    where,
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
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(orders)
}
