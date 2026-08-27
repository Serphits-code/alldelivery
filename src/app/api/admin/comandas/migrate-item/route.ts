import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest) {
  try {
    const { orderItemId, targetComandaId } = await req.json()

    if (!orderItemId || !targetComandaId) {
      return NextResponse.json({ error: 'Parâmetros inválidos' }, { status: 400 })
    }

    // 1. Fetch item with all its details (including order details)
    const orderItem = await prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: {
        extras: true,
        order: {
          include: {
            items: {
              include: {
                extras: true,
              },
            },
          },
        },
      },
    })

    if (!orderItem) {
      return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
    }

    const sourceOrder = orderItem.order
    const sourceComandaId = sourceOrder.comandaId

    // 2. Fetch target comanda
    const targetComanda = await prisma.comanda.findUnique({
      where: { id: targetComandaId },
    })

    if (!targetComanda) {
      return NextResponse.json({ error: 'Comanda de destino não encontrada' }, { status: 404 })
    }

    // Calculate total price of migrating order item
    const itemExtrasPrice = orderItem.extras.reduce((total, ext) => total + ext.price * (ext.quantity || 1), 0)
    const itemPriceTotal = (orderItem.unitPrice + itemExtrasPrice) * orderItem.quantity

    // 3. Find if target comanda has any active order
    let targetOrder = await prisma.order.findFirst({
      where: {
        comandaId: targetComandaId,
        status: { notIn: ['cancelado', 'entregue'] },
      },
    })

    // If target order doesn't exist, create a new one
    if (!targetOrder) {
      targetOrder = await prisma.order.create({
        data: {
          customerName: `Comanda #${targetComanda.number}`,
          customerPhone: '',
          customerAddress: '',
          type: 'local',
          paymentMethod: 'dinheiro',
          status: 'em_preparo',
          subtotal: 0,
          deliveryFee: 0,
          total: 0,
          comandaId: targetComandaId,
        },
      })
    }

    // 4. Update the item's orderId to refer to targetOrder
    await prisma.orderItem.update({
      where: { id: orderItemId },
      data: { orderId: targetOrder.id },
    })

    // 5. Update targetOrder's subtotal and total
    await prisma.order.update({
      where: { id: targetOrder.id },
      data: {
        subtotal: { increment: itemPriceTotal },
        total: { increment: itemPriceTotal },
      },
    })

    // 6. Update target comanda status to occupied (ocupada)
    await prisma.comanda.update({
      where: { id: targetComandaId },
      data: { status: 'ocupada' },
    })

    // 7. Update source order (decrement subtotal and total)
    const sourceRemainingItems = sourceOrder.items.filter((item) => item.id !== orderItemId)

    if (sourceRemainingItems.length === 0) {
      // Source order is empty, delete it
      await prisma.order.delete({
        where: { id: sourceOrder.id },
      })
    } else {
      // Decrement totals
      await prisma.order.update({
        where: { id: sourceOrder.id },
        data: {
          subtotal: { decrement: itemPriceTotal },
          total: { decrement: itemPriceTotal },
        },
      })
    }

    // 8. If source comanda exists, check if it has any remaining active orders
    if (sourceComandaId) {
      const activeOrdersCount = await prisma.order.count({
        where: {
          comandaId: sourceComandaId,
          status: { notIn: ['cancelado', 'entregue'] },
        },
      })

      if (activeOrdersCount === 0) {
        await prisma.comanda.update({
          where: { id: sourceComandaId },
          data: { status: 'livre' },
        })
      }
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error migrating item:', error)
    return NextResponse.json({ error: error.message || 'Erro ao migrar item' }, { status: 500 })
  }
}
