const fs = require('fs')
const path = require('path')
const initSqlJs = require('sql.js')

class LocalDatabase {
  constructor() {
    this.db = null
    this.SQL = null
    this.dbFilePath = null
    this.isInitialized = false
    this.saveTimeout = null
  }

  async init(customPath = null) {
    if (this.isInitialized) return

    try {
      this.SQL = await initSqlJs()

      if (customPath) {
        this.dbFilePath = customPath
      } else {
        let userDataDir
        try {
          const { app } = require('electron')
          userDataDir = app ? app.getPath('userData') : path.join(process.cwd(), 'data')
        } catch {
          userDataDir = path.join(process.cwd(), 'data')
        }

        if (!fs.existsSync(userDataDir)) {
          fs.mkdirSync(userDataDir, { recursive: true })
        }
        this.dbFilePath = path.join(userDataDir, 'orders_history.sqlite')
      }

      if (fs.existsSync(this.dbFilePath)) {
        try {
          const fileBuffer = fs.readFileSync(this.dbFilePath)
          this.db = new this.SQL.Database(fileBuffer)
        } catch (readErr) {
          console.error('[LocalDB] Erro ao carregar arquivo sqlite existente, criando novo:', readErr.message)
          this.db = new this.SQL.Database()
        }
      } else {
        this.db = new this.SQL.Database()
      }

      this._createTables()
      this.isInitialized = true
      this._scheduleSave()
      console.log(`[LocalDB] Banco SQLite inicializado com sucesso em: ${this.dbFilePath}`)
    } catch (err) {
      console.error('[LocalDB] Falha ao inicializar SQLite:', err)
      throw err
    }
  }

