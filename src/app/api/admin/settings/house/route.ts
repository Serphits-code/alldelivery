import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Toggle house (atendimento presencial / casa) on/off
export async function POST(req: NextRequest) {
  const { enabled } = await req.json()

  await prisma.setting.upsert({
    where: { key: 'house_enabled' },
    update: { value: String(enabled) },
    create: { key: 'house_enabled', value: String(enabled) },
  })

  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'house_status_changed',
      enabled,
    })
  } catch {}

  return NextResponse.json({ ok: true, enabled })
}

export async function GET() {
  const setting = await prisma.setting.findUnique({ where: { key: 'house_enabled' } })
  const enabled = setting ? setting.value === 'true' : true // default aberto
  return NextResponse.json({ ok: true, enabled })
}
