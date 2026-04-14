import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status')

  const where: Record<string, unknown> = {}
  if (status) where.status = status
  const phone = searchParams.get('phone')
  if (phone) {
    const digits = phone.replace(/\D/g, '')
    const last8 = digits.slice(-8)
    if (last8) {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM orders WHERE REGEXP_REPLACE("customerPhone", '[^0-9]', '', 'g') LIKE ${'%' + last8}
      `
      where.id = { in: rows.map((r) => r.id) }
    }
  }

  // Only show orders from the current delivery session (after last close)
  if (!phone) {
    const lastClosedSetting = await prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } })
    if (lastClosedSetting?.value) {
      where.createdAt = { gte: new Date(lastClosedSetting.value) }
    }
  }

  const orders = await prisma.order.findMany({
    where,
    include: {
      comanda: { select: { number: true } },
      items: {
        include: {
          product: { select: { name: true } },
          extras: { include: { extra: { select: { name: true, price: true } } } },
          complements: { include: { complement: { select: { name: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(orders)
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const {
    customerName,
    customerPhone,
    customerAddress,
    customerLat,
    customerLng,
    paymentMethod,
    type,
    items,
    deliveryFee = 0,
    observations,
    comandaId,
  } = body

  // Calculate total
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

    const itemTotal = itemPrice * item.quantity
    subtotal += itemTotal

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

  const total = subtotal + (deliveryFee || 0)

  // Get next order number (simple: count + 1)
  const count = await prisma.order.count()
  const orderNumber = count + 1

  const order = await prisma.order.create({
    data: {
      orderNumber,
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || '',
      customerAddress: customerAddress || '',
      customerLat: customerLat ? parseFloat(customerLat) : null,
      customerLng: customerLng ? parseFloat(customerLng) : null,
      type: type || 'delivery',
      paymentMethod: paymentMethod || 'pix',
      subtotal,
      deliveryFee: deliveryFee || 0,
      total,
      status: 'novo',
      observations: observations || '',
      comandaId: comandaId || null,
      items: { create: orderItems },
    },
    include: { items: true },
  })

  return NextResponse.json(order, { status: 201 })
}
