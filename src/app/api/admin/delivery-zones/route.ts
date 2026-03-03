import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const zones = await prisma.deliveryZone.findMany({
    orderBy: { priority: 'asc' },
  })
  return NextResponse.json(zones)
}

export async function POST(req: NextRequest) {
  const body = await req.json()

  const zone = await prisma.deliveryZone.create({
    data: {
      name: body.name,
      fee: parseFloat(body.fee),
      color: body.color || '#3B82F6',
      priority: body.priority ?? 0,
      active: body.active ?? true,
      geometry: body.geometry || '[]',
    },
  })

  return NextResponse.json(zone, { status: 201 })
}