  _createTables() {
    if (!this.db) return

    // Tabela de pedidos permanente (histórico retroativo)
    this.db.run(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        local_id TEXT,
        order_number INTEGER,
        customer_name TEXT,
        customer_phone TEXT,
        type TEXT,
        status TEXT,
        payment_method TEXT,
        subtotal REAL,
        delivery_fee REAL,
        total REAL,
        raw_json TEXT,
        sync_status TEXT DEFAULT 'synced',
        created_at TEXT,
        updated_at TEXT,
        cashier_session TEXT
      );
    `)

    // Índices para busca rápida retroativa
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);`)
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_orders_local_id ON orders(local_id);`)
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);`)
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_orders_sync_status ON orders(sync_status);`)

    // Tabela universal de ações pendentes para a VPS
    this.db.run(`
      CREATE TABLE IF NOT EXISTS pending_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        retries INTEGER DEFAULT 0,
        error_message TEXT,
        created_at TEXT,
        updated_at TEXT
      );
    `)

    this.db.run(`CREATE INDEX IF NOT EXISTS idx_actions_status ON pending_actions(status);`)
    this.db.run(`CREATE INDEX IF NOT EXISTS idx_actions_target ON pending_actions(target_id);`)
  }

  _scheduleSave() {
    if (this.saveTimeout) return
    this.saveTimeout = setTimeout(() => {
      this.saveTimeout = null
      this.saveToDisk()
    }, 500)
  }

  saveToDisk() {
    if (!this.db || !this.dbFilePath) return
    try {
      const data = this.db.export()
      const buffer = Buffer.from(data)
      fs.writeFileSync(this.dbFilePath, buffer)
    } catch (err) {
      console.error('[LocalDB] Erro ao salvar sqlite em disco:', err.message)
    }
  }

  upsertOrder(order, syncStatus = 'synced', cashierSession = null) {
    if (!this.isInitialized || !order) return null
    try {
      const id = String(order.id || order.localId || `TEMP-${Date.now()}`)
      const localId = order.localId ? String(order.localId) : null
      const orderNumber = order.orderNumber ? Number(order.orderNumber) : null
      const customerName = order.customerName || (order.comandaNumber ? `Mesa ${order.comandaNumber}` : 'Cliente')
      const customerPhone = order.customerPhone || order.phone || ''
      const type = order.type || 'local'
      const status = order.status || 'novo'
      const paymentMethod = order.paymentMethod || 'dinheiro'
      const subtotal = Number(order.subtotal || order.total || 0)
      const deliveryFee = Number(order.deliveryFee || 0)
      const total = Number(order.total || subtotal + deliveryFee)
      const rawJson = JSON.stringify(order)
      const now = new Date().toISOString()
      const createdAt = order.createdAt || order.created_at || now
      const updatedAt = order.updatedAt || now

      const stmt = this.db.prepare(`
        INSERT INTO orders (
          id, local_id, order_number, customer_name, customer_phone, type,
          status, payment_method, subtotal, delivery_fee, total, raw_json,
          sync_status, created_at, updated_at, cashier_session
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          local_id = coalesce(excluded.local_id, orders.local_id),
          order_number = coalesce(excluded.order_number, orders.order_number),
          customer_name = excluded.customer_name,
          customer_phone = excluded.customer_phone,
          type = excluded.type,
          status = excluded.status,
          payment_method = excluded.payment_method,
          subtotal = excluded.subtotal,
          delivery_fee = excluded.delivery_fee,
          total = excluded.total,
          raw_json = excluded.raw_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at,
          cashier_session = coalesce(excluded.cashier_session, orders.cashier_session);
      `)

      stmt.run([
        id, localId, orderNumber, customerName, customerPhone, type,
        status, paymentMethod, subtotal, deliveryFee, total, rawJson,
        syncStatus, createdAt, updatedAt, cashierSession
      ])
      stmt.free()

      this._scheduleSave()
      return id
    } catch (err) {
      console.error('[LocalDB] Erro ao executar upsertOrder:', err.message)
      return null
    }
  }

  getOrder(idOrLocalId) {
    if (!this.isInitialized || !idOrLocalId) return null
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM orders WHERE id = ? OR local_id = ? LIMIT 1
      `)
      stmt.bind([String(idOrLocalId), String(idOrLocalId)])
      if (stmt.step()) {
        const row = stmt.getAsObject()
        stmt.free()
        try {
          return {
            ...row,
            order: JSON.parse(row.raw_json),
          }
        } catch {
          return row
        }
      }
      stmt.free()
      return null
    } catch (err) {
      console.error('[LocalDB] Erro ao buscar pedido:', err.message)
      return null
    }
  }

  updateOrderStatus(idOrLocalId, newStatus, extraData = {}) {
    if (!this.isInitialized || !idOrLocalId) return false
    try {
      const existing = this.getOrder(idOrLocalId)
      if (!existing) return false

      const fullOrder = existing.order || {}
      fullOrder.status = newStatus
      fullOrder.updatedAt = new Date().toISOString()
      if (extraData.settled) fullOrder.settled = true
      if (extraData.payments) fullOrder.settledPayments = extraData.payments
      if (extraData.paymentMethod) fullOrder.paymentMethod = extraData.paymentMethod
      if (extraData.changeFor !== undefined) fullOrder.changeFor = extraData.changeFor
      if (newStatus === 'entregue') fullOrder.deliveredAt = fullOrder.deliveredAt || new Date().toISOString()

      return !!this.upsertOrder(fullOrder, existing.sync_status)
    } catch (err) {
      console.error('[LocalDB] Erro ao atualizar status do pedido:', err.message)
      return false
    }
  }

  addPendingAction(actionType, targetId, payload) {
    if (!this.isInitialized) return null
    try {
      const now = new Date().toISOString()
      const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload)
      const targetStr = String(targetId)

      const stmt = this.db.prepare(`
        INSERT INTO pending_actions (action_type, target_id, payload, status, retries, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', 0, ?, ?)
      `)
      stmt.run([actionType, targetStr, payloadStr, now, now])
      stmt.free()

      this._scheduleSave()
      return true
    } catch (err) {
      console.error('[LocalDB] Erro ao adicionar ação pendente:', err.message)
      return false
    }
  }

  getPendingActions(status = 'pending') {
    if (!this.isInitialized) return []
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM pending_actions WHERE status = ? ORDER BY id ASC
      `)
      stmt.bind([status])
      const actions = []
      while (stmt.step()) {
        const row = stmt.getAsObject()
        try {
          row.payload = JSON.parse(row.payload)
        } catch {}
        actions.push(row)
      }
      stmt.free()
      return actions
    } catch (err) {
      console.error('[LocalDB] Erro ao buscar ações pendentes:', err.message)
      return []
    }
  }

  completeAction(actionId) {
    if (!this.isInitialized) return
    try {
      const stmt = this.db.prepare(`
        UPDATE pending_actions SET status = 'completed', updated_at = ? WHERE id = ?
      `)
      stmt.run([new Date().toISOString(), actionId])
      stmt.free()
      this._scheduleSave()
    } catch (err) {
      console.error('[LocalDB] Erro ao completar ação:', err.message)
    }
  }

  failAction(actionId, errorMessage) {
    if (!this.isInitialized) return
    try {
      const stmt = this.db.prepare(`
        UPDATE pending_actions
        SET retries = retries + 1, error_message = ?, updated_at = ?
        WHERE id = ?
      `)
      stmt.run([String(errorMessage), new Date().toISOString(), actionId])
      stmt.free()
      this._scheduleSave()
    } catch (err) {
      console.error('[LocalDB] Erro ao falhar ação:', err.message)
    }
  }

  remapActionTargetId(oldTargetId, newTargetId) {
    if (!this.isInitialized || !oldTargetId || !newTargetId) return
    try {
      const stmt = this.db.prepare(`
        UPDATE pending_actions SET target_id = ?, updated_at = ? WHERE target_id = ?
      `)
      stmt.run([String(newTargetId), new Date().toISOString(), String(oldTargetId)])
      stmt.free()

      // Atualizar também na tabela orders caso o id tenha sido atualizado
      const existing = this.getOrder(oldTargetId)
      if (existing) {
        const orderData = existing.order || {}
        orderData.id = String(newTargetId)
        orderData.localId = String(oldTargetId)
        this.upsertOrder(orderData, 'synced')

        if (String(oldTargetId) !== String(newTargetId)) {
          try {
            const delStmt = this.db.prepare(`DELETE FROM orders WHERE id = ?`)
            delStmt.run([String(oldTargetId)])
            delStmt.free()
          } catch {}
        }
      }

      this._scheduleSave()
    } catch (err) {
      console.error('[LocalDB] Erro ao remapear target_id:', err.message)
    }
  }

  queryHistoricalOrders({ startDate, endDate, status, search, limit = 100, offset = 0 } = {}) {
    if (!this.isInitialized) return []
    try {
      let query = `SELECT * FROM orders WHERE 1=1`
      const params = []

      if (startDate) {
        query += ` AND created_at >= ?`
        params.push(startDate)
      }
      if (endDate) {
        query += ` AND created_at <= ?`
        params.push(endDate)
      }
      if (status && status !== 'todos') {
        query += ` AND status = ?`
        params.push(status)
      }
      if (search) {
        query += ` AND (customer_name LIKE ? OR customer_phone LIKE ? OR id LIKE ? OR local_id LIKE ?)`
        const term = `%${search}%`
        params.push(term, term, term, term)
      }

      query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`
      params.push(Number(limit), Number(offset))

      const stmt = this.db.prepare(query)
      stmt.bind(params)

      const results = []
      while (stmt.step()) {
        const row = stmt.getAsObject()
        let parsed = null
        try {
          parsed = JSON.parse(row.raw_json)
        } catch {
          parsed = row
        }
        results.push(parsed)
      }
      stmt.free()
      return results
    } catch (err) {
      console.error('[LocalDB] Erro ao consultar histórico retroativo:', err.message)
      return []
    }
  }

  pruneCompletedActions(daysOld = 7) {
    if (!this.isInitialized) return
    try {
      const cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000).toISOString()
      const stmt = this.db.prepare(`
        DELETE FROM pending_actions WHERE status = 'completed' AND updated_at < ?
      `)
      stmt.run([cutoff])
      stmt.free()
      this._scheduleSave()
    } catch (err) {
      console.error('[LocalDB] Erro ao limpar ações antigas:', err.message)
    }
  }
}

module.exports = new LocalDatabase()
