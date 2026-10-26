const store = require('./store')
const localDb = require('./local-db')

function getPrintApiBaseUrl(serverUrl) {
  if (!serverUrl) return ''
  const root = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
  return `${root}/api/print`
}

class SyncWorker {
  constructor() {
    this.timer = null
    this.isVpsOnline = false
    this.isSyncing = false
    this.consecutiveFailures = 0
    this.lastCatalogFetch = 0
    this.eventEmitter = null
    this.currentIntervalMs = 12000
  }

  setEventEmitter(emitter) {
    this.eventEmitter = emitter
  }

  start() {
    this.runCycle()
    this._resetTimer(12000)
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  _resetTimer(intervalMs) {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.currentIntervalMs = intervalMs
    this.timer = setTimeout(async () => {
      await this.runCycle()
      // Próximo agendamento baseado no status atual
      const nextInterval = this.isVpsOnline ? 12000 : 4500
      this._resetTimer(nextInterval)
    }, intervalMs)
  }

  /**
   * Chamado quando o SSEClient recebe um ping ou evento em tempo real
   */
  notifySseAlive() {
    this.consecutiveFailures = 0
    if (!this.isVpsOnline) {
      console.log('[SyncWorker] Sinal de vida recebido via SSE. Reconectando imediatamente...')
      this._updateStatus(true, 'Conectado via streaming SSE')
      // Forçar ciclo imediato para descarregar eventuais filas pendentes
      this.runCycle()
      this._resetTimer(12000)
    }
  }

  async pingVPS() {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return false

    const printApiUrl = getPrintApiBaseUrl(serverUrl)
    const authUrl = `${printApiUrl}/auth`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)

    try {
      const res = await fetch(authUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: apiPassword }),
        signal: controller.signal,
      })
      clearTimeout(timeout)
      return res.ok
    } catch {
      clearTimeout(timeout)
      return false
    }
  }

  async runCycle(forceCatalog = false) {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (!serverUrl || !apiPassword) {
      this._updateStatus(false, 'Servidor ou senha não configurados')
      return
    }

    try {
      // 1. Verificação ultraleve de conectividade (ping rápido ~30ms)
      const isAlive = await this.pingVPS()

      if (isAlive) {
        this.consecutiveFailures = 0
        this._updateStatus(true, 'Conectado à nuvem')
      } else {
        this.consecutiveFailures++
        // Só declara offline se falhar 2 vezes consecutivas (anti-flapping/histerese)
        if (this.consecutiveFailures >= 2) {
          this._updateStatus(false, 'Tentando reconectar à nuvem...')
          return
        }
      }

      // 2. Buscar catálogo inteligente (na inicialização, a cada 5 minutos ou forçado)
      const shouldFetchCatalog = forceCatalog || (Date.now() - this.lastCatalogFetch > 5 * 60 * 1000)
      if (shouldFetchCatalog && this.isVpsOnline) {
        try {
          await this.fetchCatalog()
        } catch (catErr) {
          console.warn('[SyncWorker] Aviso ao atualizar catálogo:', catErr.message)
          // Não aborta a fila de pedidos se apenas o catálogo falhar!
        }
      }

      // 3. Despejar fila universal de contingência (criações, status e baixas)
      if (this.isVpsOnline) {
        await this.flushQueue()
      }
    } catch (err) {
      console.warn('[SyncWorker] Erro no ciclo de sincronização:', err.message)
      this.consecutiveFailures++
      if (this.consecutiveFailures >= 2) {
        this._updateStatus(false, err.message)
      }
    }
  }

  _updateStatus(online, message = '') {
    const changed = this.isVpsOnline !== online
    this.isVpsOnline = online

    const queueCount = this.getPendingCount()

    if (this.eventEmitter) {
      this.eventEmitter('vps-status-changed', {
        online: this.isVpsOnline,
        message,
        queueCount,
      })
    }

    if (changed) {
      console.log(`[SyncWorker] Status da VPS alterado: ${online ? 'ONLINE 🟢' : 'OFFLINE 🟡'} (${message})`)
      // Ajustar frequência do timer imediatamente
      this._resetTimer(online ? 12000 : 4500)
    }
  }

  getPendingCount() {
    const memQueue = store.get('offlineQueue') || []
    let dbPending = 0
    try {
      if (localDb && localDb.isInitialized) {
        const actions = localDb.getPendingActions('pending') || []
        dbPending = actions.length
      }
    } catch {}
    return Math.max(memQueue.length, dbPending)
  }

  async fetchCatalog() {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return

    const printApiUrl = getPrintApiBaseUrl(serverUrl)
    const catalogUrl = `${printApiUrl}/catalog?password=${encodeURIComponent(apiPassword)}`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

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
          deliveryZones: data.deliveryZones || [],
          updatedAt: new Date().toISOString(),
        })

        if (data.storeName) {
          store.set('storeName', data.storeName)
        }

        this.lastCatalogFetch = Date.now()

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
    this.isSyncing = true

    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    const printApiUrl = getPrintApiBaseUrl(serverUrl)

    try {
      // ==========================================
      // FASE 1: SINCRONIZAR CRIAÇÃO DE NOVOS PEDIDOS
      // ==========================================
      const memQueue = store.get('offlineQueue') || []
      const dbActions = localDb.isInitialized ? localDb.getPendingActions('pending') : []
      const dbCreateActions = dbActions.filter((a) => a.action_type === 'CREATE_ORDER')

      const ordersMap = new Map()
      memQueue.forEach((q) => {
        if (q.order) {
          const key = q.localId || q.order.localId || q.order.id
          ordersMap.set(key, { order: q.order, localId: key, memEntry: q })
        }
      })

      dbCreateActions.forEach((act) => {
        const orderData = act.payload
        const key = act.target_id || orderData?.localId || orderData?.id
        if (orderData && key && !ordersMap.has(key)) {
          ordersMap.set(key, { order: orderData, localId: key, dbActionId: act.id })
        } else if (ordersMap.has(key)) {
          ordersMap.get(key).dbActionId = act.id
        }
      })

      const pendingOrdersToSync = Array.from(ordersMap.values()).map((item) => item.order)

      if (pendingOrdersToSync.length > 0) {
        console.log(`[SyncWorker] Enviando ${pendingOrdersToSync.length} pedidos pendentes para a VPS...`)
        const syncUrl = `${printApiUrl}/sync?password=${encodeURIComponent(apiPassword)}`

        const res = await fetch(syncUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            password: apiPassword,
            orders: pendingOrdersToSync,
          }),
        })

        if (res.ok) {
          const result = await res.json()
          console.log(`[SyncWorker] Sucesso no /sync: ${result.syncedCount} pedidos processados`)

          if (result.orders && Array.isArray(result.orders)) {
            const localOrders = store.get('localOrders') || []

            result.orders.forEach((serverOrder) => {
              const refId = serverOrder.reference
              if (!refId) return

              // Atualizar no localOrders (memória)
              const match = localOrders.find((lo) => lo.localId === refId || lo.id === refId)
              if (match) {
                match.id = serverOrder.id
                match.orderNumber = serverOrder.orderNumber
                match.isLocalOffline = false
              }

              // Atualizar e remapear no SQLite
              if (localDb.isInitialized) {
                localDb.remapActionTargetId(refId, serverOrder.id)
                localDb.upsertOrder(serverOrder, 'synced')
              }
            })

            store.set('localOrders', localOrders)
          }

          // Completar ações de CREATE_ORDER no banco SQLite
          for (const item of ordersMap.values()) {
            if (item.dbActionId && localDb.isInitialized) {
              localDb.completeAction(item.dbActionId)
            }
          }

          // Esvaziar fila de memória
          store.set('offlineQueue', [])

          if (this.eventEmitter) {
            this.eventEmitter('queue-flushed', { count: result.syncedCount })
            this.eventEmitter('live-orders-updated', {})
          }
        } else {
          console.warn(`[SyncWorker] VPS retornou status ${res.status} ao sincronizar pedidos`)
        }
      }

      // ==========================================
      // FASE 2: PROCESSAR ATUALIZAÇÕES DE STATUS PENDENTES
      // ==========================================
      if (localDb.isInitialized) {
        const statusActions = localDb.getPendingActions('pending').filter((a) => a.action_type === 'UPDATE_STATUS')

        for (const act of statusActions) {
          // Se o target_id ainda for temporário e não tiver sido remapeado, tenta achar no localDb
          let targetId = act.target_id
          if (targetId.startsWith('OFFLINE-')) {
            const registered = localDb.getOrder(targetId)
            if (registered && registered.id && !registered.id.startsWith('OFFLINE-')) {
              targetId = registered.id
            } else {
              // Aguarda o pedido ser sincronizado primeiro
              continue
            }
          }

          try {
            const statusUrl = `${printApiUrl}/orders/${targetId}/status?password=${encodeURIComponent(apiPassword)}`
            const statusRes = await fetch(statusUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
              body: JSON.stringify(act.payload),
            })

            if (statusRes.ok) {
              localDb.completeAction(act.id)
              console.log(`[SyncWorker] Status do pedido ${targetId} sincronizado na VPS:`, act.payload?.status)
            } else {
              localDb.failAction(act.id, `Status ${statusRes.status}`)
            }
          } catch (stErr) {
            localDb.failAction(act.id, stErr.message)
          }
        }
      }

      // ==========================================
      // FASE 3: PROCESSAR BAIXAS RÁPIDAS (SETTLE) PENDENTES
      // ==========================================
      if (localDb.isInitialized) {
        const settleActions = localDb.getPendingActions('pending').filter((a) => a.action_type === 'SETTLE_ORDER')

        for (const act of settleActions) {
          let targetId = act.target_id
          if (targetId.startsWith('OFFLINE-')) {
            const registered = localDb.getOrder(targetId)
            if (registered && registered.id && !registered.id.startsWith('OFFLINE-')) {
              targetId = registered.id
            } else {
              continue
            }
          }

          try {
            const settleUrl = `${printApiUrl}/orders/${targetId}/settle?password=${encodeURIComponent(apiPassword)}`
            const settleRes = await fetch(settleUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
              body: JSON.stringify(act.payload),
            })

            if (settleRes.ok) {
              localDb.completeAction(act.id)
              console.log(`[SyncWorker] Baixa do pedido ${targetId} sincronizada com sucesso na VPS`)
            } else {
              localDb.failAction(act.id, `Status ${settleRes.status}`)
            }
          } catch (setErr) {
            localDb.failAction(act.id, setErr.message)
          }
        }
      }

      // ==========================================
      // FASE 4: PROCESSAR EDIÇÕES DE PEDIDOS PENDENTES
      // ==========================================
      if (localDb.isInitialized) {
        const updateActions = localDb.getPendingActions('pending').filter((a) => a.action_type === 'UPDATE_ORDER')

        for (const act of updateActions) {
          let targetId = act.target_id
          if (targetId.startsWith('OFFLINE-')) {
            const registered = localDb.getOrder(targetId)
            if (registered && registered.id && !registered.id.startsWith('OFFLINE-')) {
              targetId = registered.id
            } else {
              continue
            }
          }

          try {
            const updateUrl = `${printApiUrl}/orders/${targetId}?password=${encodeURIComponent(apiPassword)}`
            const updateRes = await fetch(updateUrl, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
              body: JSON.stringify(act.payload),
            })

            if (updateRes.ok) {
              localDb.completeAction(act.id)
              console.log(`[SyncWorker] Edição do pedido ${targetId} sincronizada com sucesso na VPS`)
            } else {
              localDb.failAction(act.id, `Status ${updateRes.status}`)
            }
          } catch (upErr) {
            localDb.failAction(act.id, upErr.message)
          }
        }
      }

      // ==========================================
      // FASE 5: PROCESSAR LIBERAÇÃO DE COMANDAS PENDENTES
      // ==========================================
      if (localDb.isInitialized) {
        const releaseActions = localDb.getPendingActions('pending').filter((a) => a.action_type === 'RELEASE_COMANDA')

        for (const act of releaseActions) {
          const comandaId = act.target_id || act.payload?.comandaId
          try {
            const relUrl = `${printApiUrl}/comandas?password=${encodeURIComponent(apiPassword)}`
            const relRes = await fetch(relUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
              body: JSON.stringify({ action: 'release', comandaId }),
            })

            if (relRes.ok) {
              localDb.completeAction(act.id)
              console.log(`[SyncWorker] Liberação da comanda ${comandaId} sincronizada com sucesso na VPS`)
            } else {
              localDb.failAction(act.id, `Status ${relRes.status}`)
            }
          } catch (relErr) {
            localDb.failAction(act.id, relErr.message)
          }
        }
      }

      // Notificar atualização de pedidos caso tenha havido ações processadas
      if (this.eventEmitter) {
        this.eventEmitter('live-orders-updated', {})
      }
    } catch (err) {
      console.warn('[SyncWorker] Falha durante o processamento da fila universal:', err.message)
    } finally {
      this.isSyncing = false
    }
  }
}

module.exports = new SyncWorker()
