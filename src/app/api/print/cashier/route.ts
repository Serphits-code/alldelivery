import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'

async function verifyAuth(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')
  if (!password) return false

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  return passwordSetting?.value === password
}

export async function GET(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const [cashierSetting, deliverySetting, houseSetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } }),
    prisma.setting.findUnique({ where: { key: 'delivery_enabled' } }),
    prisma.setting.findUnique({ where: { key: 'house_enabled' } }),
  ])

  return NextResponse.json({
    ok: true,
    cashierLastClosedAt: cashierSetting?.value || null,
    deliveryEnabled: deliverySetting?.value !== 'false',
    houseEnabled: houseSetting ? houseSetting.value === 'true' : true,
  })
}

export async function POST(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const { action = 'close-cashier', houseEnabled } = body

  if (action === 'toggle-house') {
    const enabled = Boolean(houseEnabled)
    await prisma.setting.upsert({
      where: { key: 'house_enabled' },
      update: { value: String(enabled) },
      create: { key: 'house_enabled', value: String(enabled) },
    })
    printSSEBus.publish({ type: 'house_status_changed', enabled })
    return NextResponse.json({ ok: true, houseEnabled: enabled })
  }

  // Default: close cashier
  const closedAt = new Date().toISOString()
  await prisma.setting.upsert({
    where: { key: 'cashier_last_closed_at' },
    update: { value: closedAt },
    create: { key: 'cashier_last_closed_at', value: closedAt },
  })

  printSSEBus.publish({
    type: 'cashier_closed',
    closedAt,
  })

  return NextResponse.json({ ok: true, closedAt })
}
