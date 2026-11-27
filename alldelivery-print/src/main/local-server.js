const express = require('express')
const cors = require('cors')
const os = require('os')
const path = require('path')
const QRCode = require('qrcode')
const store = require('./store')
const router = require('./router')
const localDb = require('./local-db')

class LocalServer {
  constructor() {
    this.app = null
    this.server = null
    this.port = 3333
    this.localIp = '127.0.0.1'
    this.qrCodeDataUrl = ''
    this.isRunning = false
    this.syncWorker = null
    this.eventEmitter = null
    this.sseClients = new Set()
  }

  broadcastEvent(eventType, data) {
    const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`
    for (const client of this.sseClients) {
      try {
        client.write(payload)
      } catch (err) {
        this.sseClients.delete(client)
      }
    }
  }

  setSyncWorker(worker) {
    this.syncWorker = worker
  }

  setEventEmitter(emitter) {
    this.eventEmitter = emitter
  }

  /**
   * Identifica e filtra todos os adaptadores de rede reais da máquina
   * Descartando adaptadores virtuais (Tailscale, Hamachi, etc.) e link-local (169.254.x.x)
   */
  getAvailableAdapters() {
    const interfaces = os.networkInterfaces()
    const candidates = []

    for (const name of Object.keys(interfaces)) {
      const lowerName = name.toLowerCase()
      for (const iface of interfaces[name]) {
        // Ignorar não IPv4, loopback e APIPA (169.254.*)
        if (iface.family !== 'IPv4' || iface.internal) continue
        if (iface.address.startsWith('169.254.') || iface.address.startsWith('127.')) continue

        // Identificar se é adaptador virtual ou VPN
        const isVirtual =
          lowerName.includes('tailscale') ||
          lowerName.includes('hamachi') ||
          lowerName.includes('zerotier') ||
          lowerName.includes('docker') ||
          lowerName.includes('vethernet') ||
          lowerName.includes('wsl') ||
          lowerName.includes('vmware') ||
          lowerName.includes('virtualbox') ||
          lowerName.includes('hyper-v') ||
          lowerName.includes('tap') ||
          lowerName.includes('tun')

        // Pontuação de prioridade
        let score = 0
        if (!isVirtual) score += 100
        if (lowerName.includes('wi-fi') || lowerName.includes('wireless') || lowerName.includes('wlan')) score += 50
        if (lowerName.includes('ethernet') || lowerName.includes('eth') || lowerName.includes('local') || lowerName.includes('cabo')) score += 45

        // Pontuação por faixa privada padrão
        if (iface.address.startsWith('192.168.')) score += 30
        else if (iface.address.startsWith('10.')) score += 25
        else if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(iface.address)) score += 20

        const typeLabel = isVirtual ? 'VPN / Virtual' : lowerName.includes('wi-fi') ? 'Wi-Fi' : 'Ethernet / Cabo'

        candidates.push({
          name,
          address: iface.address,
          netmask: iface.netmask,
          isVirtual,
          score,
          label: `${name} (${iface.address}) — ${typeLabel}${!isVirtual ? ' [Recomendado]' : ''}`,
        })
      }
    }

    // Ordenar do maior score para o menor
    candidates.sort((a, b) => b.score - a.score)
    return candidates
  }

  getLocalIp() {
    const adapters = this.getAvailableAdapters()
    const preferredIp = store.get('preferredAdapterIp')

    // 1. Se o usuário selecionou manualmente um IP e ele ainda está disponível
    if (preferredIp) {
      const match = adapters.find((a) => a.address === preferredIp)
      if (match) return match.address
    }

    // 2. Seleciona automaticamente o adaptador com melhor pontuação (Wi-Fi/Ethernet físico)
    if (adapters.length > 0) {
      return adapters[0].address
    }

    return '127.0.0.1'
  }

  async generateQrCode(url) {
    try {
      this.qrCodeDataUrl = await QRCode.toDataURL(url, {
        margin: 1,
        width: 260,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      })
    } catch (e) {
      console.warn('Erro ao gerar QR Code local:', e)
    }
  }

  async switchAdapter(ip) {
    this.localIp = ip
    store.set('preferredAdapterIp', ip)
    const localUrl = `http://${this.localIp}:${this.port}`
    await this.generateQrCode(localUrl)

    if (this.eventEmitter) {
      this.eventEmitter('local-info-updated', this.getInfo())
    }

    return this.getInfo()
  }

