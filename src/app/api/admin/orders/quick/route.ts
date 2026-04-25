import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { findDeliveryZoneForPoint } from '@/lib/delivery-zones'
import { printSSEBus } from '@/lib/print-events'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'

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

  const normalizedLat = customerLat != null ? parseFloat(String(customerLat)) : null
  const normalizedLng = customerLng != null ? parseFloat(String(customerLng)) : null
  const orderType = type || 'delivery'

  let deliveryZoneId: string | null = null
  let deliveryFee = 0

  if (orderType === 'delivery') {
    if (normalizedLat == null || normalizedLng == null) {
      return NextResponse.json(
        { error: 'Ajuste e confirme o pin no mapa para calcular a taxa de entrega.' },
        { status: 400 }
      )
    }

    const zones = await prisma.deliveryZone.findMany({
      where: { active: true },
      orderBy: { priority: 'asc' },
    })

    const matchedZone = findDeliveryZoneForPoint(normalizedLat, normalizedLng, zones)
    if (!matchedZone) {
      return NextResponse.json(
        { error: 'O pin selecionado está fora da área de entrega.' },
        { status: 400 }
      )
    }

    deliveryZoneId = matchedZone.id
    deliveryFee = matchedZone.fee
  }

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

    // Resolve complements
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
  const total = subtotal + deliveryFee
  const pixModeSetting = await prisma.setting.findUnique({ where: { key: 'pix_mode' } })
  const normalizedPaymentMethod = paymentMethod || 'pix'

  const order = await prisma.order.create({
    data: {
      orderNumber: count + 1,
      customerName,
      customerPhone,
      customerAddress: customerAddress || '',
      addressNumber: addressNumber || null,
      reference: reference || null,
      customerLat: normalizedLat,
      customerLng: normalizedLng,
      deliveryZoneId,
      type: orderType,
      paymentMethod: normalizedPaymentMethod,
      pixConfirmed: shouldAutoConfirmPixOrder(normalizedPaymentMethod, pixModeSetting?.value),
      subtotal,
      deliveryFee,
      total,
      status: 'em_preparo',
      observations: `Pedido criado via WhatsApp`,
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

  // Publish print event for quick order (goes directly to em_preparo)
  printSSEBus.publish({
    type: 'order_status_changed',
    order: order as unknown as Record<string, unknown>,
    newStatus: 'em_preparo',
    previousStatus: '',
  })

  return NextResponse.json({ orderNumber: order.orderNumber, total: order.total })
}
