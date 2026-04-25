import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const driverId = session.user.id

    const orders = await prisma.order.findMany({
      where: {
        status: 'em_rota',
        OR: [
          { driverId: null },
          { driverId },
        ],
      },
      include: {
        driver: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { name: true } },
            extras: { include: { extra: { select: { name: true } } } },
          },
        },
        deliveryZone: { select: { name: true, fee: true } },
      },
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json(orders)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
