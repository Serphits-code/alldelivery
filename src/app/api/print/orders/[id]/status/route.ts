import { NextRequest, NextResponse } from 'next/server'
import type { OrderStatus } from '@prisma/client'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
import { getOrderStatusUpdateData } from '@/lib/order-status'
import { clearDriverActiveRoute } from '@/lib/driver-active-route'
import { notifyCustomerOrderStatus } from '@/lib/push-notifications'
import { getOpenCashierSessionId } from '@/lib/cashier'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return handleStatusUpdate(req, params)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return handleStatusUpdate(req, params)
}

async function handleStatusUpdate(
  req: NextRequest,
  paramsPromise: Promise<{ id: string }>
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

  const { id } = await paramsPromise
  const body = await req.json()
  const { status } = body

  const validStatuses = ['novo', 'em_preparo', 'comanda', 'em_rota', 'pronto_retirada', 'entregue', 'cancelado']
  if (!validStatuses.includes(status)) {
    return NextResponse.json({ error: 'Status inválido' }, { status: 400 })
  }

  const previous = await prisma.order.findUnique({
    where: { id },
    select: { status: true, type: true, driverId: true, cashierSessionId: true }
  })
  if (!previous) {
    return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
  }

  const previousStatus = previous?.status || 'novo'
  const nextStatus = status as OrderStatus

  if (previous.type === 'retirada' && nextStatus === 'em_rota') {
    return NextResponse.json({ error: 'Pedidos de retirada não vão para rota de entrega' }, { status: 400 })
  }

  const activeCashierId = await getOpenCashierSessionId()
  const updateData = getOrderStatusUpdateData(nextStatus, previous.status)
  if (nextStatus === 'entregue' && !previous.cashierSessionId && activeCashierId) {
    updateData.cashierSessionId = activeCashierId
  }

  const order = await prisma.order.update({
    where: { id },
    data: updateData,
    include: {
      driver: { select: { id: true, name: true } },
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
  })

  // Publica evento para todos os clientes conectados
  printSSEBus.publish({
    type: 'order_status_changed',
    order: order as unknown as Record<string, unknown>,
    newStatus: nextStatus,
    previousStatus,
  })

  if (previous.driverId && previousStatus === 'em_rota' && nextStatus !== 'em_rota') {
    await clearDriverActiveRoute(previous.driverId)
  }

  await notifyCustomerOrderStatus(order, nextStatus, previousStatus)

  return NextResponse.json(order)
}
