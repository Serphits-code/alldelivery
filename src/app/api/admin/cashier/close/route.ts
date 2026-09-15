import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

// Processar fechamento de caixa (encerra o turno, limpa kanban e consolida resumo diário)
export async function POST(req: NextRequest) {
  const closedAt = new Date().toISOString()

  await prisma.setting.upsert({
    where: { key: 'cashier_last_closed_at' },
    update: { value: closedAt },
    create: { key: 'cashier_last_closed_at', value: closedAt },
  })

  try {
    const { printSSEBus } = await import('@/lib/print-events')
    printSSEBus.publish({
      type: 'cashier_closed',
      closedAt,
    })
  } catch {}

  return NextResponse.json({ ok: true, closedAt })
}

export async function GET() {
  const setting = await prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } })
  return NextResponse.json({ ok: true, closedAt: setting?.value || null })
}
