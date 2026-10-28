const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron')
const path = require('path')
const store = require('./store')
const printerManager = require('./printer-manager')
const {
  formatReceiptHTML,
  formatCashierOpenHTML,
  formatCashierTransactionHTML,
  formatCashierCloseHTML,
} = require('./receipt-formatter')
const router = require('./router')
const localServer = require('./local-server')
const syncWorker = require('./sync-worker')
const sseClient = require('./sse-client')
const trayManager = require('./tray')
const localDb = require('./local-db')

let mainWindow = null
app.isQuitting = false

// Configurar auto-iniciar no login do Windows se configurado
if (process.platform === 'win32') {
  app.setLoginItemSettings({
    openAtLogin: store.get('autoStartWithSystem', true),
    path: app.getPath('exe'),
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 920,
    minHeight: 640,
    title: 'AllDelivery Print — Sistema de Impressão e Ponte Local',
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    icon: path.join(__dirname, '../../assets/icon.png'),
  })

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))

  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault()
      mainWindow.hide()
      return false
    }
  })

  // Atalho de desenvolvimento: F12 abre DevTools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' && input.type === 'keyDown') {
      mainWindow.webContents.toggleDevTools()
    }
  })

  // Redireciona links externos para o navegador padrão
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    require('electron').shell.openExternal(url)
    return { action: 'deny' }
  })

  trayManager.init(mainWindow)
}

// IPC para confirm nativo que preserva o foco da janela principal
ipcMain.handle('show-confirm', async (event, message) => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    buttons: ['Cancelar', 'Confirmar'],
    defaultId: 1,
    cancelId: 0,
    title: 'Confirmação',
    message: String(message || 'Tem certeza?'),
  })
  mainWindow.focus()
  mainWindow.webContents.focus()
  return result.response === 1
})

app.whenReady().then(async () => {
  try {
    await localDb.init()
  } catch (dbErr) {
    console.error('[Main] Falha ao inicializar SQLite localDb:', dbErr.message)
  }

  createWindow()

  const broadcastToRenderer = (channel, data) => {
    if (channel === 'delivery-status-changed' && data) {
      if (typeof data.enabled !== 'undefined') {
        store.set('isDeliveryOpen', Boolean(data.enabled))
      }
    }
    if (channel === 'house-status-changed' && data) {
      if (typeof data.enabled !== 'undefined') {
        store.set('isHouseOpen', Boolean(data.enabled))
      }
    }
    if (channel === 'cashier-closed' && data) {
      if (data.closedAt) {
        store.set('cashier_last_closed_at', data.closedAt)
      }
      store.set('localOrders', [])
    }
    if (channel === 'comandas-updated' || channel === 'live-orders-updated') {
      try {
        localServer.broadcastEvent(
          channel === 'comandas-updated' ? 'comanda_updated' : 'order_status_changed',
          data || {}
        )
      } catch {}
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data)
    }
  }

  router.setEventEmitter(broadcastToRenderer)
  localServer.setEventEmitter(broadcastToRenderer)
  syncWorker.setEventEmitter((channel, data) => {
    broadcastToRenderer(channel, data)
    if (channel === 'vps-status-changed') {
      trayManager.updateStatus(data.online ? '🟢 Conectado à Nuvem' : '🟡 Modo Local / Offline')
    }
  })
  sseClient.setEventEmitter((channel, data) => {
    if (channel === 'sse-alive') {
      syncWorker.notifySseAlive()
      return
    }
    broadcastToRenderer(channel, data)
  })

  // Iniciar servidor ponte local
  localServer.setSyncWorker(syncWorker)
  const port = store.get('localServerPort', 3333)
  await localServer.start(port)

  // Iniciar sincronizador de catálogo e fila offline
  syncWorker.start()

  // Conectar stream de eventos SSE se houver credenciais salvas
  if (store.get('serverUrl') && store.get('apiPassword')) {
    sseClient.connect()
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    } else {
      mainWindow.show()
    }
  })
})

app.on('before-quit', () => {
  app.isQuitting = true
  localServer.stop()
  syncWorker.stop()
  sseClient.disconnect()
})

// ==========================================
// IPC HANDLERS
// ==========================================

ipcMain.handle('get-config', async () => {
  return {
    serverUrl: store.get('serverUrl', ''),
    apiPassword: store.get('apiPassword', ''),
    storeName: store.get('storeName', 'Delícias da Quiteira'),
    localServerPort: store.get('localServerPort', 3333),
    autoStartWithSystem: store.get('autoStartWithSystem', true),
    cards: store.get('cards', []),
    cachedCatalog: store.get('cachedCatalog', { categories: [], products: [], comandas: [] }),
    offlineQueue: store.get('offlineQueue', []),
    printLogs: store.get('printLogs', []),
    preferredAdapterIp: store.get('preferredAdapterIp', ''),
  }
})

