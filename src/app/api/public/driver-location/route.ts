import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/public/driver-location
 * Returns the driver's current GPS position (if recent) for customer tracking.
 * Position is considered stale if older than 2 minutes.
 */
export async function GET() {
  const rows = await prisma.setting.findMany({
    where: { key: { in: ['driver_lat', 'driver_lng', 'driver_updated_at', 'delivery_tracking_enabled'] } },
  })

  const map: Record<string, string> = {}
  rows.forEach((r) => (map[r.key] = r.value))

  const lat = parseFloat(map['driver_lat'] ?? '')
  const lng = parseFloat(map['driver_lng'] ?? '')
  const updatedAt = map['driver_updated_at']
  const trackingEnabled = map['delivery_tracking_enabled'] !== 'false'

  if (!trackingEnabled) {
    return NextResponse.json(
      { available: false, trackingEnabled: false },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  if (!lat || !lng) {
    return NextResponse.json(
      { available: false, trackingEnabled: true },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  // Consider stale if last update > 5 minutes ago
  if (updatedAt) {
    const ageMs = Date.now() - new Date(updatedAt).getTime()
    if (ageMs > 5 * 60 * 1000) {
      return NextResponse.json(
        { available: false, trackingEnabled: true },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }
  }

  return NextResponse.json(
    { available: true, trackingEnabled: true, lat, lng, updatedAt },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
