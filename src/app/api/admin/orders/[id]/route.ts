import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
import { roundMoney } from '@/lib/utils'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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
  if (body.paymentMethod !== undefined) dataToUpdate.paymentMethod = body.paymentMethod
  if (body.changeFor !== undefined) {
    dataToUpdate.changeFor = body.changeFor ? parseFloat(String(body.changeFor)) : null
  }
  if (body.status !== undefined) {
    dataToUpdate.status = body.status
    if (body.status === 'em_preparo' && !existingOrder.preparedAt) {
      dataToUpdate.preparedAt = new Date()
    } else if (body.status === 'em_rota' && !existingOrder.sentAt) {
      dataToUpdate.sentAt = new Date()
    } else if (body.status === 'pronto_retirada') {
      if (!existingOrder.readyForPickupAt) dataToUpdate.readyForPickupAt = new Date()
      dataToUpdate.pixConfirmed = true
    } else if (body.status === 'entregue') {
      if (!existingOrder.deliveredAt) dataToUpdate.deliveredAt = new Date()
      dataToUpdate.pixConfirmed = true
    }
  }

  if (body.subtotal !== undefined) dataToUpdate.subtotal = roundMoney(parseFloat(String(body.subtotal)))
  if (body.deliveryFee !== undefined) dataToUpdate.deliveryFee = roundMoney(parseFloat(String(body.deliveryFee)))
  if (body.total !== undefined) dataToUpdate.total = roundMoney(parseFloat(String(body.total)))

  // Atualização completa de itens do pedido (se fornecido)
  if (Array.isArray(body.items)) {
    await prisma.$transaction(async (tx) => {
      // Exclui itens antigos (que cascateiam extras e complementos)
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

        const unitPrice = roundMoney(parseFloat(String(item.unitPrice || item.price || item.product?.price || 0)))
        const qty = Math.max(1, parseInt(String(item.quantity || 1)))

        let extraTotal = 0
        const extrasToCreate: Array<{ extraId: string; quantity: number; price: number; unitCost: number | null; nameSnapshot: string | null }> = []
        if (Array.isArray(item.extras)) {
          for (const ex of item.extras) {
            const exId = ex.extraId || ex.extra?.id || ex.id
            if (!exId) continue
            const exQty = Math.max(1, parseInt(String(ex.quantity || 1)))
            const exPrice = roundMoney(parseFloat(String(ex.price || ex.extra?.price || 0)))
            extraTotal = roundMoney(extraTotal + (exPrice * exQty))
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

        const itemTotalPrice = roundMoney((unitPrice + extraTotal) * qty)
        computedSubtotal = roundMoney(computedSubtotal + itemTotalPrice)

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

      dataToUpdate.subtotal = computedSubtotal
      const fee = dataToUpdate.deliveryFee !== undefined ? Number(dataToUpdate.deliveryFee) : Number(existingOrder.deliveryFee || 0)
      dataToUpdate.total = roundMoney(computedSubtotal + fee)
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

  // Emitir evento SSE para atualizar telas em tempo real
  printSSEBus.publish({
    type: 'order_status_changed',
    order: updatedOrder as unknown as Record<string, unknown>,
    newStatus: updatedOrder.status,
    previousStatus: existingOrder.status,
  })

  const targetComandaId = updatedOrder.comandaId || existingOrder.comandaId
  if (targetComandaId) {
    printSSEBus.publish({
      type: 'comanda_updated',
      comandaId: targetComandaId,
    })
  }

  return NextResponse.json(updatedOrder)
}
