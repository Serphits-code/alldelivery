import { NextResponse } from 'next/server'
import { getStoreCityLocation } from '@/lib/city-location'

// Returns the configured city, state, and map coordinates from settings
export async function GET() {
  const location = await getStoreCityLocation()

  return NextResponse.json({
    city_name: location.cityName,
    city_state: location.cityState,
    lat: location.lat,
    lng: location.lng,
    depotLocation: location.depotLocation,
  })
}
