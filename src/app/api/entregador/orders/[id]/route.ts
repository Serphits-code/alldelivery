import { NextRequest, NextResponse } from 'next/server'
import type { OrderStatus } from '@prisma/client'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getOrderStatusUpdateData } from '@/lib/order-status'
import { clearDriverActiveRoute } from '@/lib/driver-active-route'
import { notifyCustomerOrderStatus } from '@/lib/push-notifications'
import { printSSEBus } from '@/lib/print-events'
import { getOpenCashierSessionId } from '@/lib/cashier'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const { id } = await params
    const driverId = session.user.id
    const { status, action } = await req.json()

    if (action === 'claim') {
      const result = await prisma.order.updateMany({
        where: {
          id,
          status: 'em_rota',
          OR: [{ driverId: null }, { driverId }],
        },
        data: { driverId },
      })

      if (result.count === 0) {
        return NextResponse.json({ error: 'Pedido já está na bag de outro entregador' }, { status: 409 })
      }

      await clearDriverActiveRoute(driverId)

      const order = await prisma.order.findUnique({
        where: { id },
        select: { id: true, orderNumber: true, status: true, driver: { select: { id: true, name: true } } },
      })

      return NextResponse.json(order)
    }

    if (action === 'release') {
      const result = await prisma.order.updateMany({
        where: { id, status: 'em_rota', driverId },
        data: { driverId: null },
      })

      if (result.count === 0) {
        return NextResponse.json({ error: 'Pedido não está na sua bag' }, { status: 409 })
      }

      await clearDriverActiveRoute(driverId)

      return NextResponse.json({ ok: true })
    }

    if (!['entregue', 'em_rota'].includes(status)) {
      return NextResponse.json({ error: 'Status inválido' }, { status: 400 })
    }

    const current = await prisma.order.findUnique({
      where: { id },
      select: { status: true, driverId: true, customerPhone: true, type: true, orderNumber: true, cashierSessionId: true },
    })

    if (!current) {
      return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
    }

    if (status === 'entregue' && current.driverId !== driverId) {
      return NextResponse.json({ error: 'Coloque este pedido na sua bag antes de entregar' }, { status: 403 })
    }

    const nextStatus = status as OrderStatus
    const activeCashierId = await getOpenCashierSessionId()
    const updateData = getOrderStatusUpdateData(nextStatus, current.status)
    if (nextStatus === 'entregue' && !current.cashierSessionId && activeCashierId) {
      updateData.cashierSessionId = activeCashierId
    }

    const order = await prisma.order.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        type: true,
        customerPhone: true,
        driver: { select: { id: true, name: true } },
      },
    })

    if (nextStatus === 'entregue') {
      await clearDriverActiveRoute(driverId)
    }

    // Notificar clientes conectados (Electron, Kanban, Web)
    try {
      printSSEBus.publish({
        type: 'order_status_changed',
        order: order as unknown as Record<string, unknown>,
        newStatus: nextStatus,
        previousStatus: current.status,
      })
    } catch {}

    await notifyCustomerOrderStatus(order, nextStatus, current.status)

    return NextResponse.json(order)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
