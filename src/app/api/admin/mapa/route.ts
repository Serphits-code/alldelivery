import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

const ACTIVE_STATUSES = ['novo', 'em_preparo', 'em_rota']

function parseCoordinate(value: string | undefined) {
  if (!value) return null
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : null
}

function readStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export async function GET() {
  const lastClosedSetting = await prisma.setting.findUnique({ where: { key: 'delivery_last_closed_at' } })

  const where: Record<string, unknown> = {
    type: 'delivery',
    status: { in: ACTIVE_STATUSES },
    customerLat: { not: null },
    customerLng: { not: null },
  }

  if (lastClosedSetting?.value) {
    where.createdAt = { gte: new Date(lastClosedSetting.value) }
  }

  const [orders, activeRoutes, zones, settings] = await Promise.all([
    prisma.order.findMany({
      where,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        type: true,
        customerName: true,
        customerPhone: true,
        customerAddress: true,
        addressNumber: true,
        reference: true,
        customerLat: true,
        customerLng: true,
        createdAt: true,
        preparedAt: true,
        sentAt: true,
        driverId: true,
        driver: {
          select: {
            id: true,
            name: true,
            driverLat: true,
            driverLng: true,
            driverUpdatedAt: true,
          },
        },
        deliveryZone: { select: { id: true, name: true, color: true, fee: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.driverActiveRoute.findMany({
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            driverLat: true,
            driverLng: true,
            driverUpdatedAt: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.deliveryZone.findMany({
      where: { active: true },
      select: { id: true, name: true, color: true, geometry: true },
      orderBy: { priority: 'asc' },
    }),
    prisma.setting.findMany({
      where: { key: { in: ['city_lat', 'city_lng', 'vroom_depot_lat', 'vroom_depot_lng'] } },
    }),
  ])

  const orderIds = new Set(orders.map((order) => order.id))
  const routes = activeRoutes
    .map((route) => ({
      id: route.id,
      driverId: route.driverId,
      driver: route.driver,
      orderedIds: readStringArray(route.orderedIds),
      steps: route.steps,
      routeGeometry: route.routeGeometry,
      depotLocation: route.depotLocation,
      summary: route.summary,
      updatedAt: route.updatedAt,
    }))
    .filter((route) => route.orderedIds.some((orderId) => orderIds.has(orderId)))

  const settingsMap: Record<string, string> = {}
  settings.forEach((setting) => {
    settingsMap[setting.key] = setting.value
  })

  const cityLat = parseCoordinate(settingsMap.city_lat)
  const cityLng = parseCoordinate(settingsMap.city_lng)
  const depotLat = parseCoordinate(settingsMap.vroom_depot_lat)
  const depotLng = parseCoordinate(settingsMap.vroom_depot_lng)

  return NextResponse.json(
    {
      orders,
      activeRoutes: routes,
      zones,
      mapCenter: cityLat != null && cityLng != null
        ? [cityLat, cityLng]
        : depotLat != null && depotLng != null
          ? [depotLat, depotLng]
          : [-8.485794, -36.236579],
      generatedAt: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
