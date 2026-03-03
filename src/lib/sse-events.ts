/**
 * SSE Event Bus
 * Simple in-process event emitter for Server-Sent Events.
 * The webhook posts events here; the /api/whatsapp/events SSE route streams them.
 */

export type SSEEvent =
  | { type: 'new_message'; contactId: string; fromMe: boolean }
  | { type: 'contact_update'; contactId: string }
  | { type: 'connection_update'; status: string }

type Listener = (event: SSEEvent) => void

class SSEBus {
  private listeners = new Set<Listener>()

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  publish(event: SSEEvent) {
    for (const fn of this.listeners) {
      try { fn(event) } catch {}
    }
  }
}

// Module-level singleton — survives across requests in the same Node.js process
const g = globalThis as typeof globalThis & { __sseBus?: SSEBus }
if (!g.__sseBus) g.__sseBus = new SSEBus()

export const sseBus = g.__sseBus
