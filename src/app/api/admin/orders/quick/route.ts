import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Quick order creation from WhatsApp panel
export async function POST(req: NextRequest) {
  const body = await req.json()
  const {
    customerName,
    customerPhone,
    customerAddress,
    addressNumber,
    reference,
    customerLat,
    customerLng,
    paymentMethod,
    type,
    items,
  } = body

  let subtotal = 0
  const orderItems = []

  for (const item of items) {
    const product = await prisma.product.findUnique({ where: { id: item.productId } })
    if (!product) continue

    let itemPrice = product.price
    const extras = []

    if (item.extras?.length) {
      for (const ext of item.extras) {
        const extra = await prisma.extra.findUnique({ where: { id: ext.extraId } })
        if (extra) {
          itemPrice += extra.price * (ext.quantity || 1)
          extras.push({
            extra: { connect: { id: extra.id } },
            quantity: ext.quantity || 1,
            price: extra.price,
          })
        }
      }
    }

    subtotal += itemPrice * item.quantity
    orderItems.push({
      product: { connect: { id: product.id } },
      quantity: item.quantity,
      unitPrice: product.price,
      observations: item.observations || '',
      extras: { create: extras },
    })
  }

  const count = await prisma.order.count()

  const order = await prisma.order.create({
    data: {
      orderNumber: count + 1,
      customerName,
      customerPhone,
      customerAddress: customerAddress || '',
      addressNumber: addressNumber || null,
      reference: reference || null,
      customerLat: customerLat || null,
      customerLng: customerLng || null,
      type: type || 'delivery',
      paymentMethod: paymentMethod || 'pix',
      subtotal,
      deliveryFee: 0,
      total: subtotal,
      status: 'em_preparo',
      observations: `Pedido criado via WhatsApp`,
      items: { create: orderItems },
    },
  })

  return NextResponse.json({ orderNumber: order.orderNumber, total: order.total })
}