ipcMain.handle('save-config', async (event, newConfig) => {
  if (newConfig.serverUrl !== undefined) store.set('serverUrl', newConfig.serverUrl)
  if (newConfig.apiPassword !== undefined) store.set('apiPassword', newConfig.apiPassword)
  if (newConfig.storeName !== undefined) store.set('storeName', newConfig.storeName)
  if (newConfig.localServerPort !== undefined) store.set('localServerPort', newConfig.localServerPort)
  if (newConfig.autoStartWithSystem !== undefined) {
    store.set('autoStartWithSystem', newConfig.autoStartWithSystem)
    if (process.platform === 'win32') {
      app.setLoginItemSettings({ openAtLogin: !!newConfig.autoStartWithSystem })
    }
  }

  // Se URL ou senha mudaram, reconectar
  if (newConfig.serverUrl !== undefined || newConfig.apiPassword !== undefined) {
    sseClient.connect()
    syncWorker.runCycle()
  }

  return { ok: true }
})

ipcMain.handle('save-cards', async (event, cards) => {
  store.set('cards', cards || [])
  return { ok: true }
})

ipcMain.handle('get-printers', async () => {
  return printerManager.getPrinters(mainWindow)
})

ipcMain.handle('test-print-card', async (event, card) => {
  try {
    const storeName = store.get('storeName', 'Delícias da Quiteira')
    await printerManager.testPrintCard(card, storeName)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('sync-now', async () => {
  try {
    await syncWorker.runCycle()
    return {
      ok: true,
      online: syncWorker.isVpsOnline,
      queueCount: (store.get('offlineQueue') || []).length,
      cachedCatalog: store.get('cachedCatalog'),
    }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-local-info', async () => {
  return localServer.getInfo()
})

ipcMain.handle('get-network-adapters', async () => {
  return localServer.getAvailableAdapters()
})

ipcMain.handle('select-network-adapter', async (event, ip) => {
  return localServer.switchAdapter(ip)
})

// ==========================================
// PEDIDOS EM TEMPO REAL & REIMPRESSÃO
// ==========================================

ipcMain.handle('get-live-orders', async () => {
  try {
    let vpsOrders = []
    let lastClosedAt = store.get('cashier_last_closed_at') || store.get('delivery_last_closed_at') || null
    let isDeliveryOpen = store.get('isDeliveryOpen')
    let isHouseOpen = store.get('isHouseOpen')
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (serverUrl && apiPassword) {
      try {
        const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
        
        // Consultar status real do caixa, casa e delivery
        try {
          const cRes = await fetch(`${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`, {
            headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
          })
          if (cRes.ok) {
            const cData = await cRes.json()
            if (typeof cData.deliveryEnabled !== 'undefined') {
              isDeliveryOpen = cData.deliveryEnabled
              store.set('isDeliveryOpen', isDeliveryOpen)
            }
            if (typeof cData.houseEnabled !== 'undefined') {
              isHouseOpen = cData.houseEnabled
              store.set('isHouseOpen', isHouseOpen)
            }
            if (cData.cashierLastClosedAt) {
              lastClosedAt = cData.cashierLastClosedAt
              store.set('cashier_last_closed_at', lastClosedAt)
            }
          }
        } catch (ce) {
          // Fallback consulta delivery antigo
          try {
            const dRes = await fetch(`${rootUrl}/api/print/delivery?password=${encodeURIComponent(apiPassword)}`, {
              headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
            })
            if (dRes.ok) {
              const dData = await dRes.json()
              if (typeof dData.enabled !== 'undefined') {
                isDeliveryOpen = dData.enabled
                store.set('isDeliveryOpen', isDeliveryOpen)
              }
            }
          } catch {}
        }

        const baseUrl = serverUrl.replace(/\/+$/, '')
        const ordersUrl = `${baseUrl}/orders?password=${encodeURIComponent(apiPassword)}`
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 6000)
        
        const res = await fetch(ordersUrl, {
          headers: {
            'x-api-password': apiPassword,
            'Accept': 'application/json',
          },
          signal: controller.signal,
        })
        clearTimeout(timeout)

        if (res.ok) {
          vpsOrders = await res.json()
        } else {
          // Fallback se a serverUrl não tiver /api/print
          const fallbackUrl = `${rootUrl}/api/print/orders?password=${encodeURIComponent(apiPassword)}`
          const fRes = await fetch(fallbackUrl, {
            headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
          })
          if (fRes.ok) {
            vpsOrders = await fRes.json()
          }
        }
      } catch (ve) {
        console.warn('Erro ao buscar pedidos na VPS:', ve.message)
      }
    }

    // Pedidos locais e fila de contingência (pedidos locais continuam mesmo com delivery fechado!)
    const queue = store.get('offlineQueue') || []
    let storedLocals = store.get('localOrders') || []

    // Filtrar pedidos locais que foram criados antes do último fechamento de delivery
    if (lastClosedAt) {
      const closedTime = new Date(lastClosedAt).getTime()
      storedLocals = storedLocals.filter((lo) => {
        const orderTime = new Date(lo.createdAt || lo.created_at || 0).getTime()
        return orderTime >= closedTime
      })
      store.set('localOrders', storedLocals)
    }

    const localOrders = [
      ...storedLocals,
      ...queue
        .filter((q) => {
          if (!lastClosedAt) return true
          const qTime = new Date(q.order?.createdAt || q.addedAt || 0).getTime()
          return qTime >= new Date(lastClosedAt).getTime()
        })
        .map((q) => ({ ...q.order, isLocalOffline: true })),
    ]

    // Mesclar sem duplicatas, dando precedência para pedidos locais com baixas/atualizações mais recentes
    const localOrdersMap = new Map()
    localOrders.forEach((lo) => {
      if (lo.id) localOrdersMap.set(lo.id, lo)
      if (lo.localId) localOrdersMap.set(lo.localId, lo)
    })

    const mergedVpsOrders = vpsOrders.map((vo) => {
      const localMatch = localOrdersMap.get(vo.id) || (vo.reference ? localOrdersMap.get(vo.reference) : null)
      if (localMatch) {
        // Se a versão local tiver sido baixada ou modificada após o status da VPS
        if (localMatch.settled || localMatch.status === 'entregue' || (localMatch.updatedAt && new Date(localMatch.updatedAt) > new Date(vo.updatedAt || vo.createdAt || 0))) {
          return { ...vo, ...localMatch }
        }
      }
      return vo
    })

    const mergedVpsIds = new Set(mergedVpsOrders.map((o) => o.id))
    const uniqueLocals = localOrders.filter((lo) => !mergedVpsIds.has(lo.id) && !mergedVpsIds.has(lo.localId))

    const allOrders = [...uniqueLocals, ...mergedVpsOrders]
    // Ordenar sempre o mais recente em cima, o mais antigo em baixo
    allOrders.sort((a, b) => {
      const timeA = new Date(a.createdAt || a.created_at || 0).getTime()
      const timeB = new Date(b.createdAt || b.created_at || 0).getTime()
      return timeB - timeA
    })

    return {
      ok: true,
      orders: allOrders,
    }

  } catch (e) {
    return { ok: false, error: e.message, orders: [] }
  }
})

ipcMain.handle('update-order-status', async (event, orderId, newStatus) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    let syncedOnVps = false

    if (serverUrl && apiPassword) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
      const printApiUrl = `${rootUrl}/api/print`
      try {
        const res = await fetch(`${printApiUrl}/orders/${orderId}/status?password=${encodeURIComponent(apiPassword)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
          body: JSON.stringify({ status: newStatus }),
        })
        if (res.ok) {
          syncedOnVps = true
        }
      } catch (e) {
        console.warn('Falha no update-order-status via print API:', e.message)
      }
    }

    // Atualizar localmente no cache da sessão
    const localOrders = store.get('localOrders') || []
    const target = localOrders.find((o) => o.id === orderId || o.localId === orderId)
    const now = new Date().toISOString()
    if (target) {
      target.status = newStatus
      target.updatedAt = now
      if (newStatus === 'em_preparo') target.preparedAt = now
      if (newStatus === 'em_rota') target.sentAt = now
      if (newStatus === 'pronto_retirada') target.readyForPickupAt = now
      if (newStatus === 'entregue') target.deliveredAt = now
      store.set('localOrders', localOrders)
    }

    // Atualizar no banco SQLite permanente e enfileirar ação se não sincronizou
    if (localDb.isInitialized) {
      localDb.updateOrderStatus(orderId, newStatus)
      if (!syncedOnVps) {
        localDb.addPendingAction('UPDATE_STATUS', orderId, { status: newStatus })
        syncWorker.runCycle().catch(() => {})
      }
    }

    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('reprint-receipt', async (event, order) => {
  try {
    await router.routeAndPrintOrder(order, { forceReprint: true })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('update-order', async (event, orderId, orderData) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (serverUrl && apiPassword) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
      try {
        const res = await fetch(`${rootUrl}/api/print/orders/${orderId}?password=${encodeURIComponent(apiPassword)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
          body: JSON.stringify(orderData),
        })
        if (res.ok) {
          const updated = await res.json()
          // Atualiza também se existir no cache local localOrders
          const localOrders = store.get('localOrders') || []
          const matchIndex = localOrders.findIndex((o) => o.id === orderId || o.localId === orderId)
          if (matchIndex !== -1) {
            localOrders[matchIndex] = { ...localOrders[matchIndex], ...updated, updatedAt: new Date().toISOString() }
            store.set('localOrders', localOrders)
          }

          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('live-orders-updated', { order: updated })
            if (updated.comandaId) {
              mainWindow.webContents.send('comandas-updated', { comandaId: updated.comandaId })
            }
          }
          if (updated.comandaId) {
            try {
              localServer.broadcastEvent('comanda_updated', { comandaId: updated.comandaId })
            } catch {}
          }
          return { ok: true, order: updated }
        }
      } catch (err) {
        console.warn('Erro ao atualizar pedido na VPS:', err.message)
      }
    }

    // Atualização local e enfileiramento de contingência para nuvem
    if (localDb.isInitialized) {
      localDb.addPendingAction('UPDATE_ORDER', orderId, orderData)
      if (syncWorker) syncWorker.runCycle().catch(() => {})
    }

    const localOrders = store.get('localOrders') || []
    const target = localOrders.find((o) => o.id === orderId || o.localId === orderId)
    if (target) {
      Object.assign(target, orderData, { updatedAt: new Date().toISOString() })
      store.set('localOrders', localOrders)
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('live-orders-updated', { order: target })
      }
      return { ok: true, order: target }
    }

    return { ok: true }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('settle-quick-order', async (event, orderId, payload) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    let syncedOnVps = false
    let settledOrder = null

    if (serverUrl && apiPassword) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
      const printApiUrl = `${rootUrl}/api/print`
      try {
        const res = await fetch(`${printApiUrl}/orders/${orderId}/settle?password=${encodeURIComponent(apiPassword)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
          body: JSON.stringify(payload),
        })
        if (res.ok) {
          const data = await res.json()
          settledOrder = data.order || {}
          syncedOnVps = true
        }
      } catch (err) {
        console.warn('Erro ao dar baixa via print API:', err.message)
      }
    }

    // Atualizar no cache da sessão
    const localOrders = store.get('localOrders') || []
    const target = localOrders.find((o) => o.id === orderId || o.localId === orderId)
    const now = new Date().toISOString()
    if (target) {
      target.status = 'entregue'
      target.deliveredAt = (settledOrder && settledOrder.deliveredAt) || now
      if (payload.paymentMethod) target.paymentMethod = payload.paymentMethod
      if (payload.changeFor) target.changeFor = payload.changeFor
      target.settled = true
      target.settledPayments = payload.payments
      target.updatedAt = now
      store.set('localOrders', localOrders)
    }

    // Atualizar no banco SQLite permanente e enfileirar caso não tenha sincronizado
    if (localDb.isInitialized) {
      localDb.updateOrderStatus(orderId, 'entregue', {
        settled: true,
        payments: payload.payments,
        paymentMethod: payload.paymentMethod,
        changeFor: payload.changeFor,
      })

      if (!syncedOnVps) {
        localDb.addPendingAction('SETTLE_ORDER', orderId, payload)
        syncWorker.runCycle().catch(() => {})
      }
    }

    const finalOrder = settledOrder || target || { id: orderId, status: 'entregue', settled: true }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('live-orders-updated', { order: finalOrder })
    }

    return { ok: true, order: finalOrder }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('get-historical-orders', async (event, filters) => {
  try {
    if (!localDb.isInitialized) return []
    return localDb.queryHistoricalOrders(filters || {})
  } catch (err) {
    console.error('[Main] Erro ao consultar pedidos históricos:', err.message)
    return []
  }
})

ipcMain.handle('print-order-direct', async (event, order, printerName, paperWidth = '80mm') => {
  try {
    const storeName = store.get('storeName', 'AllDelivery')
    const htmlContent = formatReceiptHTML({
      title: 'PEDIDO',
      order: order,
      items: order.items || [],
      storeName: storeName,
      paperWidth: paperWidth,
      showPrices: true,
    })

    const res = await printerManager.printHTML({
      printerName: printerName || '',
      htmlContent: htmlContent,
      paperWidth: paperWidth,
      copies: 1,
    })

    return { ok: true, ...res }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

// ==========================================
// PEDIDO RÁPIDO (LANÇAMENTO NO ELECTRON)
// ==========================================

ipcMain.handle('submit-quick-order', async (event, orderData) => {
  try {
    const offlineSeq = (store.get('offlineCounter') || 0) + 1
    store.set('offlineCounter', offlineSeq)
    const localId = `OFFLINE-${Date.now()}-${String(offlineSeq).padStart(3, '0')}`

    const roundMoney = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100

    let subtotal = 0
    orderData.items.forEach((it) => {
      let unit = roundMoney(it.unitPrice || it.price || 0)
      let extras = 0
      if (it.extras && it.extras.length > 0) {
        it.extras.forEach((ex) => {
          extras = roundMoney(extras + (Number(ex.price ?? ex.priceSnapshot ?? 0) * Number(ex.quantity || 1)))
        })
      }
      const lineTotal = roundMoney((unit + extras) * Number(it.quantity || 1))
      subtotal = roundMoney(subtotal + lineTotal)
    })

    const total = roundMoney(subtotal + Number(orderData.deliveryFee || 0))

    const cachedCatalog = store.get('cachedCatalog') || {}
    const enrichedItems = (orderData.items || []).map((it) => {
      const pId = it.productId || it.product?.id
      const foundProd = (cachedCatalog.products || []).find((p) => p.id === pId)
      const unit = roundMoney(it.unitPrice || it.price || 0)
      let extras = 0
      if (it.extras && it.extras.length > 0) {
        it.extras.forEach((ex) => {
          extras = roundMoney(extras + (Number(ex.price ?? ex.priceSnapshot ?? 0) * Number(ex.quantity || 1)))
        })
      }
      const itemTotal = roundMoney((unit + extras) * Number(it.quantity || 1))
      return {
        ...it,
        productId: pId,
        unitPrice: unit,
        totalPrice: itemTotal,
        categoryId: it.categoryId || foundProd?.categoryId,
        product: {
          id: pId,
          name: it.product?.name || it.name || foundProd?.name || 'Item',
          categoryId: it.categoryId || foundProd?.categoryId,
          category: it.product?.category || foundProd?.category,
        },
      }
    })

    const fullOrder = {
      ...orderData,
      localId,
      id: localId,
      localSeq: offlineSeq,
      displayId: `OFF-${String(offlineSeq).padStart(3, '0')}`,
      orderNumber: null,
      customerName: orderData.customerName || (orderData.type === 'delivery' ? 'Cliente Delivery' : 'Balcão'),
      customerPhone: orderData.customerPhone || null,
      customerAddress: orderData.customerAddress || null,
      addressNumber: orderData.addressNumber || null,
      reference: orderData.reference || null,
      customerLat: orderData.customerLat || null,
      customerLng: orderData.customerLng || null,
      deliveryZoneId: orderData.deliveryZoneId || null,
      deliveryFee: roundMoney(Number(orderData.deliveryFee || 0)),
      type: orderData.type || 'retirada',
      status: 'em_preparo',
      items: enrichedItems,
      changeFor: orderData.changeFor ? Number(orderData.changeFor) : null,
      subtotal,
      total,
      createdAt: new Date().toISOString(),
      operatorName: orderData.operatorName || store.get('current_operator')?.name || null,
      userId: orderData.userId || store.get('current_operator')?.id || null,
      cashierSessionId: orderData.cashierSessionId || store.get('current_cashier_session')?.id || null,
    }

    // Tentar sincronização rápida com a VPS para obter o orderNumber oficial do banco antes de imprimir
    let isAlreadySynced = false
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (serverUrl && apiPassword) {
      try {
        const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 2500)
        const syncRes = await fetch(`${rootUrl}/api/print/sync?password=${encodeURIComponent(apiPassword)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
          body: JSON.stringify({ password: apiPassword, order: fullOrder }),
          signal: controller.signal,
        })
        clearTimeout(timeout)
        if (syncRes.ok) {
          const syncData = await syncRes.json()
          if (syncData.orders && syncData.orders.length > 0) {
            const officialOrder = syncData.orders[0]
            fullOrder.id = officialOrder.id
            fullOrder.orderNumber = officialOrder.orderNumber
            isAlreadySynced = true
          }
        }
      } catch (err) {
        console.log('VPS não respondeu imediatamente, seguindo como pedido offline:', err.message)
      }
    }

    // 1. Imprimir respeitando as regras de status dos cards
    if (orderData.autoPrint !== false) {
      try {
        await router.routeAndPrintOrder(fullOrder, { forceReprint: false })
      } catch (pe) {
        console.warn('Erro ao imprimir pedido rápido:', pe.message)
      }
    }

    // 2. Salvar na fila offline apenas se ainda não foi sincronizado
    if (!isAlreadySynced) {
      const queue = store.get('offlineQueue') || []
      queue.push({
        localId,
        order: fullOrder,
        addedAt: new Date().toISOString(),
        synced: false,
      })
      store.set('offlineQueue', queue)
    }

    // Gravar no SQLite permanente (histórico e ação pendente)
    if (localDb.isInitialized) {
      localDb.upsertOrder(fullOrder, isAlreadySynced ? 'synced' : 'pending')
      if (!isAlreadySynced) {
        localDb.addPendingAction('CREATE_ORDER', localId, fullOrder)
      }
    }

    // 3. Salvar no histórico de pedidos locais
    const localOrders = store.get('localOrders') || []
    localOrders.unshift(fullOrder)
    if (localOrders.length > 200) localOrders.pop()
    store.set('localOrders', localOrders)

    // Notificar o renderer para atualizar a tela de pedidos na hora
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('live-orders-updated', { order: fullOrder })
    }

    // 4. Se não sincronizou ainda, pedir ao syncWorker para tentar
    if (!isAlreadySynced && syncWorker) {
      syncWorker.flushQueue().catch(() => {})
    }

    return { ok: true, order: fullOrder }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('get-delivery-zones', async () => {
  try {
    const cached = store.get('cachedCatalog') || {}
    if (cached.deliveryZones && cached.deliveryZones.length > 0) {
      return { ok: true, zones: cached.deliveryZones }
    }
    const serverUrl = store.get('serverUrl')
    if (serverUrl) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const res = await fetch(`${rootUrl}/api/public/delivery-zones`)
      if (res.ok) {
        const data = await res.json()
        const zones = Array.isArray(data) ? data : (data.zones || [])
        cached.deliveryZones = zones
        store.set('cachedCatalog', cached)
        return { ok: true, zones }
      }
    }
    return { ok: true, zones: cached.deliveryZones || [] }
  } catch (e) {
    const cached = store.get('cachedCatalog') || {}
    return { ok: false, error: e.message, zones: cached.deliveryZones || [] }
  }
})

