const EventSource = require('eventsource')
const store = require('./store')
const router = require('./router')

class SSEClient {
  constructor() {
    this.es = null
    this.reconnectTimeout = null
    this.isConnected = false
    this.eventEmitter = null
  }

  setEventEmitter(emitter) {
    this.eventEmitter = emitter
  }

  connect() {
    this.disconnect()

    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (!serverUrl || !apiPassword) {
      this._updateStatus(false, 'Configurações incompletas')
      return
    }

    const root = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
    const printApiUrl = `${root}/api/print`
    const eventsUrl = `${printApiUrl}/events?password=${encodeURIComponent(apiPassword)}`

    console.log(`[SSEClient] Conectando a ${printApiUrl}/events...`)

    try {
      this.es = new EventSource(eventsUrl)

      this.es.onopen = () => {
        console.log('[SSEClient] Conexão SSE estabelecida com sucesso!')
        this.isConnected = true
        this._updateStatus(true, 'Conectado ao fluxo de eventos em tempo real')
        if (this.eventEmitter) {
          this.eventEmitter('sse-alive', {})
        }
      }

      this.es.addEventListener('order_status_changed', async (e) => {
        try {
          const data = JSON.parse(e.data)
          const order = data.order

          if (this.eventEmitter) {
            this.eventEmitter('live-orders-updated', { order, newStatus: data.newStatus })
          }

          // Se o pedido veio da sincronização local desta mesma máquina, já foi impresso na hora!
          if (order && order.fromLocalSync) {
            console.log(`[SSEClient] Pedido #${order.orderNumber} ignorado (origem local já impressa)`)
            return
          }

          if (order) {
            if (data.newStatus) {
              order.status = data.newStatus
            }
            console.log(`[SSEClient] Pedido #${order.orderNumber || order.id} (Status: ${order.status}) enviado para roteamento de impressão`)
            await router.routeAndPrintOrder(order)
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento order_status_changed:', err)
        }
      })

      this.es.addEventListener('comanda_bill_print', async (e) => {
        try {
          const data = JSON.parse(e.data)
          console.log(`[SSEClient] Pré-conta da comanda #${data.comandaNumber} recebida para impressão`)
          await router.routeAndPrintComandaBill(data)
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento comanda_bill_print:', err)
        }
      })

      this.es.addEventListener('comanda_closed', async (e) => {
        try {
          const data = JSON.parse(e.data)
          console.log(`[SSEClient] Comanda #${data.comandaNumber} fechada`)
          if (this.eventEmitter) {
            this.eventEmitter('comandas-updated', data)
            this.eventEmitter('live-orders-updated', { comandaClosed: true, comandaNumber: data.comandaNumber })
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento comanda_closed:', err)
        }
      })

      this.es.addEventListener('comanda_updated', (e) => {
        try {
          const data = JSON.parse(e.data)
          if (this.eventEmitter) {
            this.eventEmitter('comandas-updated', data)
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento comanda_updated:', err)
        }
      })

      this.es.addEventListener('delivery_status_changed', (e) => {
        try {
          const data = JSON.parse(e.data)
          if (this.eventEmitter) {
            this.eventEmitter('delivery-status-changed', data)
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento delivery_status_changed:', err)
        }
      })

      this.es.addEventListener('house_status_changed', (e) => {
        try {
          const data = JSON.parse(e.data)
          if (this.eventEmitter) {
            this.eventEmitter('house-status-changed', data)
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento house_status_changed:', err)
        }
      })

      this.es.addEventListener('cashier_closed', (e) => {
        try {
          const data = JSON.parse(e.data)
          if (this.eventEmitter) {
            this.eventEmitter('cashier-closed', data)
            this.eventEmitter('live-orders-updated', {})
          }
        } catch (err) {
          console.error('[SSEClient] Erro ao processar evento cashier_closed:', err)
        }
      })


      this.es.addEventListener('ping', () => {
        this._updateStatus(true, 'Heartbeat recebido')
        if (this.eventEmitter) {
          this.eventEmitter('sse-alive', {})
        }
      })

      this.es.onerror = (err) => {
        console.warn('[SSEClient] Conexão SSE caiu ou falhou. Reconectando em 6s...', err?.message || '')
        this.isConnected = false
        this._updateStatus(false, 'Desconectado da nuvem. Tentando reconectar...')
        this.disconnect()

        this.reconnectTimeout = setTimeout(() => {
          this.connect()
        }, 6000)
      }
    } catch (err) {
      console.error('[SSEClient] Falha ao instanciar EventSource:', err)
      this.reconnectTimeout = setTimeout(() => this.connect(), 8000)
    }
  }

  disconnect() {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout)
      this.reconnectTimeout = null
    }
    if (this.es) {
      this.es.close()
      this.es = null
    }
    this.isConnected = false
  }

  _updateStatus(connected, message = '') {
    this.isConnected = connected
    if (this.eventEmitter) {
      this.eventEmitter('sse-status-changed', {
        connected: this.isConnected,
        message,
      })
    }
  }
}

module.exports = new SSEClient()
