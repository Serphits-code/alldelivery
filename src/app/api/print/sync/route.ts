import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { prepareOrderItems } from '@/lib/order-items'
import { printSSEBus } from '@/lib/print-events'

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

      const prepared = await prepareOrderItems(orderData.items)
      if ('error' in prepared) {
        return NextResponse.json({ error: prepared.error }, { status: 400 })
      }

      const { subtotal, orderItems } = prepared
      const deliveryFee = Number(orderData.deliveryFee || 0)
      const total = subtotal + deliveryFee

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
          pixConfirmed: orderData.pixConfirmed || false,
          subtotal,
          deliveryFee,
          total,
          status: 'em_preparo',
          observations: cleanObs,
          comandaId: orderData.comandaId || null,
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

      // Se for de comanda, marcar como ocupada
      if (order.comandaId) {
        await prisma.comanda.update({
          where: { id: order.comandaId },
          data: { status: 'ocupada' },
        }).catch(() => {})
      }

      // Publicar evento de SSE para painel administrativo com flag fromLocalSync
      printSSEBus.publish({
        type: 'order_status_changed',
        order: { ...order, fromLocalSync: true } as unknown as Record<string, unknown>,
        newStatus: 'em_preparo',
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
