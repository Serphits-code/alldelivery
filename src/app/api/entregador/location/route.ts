import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

/**
 * POST /api/entregador/location
 * Body: { lat: number, lng: number }
 * Saves driver GPS position so customers can track in real-time.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const { lat, lng } = await req.json()
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return NextResponse.json({ error: 'lat e lng obrigatórios' }, { status: 400 })
  }

  const updatedAt = new Date()

  await prisma.$transaction([
    prisma.user.update({
      where: { id: session.user.id },
      data: {
        driverLat: lat,
        driverLng: lng,
        driverUpdatedAt: updatedAt,
      },
    }),
    prisma.setting.upsert({
      where: { key: 'driver_lat' },
      update: { value: String(lat) },
      create: { key: 'driver_lat', value: String(lat) },
    }),
    prisma.setting.upsert({
      where: { key: 'driver_lng' },
      update: { value: String(lng) },
      create: { key: 'driver_lng', value: String(lng) },
    }),
    prisma.setting.upsert({
      where: { key: 'driver_updated_at' },
      update: { value: updatedAt.toISOString() },
      create: { key: 'driver_updated_at', value: updatedAt.toISOString() },
    }),
  ])

  return NextResponse.json({ ok: true })
}
