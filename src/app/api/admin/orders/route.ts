import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'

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
      driver: { select: { id: true, name: true } },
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
    if (!product || !product.active) {
      return NextResponse.json({ error: 'Produto indisponível no momento' }, { status: 400 })
    }

    const availableFlavors = product.flavors.filter((flavor: any) => flavor.active !== false)
    if (product.type === 'variavel' && product.flavors.length > 0 && availableFlavors.length === 0) {
      return NextResponse.json({ error: `${product.name} está esgotado no momento` }, { status: 400 })
    }

    let basePrice = product.price
    if (product.type === 'variavel' && item.flavors?.length && product.flavors.length > 0) {
      const selectedFlavorMatches = availableFlavors.filter((f: any) => item.flavors.includes(f.name))
      if (selectedFlavorMatches.length !== item.flavors.length) {
        return NextResponse.json({ error: 'Um ou mais sabores selecionados estão indisponíveis' }, { status: 400 })
      }

      const selectedFlavorPrices = selectedFlavorMatches
        .filter((f: any) => f.price != null)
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
        const complement = await prisma.complement.findFirst({ where: { name, active: true } })
        if (complement) {
          complementCreates.push({ complement: { connect: { id: complement.id } } })
        } else {
          return NextResponse.json({ error: `Complemento indisponível: ${name}` }, { status: 400 })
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
  const pixModeSetting = await prisma.setting.findUnique({ where: { key: 'pix_mode' } })
  const normalizedPaymentMethod = paymentMethod || 'pix'

  const order = await prisma.order.create({
    data: {
      orderNumber,
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || '',
      customerAddress: customerAddress || '',
      customerLat: customerLat ? parseFloat(customerLat) : null,
      customerLng: customerLng ? parseFloat(customerLng) : null,
      type: type || 'delivery',
      paymentMethod: normalizedPaymentMethod,
      pixConfirmed: shouldAutoConfirmPixOrder(normalizedPaymentMethod, pixModeSetting?.value),
      subtotal,
      deliveryFee: deliveryFee || 0,
      total,
      status: 'novo',
      observations: observations || '',
      comandaId: comandaId || null,
      items: { create: orderItems },
    },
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
  })

  // Publish print event for new order
  printSSEBus.publish({
    type: 'order_status_changed',
    order: order as unknown as Record<string, unknown>,
    newStatus: 'novo',
    previousStatus: '',
  })

  return NextResponse.json(order, { status: 201 })
}
