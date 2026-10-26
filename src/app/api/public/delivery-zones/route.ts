import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const zones = await prisma.deliveryZone.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      fee: true,
      color: true,
      priority: true,
      geometry: true,
    },
    orderBy: { priority: 'asc' },
  })

  return NextResponse.json(zones)
}