ipcMain.handle('get-city-coords', async () => {
  try {
    const serverUrl = store.get('serverUrl')
    if (serverUrl) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const res = await fetch(`${rootUrl}/api/public/city`)
      if (res.ok) {
        const data = await res.json()
        const lat = parseFloat(data.lat)
        const lng = parseFloat(data.lng)
        if (!isNaN(lat) && !isNaN(lng)) {
          return { ok: true, lat, lng, cityName: data.city_name, cityState: data.city_state }
        }
      }
    }
    return { ok: true, lat: -8.485794, lng: -36.236579, cityName: 'Cachoeirinha', cityState: 'PE' }
  } catch (e) {
    return { ok: true, lat: -8.485794, lng: -36.236579, error: e.message }
  }
})

ipcMain.handle('geocode-address', async (event, address) => {
  try {
    const serverUrl = store.get('serverUrl')
    if (serverUrl) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const res = await fetch(`${rootUrl}/api/public/geocode?address=${encodeURIComponent(address)}`)
      if (res.ok) {
        const data = await res.json()
        if (data && data.lat && data.lng) {
          return { ok: true, lat: parseFloat(data.lat), lng: parseFloat(data.lng), display: data.display || address }
        }
      }
      const err = await res.json().catch(() => ({}))
      return { ok: false, error: err.error || 'Endereço não localizado' }
    }
    return { ok: false, error: 'Servidor indisponível' }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('check-delivery-zone-coords', async (event, lat, lng) => {
  try {
    const nLat = parseFloat(lat)
    const nLng = parseFloat(lng)
    if (isNaN(nLat) || isNaN(nLng)) {
      return { ok: false, found: false, error: 'Coordenadas inválidas' }
    }

    const serverUrl = store.get('serverUrl')
    if (serverUrl) {
      try {
        const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 3000)
        const res = await fetch(`${rootUrl}/api/public/delivery-zone?lat=${nLat}&lng=${nLng}`, { signal: controller.signal })
        clearTimeout(timeout)
        if (res.ok) {
          const data = await res.json()
          return { ok: true, found: !!data.found, zone: data.zone || null, message: data.message }
        }
      } catch (err) {
        // Fallback local abaixo
      }
    }

    // Fallback: calcular zona via polígonos em cachedCatalog.deliveryZones
    const cached = store.get('cachedCatalog') || {}
    const zones = cached.deliveryZones || []
    for (const z of zones) {
      if (!z.geometry) continue
      try {
        const poly = JSON.parse(z.geometry)
        if (!Array.isArray(poly) || poly.length < 3) continue
        let inside = false
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i]
          const [xj, yj] = poly[j]
          const intersect = ((yi > nLat) !== (yj > nLat)) && (nLng < ((xj - xi) * (nLat - yi)) / (yj - yi) + xi)
          if (intersect) inside = !inside
        }
        if (inside) {
          return {
            ok: true,
            found: true,
            zone: { id: z.id, name: z.name, fee: Number(z.fee || 0) },
          }
        }
      } catch (pe) {
        continue
      }
    }

    return { ok: true, found: false, message: 'Fora da área de entrega' }
  } catch (e) {
    return { ok: false, found: false, error: e.message }
  }
})

