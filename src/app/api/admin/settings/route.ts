import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const settings = await prisma.setting.findMany()
  const map: Record<string, string> = {}
  settings.forEach((s) => (map[s.key] = s.value))
  return NextResponse.json(map)
}

export async function POST(req: NextRequest) {
  try {
  const body = await req.json()

  for (const [key, value] of Object.entries(body)) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: String(value) },
      create: { key, value: String(value) },
    })
  }

  // Sincroniza chaves legadas e coordenadas para compatibilidade total
  if (body.city_name) {
    await prisma.setting.upsert({
      where: { key: 'city' },
      update: { value: String(body.city_name) },
      create: { key: 'city', value: String(body.city_name) },
    })
  }
  if (body.vroom_depot_lat) {
    await prisma.setting.upsert({
      where: { key: 'store_lat' },
      update: { value: String(body.vroom_depot_lat) },
      create: { key: 'store_lat', value: String(body.vroom_depot_lat) },
    })
    await prisma.setting.upsert({
      where: { key: 'city_lat' },
      update: { value: String(body.vroom_depot_lat) },
      create: { key: 'city_lat', value: String(body.vroom_depot_lat) },
    })
  }
  if (body.vroom_depot_lng) {
    await prisma.setting.upsert({
      where: { key: 'store_lng' },
      update: { value: String(body.vroom_depot_lng) },
      create: { key: 'store_lng', value: String(body.vroom_depot_lng) },
    })
    await prisma.setting.upsert({
      where: { key: 'city_lng' },
      update: { value: String(body.vroom_depot_lng) },
      create: { key: 'city_lng', value: String(body.vroom_depot_lng) },
    })
  }

  return NextResponse.json({ ok: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
