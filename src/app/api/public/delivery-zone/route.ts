import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { findDeliveryZoneForPoint } from '@/lib/delivery-zones'

// Check if a lat/lng falls in a delivery zone
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const lat = parseFloat(searchParams.get('lat') || '0')
  const lng = parseFloat(searchParams.get('lng') || '0')

  if (!lat || !lng) return NextResponse.json({ error: 'lat/lng required' }, { status: 400 })

  const zones = await prisma.deliveryZone.findMany({
    where: { active: true },
    orderBy: { priority: 'asc' },
  })

  const zone = findDeliveryZoneForPoint(lat, lng, zones)
  if (zone) {
    return NextResponse.json({
      zone: { id: zone.id, name: zone.name, fee: zone.fee },
      found: true,
    })
  }

  return NextResponse.json({ found: false, message: 'Fora da área de entrega' })
}
