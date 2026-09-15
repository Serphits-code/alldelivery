/**
 * Print SSE Event Bus
 * In-process event emitter for printing Server-Sent Events.
 * Order status changes publish events here; the /api/print/events SSE route streams them.
 */

export type PrintSSEEvent =
  | {
      type: 'order_status_changed'
      order: Record<string, unknown>
      newStatus: string
      previousStatus: string
    }
  | {
      type: 'comanda_closed'
      comandaId: string
      comandaNumber?: number
      total?: number
      paymentMethod?: string
      orderCount?: number
      [key: string]: unknown
    }
  | {
      type: 'comanda_bill_print'
      comandaId: string
      comandaNumber?: number
      responsibleName?: string | null
      items?: any[]
      total?: number
      orderCount?: number
      printedAt?: string
      [key: string]: unknown
    }
  | {
      type: string
      [key: string]: unknown
    }


type Listener = (event: PrintSSEEvent) => void

class PrintSSEBus {
  private listeners = new Set<Listener>()

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  publish(event: PrintSSEEvent) {
    for (const fn of this.listeners) {
      try { fn(event) } catch {}
    }
  }
}

// Module-level singleton — survives across requests in the same Node.js process
const g = globalThis as typeof globalThis & { __printSSEBus?: PrintSSEBus }
if (!g.__printSSEBus) g.__printSSEBus = new PrintSSEBus()

export const printSSEBus = g.__printSSEBus
