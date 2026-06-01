import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'
import { prepareOrderItems } from '@/lib/order-items'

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

  const preparedOrderItems = await prepareOrderItems(items)
  if ('error' in preparedOrderItems) {
    return NextResponse.json({ error: preparedOrderItems.error }, { status: 400 })
  }

  const { subtotal, orderItems } = preparedOrderItems

  const total = subtotal + (deliveryFee || 0)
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
