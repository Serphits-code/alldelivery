import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
import { getOrderStatusUpdateData } from '@/lib/order-status'
import { clearDriverActiveRoute } from '@/lib/driver-active-route'
import { notifyCustomerOrderStatus } from '@/lib/push-notifications'
import type { OrderStatus, PaymentMethod } from '@prisma/client'

async function checkAuth(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')

  if (!password) {
    return { ok: false, error: 'Senha obrigatória', status: 400 }
  }

  const enabledSetting = await prisma.setting.findUnique({ where: { key: 'print_enabled' } })
  if (enabledSetting?.value !== 'true') {
    return { ok: false, error: 'Impressão não está habilitada', status: 403 }
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return { ok: false, error: 'Senha inválida', status: 401 }
  }

  return { ok: true }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await checkAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { id } = await params
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      driver: { select: { id: true, name: true } },
      comanda: { select: { number: true } },
      user: { select: { id: true, name: true } },
      items: {
        include: {
          product: { select: { id: true, name: true, price: true, categoryId: true } },
          extras: { include: { extra: { select: { id: true, name: true, price: true } } } },
          complements: { include: { complement: { select: { id: true, name: true } } } },
        },
      },
    },
  })

  if (!order) {
    return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
  }

  return NextResponse.json(order)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await checkAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { id } = await params
  const body = await req.json()

  const existingOrder = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  })

  if (!existingOrder) {
    return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
  }

  const dataToUpdate: Record<string, unknown> = {}

  if (body.customerName !== undefined) dataToUpdate.customerName = body.customerName || 'Cliente Balcão'
  if (body.customerPhone !== undefined) dataToUpdate.customerPhone = body.customerPhone ?? ''
  if (body.customerAddress !== undefined) dataToUpdate.customerAddress = body.customerAddress
  if (body.addressNumber !== undefined) dataToUpdate.addressNumber = body.addressNumber
  if (body.reference !== undefined) dataToUpdate.reference = body.reference
  if (body.observations !== undefined) dataToUpdate.observations = body.observations
  if (body.paymentMethod !== undefined) dataToUpdate.paymentMethod = body.paymentMethod as PaymentMethod
  if (body.changeFor !== undefined) {
    dataToUpdate.changeFor = body.changeFor ? parseFloat(String(body.changeFor)) : null
  }
  if (body.subtotal !== undefined) dataToUpdate.subtotal = parseFloat(String(body.subtotal))
  if (body.deliveryFee !== undefined) dataToUpdate.deliveryFee = parseFloat(String(body.deliveryFee))
  if (body.total !== undefined) dataToUpdate.total = parseFloat(String(body.total))

  const previousStatus = existingOrder.status
  let statusChanged = false

  if (body.status && body.status !== previousStatus) {
    const validStatuses = ['novo', 'em_preparo', 'comanda', 'em_rota', 'pronto_retirada', 'entregue', 'cancelado']
    if (validStatuses.includes(body.status)) {
      const statusUpdateData = getOrderStatusUpdateData(body.status as OrderStatus)
      Object.assign(dataToUpdate, statusUpdateData)
      statusChanged = true
    }
  }

  // Atualização completa de itens do pedido (se fornecido)
  if (Array.isArray(body.items)) {
    await prisma.$transaction(async (tx) => {
      await tx.orderItem.deleteMany({
        where: { orderId: id },
      })

      let computedSubtotal = 0

      const productIds = Array.from(
        new Set(body.items.map((it: any) => it.productId || it.product?.id).filter(Boolean))
      ) as string[]
      const extraIds = Array.from(
        new Set(
          body.items.flatMap((it: any) =>
            Array.isArray(it.extras) ? it.extras.map((ex: any) => ex.extraId || ex.extra?.id || ex.id).filter(Boolean) : []
          )
        )
      ) as string[]
      const [dbProducts, dbExtras] = await Promise.all([
        productIds.length ? tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, costPrice: true } }) : [],
        extraIds.length ? tx.extra.findMany({ where: { id: { in: extraIds } }, select: { id: true, costPrice: true } }) : [],
      ])
      const productCostMap = new Map(dbProducts.map((p) => [p.id, p.costPrice ?? null]))
      const extraCostMap = new Map(dbExtras.map((e) => [e.id, e.costPrice ?? null]))

      for (const item of body.items) {
        const productId = item.productId || item.product?.id
        if (!productId) continue

        const unitPrice = parseFloat(String(item.unitPrice || item.price || item.product?.price || 0))
        const qty = parseInt(String(item.quantity || 1))

        let extraTotal = 0
        const extrasToCreate: Array<{ extraId: string; quantity: number; price: number; unitCost: number | null; nameSnapshot: string | null }> = []
        if (Array.isArray(item.extras)) {
          for (const ex of item.extras) {
            const exId = ex.extraId || ex.extra?.id || ex.id
            if (!exId) continue
            const exQty = parseInt(String(ex.quantity || 1))
            const exPrice = parseFloat(String(ex.price || ex.extra?.price || 0))
            extraTotal += exPrice * exQty
            extrasToCreate.push({
              extraId: exId,
              quantity: exQty,
              price: exPrice,
              unitCost: extraCostMap.get(exId) ?? null,
              nameSnapshot: ex.nameSnapshot || ex.name || ex.extra?.name || null,
            })
          }
        }

        const complementsToCreate: Array<{ complementId: string }> = []
        if (Array.isArray(item.complements)) {
          for (const cp of item.complements) {
            const cpId = cp.complementId || cp.complement?.id || cp.id
            if (cpId) complementsToCreate.push({ complementId: cpId })
          }
        }

        const itemTotalPrice = parseFloat(String(item.totalPrice || (unitPrice + extraTotal) * qty))
        computedSubtotal += itemTotalPrice

        let flavorsStr: string | null = null
        if (item.flavors) {
          flavorsStr = typeof item.flavors === 'string' ? item.flavors : JSON.stringify(item.flavors)
        }

        await tx.orderItem.create({
          data: {
            orderId: id,
            productId: productId,
            quantity: qty,
            unitPrice: unitPrice,
            totalPrice: itemTotalPrice,
            unitCost: productCostMap.get(productId) ?? null,
            observations: item.observations || null,
            flavors: flavorsStr,
            ingredientsSnapshot: item.ingredientsSnapshot || null,
            extras: extrasToCreate.length > 0 ? { create: extrasToCreate } : undefined,
            complements: complementsToCreate.length > 0 ? { create: complementsToCreate } : undefined,
          },
        })
      }

      if (body.subtotal === undefined) {
        dataToUpdate.subtotal = computedSubtotal
      }
      if (body.total === undefined) {
        const fee = dataToUpdate.deliveryFee !== undefined ? (dataToUpdate.deliveryFee as number) : (existingOrder.deliveryFee || 0)
        dataToUpdate.total = (dataToUpdate.subtotal as number) + fee
      }
    })
  }

  const updatedOrder = await prisma.order.update({
    where: { id },
    data: dataToUpdate,
    include: {
      driver: { select: { id: true, name: true } },
      comanda: { select: { number: true } },
      user: { select: { id: true, name: true } },
      items: {
        include: {
          product: { select: { id: true, name: true, price: true, categoryId: true } },
          extras: { include: { extra: { select: { id: true, name: true, price: true } } } },
          complements: { include: { complement: { select: { id: true, name: true } } } },
        },
      },
    },
  })

  if (statusChanged && updatedOrder.driverId && (updatedOrder.status === 'entregue' || updatedOrder.status === 'cancelado')) {
    await clearDriverActiveRoute(updatedOrder.driverId)
  }

  printSSEBus.publish({
    type: 'order_status_changed',
    order: updatedOrder as unknown as Record<string, unknown>,
    newStatus: updatedOrder.status,
    previousStatus,
  })

  const targetComandaId = updatedOrder.comandaId || existingOrder.comandaId
  if (targetComandaId) {
    printSSEBus.publish({
      type: 'comanda_updated',
      comandaId: targetComandaId,
    })
  }

  if (statusChanged) {
    notifyCustomerOrderStatus(
      {
        id: updatedOrder.id,
        orderNumber: updatedOrder.orderNumber,
        customerPhone: updatedOrder.customerPhone,
        type: updatedOrder.type,
      },
      updatedOrder.status,
      previousStatus
    ).catch(() => {})
  }

  return NextResponse.json(updatedOrder)
}
