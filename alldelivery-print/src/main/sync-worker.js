const store = require('./store')

class SyncWorker {
  constructor() {
    this.timer = null
    this.isVpsOnline = false
    this.isSyncing = false
    this.eventEmitter = null
  }

  setEventEmitter(emitter) {
    this.eventEmitter = emitter
  }

  start() {
    this.runCycle()
    this.timer = setInterval(() => {
      this.runCycle()
    }, 12000)
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  async runCycle() {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (!serverUrl || !apiPassword) {
      this._updateStatus(false, 'Servidor ou senha não configurados')
      return
    }

    try {
      // 1. Verificar conexão e buscar catálogo
      await this.fetchCatalog()

      // 2. Despejar fila offline se houver itens pendentes
      await this.flushQueue()

      this._updateStatus(true, 'Conectado à nuvem')
    } catch (err) {
      this._updateStatus(false, err.message)
    }
  }

  _updateStatus(online, message = '') {
    const changed = this.isVpsOnline !== online
    this.isVpsOnline = online

    if (this.eventEmitter) {
      this.eventEmitter('vps-status-changed', {
        online: this.isVpsOnline,
        message,
        queueCount: (store.get('offlineQueue') || []).length,
      })
    }
  }

  async fetchCatalog() {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return

    // Garantir formato da URL
    const baseUrl = serverUrl.replace(/\/+$/, '')
    const catalogUrl = `${baseUrl}/catalog?password=${encodeURIComponent(apiPassword)}`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 6000)

    try {
      const res = await fetch(catalogUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      clearTimeout(timeout)

      if (!res.ok) {
        throw new Error(`Servidor retornou status ${res.status}`)
      }

      const data = await res.json()
      if (data.ok) {
        store.set('cachedCatalog', {
          categories: data.categories || [],
          products: data.products || [],
          comandas: data.comandas || [],
          updatedAt: new Date().toISOString(),
        })

        if (data.storeName) {
          store.set('storeName', data.storeName)
        }

        if (this.eventEmitter) {
          this.eventEmitter('catalog-updated', data)
        }
      }
    } catch (err) {
      clearTimeout(timeout)
      throw err
    }
  }

  async flushQueue() {
    if (this.isSyncing) return
    const queue = store.get('offlineQueue') || []
    if (queue.length === 0) return

    this.isSyncing = true
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    const baseUrl = serverUrl.replace(/\/+$/, '')
    const syncUrl = `${baseUrl}/sync?password=${encodeURIComponent(apiPassword)}`

    try {
      // Enviar pedidos pendentes em lote
      const ordersToSync = queue.map((q) => q.order)

      const res = await fetch(syncUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: apiPassword,
          orders: ordersToSync,
        }),
      })

      if (!res.ok) {
        throw new Error(`Erro de sincronização: ${res.status}`)
      }

      const result = await res.json()
      if (result.ok) {
        console.log(`[SyncWorker] Sincronizados com sucesso: ${result.syncedCount} pedidos`)
        // Atualizar pedidos locais com o número oficial do banco
        if (result.orders && result.orders.length > 0) {
          const localOrders = store.get('localOrders') || []
          result.orders.forEach((serverOrder) => {
            const match = localOrders.find((lo) => lo.localId === serverOrder.reference || lo.id === serverOrder.reference)
            if (match) {
              match.id = serverOrder.id
              match.orderNumber = serverOrder.orderNumber
            }
          })
          store.set('localOrders', localOrders)
        }

        // Esvaziar fila
        store.set('offlineQueue', [])

        if (this.eventEmitter) {
          this.eventEmitter('queue-flushed', { count: result.syncedCount })
          this.eventEmitter('live-orders-updated', {})
        }
      }
    } catch (err) {
      console.warn('[SyncWorker] Falha ao enviar fila offline para a VPS:', err.message)
    } finally {
      this.isSyncing = false
    }
  }
}

module.exports = new SyncWorker()
