import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Toggle delivery on/off
export async function POST(req: NextRequest) {
  const { enabled } = await req.json()

  await prisma.setting.upsert({
    where: { key: 'delivery_enabled' },
    update: { value: String(enabled) },
    create: { key: 'delivery_enabled', value: String(enabled) },
  })

  if (!enabled) {
    await prisma.setting.upsert({
      where: { key: 'delivery_last_closed_at' },
      update: { value: new Date().toISOString() },
      create: { key: 'delivery_last_closed_at', value: new Date().toISOString() },
    })
  }

  return NextResponse.json({ ok: true, enabled })
}
