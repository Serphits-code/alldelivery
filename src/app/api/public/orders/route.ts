import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest) {
  try {
  // Guard: delivery must be enabled
  const deliverySetting = await prisma.setting.findUnique({ where: { key: 'delivery_enabled' } })
  if (deliverySetting?.value !== 'true') {
    return NextResponse.json({ error: 'Delivery está fechado no momento' }, { status: 400 })
  }

  const body = await req.json()
  const {
    customerName,
    customerPhone,
    customerAddress,
    addressNumber,
    reference,
    // suporta latitude/longitude (checkout novo) e customerLat/customerLng (legacy)
    latitude,
    longitude,
    customerLat,
    customerLng,
    deliveryZoneId,
    paymentMethod,
    type,
    items,
    deliveryFee = 0,
    observations,
    changeFor,
  } = body

  const lat = latitude ?? customerLat
  const lng = longitude ?? customerLng

  let subtotal = 0
  const orderItems = []

  for (const item of items) {
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
      include: { flavors: true },
    })
    if (!product) continue

    // Base price: for variable products, use the highest selected flavor price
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

    // Resolve complement IDs from names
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
      totalPrice: itemPrice * item.quantity,
      observations: item.observations || '',
      flavors: item.flavors?.length ? JSON.stringify(item.flavors) : null,
      extras: { create: extras },
      complements: complementCreates.length ? { create: complementCreates } : undefined,
    })
  }

  const total = subtotal + (deliveryFee || 0)
  const count = await prisma.order.count()

  const order = await prisma.order.create({
    data: {
      orderNumber: count + 1,
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || '',
      customerAddress: customerAddress || '',
      addressNumber: addressNumber || '',
      reference: reference || '',
      customerLat: lat != null ? parseFloat(String(lat)) : null,
      customerLng: lng != null ? parseFloat(String(lng)) : null,
      deliveryZoneId: deliveryZoneId || null,
      type: type || 'delivery',
      paymentMethod: paymentMethod || 'pix',
      subtotal,
      deliveryFee: deliveryFee || 0,
      total,
      status: 'novo',
      observations: observations || '',
      changeFor: changeFor ? parseFloat(String(changeFor)) : null,
      items: { create: orderItems },
    },
    include: { items: true },
  })

  return NextResponse.json(order, { status: 201 })
  } catch (err) {
    console.error('[orders POST]', err)
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
