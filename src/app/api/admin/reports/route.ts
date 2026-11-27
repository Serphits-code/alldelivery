import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateFinancialReport } from '@/lib/reports'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const role = (session?.user as { role?: string } | undefined)?.role
    if (!session || role !== 'admin') {
      return NextResponse.json({ error: 'Acesso restrito a administradores.' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const from = searchParams.get('from')
    const to = searchParams.get('to')
    const period = searchParams.get('period')
    const channel = searchParams.get('channel')

    const report = await generateFinancialReport({ from, to, period, channel })
    return NextResponse.json(report)
  } catch (err) {
    console.error('[reports GET]', err)
    const message = err instanceof Error ? err.message : 'Erro ao gerar relatório financeiro'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
