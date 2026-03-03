import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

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

  // Simple point-in-polygon check for each zone
  for (const zone of zones) {
    try {
      const polygon: [number, number][] = JSON.parse(zone.geometry)
      if (polygon.length < 3) continue

      if (pointInPolygon([lat, lng], polygon)) {
        return NextResponse.json({
          zone: { id: zone.id, name: zone.name, fee: zone.fee },
          found: true,
        })
      }
    } catch {
      continue
    }
  }

  return NextResponse.json({ found: false, message: 'Fora da área de entrega' })
}

// Ray casting algorithm for point-in-polygon
function pointInPolygon(point: [number, number], polygon: [number, number][]): boolean {
  const [x, y] = point
  let inside = false

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi

    if (intersect) inside = !inside
  }

  return inside
}
