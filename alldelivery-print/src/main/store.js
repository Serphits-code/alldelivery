const Store = require('electron-store')

const schema = {
  serverUrl: {
    type: 'string',
    default: '',
  },
  apiPassword: {
    type: 'string',
    default: '',
  },
  storeName: {
    type: 'string',
    default: 'Delícias da Quiteira',
  },
  localServerPort: {
    type: 'number',
    default: 3333,
  },
  autoStartWithSystem: {
    type: 'boolean',
    default: true,
  },
  cards: {
    type: 'array',
    default: [
      {
        id: 'card-1',
        name: 'Cozinha - Hambúrgueres',
        title: 'COZINHA - HAMBÚRGUERES',
        printerName: '',
        paperWidth: '80mm',
        allCategories: false,
        categoryIds: [],
        categoryNames: [],
        showPrices: false,
        autoCut: true,
        copies: 1,
        enabled: true,
      },
      {
        id: 'card-2',
        name: 'Bar - Bebidas',
        title: 'BAR - BEBIDAS',
        printerName: '',
        paperWidth: '80mm',
        allCategories: false,
        categoryIds: [],
        categoryNames: [],
        showPrices: false,
        autoCut: true,
        copies: 1,
        enabled: true,
      },
    ],
  },
  cachedCatalog: {
    type: 'object',
    default: {
      categories: [],
      products: [],
      comandas: [],
      deliveryZones: [],
      updatedAt: null,
    },
  },
  offlineQueue: {
    type: 'array',
    default: [],
  },
  printLogs: {
    type: 'array',
    default: [],
  },
}

const store = new Store({ schema })

module.exports = store
