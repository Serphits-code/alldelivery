import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { printSSEBus } from '@/lib/print-events'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password')

  if (!password) {
    return NextResponse.json({ error: 'Senha obrigatória' }, { status: 400 })
  }

  const enabledSetting = await prisma.setting.findUnique({ where: { key: 'print_enabled' } })
  if (enabledSetting?.value !== 'true') {
    return NextResponse.json({ error: 'Impressão não está habilitada' }, { status: 403 })
  }

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  if (!passwordSetting?.value || passwordSetting.value !== password) {
    return NextResponse.json({ error: 'Senha inválida' }, { status: 401 })
  }

  const encoder = new TextEncoder()
  let unsubscribe: (() => void) | null = null
  let heartbeat: ReturnType<typeof setInterval> | null = null

  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try { controller.enqueue(encoder.encode(text)) } catch {}
      }

      // Initial ping
      send('event: ping\ndata: {}\n\n')

      // Subscribe to print events
      unsubscribe = printSSEBus.subscribe((event) => {
        send(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      })

      // Heartbeat every 25s to keep connection alive
      heartbeat = setInterval(() => {
        send('event: ping\ndata: {}\n\n')
      }, 25_000)
    },
    cancel() {
      unsubscribe?.()
      if (heartbeat) clearInterval(heartbeat)
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
