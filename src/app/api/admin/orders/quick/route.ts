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
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
      include: { flavors: true },
    })
    if (!product) continue

    let basePrice = product.price
    if (product.type === 'variavel' && item.flavors?.length && product.flavors.length > 0) {
      const selectedFlavorPrices = product.flavors
        .filter((f: any) => item.flavors.includes(f.name) && f.price != null)
        .map((f: any) => f.price as number)
      if (selectedFlavorPrices.length > 0) {
        basePrice = Math.max(...selectedFlavorPrices)
      }
    }

    let itemPrice = basePrice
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

    // Resolve complements
    const complementCreates = []
    if (item.complements?.length) {
      for (const name of item.complements) {
        const complement = await prisma.complement.findFirst({ where: { name } })
        if (complement) {
          complementCreates.push({ complement: { connect: { id: complement.id } } })
        }
      }
    }

    subtotal += itemPrice * item.quantity
    orderItems.push({
      product: { connect: { id: product.id } },
      quantity: item.quantity,
      unitPrice: basePrice,
      observations: item.observations || '',
      flavors: item.flavors?.length ? JSON.stringify(item.flavors) : null,
      extras: { create: extras },
      complements: complementCreates.length ? { create: complementCreates } : undefined,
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
