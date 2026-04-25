import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

const noStore = { headers: { 'Cache-Control': 'no-store' } }

function unavailable(trackingEnabled = true) {
  return NextResponse.json({ available: false, trackingEnabled }, noStore)
}

function isFresh(updatedAt: Date | string | null | undefined) {
  if (!updatedAt) return true
  return Date.now() - new Date(updatedAt).getTime() <= 5 * 60 * 1000
}

/**
 * GET /api/public/driver-location
 * Returns the driver's current GPS position (if recent) for customer tracking.
 * Position is considered stale if older than 2 minutes.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const orderId = searchParams.get('orderId')

  const trackingSetting = await prisma.setting.findUnique({ where: { key: 'delivery_tracking_enabled' } })
  const trackingEnabled = trackingSetting?.value !== 'false'

  if (!trackingEnabled) {
    return unavailable(false)
  }

  if (orderId) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        driver: {
          select: {
            name: true,
            driverLat: true,
            driverLng: true,
            driverUpdatedAt: true,
          },
        },
      },
    })

    const driver = order?.driver
    if (driver?.driverLat == null || driver.driverLng == null || !isFresh(driver.driverUpdatedAt)) {
      return unavailable(true)
    }

    return NextResponse.json(
      {
        available: true,
        trackingEnabled: true,
        lat: driver.driverLat,
        lng: driver.driverLng,
        updatedAt: driver.driverUpdatedAt,
        driverName: driver.name,
      },
      noStore
    )
  }

  const rows = await prisma.setting.findMany({
    where: { key: { in: ['driver_lat', 'driver_lng', 'driver_updated_at'] } },
  })

  const map: Record<string, string> = {}
  rows.forEach((r) => (map[r.key] = r.value))

  const lat = parseFloat(map['driver_lat'] ?? '')
  const lng = parseFloat(map['driver_lng'] ?? '')
  const updatedAt = map['driver_updated_at']

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return unavailable(true)
  }

  if (!isFresh(updatedAt)) {
    return unavailable(true)
  }

  return NextResponse.json(
    { available: true, trackingEnabled: true, lat, lng, updatedAt },
    noStore
  )
}
