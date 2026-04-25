export interface DeliveryZoneGeometryLike {
  id: string
  name: string
  fee: number
  geometry: string
}

export function pointInPolygon(point: [number, number], polygon: [number, number][]): boolean {
  const [x, y] = point
  let inside = false

  for (let index = 0, previousIndex = polygon.length - 1; index < polygon.length; previousIndex = index++) {
    const [xi, yi] = polygon[index]
    const [xj, yj] = polygon[previousIndex]

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi

    if (intersect) inside = !inside
  }

  return inside
}

export function findDeliveryZoneForPoint<T extends DeliveryZoneGeometryLike>(
  lat: number,
  lng: number,
  zones: T[]
): T | null {
  for (const zone of zones) {
    try {
      const polygon = JSON.parse(zone.geometry) as [number, number][]
      if (polygon.length < 3) continue

      if (pointInPolygon([lat, lng], polygon)) {
        return zone
      }
    } catch {
      continue
    }
  }

  return null
}