ipcMain.handle('customer-lookup', async (event, phone) => {
  try {
    const cleanPhone = String(phone || '').replace(/\D/g, '')
    if (!cleanPhone || cleanPhone.length < 8) {
      return { ok: true, found: false }
    }
    const serverUrl = store.get('serverUrl')
    if (serverUrl) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const res = await fetch(`${rootUrl}/api/public/customer-lookup?phone=${encodeURIComponent(cleanPhone)}`)
      if (res.ok) {
        const data = await res.json()
        return data
      }
    }
    // Fallback: busca em pedidos locais
    const localOrders = store.get('localOrders') || []
    const match = localOrders.find((o) => String(o.customerPhone || '').replace(/\D/g, '').endsWith(cleanPhone.slice(-8)))
    if (match) {
      return {
        ok: true,
        found: true,
        customerName: match.customerName || null,
        recentAddresses: match.customerAddress ? [{
          address: match.customerAddress,
          number: match.addressNumber || '',
          reference: match.reference || '',
          lat: match.customerLat || null,
          lng: match.customerLng || null,
        }] : [],
      }
    }
    return { ok: true, found: false }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

ipcMain.handle('open-external-url', async (event, url) => {
  try {
    if (url && typeof url === 'string') {
      await shell.openExternal(url)
      return { ok: true }
    }
    return { ok: false, error: 'URL inválida' }
  } catch (e) {
    return { ok: false, error: e.message }
  }
})

// ==========================================
// GESTÃO DE COMANDAS / MESAS NO ELECTRON
// ==========================================

ipcMain.handle('get-comandas', async () => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (!serverUrl || !apiPassword) {
      return { ok: false, error: 'Configurações de conexão incompletas' }
    }

    const baseUrl = serverUrl.replace(/\/+$/, '')
    let fetchUrl = `${baseUrl}/comandas?password=${encodeURIComponent(apiPassword)}`
    
    let res
    try {
      res = await fetch(fetchUrl, {
        headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
      })
    } catch (e) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      fetchUrl = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`
      res = await fetch(fetchUrl, {
        headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
      })
    }

    if (!res || !res.ok) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const fallbackUrl = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`
      res = await fetch(fallbackUrl, {
        headers: { 'x-api-password': apiPassword, 'Accept': 'application/json' },
      })
    }

    if (!res.ok) {
      return { ok: false, error: `Erro na resposta do servidor: status ${res.status}` }
    }

    const comandas = await res.json()
    return { ok: true, comandas }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('print-comanda-bill', async (event, comandaData) => {
  try {
    let billData = comandaData

    if (typeof comandaData === 'string' || !comandaData.items) {
      const comandaId = typeof comandaData === 'string' ? comandaData : comandaData.id
      const serverUrl = store.get('serverUrl')
      const apiPassword = store.get('apiPassword')
      if (serverUrl && apiPassword) {
        const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
        try {
          await fetch(`${rootUrl}/api/admin/comandas/${comandaId}/print-bill`, {
            method: 'POST',
            headers: { 'Accept': 'application/json' },
          })
        } catch (e) {
          console.warn('Falha ao chamar print-bill na VPS:', e.message)
        }
      }
      return { ok: true }
    }

    await router.routeAndPrintComandaBill(billData)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('close-comanda', async (event, payload) => {
  try {
    const { comandaId, paymentMethod = 'dinheiro', changeFor, payments } = payload
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')

    if (!serverUrl || !apiPassword) {
      return { ok: false, error: 'Configurações incompletas' }
    }

    const baseUrl = serverUrl.replace(/\/+$/, '')
    let postUrl = `${baseUrl}/comandas?password=${encodeURIComponent(apiPassword)}`

    let res
    try {
      res = await fetch(postUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
        body: JSON.stringify({ comandaId, paymentMethod, changeFor, payments }),
      })
    } catch (e) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      postUrl = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`
      res = await fetch(postUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
        body: JSON.stringify({ comandaId, paymentMethod, changeFor, payments }),
      })
    }

    if (!res || !res.ok) {
      const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
      const fallbackUrl = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`
      res = await fetch(fallbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
        body: JSON.stringify({ comandaId, paymentMethod, changeFor, payments }),
      })
    }

    if (!res.ok) {
      return { ok: false, error: `Erro ao fechar comanda: status ${res.status}` }
    }

    const data = await res.json()

    // Atualizar pedidos locais se houver
    const localOrders = store.get('localOrders') || []
    let modifiedLocal = false
    localOrders.forEach((lo) => {
      const matchComanda = lo.comandaId === comandaId ||
        (data.comanda && String(lo.comandaNumber) === String(data.comanda.number)) ||
        (data.comanda && lo.customerName && new RegExp(`Mesa\\s*#?${data.comanda.number}\\b`, 'i').test(lo.customerName))
      if (matchComanda) {
        lo.status = 'entregue'
        lo.deliveredAt = new Date().toISOString()
        lo.paymentMethod = paymentMethod || lo.paymentMethod || 'dinheiro'
        lo.settled = true
        modifiedLocal = true
      }
    })
    if (modifiedLocal) {
      store.set('localOrders', localOrders)
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', { comandaId })
      mainWindow.webContents.send('live-orders-updated', { comandaId, comandaClosed: true })
    }
    try {
      localServer.broadcastEvent('comanda_updated', { comandaId })
      localServer.broadcastEvent('comanda_closed', { comandaId })
      localServer.broadcastEvent('order_status_changed', {})
    } catch {}
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('delete-comanda-item', async (event, orderItemId) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'delete-item', orderItemId }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', {})
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('add-comanda-order', async (event, payload) => {
  try {
    const { comandaId, items } = payload
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'add-order', comandaId, items }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()

    if (data.order && router) {
      try {
        await router.routeAndPrintOrder(data.order, { forceReprint: false })
      } catch (pe) {
        console.warn('Erro ao imprimir pedido na comanda:', pe.message)
      }
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', { comandaId })
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('update-comanda-responsible', async (event, payload) => {
  try {
    const { comandaId, responsibleName } = payload
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'update-responsible', comandaId, responsibleName }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', { comandaId })
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('release-comanda', async (event, comandaId) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'release', comandaId }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', { comandaId })
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('migrate-comanda-item', async (event, payload) => {
  const { orderItemId, targetComandaId } = payload
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'migrate-item', orderItemId, targetComandaId }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', {})
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('toggle-comanda-active', async (event, comandaId) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'toggle-active', comandaId }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', { comandaId })
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('delete-comanda', async (event, comandaId) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'delete-comanda', comandaId }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('comandas-updated', {})
    }
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-delivery-status', async () => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/delivery?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'GET',
      headers: { 'x-api-password': apiPassword },
    })

    if (!res.ok) {
      return { ok: false, error: `Erro status ${res.status}` }
    }

    const data = await res.json()
    return { ok: true, enabled: data.enabled }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('set-delivery-status', async (event, enabled) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/delivery?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ enabled: Boolean(enabled) }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    store.set('isDeliveryOpen', Boolean(data.enabled))

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('delivery-status-changed', {
        enabled: data.enabled,
      })
      mainWindow.webContents.send('live-orders-updated', {})
    }
    return { ok: true, enabled: data.enabled }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-house-status', async () => {
  const isHouseOpen = store.get('isHouseOpen')
  return { ok: true, enabled: isHouseOpen !== false }
})

ipcMain.handle('set-house-status', async (event, enabled) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({ action: 'toggle-house', houseEnabled: Boolean(enabled) }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    store.set('isHouseOpen', Boolean(data.houseEnabled))

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('house-status-changed', {
        enabled: data.houseEnabled,
      })
    }
    return { ok: true, enabled: data.houseEnabled }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-cashier-status', async () => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) {
      return { ok: false, error: 'Configurações incompletas' }
    }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      headers: { 'x-api-password': apiPassword },
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (data.session) {
      store.set('current_cashier_session', data.session)
      store.set('current_operator', { id: data.session.operatorId || data.session.userId, name: data.session.operatorName })
    } else {
      store.delete('current_cashier_session')
      store.delete('current_operator')
    }
    return { ok: true, ...data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('open-cashier', async (event, payload = {}) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({
        action: 'open-cashier',
        operatorId: payload.operatorId,
        operatorName: payload.operatorName,
        password: payload.password,
        initialAmount: Number(payload.initialAmount) || 0,
      }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    store.set('current_cashier_session', data.session)
    store.set('current_operator', { id: data.session.operatorId || data.session.userId, name: data.session.operatorName })

    try {
      const storeName = store.get('storeName', 'AllDelivery')
      const paperWidth = store.get('paperWidth', '80mm')
      const printerName = store.get('defaultPrinter') || ''
      const htmlContent = formatCashierOpenHTML({
        storeName,
        paperWidth,
        session: data.session,
        operatorName: data.session.operatorName,
        initialAmount: data.session.initialAmount,
      })
      await printerManager.printHTML({ printerName, htmlContent, paperWidth, copies: 1 })
    } catch (pe) {
      console.warn('[Cashier] Erro ao imprimir comprovante de abertura:', pe.message)
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cashier-opened', data)
      mainWindow.webContents.send('live-orders-updated', {})
    }

    return { ok: true, session: data.session }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('cashier-transaction', async (event, payload = {}) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`

    const currentOp = store.get('current_operator')
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({
        action: 'transaction',
        type: String(payload.type || '').toLowerCase().trim() === 'retirada' ? 'retirada' : 'entrada',
        amount: Number(payload.amount),
        reason: payload.reason,
        description: payload.description,
        operatorId: currentOp?.id,
        operatorName: currentOp?.name || 'Operador',
      }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()

    try {
      const storeName = store.get('storeName', 'AllDelivery')
      const paperWidth = store.get('paperWidth', '80mm')
      const printerName = store.get('defaultPrinter') || ''
      const htmlContent = formatCashierTransactionHTML({
        storeName,
        paperWidth,
        transaction: data.transaction,
        operatorName: data.transaction?.operatorName || currentOp?.name,
        currentCashBalance: data.currentCashBalance,
      })
      await printerManager.printHTML({ printerName, htmlContent, paperWidth, copies: 1 })
    } catch (pe) {
      console.warn('[Cashier] Erro ao imprimir comprovante de movimentação:', pe.message)
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cashier-transaction', data)
    }

    return { ok: true, ...data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('close-cashier', async (event, payload = {}) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
    const url = `${rootUrl}/api/print/cashier?password=${encodeURIComponent(apiPassword)}`

    const currentOp = store.get('current_operator')
    const currentSession = store.get('current_cashier_session')

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify({
        action: 'close-cashier',
        sessionId: currentSession?.id,
        operatorName: currentOp?.name,
        finalAmount: payload.finalAmount != null ? Number(payload.finalAmount) : null,
        notes: payload.notes,
      }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      return { ok: false, error: errData.error || `Erro status ${res.status}` }
    }

    const data = await res.json()
    if (data.closedAt) {
      store.set('cashier_last_closed_at', data.closedAt)
    }
    store.delete('current_cashier_session')
    store.delete('current_operator')
    store.set('localOrders', [])

    try {
      const storeName = store.get('storeName', 'AllDelivery')
      const paperWidth = store.get('paperWidth', '80mm')
      const printerName = store.get('defaultPrinter') || ''
      const htmlContent = formatCashierCloseHTML({
        storeName,
        paperWidth,
        session: data.session || {},
        snapshot: data.snapshot || {},
        operatorName: data.session?.operatorName || currentOp?.name,
      })
      await printerManager.printHTML({ printerName, htmlContent, paperWidth, copies: 1 })
    } catch (pe) {
      console.warn('[Cashier] Erro ao imprimir comprovante de fechamento:', pe.message)
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cashier-closed', { closedAt: data.closedAt, session: data.session, snapshot: data.snapshot })
      mainWindow.webContents.send('live-orders-updated', {})
    }
    return { ok: true, closedAt: data.closedAt, session: data.session, snapshot: data.snapshot }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-users', async () => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return store.get('cached_users', [])

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
    const res = await fetch(`${rootUrl}/api/print/users?password=${encodeURIComponent(apiPassword)}`, {
      headers: { 'x-api-password': apiPassword },
    })
    if (!res.ok) return store.get('cached_users', [])
    const users = await res.json()
    store.set('cached_users', users)
    return users
  } catch (err) {
    return store.get('cached_users', [])
  }
})

ipcMain.handle('create-user', async (event, userData) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
    const res = await fetch(`${rootUrl}/api/print/users?password=${encodeURIComponent(apiPassword)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
      body: JSON.stringify(userData),
    })
    const data = await res.json()
    if (!res.ok) return { ok: false, error: data.error || 'Erro ao cadastrar usuário' }
    return { ok: true, user: data }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('delete-user', async (event, userId) => {
  try {
    const serverUrl = store.get('serverUrl')
    const apiPassword = store.get('apiPassword')
    if (!serverUrl || !apiPassword) return { ok: false, error: 'Configurações incompletas' }

    const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
    const res = await fetch(`${rootUrl}/api/print/users?password=${encodeURIComponent(apiPassword)}&id=${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { 'x-api-password': apiPassword },
    })
    const data = await res.json()
    if (!res.ok) return { ok: false, error: data.error || 'Erro ao excluir usuário' }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('test-connection', async (event, url, password) => {
  try {
    const baseUrl = url.replace(/\/+$/, '')
    const authUrl = `${baseUrl}/auth`

    const res = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })

    if (res.status === 401) return { ok: false, error: 'Senha inválida' }
    if (res.status === 403) return { ok: false, error: 'Módulo de impressão desabilitado na VPS' }
    if (!res.ok) return { ok: false, error: `Erro no servidor: status ${res.status}` }

    const data = await res.json()
    return {
      ok: true,
      storeName: data.storeName,
      categories: data.categories || [],
    }
  } catch (err) {
    return { ok: false, error: `Falha na conexão: ${err.message}` }
  }
})

ipcMain.handle('get-logs', async () => {
  return store.get('printLogs', [])
})

ipcMain.handle('clear-logs', async () => {
  store.set('printLogs', [])
  return { ok: true }
})
