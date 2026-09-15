import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { saveDriverActiveRoute } from '@/lib/driver-active-route'

const VROOM_URL = process.env.VROOM_URL || 'http://localhost:5173'

function parseCoordinate(value: string | undefined): number | null {
  if (!value) return null
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : null
}

async function getDepotLocation() {
  const rows = await prisma.setting.findMany({
    where: { key: { in: ['vroom_depot_lat', 'vroom_depot_lng'] } },
  })

  const map: Record<string, string> = {}
  rows.forEach((row) => {
    map[row.key] = row.value
  })

  const lat = parseCoordinate(map.vroom_depot_lat)
  const lng = parseCoordinate(map.vroom_depot_lng)

  if (lat == null || lng == null) {
    const { getStoreCityLocation } = await import('@/lib/city-location')
    const loc = await getStoreCityLocation()
    return loc.depotLocation || [loc.lat, loc.lng]
  }
  return [lat, lng] as [number, number]
}

/**
 * POST /api/entregador/optimize
 * Body: { driverLat, driverLng, deliveries: [{ id, lat, lng }] }
 * 
 * Calls the local VROOM service to find the optimal delivery route.
 * Returns the ordered list of delivery point IDs and the full route steps.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }

    const { driverLat, driverLng, deliveries } = await req.json()
    const depotLocation = await getDepotLocation()
    const sessionDriverId = session.user.id

    if (!driverLat || !driverLng || !deliveries?.length) {
      return NextResponse.json({ error: 'Dados insuficientes' }, { status: 400 })
    }

    const requestedIds = deliveries.map((delivery: { id: string }) => delivery.id)
    const assignedOrders = await prisma.order.findMany({
      where: {
        id: { in: requestedIds },
        status: 'em_rota',
        driverId: sessionDriverId,
      },
      select: { id: true },
    })
    const assignedIds = new Set(assignedOrders.map((order) => order.id))
    if (assignedIds.size !== requestedIds.length) {
      return NextResponse.json({ error: 'Otimize apenas pedidos que estão na sua bag' }, { status: 403 })
    }

    // VROOM expects coordinates as [lng, lat]
    const jobs = deliveries.map((d: { id: string; lat: number; lng: number }, i: number) => ({
      id: i + 1,
      description: d.id,
      location: [d.lng, d.lat],
    }))

    const vehicles = [
      {
        id: 1,
        profile: 'bike',
        start: [driverLng, driverLat],
        ...(depotLocation ? { end: [depotLocation[1], depotLocation[0]] } : {}),
        steps: undefined as unknown,
      },
    ]

    const vroomPayload = { jobs, vehicles }

    let vroomData: { code?: number; routes?: unknown[]; error?: string } | null = null
    try {
      const vroomRes = await fetch(VROOM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vroomPayload),
        signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
      })
      if (vroomRes.ok) {
        vroomData = await vroomRes.json()
      } else {
        console.warn('[VROOM] HTTP error:', vroomRes.status)
      }
    } catch (vroomErr) {
      console.warn('[VROOM] Unreachable:', vroomErr instanceof Error ? vroomErr.message : vroomErr)
    }

    if (!vroomData || vroomData.code !== 0) {
      if (vroomData?.code !== undefined) {
        console.warn('[VROOM] Engine error:', vroomData.error)
      }
      const result = await fallbackSort(driverLat, driverLng, deliveries, depotLocation)
      await saveDriverActiveRoute(sessionDriverId, result)
      return NextResponse.json(result)
    }

    // Extract the optimized order from VROOM response
    const route = (vroomData.routes as Array<{
      steps: Array<{ type: string; description: string; location: number[]; arrival: number; distance: number }>
      distance: number; duration: number; service: number
    }>)?.[0]
    if (!route) {
      const result = await fallbackSort(driverLat, driverLng, deliveries, depotLocation)
      await saveDriverActiveRoute(sessionDriverId, result)
      return NextResponse.json(result)
    }

    const optimizedSteps = route.steps
      .filter((s) => s.type === 'job')
      .map((s) => ({
        orderId: s.description,
        location: [s.location[1], s.location[0]] as [number, number], // back to [lat, lng]
        arrival: s.arrival,
        distance: s.distance,
      }))

    const orderedIds = optimizedSteps.map((s) => s.orderId)
    const reversedSteps = [...route.steps].reverse()
    const endStep = reversedSteps.find((step) => step.type === 'end')
    const lastJobStep = reversedSteps.find((step) => step.type === 'job')
    const returnToBase = depotLocation && endStep
      ? {
          configured: true,
          location: [endStep.location[1], endStep.location[0]] as [number, number],
          arrival: endStep.arrival,
          distance: Math.max(0, endStep.distance - (lastJobStep?.distance ?? 0)),
          duration: Math.max(0, endStep.arrival - (lastJobStep?.arrival ?? 0)),
        }
      : { configured: false }

    // Fetch actual road geometry from OSRM (server-side, no CORS issues)
    const routeGeometry = await fetchOsrmGeometry(
      driverLat, driverLng,
      optimizedSteps.map((s) => s.location),
      returnToBase.configured ? returnToBase.location : null
    )

    const result = {
      orderedIds,
      steps: optimizedSteps,
      routeGeometry,
      depotLocation,
      summary: {
        totalDistance: route.distance,
        totalDuration: route.duration,
        service: 'vroom',
        returnToBase,
      },
    }

    await saveDriverActiveRoute(sessionDriverId, result)

    return NextResponse.json(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[optimize]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

/**
 * Fallback: sort deliveries by straight-line distance from driver (nearest first).
 */
