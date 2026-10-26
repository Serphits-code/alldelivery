import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { findDeliveryZoneForPoint } from '@/lib/delivery-zones'
import { printSSEBus } from '@/lib/print-events'
import { shouldAutoConfirmPixOrder } from '@/lib/pix-mode'
import { prepareOrderItems } from '@/lib/order-items'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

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
    const zones = await prisma.deliveryZone.findMany({
      where: { active: true },
      orderBy: { priority: 'asc' },
    })

    if (body.deliveryZoneId) {
      const selectedZone = zones.find((z) => z.id === body.deliveryZoneId)
      if (selectedZone) {
        deliveryZoneId = selectedZone.id
        deliveryFee = selectedZone.fee
      }
    }

    if (!deliveryZoneId && normalizedLat != null && normalizedLng != null) {
      const matchedZone = findDeliveryZoneForPoint(normalizedLat, normalizedLng, zones)
      if (matchedZone) {
        deliveryZoneId = matchedZone.id
        deliveryFee = matchedZone.fee
      }
    }

    if (!deliveryZoneId && body.deliveryFee != null && Number(body.deliveryFee) >= 0) {
      deliveryFee = roundMoney(Number(body.deliveryFee))
    }

    if (!deliveryZoneId && deliveryFee === 0 && !body.allowFreeDelivery) {
      if (normalizedLat == null || normalizedLng == null) {
        return NextResponse.json(
          { error: 'Selecione a zona de entrega ou ajuste o pin no mapa para calcular a taxa.' },
          { status: 400 }
        )
      }
      return NextResponse.json(
        { error: 'O endereço selecionado está fora da área de entrega.' },
        { status: 400 }
      )
    }
  }

  const preparedOrderItems = await prepareOrderItems(items)
  if ('error' in preparedOrderItems) {
    return NextResponse.json({ error: preparedOrderItems.error }, { status: 400 })
  }

  const { subtotal, orderItems } = preparedOrderItems
  const fee = roundMoney(deliveryFee || 0)
  const total = roundMoney(subtotal + fee)
  const pixModeSetting = await prisma.setting.findUnique({ where: { key: 'pix_mode' } })
  const normalizedPaymentMethod = paymentMethod || 'pix'

  const order = await prisma.order.create({
    data: {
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
      changeFor: body.changeFor ? parseFloat(String(body.changeFor)) : null,
      subtotal,
      deliveryFee: fee,
      total,
      status: 'em_preparo',
      observations: body.observations || (orderType === 'delivery' ? 'Pedido Rápido (Delivery)' : 'Pedido Rápido (Balcão)'),
      userId: body.userId || null,
      operatorName: body.operatorName || 'Balcão',
      cashierSessionId: body.cashierSessionId || (await getOpenCashierSessionId()),
      items: { create: orderItems },
    },
    include: {
      comanda: { select: { number: true } },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              categoryId: true,
              category: { select: { id: true, name: true, slug: true } },
            },
          },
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

  return NextResponse.json({
    id: order.id,
    orderNumber: order.orderNumber,
    total: order.total,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerAddress: order.customerAddress,
    addressNumber: order.addressNumber,
    reference: order.reference,
    paymentMethod: order.paymentMethod,
    changeFor: order.changeFor,
    type: order.type,
    order,
  })
}
