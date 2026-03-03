import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Geocode address using Nominatim (OpenStreetMap)
// Automatically appends city + state from store settings so customers
// only need to type street / neighbourhood.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const address = searchParams.get('address')

  if (!address) return NextResponse.json({ error: 'address required' }, { status: 400 })

  // Load city context from settings
  const settingsRows = await prisma.setting.findMany({
    where: { key: { in: ['city_name', 'city_state'] } },
  })
  const settingsMap: Record<string, string> = {}
  settingsRows.forEach((s) => (settingsMap[s.key] = s.value))

  const cityName  = settingsMap['city_name']?.trim()
  const cityState = settingsMap['city_state']?.trim()
  const cityContext = cityName && cityState ? `${cityName} - ${cityState}, Brasil` :
                      cityName ? `${cityName}, Brasil` : ''

  const query = cityContext ? `${address}, ${cityContext}` : address

  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`,
    { headers: { 'User-Agent': 'AllDelivery/1.0' } }
  )

  const data = await res.json()

  if (!data.length) return NextResponse.json({ error: 'Endereço não encontrado' }, { status: 404 })

  return NextResponse.json({
    lat: parseFloat(data[0].lat),
    lng: parseFloat(data[0].lon),
    display: data[0].display_name,
    cityContext,
  })
}
