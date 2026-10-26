import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'
import { prepareOrderItems } from '@/lib/order-items'
import { roundMoney } from '@/lib/utils'
import { findDeliveryZoneForPoint } from '@/lib/delivery-zones'
import { getOpenCashierSessionId } from '@/lib/cashier'

export async function POST(req: NextRequest) {
  try {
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

  const orderType = type || 'delivery'
  const isRetirada = orderType === 'retirada'

  // Guards:
  // - Retirada requer que a casa esteja aberta
  // - Delivery requer que o serviço de entrega esteja ativo
  const [deliverySetting, houseSetting, pixModeSetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'delivery_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'house_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'pix_mode' } }),
  ])

  const deliveryOpen = deliverySetting?.value === 'true'
  const houseOpen = houseSetting ? houseSetting.value === 'true' : true

  if (isRetirada && !houseOpen) {
    return NextResponse.json({ error: 'A casa está fechada para retirada no momento' }, { status: 400 })
  }

  if (!isRetirada && !deliveryOpen) {
    return NextResponse.json({ error: 'Delivery está fechado no momento' }, { status: 400 })
  }

  const lat = latitude ?? customerLat
  const lng = longitude ?? customerLng

  let actualDeliveryFee = 0
  let matchedDeliveryZoneId: string | null = deliveryZoneId || null

  if (!isRetirada) {
    const zones = await prisma.deliveryZone.findMany({
      where: { active: true },
      select: { id: true, name: true, fee: true, geometry: true },
    })

    let matchedZone = null
    const numLat = lat != null ? Number(lat) : null
    const numLng = lng != null ? Number(lng) : null

    if (numLat != null && numLng != null && !Number.isNaN(numLat) && !Number.isNaN(numLng) && zones.length > 0) {
      matchedZone = findDeliveryZoneForPoint(numLat, numLng, zones)
    }

    if (!matchedZone && deliveryZoneId) {
      matchedZone = zones.find((z) => z.id === deliveryZoneId) || null
    }

    if (matchedZone) {
      actualDeliveryFee = roundMoney(matchedZone.fee)
      matchedDeliveryZoneId = matchedZone.id
    } else {
      if (zones.length > 0 && numLat != null && numLng != null) {
        return NextResponse.json({ error: 'Endereço fora da área de entrega cadastrada' }, { status: 400 })
      }
      actualDeliveryFee = roundMoney(deliveryFee || 0)
    }
  }

  const preparedOrderItems = await prepareOrderItems(items)
  if ('error' in preparedOrderItems) {
    return NextResponse.json({ error: preparedOrderItems.error }, { status: 400 })
  }

  const { subtotal, orderItems } = preparedOrderItems

  const total = roundMoney(subtotal + actualDeliveryFee)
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
      customerName: customerName || 'Cliente',
      customerPhone: customerPhone || '',
      customerAddress: isRetirada ? '' : (customerAddress || ''),
      addressNumber: isRetirada ? '' : (addressNumber || ''),
      reference: isRetirada ? '' : (reference || ''),
      customerLat: isRetirada ? null : (lat != null ? parseFloat(String(lat)) : null),
      customerLng: isRetirada ? null : (lng != null ? parseFloat(String(lng)) : null),
      deliveryZoneId: isRetirada ? null : (matchedDeliveryZoneId || null),
      type: orderType,
      paymentMethod: normalizedPaymentMethod,
      pixConfirmed: shouldAutoConfirmPixOrder(normalizedPaymentMethod, pixModeSetting?.value),
      subtotal,
      deliveryFee: actualDeliveryFee,
      total,
      status: 'novo',
      observations: observations || '',
      changeFor: normalizedPaymentMethod === 'dinheiro' ? parsedChangeFor : null,
      cashierSessionId: await getOpenCashierSessionId(),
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
