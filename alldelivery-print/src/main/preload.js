const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  getPrinters: () => ipcRenderer.invoke('get-printers'),
  testPrintCard: (card) => ipcRenderer.invoke('test-print-card', card),
  reprintOrder: (orderId) => ipcRenderer.invoke('reprint-order', orderId),
  reprintReceipt: (order) => ipcRenderer.invoke('reprint-receipt', order),
  syncNow: () => ipcRenderer.invoke('sync-now'),
  getLocalInfo: () => ipcRenderer.invoke('get-local-info'),
  saveCards: (cards) => ipcRenderer.invoke('save-cards', cards),
  testConnection: (url, password) => ipcRenderer.invoke('test-connection', url, password),
  getLogs: () => ipcRenderer.invoke('get-logs'),
  clearLogs: () => ipcRenderer.invoke('clear-logs'),

  // Adaptadores de Rede
  getNetworkAdapters: () => ipcRenderer.invoke('get-network-adapters'),
  selectNetworkAdapter: (ip) => ipcRenderer.invoke('select-network-adapter', ip),

  // Pedidos em Tempo Real e Pedido Rápido
  getLiveOrders: () => ipcRenderer.invoke('get-live-orders'),
  updateOrderStatus: (orderId, newStatus) => ipcRenderer.invoke('update-order-status', orderId, newStatus),
  updateOrder: (orderId, orderData) => ipcRenderer.invoke('update-order', orderId, orderData),
  submitQuickOrder: (orderData) => ipcRenderer.invoke('submit-quick-order', orderData),
  settleQuickOrder: (orderId, payload) => ipcRenderer.invoke('settle-quick-order', orderId, payload),
  getHistoricalOrders: (filters) => ipcRenderer.invoke('get-historical-orders', filters),
  printOrderDirect: (order, printerName, paperWidth) => ipcRenderer.invoke('print-order-direct', order, printerName, paperWidth),
  getDeliveryZones: () => ipcRenderer.invoke('get-delivery-zones'),
  getCityCoords: () => ipcRenderer.invoke('get-city-coords'),
  geocodeAddress: (address) => ipcRenderer.invoke('geocode-address', address),
  checkDeliveryZoneCoords: (lat, lng) => ipcRenderer.invoke('check-delivery-zone-coords', lat, lng),
  customerLookup: (phone) => ipcRenderer.invoke('customer-lookup', phone),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),

  // Gestão de Comandas / Mesas
  getComandas: () => ipcRenderer.invoke('get-comandas'),
  printComandaBill: (comandaId) => ipcRenderer.invoke('print-comanda-bill', comandaId),
  closeComanda: (payload) => ipcRenderer.invoke('close-comanda', payload),
  deleteComandaItem: (orderItemId) => ipcRenderer.invoke('delete-comanda-item', orderItemId),
  migrateComandaItem: (payload) => ipcRenderer.invoke('migrate-comanda-item', payload),
  addComandaOrder: (payload) => ipcRenderer.invoke('add-comanda-order', payload),
  updateComandaResponsible: (payload) => ipcRenderer.invoke('update-comanda-responsible', payload),
  releaseComanda: (comandaId) => ipcRenderer.invoke('release-comanda', comandaId),
  toggleComandaActive: (comandaId) => ipcRenderer.invoke('toggle-comanda-active', comandaId),
  deleteComanda: (comandaId) => ipcRenderer.invoke('delete-comanda', comandaId),

  // Controle de Delivery Aberto / Fechado
  getDeliveryStatus: () => ipcRenderer.invoke('get-delivery-status'),
  setDeliveryStatus: (enabled) => ipcRenderer.invoke('set-delivery-status', enabled),

  // Controle de Casa Aberta / Fechada e Caixa
  getHouseStatus: () => ipcRenderer.invoke('get-house-status'),
  setHouseStatus: (enabled) => ipcRenderer.invoke('set-house-status', enabled),
  getCashierStatus: () => ipcRenderer.invoke('get-cashier-status'),
  openCashier: (data) => ipcRenderer.invoke('open-cashier', data),
  closeCashier: (data) => ipcRenderer.invoke('close-cashier', data),
  cashierTransaction: (data) => ipcRenderer.invoke('cashier-transaction', data),

  // Gestão de Usuários (Operadores e Garçons)
  getUsers: () => ipcRenderer.invoke('get-users'),
  createUser: (userData) => ipcRenderer.invoke('create-user', userData),
  deleteUser: (userId) => ipcRenderer.invoke('delete-user', userId),

  // Listeners
  onDeliveryStatusChanged: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('delivery-status-changed', sub)
    return () => ipcRenderer.removeListener('delivery-status-changed', sub)
  },
  onHouseStatusChanged: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('house-status-changed', sub)
    return () => ipcRenderer.removeListener('house-status-changed', sub)
  },
  onCashierOpened: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('cashier-opened', sub)
    return () => ipcRenderer.removeListener('cashier-opened', sub)
  },
  onCashierClosed: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('cashier-closed', sub)
    return () => ipcRenderer.removeListener('cashier-closed', sub)
  },
  onCashierTransaction: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('cashier-transaction', sub)
    return () => ipcRenderer.removeListener('cashier-transaction', sub)
  },
  onPrintLogAdded: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('print-log-added', sub)
    return () => ipcRenderer.removeListener('print-log-added', sub)
  },
  onVpsStatusChanged: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('vps-status-changed', sub)
    return () => ipcRenderer.removeListener('vps-status-changed', sub)
  },
  onCatalogUpdated: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('catalog-updated', sub)
    return () => ipcRenderer.removeListener('catalog-updated', sub)
  },
  onQueueFlushed: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('queue-flushed', sub)
    return () => ipcRenderer.removeListener('queue-flushed', sub)
  },
  onLocalOrderCreated: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('local-order-created', sub)
    return () => ipcRenderer.removeListener('local-order-created', sub)
  },
  onLocalInfoUpdated: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('local-info-updated', sub)
    return () => ipcRenderer.removeListener('local-info-updated', sub)
  },
  onLiveOrdersUpdated: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('live-orders-updated', sub)
    return () => ipcRenderer.removeListener('live-orders-updated', sub)
  },
  onComandasUpdated: (callback) => {
    const sub = (event, data) => callback(data)
    ipcRenderer.on('comandas-updated', sub)
    return () => ipcRenderer.removeListener('comandas-updated', sub)
  },

  // Utilitários
  showConfirm: (message) => ipcRenderer.invoke('show-confirm', message),
})

