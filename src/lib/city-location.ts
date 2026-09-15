import { prisma } from '@/lib/db'

export interface CityLocation {
  cityName: string
  cityState: string
  lat: number
  lng: number
  depotLocation: [number, number] | null
}

export const DEFAULT_STORE_LAT = -8.485794
export const DEFAULT_STORE_LNG = -36.236579

function parseCoord(val: string | undefined | null): number | null {
  if (!val) return null
  const num = parseFloat(val)
  return Number.isFinite(num) ? num : null
}

export async function getStoreCityLocation(): Promise<CityLocation> {
  const rows = await prisma.setting.findMany({
    where: {
      key: {
        in: [
          'city_name',
          'city_state',
          'vroom_depot_lat',
          'vroom_depot_lng',
          'city_lat',
          'city_lng',
          'store_lat',
          'store_lng',
          'city',
        ],
      },
    },
  })

  const map: Record<string, string> = {}
  rows.forEach((r) => {
    map[r.key] = r.value
  })

  const cityName = map['city_name'] || map['city'] || 'Cachoeirinha'
  const cityState = map['city_state'] || 'PE'

  // Depot location (Base do estabelecimento no mapa)
  const depotLat = parseCoord(map['vroom_depot_lat'])
  const depotLng = parseCoord(map['vroom_depot_lng'])
  const depotLocation: [number, number] | null =
    depotLat != null && depotLng != null ? [depotLat, depotLng] : null

  // City center location
  let lat = depotLat ?? parseCoord(map['city_lat']) ?? parseCoord(map['store_lat'])
  let lng = depotLng ?? parseCoord(map['city_lng']) ?? parseCoord(map['store_lng'])

  if (lat == null || lng == null) {
    if (cityName) {
      try {
        const query = `${cityName}, ${cityState}, Brasil`
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`,
          {
            headers: { 'User-Agent': 'AllDelivery/1.0' },
            signal: AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined,
          }
        )
        if (res.ok) {
          const data = await res.json()
          if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
            lat = parseFloat(data[0].lat)
            lng = parseFloat(data[0].lon)
            await prisma.setting.upsert({
              where: { key: 'city_lat' },
              update: { value: String(lat) },
              create: { key: 'city_lat', value: String(lat) },
            })
            await prisma.setting.upsert({
              where: { key: 'city_lng' },
              update: { value: String(lng) },
              create: { key: 'city_lng', value: String(lng) },
            })
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (lat == null || lng == null) {
    lat = DEFAULT_STORE_LAT
    lng = DEFAULT_STORE_LNG
  }

  return {
    cityName,
    cityState,
    lat,
    lng,
    depotLocation: depotLocation || [lat, lng],
  }
}
