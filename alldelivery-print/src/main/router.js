const store = require('./store')
const printerManager = require('./printer-manager')
const { formatReceiptHTML, formatComandaBillHTML } = require('./receipt-formatter')

class PrintRouter {
  constructor() {
    this.recentlyPrinted = new Map() // key: orderId_cardId -> timestamp
    this.eventEmitter = null
  }

  setEventEmitter(emitter) {
    this.eventEmitter = emitter
  }

  /**
   * Processa um pedido (recebido da VPS via SSE ou recebido localmente do garçom)
   */
  async routeAndPrintOrder(order, options = {}) {
    if (!order || !order.items || order.items.length === 0) {
      return { success: false, reason: 'Pedido sem itens' }
    }

    const cards = store.get('cards') || []
    const storeName = store.get('storeName') || 'Delícias da Quiteira'
    const results = []

    const orderId = order.id || order.localId || `TEMP-${Date.now()}`
    const orderNumber = order.orderNumber || order.comandaNumber || '00'

    for (const card of cards) {
      if (!card.enabled || !card.printerName) {
        continue
      }

      // 0. Filtrar por status configurado no card (ex: em_preparo, em_rota, etc.)
      if (!options.forceReprint) {
        const allowedStatuses = Array.isArray(card.targetStatuses) && card.targetStatuses.length > 0
          ? card.targetStatuses
          : ['em_preparo']

        const currentStatus = order.status || 'novo'
        if (!allowedStatuses.includes(currentStatus)) {
          // Status atual não configurado para este card! Pular impressão.
          continue
        }
      }

      // Prevenção de impressão duplicada recente (a menos que seja forçado re-print)
      const currentStatus = order.status || 'novo'
      const dedupeKey = `${orderId}_${card.id}_${currentStatus}`
      if (!options.forceReprint && this.recentlyPrinted.has(dedupeKey)) {
        const printedAt = this.recentlyPrinted.get(dedupeKey)
        if (Date.now() - printedAt < 60000) {
          // Já impresso neste status nos últimos 60s
          continue
        }
      }

      // 1. Filtrar itens que correspondem a este card
      let matchingItems = []

      if (card.allCategories) {
        matchingItems = [...order.items]
      } else {
        const allowedCatIds = card.categoryIds || []
        matchingItems = order.items.filter((item) => {
          let itemCatId =
            item.product?.categoryId ||
            item.categoryId ||
            item.product?.category?.id

          if (!itemCatId) {
            const cachedCatalog = store.get('cachedCatalog') || {}
            const pId = item.productId || item.product?.id
            const pName = (item.product?.name || item.name || '').trim().toLowerCase()
            const found = (cachedCatalog.products || []).find((p) => p.id === pId || (p.name && p.name.trim().toLowerCase() === pName))
            if (found) {
              itemCatId = found.categoryId
            }
          }

          return allowedCatIds.includes(itemCatId)
        })
      }

      // Se nenhum item do pedido pertence às categorias do card, não imprime nada!
      if (matchingItems.length === 0) {
        continue
      }

      // 2. Gerar o cupom com o título personalizado do card
      const html = formatReceiptHTML({
        title: card.title || 'COMANDO DE PRODUÇÃO',
        order,
        items: matchingItems,
        storeName,
        paperWidth: card.paperWidth || '80mm',
        showPrices: card.showPrices || false,
        isTest: false,
      })

      // 3. Executar impressão
      try {
        await printerManager.printHTML({
          printerName: card.printerName,
          htmlContent: html,
          paperWidth: card.paperWidth || '80mm',
          copies: card.copies || 1,
        })

        this.recentlyPrinted.set(dedupeKey, Date.now())

        const logEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          orderId,
          orderNumber,
          cardTitle: card.title,
          printerName: card.printerName,
          itemsCount: matchingItems.length,
          status: 'success',
          timestamp: new Date().toISOString(),
          error: null,
        }
        this._addLog(logEntry)

        results.push({ cardId: card.id, success: true, printer: card.printerName })
      } catch (err) {
        console.error(`Erro ao imprimir no card "${card.title}" (${card.printerName}):`, err.message)

        const logEntry = {
          id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          orderId,
          orderNumber,
          cardTitle: card.title,
          printerName: card.printerName,
          itemsCount: matchingItems.length,
          status: 'error',
          timestamp: new Date().toISOString(),
          error: err.message,
        }
        this._addLog(logEntry)

        results.push({ cardId: card.id, success: false, error: err.message })
      }
    }

    return {
      success: results.some((r) => r.success),
      jobs: results,
    }
  }

  /**
   * Imprime a conferência de mesa / pré-conta
   */
  async routeAndPrintComandaBill(billData) {
    if (!billData || !billData.items || billData.items.length === 0) {
      return { success: false, reason: 'Comanda sem itens para impressão' }
    }

    const cards = store.get('cards') || []
    const storeName = store.get('storeName') || 'Delícias da Quiteira'

    let targetCard = cards.find(
      (c) => c.enabled && c.printerName && /caixa|balc[aã]o|conta|mesa/i.test(c.title || '')
    )
    if (!targetCard) {
      targetCard = cards.find((c) => c.enabled && c.printerName && c.allCategories)
    }
    if (!targetCard) {
      targetCard = cards.find((c) => c.enabled && c.printerName)
    }

    if (!targetCard) {
      return { success: false, reason: 'Nenhuma impressora habilitada encontrada' }
    }

    const html = formatComandaBillHTML({
      comanda: {
        id: billData.comandaId,
        number: billData.comandaNumber,
        responsibleName: billData.responsibleName,
      },
      items: billData.items,
      total: billData.total,
      subtotal: billData.subtotal,
      storeName,
      paperWidth: targetCard.paperWidth || '80mm',
    })

    try {
      await printerManager.printHTML({
        printerName: targetCard.printerName,
        htmlContent: html,
        paperWidth: targetCard.paperWidth || '80mm',
        copies: 1,
      })

      const logEntry = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        orderId: billData.comandaId || 'COMANDA',
        orderNumber: `MESA #${billData.comandaNumber}`,
        cardTitle: `PRÉ-CONTA (${targetCard.title})`,
        printerName: targetCard.printerName,
        itemsCount: billData.items.length,
        status: 'success',
        timestamp: new Date().toISOString(),
        error: null,
      }
      this._addLog(logEntry)

      return { success: true, printer: targetCard.printerName }
    } catch (err) {
      console.error(`Erro ao imprimir pré-conta no card "${targetCard.title}":`, err.message)
      const logEntry = {
        id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        orderId: billData.comandaId || 'COMANDA',
        orderNumber: `MESA #${billData.comandaNumber}`,
        cardTitle: `PRÉ-CONTA (${targetCard.title})`,
        printerName: targetCard.printerName,
        itemsCount: billData.items.length,
        status: 'error',
        timestamp: new Date().toISOString(),
        error: err.message,
      }
      this._addLog(logEntry)

      return { success: false, error: err.message }
    }
  }

  _addLog(entry) {
    try {
      const logs = store.get('printLogs') || []
      logs.unshift(entry)
      if (logs.length > 150) logs.pop()
      store.set('printLogs', logs)

      if (this.eventEmitter) {
        this.eventEmitter('print-log-added', entry)
      }
    } catch (e) {
      console.error('Erro ao salvar log:', e)
    }
  }
}

module.exports = new PrintRouter()
