import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest) {
  try {
    const { orderItemId } = await req.json()

    if (!orderItemId) {
      return NextResponse.json({ error: 'Parâmetros inválidos' }, { status: 400 })
    }

    // 1. Fetch item details and parent order
    const orderItem = await prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: {
        extras: true,
        order: {
          include: {
            items: true,
          },
        },
      },
    })

    if (!orderItem) {
      return NextResponse.json({ error: 'Item não encontrado' }, { status: 404 })
    }

    const order = orderItem.order
    const comandaId = order.comandaId

    // 2. Calculate item total price
    const itemExtrasPrice = orderItem.extras.reduce((total, ext) => total + ext.price * (ext.quantity || 1), 0)
    const itemPriceTotal = (orderItem.unitPrice + itemExtrasPrice) * orderItem.quantity

    // 3. Delete the order item (Cascade deletes order_item_extras and order_item_complements)
    await prisma.orderItem.delete({
      where: { id: orderItemId },
    })

    const remainingItemsCount = order.items.filter((item) => item.id !== orderItemId).length

    if (remainingItemsCount === 0) {
      // 4. Delete order if empty
      await prisma.order.delete({
        where: { id: order.id },
      })
    } else {
      // 5. Update order subtotal and total
      await prisma.order.update({
        where: { id: order.id },
        data: {
          subtotal: { decrement: itemPriceTotal },
          total: { decrement: itemPriceTotal },
        },
      })
    }

    // 6. Check if comanda is now empty and should be marked 'livre'
    if (comandaId) {
      const activeOrdersCount = await prisma.order.count({
        where: {
          comandaId,
          status: { not: 'cancelado' },
        },
      })

      if (activeOrdersCount === 0) {
        await prisma.comanda.update({
          where: { id: comandaId },
          data: { status: 'livre', responsibleName: null },
        })
      }
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error deleting item:', error)
    return NextResponse.json({ error: error.message || 'Erro ao deletar item' }, { status: 500 })
  }
}