  async start(port = 3333) {
    if (this.isRunning && this.server) {
      return this.getInfo()
    }

    this.port = port || store.get('localServerPort') || 3333
    this.localIp = this.getLocalIp()

    const localUrl = `http://${this.localIp}:${this.port}`
    await this.generateQrCode(localUrl)

    this.app = express()
    this.app.use(cors())
    this.app.use(express.json({ limit: '10mb' }))

    // Servir arquivos do Leaflet para os celulares dos garçons
    const leafletStaticPath = path.join(__dirname, '..', 'renderer', 'leaflet')
    this.app.use('/leaflet', express.static(leafletStaticPath))
    this.app.use('/garcom/leaflet', express.static(leafletStaticPath))

    // Servir aplicação web do Garçom
    const garcomStaticPath = path.join(__dirname, '..', 'web-garcom')
    this.app.use('/garcom', express.static(garcomStaticPath))
    this.app.use('/', express.static(garcomStaticPath))

    // ==========================================
    // ENDPOINTS DA REDE LOCAL (GARÇONS & APP)
    // ==========================================

    // Endpoint SSE em tempo real para celulares dos garçons conectados ao Wi-Fi local
    this.app.get('/api/local/events', (req, res) => {
      res.setHeader('Content-Type', 'text/event-stream')
      res.setHeader('Cache-Control', 'no-cache, no-transform')
      res.setHeader('Connection', 'keep-alive')
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.flushHeaders?.()

      res.write('event: ping\ndata: {}\n\n')
      this.sseClients.add(res)

      req.on('close', () => {
        this.sseClients.delete(res)
      })
    })

    // Heartbeat regular para manter conexões SSE ativas
    setInterval(() => {
      for (const client of this.sseClients) {
        try {
          client.write('event: ping\ndata: {}\n\n')
        } catch {
          this.sseClients.delete(client)
        }
      }
    }, 15000)

    // Status do servidor e adaptadores
    this.app.get('/api/local/status', (req, res) => {
      const offlineQueue = store.get('offlineQueue') || []
      const cards = store.get('cards') || []
      const vpsOnline = this.syncWorker ? this.syncWorker.isVpsOnline : false

      res.json({
        ok: true,
        localIp: this.localIp,
        port: this.port,
        url: `http://${this.localIp}:${this.port}`,
        vpsOnline,
        queueCount: offlineQueue.length,
        activeCardsCount: cards.filter((c) => c.enabled).length,
      })
    })

    // Lista de adaptadores de rede
    this.app.get('/api/local/interfaces', (req, res) => {
      const adapters = this.getAvailableAdapters()
      res.json({
        ok: true,
        currentIp: this.localIp,
        adapters,
      })
    })

    // Alterar adaptador de rede
    this.app.post('/api/local/interfaces/select', async (req, res) => {
      const { ip } = req.body
      if (!ip) return res.status(400).json({ error: 'IP não informado' })
      const info = await this.switchAdapter(ip)
      res.json({ ok: true, ...info })
    })

    // Catálogo completo (Categorias, Produtos, Comandas)
    this.app.get('/api/local/catalog', (req, res) => {
      const catalog = store.get('cachedCatalog') || {
        categories: [],
        products: [],
        comandas: [],
      }
      const storeName = store.get('storeName') || catalog.storeName || 'AllDelivery'
      const serverUrl = store.get('serverUrl') || ''
      const appUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
      res.json({
        ok: true,
        ...catalog,
        storeName,
        appUrl,
      })
    })

    // Helper point-in-polygon
    const isPointInPolygon = (point, polygon) => {
      const [x, y] = point
      let inside = false
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, yi] = polygon[i]
        const [xj, yj] = polygon[j]
        const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
        if (intersect) inside = !inside
      }
      return inside
    }

    // Coordenadas da Cidade / Loja
    const handleCityCoords = async (req, res) => {
      try {
        const serverUrl = store.get('serverUrl')
        if (serverUrl) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
          const vpsRes = await fetch(`${rootUrl}/api/public/city`)
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            return res.json(data)
          }
        }
      } catch (err) {}
      return res.json({
        city_name: 'Cachoeirinha',
        city_state: 'PE',
        lat: -8.485794,
        lng: -36.236579,
      })
    }
    this.app.get('/api/public/city', handleCityCoords)
    this.app.get('/api/local/city', handleCityCoords)

    // Consulta de Zonas de Entrega
    const handleDeliveryZones = async (req, res) => {
      const cached = store.get('cachedCatalog') || {}
      if (cached.deliveryZones && cached.deliveryZones.length > 0) {
        return res.json(cached.deliveryZones)
      }
      try {
        const serverUrl = store.get('serverUrl')
        if (serverUrl) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
          const vpsRes = await fetch(`${rootUrl}/api/public/delivery-zones`)
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            const zones = Array.isArray(data) ? data : (data.zones || [])
            cached.deliveryZones = zones
            store.set('cachedCatalog', cached)
            return res.json(zones)
          }
        }
      } catch (err) {}
      return res.json([])
    }
    this.app.get('/api/public/delivery-zones', handleDeliveryZones)
    this.app.get('/api/local/delivery-zones', handleDeliveryZones)

    // Consulta de Zona de Entrega por Coordenadas
    const handleDeliveryZoneByCoords = async (req, res) => {
      const lat = parseFloat(req.query.lat)
      const lng = parseFloat(req.query.lng)
      if (isNaN(lat) || isNaN(lng)) {
        return res.status(400).json({ error: 'lat and lng required' })
      }

      // Tenta VPS primeiro
      try {
        const serverUrl = store.get('serverUrl')
        if (serverUrl) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
          const controller = new AbortController()
          const timeout = setTimeout(() => controller.abort(), 2500)
          const vpsRes = await fetch(`${rootUrl}/api/public/delivery-zone?lat=${lat}&lng=${lng}`, { signal: controller.signal })
          clearTimeout(timeout)
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            return res.json(data)
          }
        }
      } catch (err) {}

      // Fallback local com polígonos
      const cached = store.get('cachedCatalog') || {}
      const zones = cached.deliveryZones || []
      for (const z of zones) {
        if (!z.geometry) continue
        try {
          const poly = typeof z.geometry === 'string' ? JSON.parse(z.geometry) : z.geometry
          if (Array.isArray(poly) && poly.length >= 3) {
            if (isPointInPolygon([lat, lng], poly)) {
              return res.json({
                found: true,
                zone: { id: z.id, name: z.name, fee: Number(z.fee || 0) },
              })
            }
          }
        } catch (pe) {}
      }

      return res.json({ found: false, message: 'Fora da área de entrega' })
    }
    this.app.get('/api/public/delivery-zone', handleDeliveryZoneByCoords)
    this.app.get('/api/local/delivery-zone', handleDeliveryZoneByCoords)

    // Geocodificação de Endereço
    const handleGeocode = async (req, res) => {
      const address = req.query.address
      if (!address) return res.status(400).json({ error: 'address required' })
      try {
        const serverUrl = store.get('serverUrl')
        if (serverUrl) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
          const vpsRes = await fetch(`${rootUrl}/api/public/geocode?address=${encodeURIComponent(address)}`)
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            return res.json(data)
          }
        }
        // Fallback direto OpenStreetMap
        const osmRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address + ', Cachoeirinha, PE, Brasil')}&limit=1`, {
          headers: { 'User-Agent': 'AllDelivery-Garcom/1.0' }
        })
        if (osmRes.ok) {
          const items = await osmRes.json()
          if (items.length > 0) {
            return res.json({
              lat: parseFloat(items[0].lat),
              lng: parseFloat(items[0].lon),
              display: items[0].display_name,
            })
          }
        }
      } catch (err) {}
      return res.status(404).json({ error: 'Endereço não localizado' })
    }
    this.app.get('/api/public/geocode', handleGeocode)
    this.app.get('/api/local/geocode', handleGeocode)

    // Lookup de Cliente por Telefone
    const handleCustomerLookup = async (req, res) => {
      const phone = req.query.phone
      const cleanPhone = String(phone || '').replace(/\D/g, '')
      if (!cleanPhone || cleanPhone.length < 8) {
        return res.json({ found: false })
      }
      try {
        const serverUrl = store.get('serverUrl')
        if (serverUrl) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '')
          const vpsRes = await fetch(`${rootUrl}/api/public/customer-lookup?phone=${encodeURIComponent(cleanPhone)}`)
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            return res.json(data)
          }
        }
      } catch (err) {}

      // Fallback pedidos locais
      const localOrders = store.get('localOrders') || []
      const match = localOrders.find((o) => String(o.customerPhone || '').replace(/\D/g, '').endsWith(cleanPhone.slice(-8)))
      if (match) {
        return res.json({
          found: true,
          customerName: match.customerName || null,
          recentAddresses: match.customerAddress ? [{
            address: match.customerAddress,
            number: match.addressNumber || '',
            reference: match.reference || '',
            lat: match.customerLat || null,
            lng: match.customerLng || null,
          }] : [],
        })
      }

      return res.json({ found: false })
    }
    this.app.get('/api/public/customer-lookup', handleCustomerLookup)
    this.app.get('/api/local/customer-lookup', handleCustomerLookup)

    // Lista de comandas com status atualizado
    this.app.get('/api/local/comandas', (req, res) => {
      const catalog = store.get('cachedCatalog') || {}
      const comandas = catalog.comandas || []
      res.json(comandas)
    })

    // Detalhes da comanda (com histórico de itens consumidos)
    this.app.get('/api/local/comandas/:id', (req, res) => {
      const { id } = req.params
      const catalog = store.get('cachedCatalog') || {}
      const comandas = catalog.comandas || []
      const comanda = comandas.find((c) => c.id === id || String(c.number) === String(id))

      if (!comanda) {
        return res.status(404).json({ error: 'Comanda não encontrada' })
      }

      // Buscar pedidos desta comanda na fila local e no histórico
      const queue = store.get('offlineQueue') || []
      const localOrders = store.get('localOrders') || []
      const allOrders = [...localOrders, ...queue.map((q) => q.order)]

      const matchingOrders = allOrders.filter(
        (o) => o && (o.comandaId === comanda.id || String(o.comandaNumber) === String(comanda.number))
      )

      res.json({
        id: comanda.id,
        number: comanda.number,
        status: comanda.status || 'disponivel',
        active: comanda.active !== false,
        responsibleName: comanda.responsibleName || null,
        orders: matchingOrders.map((o) => ({
          id: o.id || o.localId,
          orderNumber: o.orderNumber || 0,
          status: o.status || 'em_preparo',
          total: o.total || o.subtotal || 0,
          createdAt: o.createdAt || new Date().toISOString(),
          items: (o.items || []).map((it) => ({
            id: it.id || Math.random().toString(36),
            quantity: it.quantity,
            unitPrice: it.unitPrice || it.price || 0,
            totalPrice: (it.unitPrice || it.price || 0) * it.quantity,
            observations: it.observations || null,
            flavors: it.flavors || null,
            product: { name: it.product?.name || it.name || 'Item' },
            extras: (it.extras || []).map((ex) => ({
              id: ex.id || ex.extraId,
              quantity: ex.quantity || 1,
              price: ex.price || 0,
              extra: { name: ex.name || ex.extra?.name || 'Adicional' },
            })),
            complements: (it.complements || []).map((cp) => ({
              id: cp.id,
              complement: { name: cp.name || cp.complement?.name || 'Complemento' },
            })),
          })),
        })),
      })
    })

    // Atualizar responsável ou status da comanda
    this.app.patch('/api/local/comandas/:id', (req, res) => {
      const { id } = req.params
      const { responsibleName, status } = req.body
      const catalog = store.get('cachedCatalog') || {}
      if (catalog.comandas) {
        const comanda = catalog.comandas.find((c) => c.id === id || String(c.number) === String(id))
        if (comanda) {
          if (responsibleName !== undefined) comanda.responsibleName = responsibleName
          if (status !== undefined) comanda.status = status
          store.set('cachedCatalog', catalog)
        }
      }
      this.broadcastEvent('comanda_updated', { comandaId: id })
      if (this.eventEmitter) {
        this.eventEmitter('comandas-updated', { comandaId: id })
      }
      res.json({ ok: true })
    })

    // Fechar / Liberar comanda
    this.app.post('/api/local/comandas/:id/release', (req, res) => {
      const { id } = req.params
      const catalog = store.get('cachedCatalog') || {}
      if (catalog.comandas) {
        const comanda = catalog.comandas.find((c) => c.id === id || String(c.number) === String(id))
        if (comanda) {
          comanda.status = 'disponivel'
          comanda.responsibleName = null
          store.set('cachedCatalog', catalog)
        }
      }

      // Atualizar pedidos locais dessa comanda para entregue
      const localOrders = store.get('localOrders') || []
      let modified = false
      localOrders.forEach((lo) => {
        if (lo.comandaId === id || String(lo.comandaNumber) === String(id)) {
          lo.status = 'entregue'
          lo.deliveredAt = new Date().toISOString()
          lo.pixConfirmed = true
          lo.settled = true
          modified = true
        }
      })
      if (modified) {
        store.set('localOrders', localOrders)
      }

      // Enfileira ação de liberação permanente para sincronizar com a nuvem
      if (localDb.isInitialized) {
        localDb.addPendingAction('RELEASE_COMANDA', id, { comandaId: id })
        if (this.syncWorker) {
          this.syncWorker.runCycle().catch(() => {})
        }
      }

      // Tenta envio imediato para VPS caso online
      const serverUrl = store.get('serverUrl')
      const apiPassword = store.get('apiPassword')
      if (serverUrl && apiPassword) {
        const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
        fetch(`${rootUrl}/api/print/comandas?password=${encodeURIComponent(apiPassword)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
          body: JSON.stringify({ action: 'release', comandaId: id }),
        }).catch(() => {})
      }

      this.broadcastEvent('comanda_updated', { comandaId: id })
      this.broadcastEvent('comanda_closed', { comandaId: id })
      this.broadcastEvent('order_status_changed', {})
      if (this.eventEmitter) {
        this.eventEmitter('comandas-updated', { comandaId: id })
        this.eventEmitter('live-orders-updated', { comandaId: id, comandaClosed: true })
      }
      res.json({ ok: true, message: 'Comanda liberada' })
    })

    // Autenticação de garçom/operador local
    this.app.post('/api/local/auth/login', async (req, res) => {
      try {
        const { email, password } = req.body || {}
        if (!email || !password) {
          return res.status(400).json({ error: 'Usuário e senha são obrigatórios' })
        }

        const serverUrl = store.get('serverUrl')
        const apiPassword = store.get('apiPassword')
        if (serverUrl && apiPassword) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
          const vpsRes = await fetch(`${rootUrl}/api/print/users?password=${encodeURIComponent(apiPassword)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-password': apiPassword },
            body: JSON.stringify({ action: 'login', email, password }),
          })
          if (vpsRes.ok) {
            const data = await vpsRes.json()
            return res.json(data)
          } else {
            const errData = await vpsRes.json().catch(() => ({}))
            return res.status(vpsRes.status).json({ error: errData.error || 'Credenciais inválidas' })
          }
        }

        const cachedUsers = store.get('cached_users') || []
        const found = cachedUsers.find(
          (u) => (u.email?.toLowerCase() === email.toLowerCase() || u.name?.toLowerCase() === email.toLowerCase())
        )
        if (found) {
          return res.json({ ok: true, user: { id: found.id, name: found.name, role: found.role } })
        }
        return res.status(401).json({ error: 'Não foi possível autenticar (servidor offline)' })
      } catch (err) {
        return res.status(500).json({ error: err.message })
      }
    })

    this.app.get('/api/local/users', async (req, res) => {
      try {
        const serverUrl = store.get('serverUrl')
        const apiPassword = store.get('apiPassword')
        if (serverUrl && apiPassword) {
          const rootUrl = serverUrl.replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
          const vpsRes = await fetch(`${rootUrl}/api/print/users?password=${encodeURIComponent(apiPassword)}`, {
            headers: { 'x-api-password': apiPassword },
          })
          if (vpsRes.ok) {
            const users = await vpsRes.json()
            store.set('cached_users', users)
            return res.json(users)
          }
        }
        return res.json(store.get('cached_users') || [])
      } catch (err) {
        return res.json(store.get('cached_users') || [])
      }
    })

    // Lançamento de Pedido (Garçom, Balcão ou Pedido Rápido)
    this.app.post('/api/local/orders', async (req, res) => {
      try {
        const orderData = req.body
        if (!orderData.items || orderData.items.length === 0) {
          return res.status(400).json({ error: 'Pedido sem itens' })
        }

        // Sequencial offline limpo
        const offlineSeq = (store.get('offlineCounter') || 0) + 1
        store.set('offlineCounter', offlineSeq)
        const localId = `OFFLINE-${Date.now()}-${String(offlineSeq).padStart(3, '0')}`

        const roundMoney = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100

        // Calcular valores
        let subtotal = 0
        orderData.items.forEach((item) => {
          let itemUnit = roundMoney(item.unitPrice || item.price || 0)
          let extrasTotal = 0
          if (item.extras && item.extras.length > 0) {
            item.extras.forEach((ex) => {
              extrasTotal = roundMoney(extrasTotal + (Number(ex.price || 0) * Number(ex.quantity || 1)))
            })
          }
          const lineTotal = roundMoney((itemUnit + extrasTotal) * Number(item.quantity || 1))
          subtotal = roundMoney(subtotal + lineTotal)
        })

        const total = roundMoney(subtotal + Number(orderData.deliveryFee || 0))

        const cachedCat = store.get('cachedCatalog') || {}
        const enrichedItems = (orderData.items || []).map((it) => {
          const pId = it.productId || it.product?.id
          const foundProd = (cachedCat.products || []).find((p) => p.id === pId)
          const itemUnit = roundMoney(it.unitPrice || it.price || 0)
          let extrasTotal = 0
          if (it.extras && it.extras.length > 0) {
            it.extras.forEach((ex) => {
              extrasTotal = roundMoney(extrasTotal + (Number(ex.price || 0) * Number(ex.quantity || 1)))
            })
          }
          const itemTotal = roundMoney((itemUnit + extrasTotal) * Number(it.quantity || 1))
          return {
            ...it,
            productId: pId,
            unitPrice: itemUnit,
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

        const activeCashier = store.get('current_cashier_session')
        const activeOperator = store.get('current_operator')
        const localOrder = {
          ...orderData,
          localId,
          id: localId,
          localSeq: offlineSeq,
          displayId: `OFF-${String(offlineSeq).padStart(3, '0')}`,
          orderNumber: orderData.orderNumber || null,
          items: enrichedItems,
          changeFor: orderData.changeFor ? Number(orderData.changeFor) : null,
          subtotal,
          total,
          type: orderData.type || (orderData.comandaId ? 'local' : 'retirada'),
          status: orderData.status || 'em_preparo',
          createdAt: new Date().toISOString(),
          operatorName: orderData.operatorName || activeOperator?.name || null,
          userId: orderData.userId || activeOperator?.id || null,
          cashierSessionId: orderData.cashierSessionId || activeCashier?.id || null,
        }

        // Tentar sincronização rápida com a VPS para obter o orderNumber oficial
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
              body: JSON.stringify({ password: apiPassword, order: localOrder }),
              signal: controller.signal,
            })
            clearTimeout(timeout)
            if (syncRes.ok) {
              const syncData = await syncRes.json()
              if (syncData.orders && syncData.orders.length > 0) {
                const officialOrder = syncData.orders[0]
                localOrder.id = officialOrder.id
                localOrder.orderNumber = officialOrder.orderNumber
                isAlreadySynced = true
              }
            }
          } catch (err) {
            console.log('VPS não respondeu imediatamente no servidor local:', err.message)
          }
        }

        // 1. IMPRESSÃO IMEDIATA NA REDE LOCAL (respeitando regras de status configuradas)
        let printSuccess = false
        const shouldPrint = orderData.autoPrint !== false
        if (shouldPrint) {
          try {
            const printResult = await router.routeAndPrintOrder(localOrder, { forceReprint: false })
            printSuccess = !!printResult?.success
          } catch (pe) {
            console.warn('Erro ao imprimir pedido local:', pe.message)
          }
        }


        // 2. Gravar na fila de contingência local apenas se não sincronizou
        if (!isAlreadySynced) {
          const queue = store.get('offlineQueue') || []
          queue.push({
            localId,
            order: localOrder,
            addedAt: new Date().toISOString(),
            synced: false,
          })
          store.set('offlineQueue', queue)
        }

        // Gravar no banco permanente SQLite
        if (localDb.isInitialized) {
          localDb.upsertOrder(localOrder, isAlreadySynced ? 'synced' : 'pending')
          if (!isAlreadySynced) {
            localDb.addPendingAction('CREATE_ORDER', localId, localOrder)
          }
        }

        // 3. Salvar no histórico de pedidos locais
        const localOrders = store.get('localOrders') || []
        localOrders.unshift(localOrder)
        if (localOrders.length > 200) localOrders.pop()
        store.set('localOrders', localOrders)

        // 4. Atualizar comanda local se aplicável
        if (localOrder.comandaId) {
          const catalog = store.get('cachedCatalog') || {}
          if (catalog.comandas) {
            const com = catalog.comandas.find(
              (c) => c.id === localOrder.comandaId || String(c.number) === String(localOrder.comandaNumber)
            )
            if (com) {
              com.status = 'ocupada'
              store.set('cachedCatalog', catalog)
            }
          }
        }

        // 5. Notificar tela de pedidos em tempo real no Electron e celulares locais
        this.broadcastEvent('order_status_changed', { order: localOrder, newStatus: localOrder.status })
        if (localOrder.comandaId) {
          this.broadcastEvent('comanda_updated', { comandaId: localOrder.comandaId, comandaNumber: localOrder.comandaNumber })
        }
        if (this.eventEmitter) {
          this.eventEmitter('local-order-created', localOrder)
          this.eventEmitter('live-orders-updated', { order: localOrder })
          if (localOrder.comandaId) {
            this.eventEmitter('comandas-updated', { comandaId: localOrder.comandaId })
          }
        }

        // 6. Sincronizar com a VPS em segundo plano
        if (this.syncWorker) {
          this.syncWorker.flushQueue().catch((err) => {
            console.warn('Erro na sincronização em segundo plano:', err.message)
          })
        }

        res.json({
          ok: true,
          localId,
          printSuccess,
          order: localOrder,
          message: 'Pedido gravado e impresso com sucesso!',
        })
      } catch (err) {
        console.error('Erro ao processar pedido local:', err)
        res.status(500).json({ error: err.message || 'Erro ao processar pedido' })
      }
    })

    return new Promise((resolve) => {
      this.server = this.app.listen(this.port, '0.0.0.0', () => {
        this.isRunning = true
        console.log(`[LocalServer] Servidor ponte local rodando em http://${this.localIp}:${this.port}`)
        resolve(this.getInfo())
      })
    })
  }

  stop() {
    if (this.server) {
      this.server.close()
      this.server = null
      this.isRunning = false
    }
  }

  getInfo() {
    return {
      isRunning: this.isRunning,
      port: this.port,
      localIp: this.localIp,
      url: `http://${this.localIp}:${this.port}`,
      garcomUrl: `http://${this.localIp}:${this.port}/garcom`,
      qrCodeDataUrl: this.qrCodeDataUrl,
      adapters: this.getAvailableAdapters(),
    }
  }
}

module.exports = new LocalServer()
