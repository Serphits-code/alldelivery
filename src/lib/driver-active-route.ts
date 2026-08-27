import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

interface ActiveRouteData {
  orderedIds: unknown
  steps: unknown
  routeGeometry?: unknown
  depotLocation?: unknown
  summary?: unknown
}

function nullableJson(value: unknown) {
  return value == null ? Prisma.DbNull : value as Prisma.InputJsonValue
}

export async function saveDriverActiveRoute(driverId: string, data: ActiveRouteData) {
  await prisma.driverActiveRoute.upsert({
    where: { driverId },
    create: {
      driverId,
      orderedIds: data.orderedIds as Prisma.InputJsonValue,
      steps: data.steps as Prisma.InputJsonValue,
      routeGeometry: nullableJson(data.routeGeometry),
      depotLocation: nullableJson(data.depotLocation),
      summary: nullableJson(data.summary),
    },
    update: {
      orderedIds: data.orderedIds as Prisma.InputJsonValue,
      steps: data.steps as Prisma.InputJsonValue,
      routeGeometry: nullableJson(data.routeGeometry),
      depotLocation: nullableJson(data.depotLocation),
      summary: nullableJson(data.summary),
    },
  })
}

export async function clearDriverActiveRoute(driverId: string | null | undefined) {
  if (!driverId) return
  await prisma.driverActiveRoute.deleteMany({ where: { driverId } })
}
