import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params

  const [order, trackingSetting] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true, price: true, image: true, active: true } },
            extras: { include: { extra: { select: { id: true, name: true, price: true } } } },
            complements: { include: { complement: { select: { id: true, name: true } } } },
          },
        },
      },
    }),
    prisma.setting.findUnique({ where: { key: 'delivery_tracking_enabled' } }),
  ])

  if (!order) return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
  return NextResponse.json({
    ...order,
    deliveryTrackingEnabled: trackingSetting?.value !== 'false',
  })
}
