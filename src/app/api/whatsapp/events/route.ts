import { NextResponse } from 'next/server'
import { sseBus } from '@/lib/sse-events'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const enc = new TextEncoder()
  let unsubscribe: (() => void) | null = null
  let heartbeatId: ReturnType<typeof setInterval> | null = null
  let closed = false

  const stream = new ReadableStream({
    start(controller) {
      const send = (line: string) => {
        if (closed) return
        try {
          controller.enqueue(enc.encode(line))
        } catch {
          close()
        }
      }

      const close = () => {
        if (closed) return
        closed = true
        if (heartbeatId) clearInterval(heartbeatId)
        if (unsubscribe) unsubscribe()
        try { controller.close() } catch {}
      }

      // Initial ping
      send('event: ping\ndata: {}\n\n')

      // Subscribe to new events from webhook
      unsubscribe = sseBus.subscribe((event) => {
        send(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      })

      // Heartbeat every 25s to keep the connection alive through NGINX
      heartbeatId = setInterval(() => {
        send('event: ping\ndata: {}\n\n')
      }, 25_000)
    },
    cancel() {
      closed = true
      if (heartbeatId) clearInterval(heartbeatId)
      if (unsubscribe) unsubscribe()
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // disables NGINX proxy buffering
    },
  })
}

