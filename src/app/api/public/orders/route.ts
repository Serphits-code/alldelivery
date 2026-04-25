import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'

export async function POST(req: NextRequest) {
  try {
  // Guard: delivery must be enabled
  const [deliverySetting, pixModeSetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'delivery_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'pix_mode' } }),
  ])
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
    if (!product || !product.active) {
      return NextResponse.json({ error: 'Produto indisponível no momento' }, { status: 400 })
    }

    const availableFlavors = product.flavors.filter((flavor: any) => flavor.active !== false)
    if (product.type === 'variavel' && product.flavors.length > 0 && availableFlavors.length === 0) {
      return NextResponse.json({ error: `${product.name} está esgotado no momento` }, { status: 400 })
    }

    // Base price: for variable products, use the highest selected flavor price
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
  const normalizedPaymentMethod = paymentMethod || 'pix'
  const parsedChangeFor = changeFor == null || changeFor === '' ? null : Number(changeFor)

  if (normalizedPaymentMethod === 'dinheiro') {
    if (parsedChangeFor == null) {
      return NextResponse.json({ error: 'Informe o valor para troco ao pagar em dinheiro' }, { status: 400 })
    }

    if (!Number.isFinite(parsedChangeFor) || parsedChangeFor < total) {
      return NextResponse.json({ error: 'O valor para troco deve ser maior ou igual ao total do pedido' }, { status: 400 })
    }
  }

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
      paymentMethod: normalizedPaymentMethod,
      pixConfirmed: shouldAutoConfirmPixOrder(normalizedPaymentMethod, pixModeSetting?.value),
      subtotal,
      deliveryFee: deliveryFee || 0,
      total,
      status: 'novo',
      observations: observations || '',
      changeFor: normalizedPaymentMethod === 'dinheiro' ? parsedChangeFor : null,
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