async function fallbackSort(
  driverLat: number,
  driverLng: number,
  deliveries: { id: string; lat: number; lng: number }[],
  depotLocation: [number, number] | null = null
) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const haversine = (lat1: number, lng1: number, lat2: number, lng2: number) => {
    const R = 6371e3
    const dLat = toRad(lat2 - lat1)
    const dLng = toRad(lng2 - lng1)
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  }

  const sorted = [...deliveries].sort(
    (a, b) => haversine(driverLat, driverLng, a.lat, a.lng) - haversine(driverLat, driverLng, b.lat, b.lng)
  )

  let previousLat = driverLat
  let previousLng = driverLng
  let cumulativeDistance = 0
  const steps = sorted.map((d) => {
    const segmentDistance = haversine(previousLat, previousLng, d.lat, d.lng)
    cumulativeDistance += segmentDistance
    previousLat = d.lat
    previousLng = d.lng

    return {
      orderId: d.id,
      location: [d.lat, d.lng] as [number, number],
      arrival: 0,
      distance: Math.round(cumulativeDistance),
    }
  })

  const returnDistance = depotLocation
    ? Math.round(haversine(previousLat, previousLng, depotLocation[0], depotLocation[1]))
    : 0

  const routeGeometry = await fetchOsrmGeometry(
    driverLat, driverLng,
    steps.map((s) => s.location),
    depotLocation
  )

  return {
    orderedIds: sorted.map((d) => d.id),
    steps,
    routeGeometry,
    depotLocation,
    summary: {
      totalDistance: Math.round(cumulativeDistance + returnDistance),
      totalDuration: 0,
      service: 'fallback',
      returnToBase: depotLocation
        ? {
            configured: true,
            location: depotLocation,
            arrival: 0,
            distance: returnDistance,
            duration: 0,
          }
        : { configured: false },
    },
  }
}

/**
 * Fetch real road geometry from OSRM (server-side).
 * Returns array of [lat, lng] pairs or null if unavailable.
 * Tries multiple public OSRM endpoints for resilience.
 */
async function fetchOsrmGeometry(
  driverLat: number,
  driverLng: number,
  locations: [number, number][], // [lat, lng]
  finalLocation: [number, number] | null = null
): Promise<[number, number][] | null> {
  // Build coords string as "lng,lat;lng,lat;..."
  const waypoints: string[] = [`${driverLng},${driverLat}`]
  for (const [lat, lng] of locations) {
    waypoints.push(`${lng},${lat}`)
  }
  if (finalLocation) {
    waypoints.push(`${finalLocation[1]},${finalLocation[0]}`)
  }

  if (waypoints.length < 2) {
    console.warn('[OSRM] Not enough waypoints:', waypoints.length)
    return null
  }

  const coordStr = waypoints.join(';')
  const params = '?overview=full&geometries=geojson'

  // Try multiple OSRM-compatible endpoints
  const endpoints = [
    `https://routing.openstreetmap.de/routed-bike/route/v1/driving/${coordStr}${params}`,
    `https://router.project-osrm.org/route/v1/driving/${coordStr}${params}`,
  ]

  for (const url of endpoints) {
    try {
      console.log(`[OSRM] Trying ${url.split('?')[0]}`)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)

      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'AllDelivery/1.0',
          Accept: 'application/json',
        },
      })
      clearTimeout(timer)

      if (!res.ok) {
        console.warn(`[OSRM] HTTP ${res.status} from ${url}`)
        continue
      }

      const data = await res.json()
      const coords = data?.routes?.[0]?.geometry?.coordinates
      if (!Array.isArray(coords) || coords.length === 0) {
        console.warn('[OSRM] No geometry in response:', JSON.stringify(data).slice(0, 200))
        continue
      }

      console.log(`[OSRM] Got ${coords.length} geometry points`)
      // OSRM returns [lng, lat] — convert to [lat, lng] for Leaflet
      return coords.map((c: [number, number]) => [c[1], c[0]])
    } catch (err) {
      console.warn(`[OSRM] Fetch failed for ${url}:`, err instanceof Error ? err.message : err)
    }
  }

  console.warn('[OSRM] All endpoints failed, will use straight lines')
  return null
}
