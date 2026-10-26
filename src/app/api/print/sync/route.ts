import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { buildOrderItemsFromSnapshot } from '@/lib/order-items'
import { printSSEBus } from '@/lib/print-events'
import { roundMoney } from '@/lib/utils'
import { getOpenCashierSessionId } from '@/lib/cashier'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const body = await req.json()
    const password = searchParams.get('password') || body.password

    if (!password) {
      return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
    }

    const enabledSetting = await prisma.setting.findUnique({ where: { key: 'print_enabled' } })
    if (enabledSetting?.value !== 'true') {
      return NextResponse.json({ error: 'Impressão não está habilitada' }, { status: 403 })
    }

    const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
    if (!passwordSetting?.value || passwordSetting.value !== password) {
      return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
    }

    // Suporte a pedido individual ou lote
    const incomingOrders = Array.isArray(body.orders) ? body.orders : [body.order || body]
    const createdOrders = []

    for (const orderData of incomingOrders) {
      if (!orderData || !orderData.items || orderData.items.length === 0) continue

      const localId = orderData.localId || orderData.id

      // PREVENÇÃO DE CONFLITO DE IDS E DUPLICAÇÃO DE PEDIDOS
      if (localId) {
        const existing = await prisma.order.findFirst({
          where: {
            OR: [
              { reference: localId },
              { observations: { contains: `[LOCAL-ID:${localId}]` } },
            ],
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

        if (existing) {
          createdOrders.push(existing)
          continue
        }
      }

      // Confia no preço já gravado/impresso localmente (não recalcula pelo catálogo atual),
      // garantindo que o total do pedido sempre bata com a soma dos itens.
      const { subtotal, orderItems } = await buildOrderItemsFromSnapshot(orderData.items)
      if (orderItems.length === 0) {
        console.warn('[Sync] Ignorando pedido local sem itens válidos:', localId)
        continue
      }

      const deliveryFee = roundMoney(orderData.deliveryFee || 0)
      const total = roundMoney(subtotal + deliveryFee)

      if (orderData.total != null) {
        const providedTotal = roundMoney(Number(orderData.total))
        if (Math.abs(providedTotal - total) > 0.05) {
          console.warn(
            `[Sync] Divergência de total no pedido local ${localId}: recebido ${providedTotal}, recalculado ${total} (itens=${subtotal} + entrega=${deliveryFee})`
          )
        }
      }

      const isFinalized = orderData.status === 'entregue' || orderData.settled === true
      const targetStatus = isFinalized ? 'entregue' : (orderData.status || 'em_preparo')

      const cleanObs = (orderData.observations || '')
        .replace(/\[LOCAL-ID:[^\]]+\]/g, '')
        .trim()

      const order = await prisma.order.create({
        data: {
          customerName: orderData.customerName || (orderData.comandaNumber ? `Mesa ${orderData.comandaNumber}` : 'Local'),
          customerPhone: orderData.customerPhone || '',
          customerAddress: orderData.customerAddress || '',
          addressNumber: orderData.addressNumber || '',
          reference: localId || orderData.reference || '',
          type: orderData.type || 'local',
          paymentMethod: orderData.paymentMethod || 'dinheiro',
          changeFor: orderData.changeFor ? Number(orderData.changeFor) : null,
          pixConfirmed: isFinalized || orderData.pixConfirmed || false,
          subtotal,
          deliveryFee,
          total,
          status: targetStatus,
          deliveredAt: isFinalized ? (orderData.deliveredAt ? new Date(orderData.deliveredAt) : new Date()) : null,
          observations: cleanObs,
          customerLat: orderData.customerLat ? parseFloat(orderData.customerLat) : null,
          customerLng: orderData.customerLng ? parseFloat(orderData.customerLng) : null,
          deliveryZoneId: orderData.deliveryZoneId || null,
          comandaId: orderData.comandaId || null,
          userId: orderData.userId || null,
          operatorName: orderData.operatorName || orderData.waiterName || null,
          cashierSessionId: orderData.cashierSessionId || (await getOpenCashierSessionId()),
          createdAt: orderData.createdAt ? new Date(orderData.createdAt) : undefined,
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

      // Se for de comanda e ainda não estiver finalizado, marcar como ocupada
      if (order.comandaId && targetStatus !== 'entregue') {
        await prisma.comanda.update({
          where: { id: order.comandaId },
          data: { status: 'ocupada' },
        }).catch(() => {})
      }

      // Publicar evento de SSE para painel administrativo com flag fromLocalSync
      printSSEBus.publish({
        type: 'order_status_changed',
        order: { ...order, fromLocalSync: true } as unknown as Record<string, unknown>,
        newStatus: targetStatus,
        previousStatus: '',
      })

      createdOrders.push(order)
    }

    return NextResponse.json({
      ok: true,
      syncedCount: createdOrders.length,
      orders: createdOrders,
    })
  } catch (error: unknown) {
    console.error('Error syncing local orders:', error)
    return NextResponse.json({ error: 'Erro ao sincronizar pedidos' }, { status: 500 })
  }
}
