import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { processCashierClose } from '@/lib/cashier'

// Processar fechamento de caixa (encerra o turno, limpa kanban, congela snapshot do caixa e consolida resumo)
export async function POST(req: NextRequest) {
  try {
    const result = await processCashierClose()
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao fechar caixa' }, { status: 500 })
  }
}

export async function GET() {
  const [closedSetting, lastSummarySetting] = await Promise.all([
    prisma.setting.findUnique({ where: { key: 'cashier_last_closed_at' } }),
    prisma.setting.findUnique({ where: { key: 'cashier_last_session_summary' } }),
  ])

  let lastSummary = null
  if (lastSummarySetting?.value) {
    try {
      lastSummary = JSON.parse(lastSummarySetting.value)
    } catch {}
  }

  return NextResponse.json({
    ok: true,
    closedAt: closedSetting?.value || null,
    lastSummary,
  })
}
