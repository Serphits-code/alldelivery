// AllDelivery Print — Renderer Application Logic

// =========================================================================
// SISTEMA DE NOTIFICAÇÕES VISUAIS (SUBSTITUTO NÃO-BLOQUEANTE DO ALERT NATIVO)
// =========================================================================
function showAppToast(message, type = 'info') {
  let container = document.getElementById('appToastContainer')
  if (!container) {
    container = document.createElement('div')
    container.id = 'appToastContainer'
    container.className = 'fixed top-4 right-4 z-[9999] flex flex-col gap-2 max-w-sm pointer-events-none'
    document.body.appendChild(container)
  }

  const toast = document.createElement('div')
  const str = String(message || '')
  const isError = type === 'error' || str.includes('⚠️') || str.includes('Erro')
  const isSuccess = type === 'success' || str.includes('✅') || str.includes('✓') || str.includes('🚀') || str.includes('⚡')

  const bgBorder = isError
    ? 'bg-red-950/95 border-red-500/50 text-red-100 shadow-red-950/50'
    : isSuccess
      ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100 shadow-emerald-950/50'
      : 'bg-slate-900/95 border-indigo-500/50 text-slate-100 shadow-indigo-950/50'

  toast.className = `p-3.5 rounded-xl border shadow-2xl backdrop-blur text-xs font-bold transition-all duration-300 transform translate-y-2 opacity-0 pointer-events-auto flex items-start justify-between gap-3 ${bgBorder}`
  toast.innerHTML = `
    <div class="flex-1 whitespace-pre-line leading-relaxed">${escapeHtml(str)}</div>
    <button type="button" class="text-slate-400 hover:text-white font-bold text-sm leading-none p-0.5">✕</button>
  `

  toast.querySelector('button').onclick = () => {
    toast.classList.add('opacity-0', 'translate-y-2')
    setTimeout(() => toast.remove(), 250)
  }

  container.appendChild(toast)

  requestAnimationFrame(() => {
    toast.classList.remove('opacity-0', 'translate-y-2')
  })

  setTimeout(() => {
    if (toast.parentElement) {
      toast.classList.add('opacity-0', 'translate-y-2')
      setTimeout(() => toast.remove(), 250)
    }
  }, 4000)

  // Recupera o foco na janela do Electron
  window.focus()
}

// Substituir alert nativo do navegador para nunca congelar o foco do teclado no Electron
window.alert = function (msg) {
  showAppToast(String(msg || ''))
}

// Substituir confirm nativo para usar IPC do Electron e restaurar o foco
const originalConfirm = window.confirm
window.confirm = function (msg) {
  if (window.api && window.api.showConfirm) {
    return window.api.showConfirm(String(msg || ''))
  }
  // Fallback para navegador caso API não esteja disponível
  return Promise.resolve(originalConfirm(msg))
}

// Controle de interação do usuário para evitar perda de foco durante re-renderizações
let isUserInteractingWithForm = false
let focusProtectionTimeout = null

document.addEventListener('focusin', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    isUserInteractingWithForm = true
    if (focusProtectionTimeout) clearTimeout(focusProtectionTimeout)
  }
})

document.addEventListener('focusout', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    if (focusProtectionTimeout) clearTimeout(focusProtectionTimeout)
    // Pequeno delay para garantir que cliques em botões dentro de formulários/modais não disparem a proteção
    focusProtectionTimeout = setTimeout(() => {
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        isUserInteractingWithForm = false
      }
    }, 150)
  }
})

// Auto-selecionar conteúdo de campos numéricos e inputs ao receber foco
document.addEventListener('focusin', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
    window.focus()
    if (e.target.type === 'number' || e.target.classList.contains('input')) {
      setTimeout(() => {
        try {
          if (document.activeElement === e.target && e.target.select) {
            e.target.select()
          }
        } catch {}
      }, 30)
    }
  }
})

let appConfig = {
  cards: [],
  serverUrl: '',
  apiPassword: '',
  storeName: 'Delícias da Quiteira',
  localServerPort: 3333,
}

let installedPrinters = []
let availableCategories = []
let availableProducts = []
let printLogs = []
let currentLocalIp = '127.0.0.1'

// Estado do Pedido Rápido (PDV Balcão & Delivery)
let quickCart = []
let quickSelectedCategory = null
let quickPaymentMethod = 'dinheiro'
let quickOrderType = 'retirada' // 'retirada' | 'delivery'
let quickDeliveryZones = []
let quickSelectedZone = null
let quickDeliveryFee = 0
let quickCustomerLat = null
let quickCustomerLng = null
let quickMapInstance = null
let quickMapMarker = null
let quickMapZonePolygons = []
let lastSubmittedQuickOrder = null

// Inicialização
document.addEventListener('DOMContentLoaded', async () => {
  initTabs()
  await loadPrinters()
  await loadInitialConfig()
  await loadLocalInfo()
  await loadNetworkAdapters()
  setupEventListeners()
  setupRealtimeListeners()
  initKanbanSearch()
  initOrderModals()
  initQuickOrder()
  initQuickOrdersTab()
  initComandas()
  await loadLiveOrders()
  await loadComandas()
  await refreshCashierStatus()
  await loadUsersTable()

  // Polling automático contínuo para atualizar painel de pedidos, comandas, caixa e pedidos rápidos a cada 4s
  setInterval(() => {
    loadLiveOrders()
    refreshCashierStatus()
    const tabComandas = document.getElementById('tab-comandas')
    if (tabComandas && tabComandas.classList.contains('active')) {
      loadComandas()
    }
    const tabQuick = document.getElementById('tab-quick-orders')
    if (tabQuick && tabQuick.classList.contains('active')) {
      renderQuickOrdersTab()
    }
  }, 4000)
})

// ==========================================
// TABS
// ==========================================
function initTabs() {
  const tabs = document.querySelectorAll('.nav-tab')
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => t.classList.remove('active'))
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'))

      tab.classList.add('active')
      const targetId = tab.getAttribute('data-tab')
      const pane = document.getElementById(targetId)
      if (pane) pane.classList.add('active')

      if (targetId === 'tab-pedidos') {
        loadLiveOrders()
      } else if (targetId === 'tab-comandas') {
        loadComandas()
      } else if (targetId === 'tab-quick-orders') {
        renderQuickOrdersTab()
      } else if (targetId === 'tab-users') {
        loadUsersTable()
      } else if (targetId === 'tab-quick') {
        if (quickOrderType === 'delivery') {
          initQuickDeliveryMap()
          setTimeout(() => {
            if (quickMapInstance) quickMapInstance.invalidateSize()
          }, 150)
        }
      }
    })
  })
}

// ==========================================
// CARREGAMENTO DE DADOS
// ==========================================
async function loadPrinters() {
  try {
    if (window.api && window.api.getPrinters) {
      installedPrinters = await window.api.getPrinters()
    }
  } catch (e) {
    console.warn('Erro ao carregar impressoras:', e)
  }
}

async function loadInitialConfig() {
  try {
    if (!window.api) return
    const cfg = await window.api.getConfig()
    appConfig = cfg || appConfig

    document.getElementById('inputServerUrl').value = appConfig.serverUrl || ''
    document.getElementById('inputApiPassword').value = appConfig.apiPassword || ''
    document.getElementById('inputLocalPort').value = appConfig.localServerPort || 3333

    if (appConfig.storeName) {
      document.getElementById('appStoreName').textContent = appConfig.storeName
    }

    if (cfg.cachedCatalog) {
      availableCategories = cfg.cachedCatalog.categories || []
      availableProducts = cfg.cachedCatalog.products || []
    }

    printLogs = cfg.printLogs || []
    renderLogsTable()
    renderCards()
    updateQueueBadge(cfg.offlineQueue?.length || 0)
    renderQuickCatalog()
  } catch (e) {
    console.error('Erro ao carregar configurações:', e)
  }
}

async function loadLocalInfo() {
  try {
    if (!window.api) return
    const info = await window.api.getLocalInfo()
    if (info) {
      updateLocalInfoUI(info)
    }
  } catch (e) {
    console.warn('Erro ao carregar info local:', e)
  }
}

function updateLocalInfoUI(info) {
  currentLocalIp = info.localIp
  document.getElementById('localIpBadge').textContent = `Rede Local: ${info.localIp}:${info.port}`
  document.getElementById('localUrlText').textContent = info.url
  document.getElementById('localIpLabel').textContent = info.localIp
  document.getElementById('localPortLabel').textContent = info.port

  if (info.qrCodeDataUrl) {
    document.getElementById('localQrCodeImg').src = info.qrCodeDataUrl
  }
}

async function loadNetworkAdapters() {
  try {
    if (!window.api || !window.api.getNetworkAdapters) return
    const adapters = await window.api.getNetworkAdapters()
    const select = document.getElementById('selectNetworkAdapter')
    if (!select) return
    select.innerHTML = ''

    if (adapters.length === 0) {
      select.innerHTML = `<option value="127.0.0.1">Loopback (127.0.0.1)</option>`
      return
    }

    adapters.forEach((ad) => {
      const opt = document.createElement('option')
      opt.value = ad.address
      opt.textContent = ad.label
      if (ad.address === currentLocalIp) {
        opt.selected = true
      }
      select.appendChild(opt)
    })

    select.addEventListener('change', async (e) => {
      const newIp = e.target.value
      if (window.api.selectNetworkAdapter) {
        const res = await window.api.selectNetworkAdapter(newIp)
        if (res) {
          updateLocalInfoUI(res)
        }
      }
    })
  } catch (e) {
    console.warn('Erro ao carregar adaptadores de rede:', e)
  }
}

const STATUS_OPTIONS = [
  { id: 'em_preparo', label: '👨‍🍳 Em Preparo' },
  { id: 'novo', label: '🆕 Novo' },
  { id: 'pronto_retirada', label: '📦 Balcão (Retirada)' },
  { id: 'em_rota', label: '🛵 Em Rota' },
  { id: 'entregue', label: '✅ Entregue' },
]

// ==========================================
// RENDERIZAÇÃO DOS CARDS DE IMPRESSÃO
// ==========================================
function renderCards() {
  const container = document.getElementById('cardsList')
  const countBadge = document.getElementById('cardsCountBadge')
  const cards = appConfig.cards || []

  countBadge.textContent = cards.length
  container.innerHTML = ''

  if (cards.length === 0) {
    container.innerHTML = `
      <div class="col-span-2 text-center py-12 bg-slate-900/40 rounded-2xl border border-dashed border-slate-800 p-6">
        <div class="text-4xl mb-3">🖨️</div>
        <h3 class="font-bold text-white text-base">Nenhum card de impressão configurado</h3>
        <p class="text-xs text-slate-400 max-w-md mx-auto mt-1 mb-4">
          Clique no botão abaixo para adicionar seu primeiro card. Você pode criar regras separadas para cozinha, bar, lanches e balcão!
        </p>
        <button id="btnEmptyAddCard" class="btn-primary text-xs px-4 py-2">
          ➕ Criar Primeira Regra de Impressão
        </button>
      </div>
    `
    document.getElementById('btnEmptyAddCard')?.addEventListener('click', addNewCard)
    return
  }

  cards.forEach((card, index) => {
    const cardEl = document.createElement('div')
    cardEl.className = `print-card ${!card.enabled ? 'disabled' : ''}`
    cardEl.setAttribute('data-card-id', card.id)

    // Opções do Select de Impressoras
    let printerOptions = `<option value="">-- Selecione uma Impressora --</option>`
    installedPrinters.forEach((p) => {
      const selected = card.printerName === p.name ? 'selected' : ''
      const defaultTag = p.isDefault ? ' (Padrão)' : ''
      printerOptions += `<option value="${escapeHtml(p.name)}" ${selected}>${escapeHtml(p.displayName || p.name)}${defaultTag}</option>`
    })

    // Badges de Categorias
    let categoryChipsHtml = ''
    if (availableCategories.length === 0) {
      categoryChipsHtml = `<div class="text-[11px] text-slate-500 italic">Nenhuma categoria carregada. Conecte à nuvem para sincronizar o catálogo.</div>`
    } else {
      categoryChipsHtml = availableCategories
        .map((cat) => {
          const isSelected = (card.categoryIds || []).includes(cat.id)
          return `
            <div class="cat-chip ${isSelected ? 'selected' : ''}" data-cat-id="${cat.id}">
              ${isSelected ? '✓ ' : '+ '}${escapeHtml(cat.name)}
            </div>
          `
        })
        .join('')
    }

    // Chips de Status do Pedido para Disparo
    const cardTargetStatuses = Array.isArray(card.targetStatuses) && card.targetStatuses.length > 0
      ? card.targetStatuses
      : ['em_preparo']

    const statusChipsHtml = STATUS_OPTIONS.map((st) => {
      const isSelected = cardTargetStatuses.includes(st.id)
      return `
        <div class="status-chip ${isSelected ? 'selected' : ''}" data-status-id="${st.id}">
          ${isSelected ? '✓ ' : '+ '}${st.label}
        </div>
      `
    }).join('')

    cardEl.innerHTML = `
      <!-- Cabeçalho do Card -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-800">
        <div class="flex items-center gap-2">
          <span class="text-base">🖨️</span>
          <span class="font-bold text-white text-sm">Regra #${index + 1}</span>
        </div>
        <div class="flex items-center gap-3">
          <label class="flex items-center gap-2 text-xs text-slate-300 font-medium cursor-pointer">
            <span>Ativo</span>
            <div class="switch">
              <input type="checkbox" class="card-toggle-active" ${card.enabled ? 'checked' : ''}>
              <span class="slider"></span>
            </div>
          </label>
        </div>
      </div>

      <!-- Corpo do Card -->
      <div class="space-y-4 pt-4 text-xs">
        <div>
          <label class="block font-semibold text-slate-200 mb-1">
            Título no Cabeçalho do Cupom <span class="text-indigo-400 font-bold">*</span>
          </label>
          <input type="text" class="input w-full card-input-title font-bold tracking-wide uppercase" 
            placeholder="Ex: COZINHA - HAMBÚRGUERES" 
            value="${escapeHtml(card.title || '')}">
          <p class="text-[10px] text-slate-500 mt-0.5">Esse título será impresso em letras grandes no topo do cupom térmico.</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-slate-200 mb-1">Impressora do Computador</label>
            <select class="input w-full card-select-printer">
              ${printerOptions}
            </select>
          </div>
          <div>
            <label class="block font-semibold text-slate-200 mb-1">Largura</label>
            <select class="input w-full card-select-width">
              <option value="80mm" ${card.paperWidth === '80mm' ? 'selected' : ''}>80mm (Padrão)</option>
              <option value="58mm" ${card.paperWidth === '58mm' ? 'selected' : ''}>58mm (Estreita)</option>
            </select>
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label class="font-semibold text-slate-200">Categorias desta Impressora</label>
            <div class="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              <button class="px-2 py-0.5 rounded text-[10px] font-medium transition ${card.allCategories ? 'bg-indigo-600 text-white font-bold' : 'text-slate-400'} btn-cat-mode-all">
                Todas
              </button>
              <button class="px-2 py-0.5 rounded text-[10px] font-medium transition ${!card.allCategories ? 'bg-indigo-600 text-white font-bold' : 'text-slate-400'} btn-cat-mode-custom">
                Específicas
              </button>
            </div>
          </div>

          <div class="categories-box p-2.5 bg-slate-950/80 rounded-xl border border-slate-800/80 min-h-[50px] ${card.allCategories ? 'opacity-40 pointer-events-none' : ''}">
            <div class="flex flex-wrap gap-1.5 chips-container">
              ${categoryChipsHtml}
            </div>
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label class="font-semibold text-slate-200">Imprimir nos seguintes Status do Pedido:</label>
            <span class="text-[10px] text-slate-400">1 ou mais status</span>
          </div>
          <div class="flex flex-wrap gap-1.5 status-chips-container">
            ${statusChipsHtml}
          </div>
          <p class="text-[10px] text-slate-500 mt-1">Este card só imprimirá quando o pedido estiver em um dos status selecionados acima.</p>
        </div>

        <div class="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/60 text-[11px]">
          <label class="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input type="checkbox" class="card-opt-cut" ${card.autoCut ? 'checked' : ''}>
            <span>Cortar Papel</span>
          </label>
          <label class="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input type="checkbox" class="card-opt-prices" ${card.showPrices ? 'checked' : ''}>
            <span>Exibir Preços</span>
          </label>
          <div class="flex items-center gap-1">
            <span class="text-slate-400">Vias:</span>
            <select class="input py-0.5 px-1.5 text-[11px] card-select-copies">
              <option value="1" ${card.copies === 1 ? 'selected' : ''}>1 via</option>
              <option value="2" ${card.copies === 2 ? 'selected' : ''}>2 vias</option>
            </select>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-between pt-4 mt-4 border-t border-slate-800">
        <button class="btn-secondary text-[11px] px-3 py-1.5 flex items-center gap-1 btn-test-card">
          🖨️ Testar Impressão
        </button>
        <div class="flex items-center gap-2">
          <button class="btn-secondary text-[11px] px-2.5 py-1.5 btn-clone-card" title="Duplicar regra">
            📋 Duplicar
          </button>
          <button class="btn-danger text-[11px] px-2.5 py-1.5 btn-delete-card" title="Excluir regra">
            🗑️
          </button>
        </div>
      </div>
    `

    attachCardEvents(cardEl, card)
    container.appendChild(cardEl)
  })
}

function attachCardEvents(el, card) {
  el.querySelector('.card-input-title').addEventListener('input', (e) => {
    card.title = e.target.value.toUpperCase()
    saveCardsDebounced()
  })

  el.querySelector('.card-select-printer').addEventListener('change', (e) => {
    card.printerName = e.target.value
    saveCardsDebounced()
  })

  el.querySelector('.card-select-width').addEventListener('change', (e) => {
    card.paperWidth = e.target.value
    saveCardsDebounced()
  })

  el.querySelector('.card-toggle-active').addEventListener('change', (e) => {
    card.enabled = e.target.checked
    el.classList.toggle('disabled', !card.enabled)
    saveCardsDebounced()
  })

  const btnAll = el.querySelector('.btn-cat-mode-all')
  const btnCustom = el.querySelector('.btn-cat-mode-custom')
  const catBox = el.querySelector('.categories-box')

  btnAll.addEventListener('click', () => {
    card.allCategories = true
    btnAll.className = 'px-2 py-0.5 rounded text-[10px] font-medium transition bg-indigo-600 text-white font-bold btn-cat-mode-all'
    btnCustom.className = 'px-2 py-0.5 rounded text-[10px] font-medium transition text-slate-400 btn-cat-mode-custom'
    catBox.classList.add('opacity-40', 'pointer-events-none')
    saveCardsDebounced()
  })

  btnCustom.addEventListener('click', () => {
    card.allCategories = false
    btnCustom.className = 'px-2 py-0.5 rounded text-[10px] font-medium transition bg-indigo-600 text-white font-bold btn-cat-mode-custom'
    btnAll.className = 'px-2 py-0.5 rounded text-[10px] font-medium transition text-slate-400 btn-cat-mode-all'
    catBox.classList.remove('opacity-40', 'pointer-events-none')
    saveCardsDebounced()
  })

  el.querySelectorAll('.cat-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const catId = chip.getAttribute('data-cat-id')
      if (!card.categoryIds) card.categoryIds = []

      if (card.categoryIds.includes(catId)) {
        card.categoryIds = card.categoryIds.filter((id) => id !== catId)
        chip.classList.remove('selected')
        chip.textContent = '+ ' + chip.textContent.replace(/^([✓+]\s*)/, '')
      } else {
        card.categoryIds.push(catId)
        chip.classList.add('selected')
        chip.textContent = '✓ ' + chip.textContent.replace(/^([✓+]\s*)/, '')
      }
      saveCardsDebounced()
    })
  })

  el.querySelectorAll('.status-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const statusId = chip.getAttribute('data-status-id')
      if (!Array.isArray(card.targetStatuses) || card.targetStatuses.length === 0) {
        card.targetStatuses = ['em_preparo']
      }

      if (card.targetStatuses.includes(statusId)) {
        if (card.targetStatuses.length <= 1) {
          alert('A regra precisa ter pelo menos 1 status selecionado para disparar a impressão.')
          return
        }
        card.targetStatuses = card.targetStatuses.filter((s) => s !== statusId)
        chip.classList.remove('selected')
        chip.textContent = '+ ' + chip.textContent.replace(/^([✓+]\s*)/, '')
      } else {
        card.targetStatuses.push(statusId)
        chip.classList.add('selected')
        chip.textContent = '✓ ' + chip.textContent.replace(/^([✓+]\s*)/, '')
      }
      saveCardsDebounced()
    })
  })

  el.querySelector('.card-opt-cut').addEventListener('change', (e) => {
    card.autoCut = e.target.checked
    saveCardsDebounced()
  })

  el.querySelector('.card-opt-prices').addEventListener('change', (e) => {
    card.showPrices = e.target.checked
    saveCardsDebounced()
  })

  el.querySelector('.card-select-copies').addEventListener('change', (e) => {
    card.copies = parseInt(e.target.value) || 1
    saveCardsDebounced()
  })

  el.querySelector('.btn-test-card').addEventListener('click', async () => {
    try {
      const res = await window.api.testPrintCard(card)
      if (res && res.ok) {
        alert('Cupom de teste enviado à impressora!')
      } else {
        alert(`Erro na impressão: ${res?.error || 'Verifique se a impressora está ligada.'}`)
      }
    } catch (e) {
      alert(`Erro: ${e.message}`)
    }
  })

  el.querySelector('.btn-clone-card').addEventListener('click', () => {
    const clone = JSON.parse(JSON.stringify(card))
    clone.id = `card-${Date.now()}`
    clone.title = `${card.title} (CÓPIA)`
    appConfig.cards.push(clone)
    saveCardsImmediate()
    renderCards()
  })

  el.querySelector('.btn-delete-card').addEventListener('click', async () => {
    if (await window.confirm('Tem certeza que deseja excluir esta regra de impressão?')) {
      appConfig.cards = appConfig.cards.filter((c) => c.id !== card.id)
      saveCardsImmediate()
      renderCards()
    }
  })
}

function addNewCard() {
  const newId = `card-${Date.now()}`
  appConfig.cards.push({
    id: newId,
    name: 'Nova Regra',
    title: 'COZINHA',
    printerName: installedPrinters[0]?.name || '',
    paperWidth: '80mm',
    allCategories: true,
    categoryIds: [],
    targetStatuses: ['em_preparo'],
    showPrices: false,
    autoCut: true,
    copies: 1,
    enabled: true,
  })
  saveCardsImmediate()
  renderCards()
}

let saveCardsTimer = null
function saveCardsDebounced() {
  clearTimeout(saveCardsTimer)
  saveCardsTimer = setTimeout(saveCardsImmediate, 400)
}

async function saveCardsImmediate() {
  if (window.api && window.api.saveCards) {
    await window.api.saveCards(appConfig.cards)
  }
}

// ==========================================
// HELPERS PARA FORMATAÇÃO E TEMPORIZADORES (PARIDADE COM VPS)
// ==========================================
function formatPhone(phone) {
  if (!phone) return ''
  const cleaned = String(phone).replace(/\D/g, '')
  if (cleaned.length === 13 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 9)}-${cleaned.slice(9)}`
  }
  if (cleaned.length === 12 && cleaned.startsWith('55')) {
    return `+${cleaned.slice(0, 2)} (${cleaned.slice(2, 4)}) ${cleaned.slice(4, 8)}-${cleaned.slice(8)}`
  }
  if (cleaned.length === 11) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`
  }
  if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 6)}-${cleaned.slice(6)}`
  }
  return phone
}

function formatDate(date) {
  if (!date) return ''
  const d = new Date(date)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatElapsed(start, end) {
  if (!start) return null
  const startTime = new Date(start).getTime()
  if (isNaN(startTime)) return null
  const endTime = end ? new Date(end).getTime() : Date.now()
  const diffMs = Math.max(0, endTime - startTime)
  const minutes = Math.floor(diffMs / 60000)

  if (minutes < 1) return '<1min'
  if (minutes < 60) return `${minutes}min`

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `${hours}h ${rest}min` : `${hours}h`
}

function getStageTimer(order) {
  if (order.status === 'novo') return `Novo há ${formatElapsed(order.createdAt)}`
  if (order.status === 'em_preparo') return `Preparo há ${formatElapsed(order.preparedAt || order.createdAt)}`
  if (order.status === 'em_rota') return `Em rota há ${formatElapsed(order.sentAt || order.preparedAt || order.createdAt)}`
  if (order.status === 'pronto_retirada') return `No balcão há ${formatElapsed(order.readyForPickupAt || order.preparedAt || order.createdAt)}`
  if (order.status === 'entregue') {
    const total = formatElapsed(order.createdAt, order.deliveredAt)
    const route = formatElapsed(order.sentAt, order.deliveredAt)
    return route ? `Rota ${route} | total ${total}` : `Entregue em ${total}`
  }
  return `Atualizado há ${formatElapsed(order.updatedAt || order.createdAt)}`
}

function getStageChips(order) {
  const chips = []
  const newEnd = order.preparedAt || order.sentAt || order.readyForPickupAt || order.deliveredAt || null
  const newElapsed = formatElapsed(order.createdAt, newEnd)
  if (newElapsed) chips.push({ label: 'Novo', value: newElapsed })

  const prepEnd = order.readyForPickupAt || order.sentAt || order.deliveredAt || null
  const prepElapsed = formatElapsed(order.preparedAt, prepEnd)
  if (prepElapsed) chips.push({ label: 'Preparo', value: prepElapsed })

  const routeElapsed = formatElapsed(order.sentAt, order.deliveredAt || null)
  if (routeElapsed) chips.push({ label: 'Rota', value: routeElapsed })

  const pickupElapsed = formatElapsed(order.readyForPickupAt, null)
  if (pickupElapsed) chips.push({ label: 'Balcão', value: pickupElapsed })

  return chips
}

// ==========================================
// PAINEL DE PEDIDOS EM TEMPO REAL (KANBAN)
// ==========================================
let currentLiveOrders = []
let kanbanSearchQuery = ''

function initKanbanSearch() {
  const input = document.getElementById('kanbanSearchInput')
  const btnClear = document.getElementById('btnClearKanbanSearch')
  input?.addEventListener('input', (e) => {
    kanbanSearchQuery = e.target.value.toLowerCase().trim()
    btnClear?.classList.toggle('hidden', !kanbanSearchQuery)
    filterAndRenderKanban()
  })
  btnClear?.addEventListener('click', () => {
    if (input) input.value = ''
    kanbanSearchQuery = ''
    btnClear?.classList.add('hidden')
    filterAndRenderKanban()
  })
}

async function loadLiveOrders() {
  try {
    if (!window.api || !window.api.getLiveOrders) return
    const res = await window.api.getLiveOrders()
    currentLiveOrders = res?.orders || []
    filterAndRenderKanban()
    updateQuickOrdersBadge()
  } catch (e) {
    console.warn('Erro ao carregar pedidos em tempo real:', e)
  }
}

function filterAndRenderKanban() {
  // Proteção contra perda de foco: se o usuário estiver digitando, não atualiza o DOM
  if (isUserInteractingWithForm || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    return
  }

  let ordersToRender = currentLiveOrders
  if (kanbanSearchQuery) {
    const q = kanbanSearchQuery.replace(/^#/, '').toLowerCase()
    ordersToRender = currentLiveOrders.filter((o) => {
      const orderNum = String(o.orderNumber || o.displayId || o.localSeq || o.localId || '').toLowerCase()
      const custName = String(o.customerName || '').toLowerCase()
      const custPhone = String(o.customerPhone || o.phone || '').toLowerCase()
      const tableNum = String(o.comanda?.number || o.comandaNumber || '').toLowerCase()
      return (
        orderNum.includes(q) ||
        custName.includes(kanbanSearchQuery) ||
        custPhone.includes(kanbanSearchQuery) ||
        tableNum.includes(q)
      )
    })
  }
  renderKanbanOrders(ordersToRender)
}

function updateQuickOrdersBadge() {
  const badge = document.getElementById('quickOrdersPendingBadge')
  if (!badge) return
  const pending = currentLiveOrders.filter((o) => {
    const isQuick = (!o.comandaId && !o.comanda && o.type !== 'delivery') ||
      (o.observations || '').toLowerCase().includes('rápido') ||
      (o.observations || '').toLowerCase().includes('rapido')
    return isQuick && o.status !== 'entregue' && o.status !== 'cancelado' && !o.settled
  })
  badge.textContent = pending.length
}

function sortByStatusTimestamp(list, status) {
  return [...list].sort((a, b) => {
    const getTs = (o) => {
      if (status === 'novo') return new Date(o.createdAt || 0).getTime()
      if (status === 'em_preparo') return new Date(o.preparedAt || o.updatedAt || o.createdAt || 0).getTime()
      if (status === 'em_rota') return new Date(o.sentAt || o.updatedAt || o.preparedAt || o.createdAt || 0).getTime()
      if (status === 'pronto_retirada') return new Date(o.readyForPickupAt || o.updatedAt || o.preparedAt || o.createdAt || 0).getTime()
      if (status === 'entregue') return new Date(o.deliveredAt || o.sentAt || o.readyForPickupAt || o.updatedAt || o.createdAt || 0).getTime()
      return new Date(o.updatedAt || o.createdAt || 0).getTime()
    }
    const diff = getTs(b) - getTs(a)
    if (diff !== 0) return diff
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  })
}

function renderKanbanOrders(orders) {
  const colNovo = document.getElementById('colOrdersNovo')
  const colPreparo = document.getElementById('colOrdersPreparo')
  const colRota = document.getElementById('colOrdersRota')
  const colEntregue = document.getElementById('colOrdersEntregue')
  const colBalcao = document.getElementById('colOrdersBalcao')
  const colComanda = document.getElementById('colOrdersComanda')

  colNovo.innerHTML = ''
  colPreparo.innerHTML = ''
  colRota.innerHTML = ''
  colEntregue.innerHTML = ''
  colBalcao.innerHTML = ''
  colComanda.innerHTML = ''

  // Filtragem e ordenação cronológica: MAIS RECENTE EM CIMA, MAIS ANTIGO EM BAIXO
  const ordersBalcao = sortByStatusTimestamp(
    orders.filter((o) => o.status === 'pronto_retirada'),
    'pronto_retirada'
  )
  const ordersComanda = sortByStatusTimestamp(
    orders.filter((o) => (!!o.comandaId || o.type === 'local') && o.status !== 'entregue' && o.status !== 'cancelado' && o.status !== 'pronto_retirada'),
    'em_preparo'
  )
  const ordersNovo = sortByStatusTimestamp(
    orders.filter((o) => (o.status || 'novo') === 'novo'),
    'novo'
  )
  const ordersPreparo = sortByStatusTimestamp(
    orders.filter((o) => o.status === 'em_preparo'),
    'em_preparo'
  )
  const ordersRota = sortByStatusTimestamp(
    orders.filter((o) => o.status === 'em_rota'),
    'em_rota'
  )
  const ordersEntregue = sortByStatusTimestamp(
    orders.filter((o) => o.status === 'entregue'),
    'entregue'
  )

  // Renderizar cada coluna com o mais recente no topo
  ordersNovo.forEach((o) => colNovo.appendChild(createKanbanOrderCard(o)))
  ordersPreparo.forEach((o) => colPreparo.appendChild(createKanbanOrderCard(o)))
  ordersRota.forEach((o) => colRota.appendChild(createKanbanOrderCard(o)))
  ordersEntregue.forEach((o) => colEntregue.appendChild(createKanbanOrderCard(o)))
  ordersBalcao.forEach((o) => colBalcao.appendChild(createKanbanOrderCard(o)))
  ordersComanda.forEach((o) => colComanda.appendChild(createKanbanOrderCard(o)))

  // Mensagens vazias
  if (ordersNovo.length === 0) colNovo.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum pedido</div>'
  if (ordersPreparo.length === 0) colPreparo.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum pedido</div>'
  if (ordersRota.length === 0) colRota.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum pedido</div>'
  if (ordersEntregue.length === 0) colEntregue.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum pedido</div>'
  if (ordersBalcao.length === 0) colBalcao.innerHTML = '<div class="col-span-3 text-center py-6 text-xs text-slate-500 border border-dashed border-slate-800/80 rounded-xl">Nenhum pedido pronto para retirada</div>'
  if (ordersComanda.length === 0) colComanda.innerHTML = '<div class="col-span-3 text-center py-6 text-xs text-slate-500 border border-dashed border-slate-800/80 rounded-xl">Nenhum pedido na comanda local</div>'

  document.getElementById('colCountNovo').textContent = ordersNovo.length
  document.getElementById('colCountPreparo').textContent = ordersPreparo.length
  document.getElementById('colCountRota').textContent = ordersRota.length
  document.getElementById('colCountEntregue').textContent = ordersEntregue.length
  document.getElementById('colCountBalcao').textContent = ordersBalcao.length
  document.getElementById('colCountComanda').textContent = ordersComanda.length

  const totalActive = ordersNovo.length + ordersPreparo.length + ordersRota.length + ordersBalcao.length + ordersComanda.length
  document.getElementById('liveOrdersBadge').textContent = totalActive
}

function createKanbanOrderCard(order) {
  const el = document.createElement('div')
  el.className = 'bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs space-y-3 shadow-md hover:border-slate-700 transition-all'

  const orderNum = order.orderNumber
    ? `#${order.orderNumber}`
    : order.displayId
      ? `#${order.displayId}`
      : order.localSeq
        ? `#OFF-${String(order.localSeq).padStart(3, '0')}`
        : order.localId
          ? `#OFF-${String(order.localId).split('-').pop()}`
          : '#00'

  // Badges de Pagamento
  let payBadgeHtml = ''
  if (order.type !== 'local' || order.status === 'entregue' || order.settled) {
    if (order.paymentMethod === 'pix') {
      payBadgeHtml = (order.pixConfirmed || order.status === 'entregue' || order.status === 'pronto_retirada')
        ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-green-500/20 text-green-400">PIX</span>`
        : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-500/20 text-yellow-400 animate-pulse">PIX ⏳</span>`
    } else if (order.paymentMethod === 'dinheiro') {
      payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400">💵 Dinheiro</span>`
    } else if (order.paymentMethod === 'cartao_credito') {
      payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400">💳 Crédito</span>`
    } else if (order.paymentMethod === 'cartao_debito') {
      payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400">💳 Débito</span>`
    } else if (order.paymentMethod) {
      payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 uppercase">${escapeHtml(order.paymentMethod)}</span>`
    }
  }

  // Badges de Tipo
  let typeBadgeHtml = ''
  const mesaMatch = (order.customerName || '').match(/(?:Mesa|Comanda)\s*#?([0-9]+)/i)
  if (order.type === 'delivery') {
    typeBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-400">🛵 Delivery</span>`
  } else if (order.type === 'retirada') {
    typeBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/20 text-orange-400">📦 Retirada</span>`
  } else if (order.comanda || order.comandaId || mesaMatch) {
    const comNum = order.comanda?.number || order.comandaNumber || (mesaMatch ? mesaMatch[1] : 'Mesa')
    typeBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-400">🍽️ Mesa #${comNum}</span>`
  } else if (order.type === 'local') {
    typeBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">Local</span>`
  } else {
    typeBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">⚡ Pedido Rápido</span>`
  }

  // Telefone do Cliente
  const rawPhone = order.customerPhone || order.phone
  const phoneHtml = rawPhone ? `
    <div class="text-xs text-emerald-400 font-semibold flex items-center gap-1 mt-0.5">
      <span>📞</span>
      <span>${escapeHtml(formatPhone(rawPhone))}</span>
    </div>
  ` : ''

  // Endereço e Referência
  const rawAddress = order.customerAddress || order.address
  const addressNumber = order.addressNumber
  const reference = order.reference && !order.reference.startsWith('OFFLINE-') ? order.reference : null
  const formattedAddress = rawAddress ? (addressNumber ? `${rawAddress}, Nº ${addressNumber}` : rawAddress) : ''
  const addressHtml = (formattedAddress || reference) ? `
    <div class="text-xs text-slate-300 mt-1 flex items-start gap-1.5">
      <span class="text-slate-400 text-sm leading-none mt-0.5">📍</span>
      <div>
        <div class="font-medium text-slate-200">${escapeHtml(formattedAddress)}</div>
        ${reference ? `<div class="text-slate-400 text-[11px]">Ref: ${escapeHtml(reference)}</div>` : ''}
      </div>
    </div>
  ` : ''

  // Observações (limpas de [LOCAL-ID:...])
  const rawObs = order.observations || ''
  const cleanObs = rawObs.replace(/\[LOCAL-ID:[^\]]+\]/g, '').trim()
  const obsHtml = cleanObs ? `
    <div class="text-[11px] text-amber-200/90 italic bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-lg mt-1">
      Obs: ${escapeHtml(cleanObs)}
    </div>
  ` : ''

  // Lista detalhada de itens com adicionais, sabores, complementos e valores
  let itemsHtml = ''
  let itemsTotal = 0
  ;(order.items || []).forEach((it) => {
    const itQty = it.quantity || 1
    const pName = it.product?.name || it.name || 'Item'
    const unitPrice = Number(it.unitPrice || it.price || 0)
    const itTotalPrice = Number(it.totalPrice || unitPrice * itQty || 0)
    itemsTotal += itTotalPrice

    let flavorsHtml = ''
    if (it.flavors) {
      try {
        const fl = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
        if (Array.isArray(fl) && fl.length > 0) {
          flavorsHtml = `<div class="text-purple-400 text-[11px] ml-3 font-medium">Sabores: ${escapeHtml(fl.join(', '))}</div>`
        }
      } catch {}
    }

    let extrasHtml = ''
    if (it.extras && it.extras.length > 0) {
      extrasHtml = it.extras.map((ex) => {
        const exName = ex.nameSnapshot || ex.extra?.name || ex.name || 'Adicional'
        const exQty = ex.quantity || 1
        return `<div class="text-slate-400 text-[11px] ml-3 font-medium">+ ${exQty}x ${escapeHtml(exName)}</div>`
      }).join('')
    }

    let complementsHtml = ''
    if (it.complements && it.complements.length > 0) {
      complementsHtml = `<div class="text-teal-400 text-[11px] ml-3 font-medium">🧩 ${it.complements.map((c) => escapeHtml(c.complement?.name || c.name || '')).join(', ')}</div>`
    }

    let itemObsHtml = ''
    if (it.observations) {
      itemObsHtml = `<div class="text-slate-400 text-[10px] ml-3 italic">${escapeHtml(it.observations)}</div>`
    }

    itemsHtml += `
      <div class="text-xs">
        <div class="flex justify-between items-baseline gap-2">
          <span class="font-bold text-slate-100">${itQty}x ${escapeHtml(pName)}</span>
          <span class="text-slate-300 font-mono font-semibold whitespace-nowrap">R$ ${itTotalPrice.toFixed(2).replace('.', ',')}</span>
        </div>
        ${flavorsHtml}
        ${extrasHtml}
        ${complementsHtml}
        ${itemObsHtml}
      </div>
    `
  })

  // Financeiro
  const subtotal = Number(order.subtotal || itemsTotal || 0)
  const deliveryFee = Number(order.deliveryFee || 0)
  const total = Number(order.total || (subtotal + deliveryFee) || 0)

  // Troco
  let changeInfoHtml = ''
  if (order.paymentMethod === 'dinheiro' && order.changeFor && Number(order.changeFor) > total) {
    const troco = Number(order.changeFor) - total
    changeInfoHtml = `
      <div class="bg-amber-500/10 border border-amber-500/20 text-amber-300 px-2.5 py-1.5 rounded-lg text-xs flex justify-between items-center font-bold">
        <span>Troco p/ R$ ${Number(order.changeFor).toFixed(2).replace('.', ',')}</span>
        <span class="text-amber-200 font-mono">→ Dar R$ ${troco.toFixed(2).replace('.', ',')} de troco</span>
      </div>
    `
  }

  // Temporizadores
  const stageTimer = getStageTimer(order)
  const createdAtFormatted = order.createdAt ? formatDate(order.createdAt) : ''
  const stageChips = getStageChips(order)

  // Regras de botões de status estritas por tipo de pedido:
  // 1. Delivery: em_preparo -> vai exclusivamente para ROTA (NUNCA Balcão). Em rota -> Concluir e Entregar
  // 2. Retirada: em_preparo -> vai exclusivamente para Balcão (NUNCA Rota). Balcão -> Concluir e Entregar
  // 3. Pedido Rápido & Comanda: em_preparo -> vai DIRETO para Entregue (sem rota nem balcão)
  let advanceBtnHtml = ''
  if (order.status === 'novo') {
    advanceBtnHtml = `
      <button class="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-extrabold btn-order-advance flex items-center gap-1 text-xs" data-next="em_preparo">
        ▶️ Iniciar Preparo
      </button>
    `
  } else if (order.status === 'em_preparo') {
    const isQuick = (!order.comandaId && !order.comanda && order.type !== 'delivery') ||
      (order.observations || '').toLowerCase().includes('rápido') ||
      (order.observations || '').toLowerCase().includes('rapido')

    if (order.type === 'delivery') {
      advanceBtnHtml = `
        <button class="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-extrabold btn-order-advance flex items-center gap-1 text-xs shadow-sm" data-next="em_rota">
          🛵 Despachar p/ Rota
        </button>
      `
    } else if (order.type === 'retirada') {
      advanceBtnHtml = `
        <button class="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-extrabold btn-order-advance flex items-center gap-1 text-xs shadow-sm" data-next="pronto_retirada">
          📦 Pronto p/ Retirada
        </button>
      `
    } else {
      // Comanda / local -> direto entregue
      advanceBtnHtml = `
        <button class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold btn-order-advance flex items-center gap-1 text-xs shadow-sm" data-next="entregue">
          ✅ Concluir e Entregar
        </button>
      `
    }
  } else if (order.status === 'pronto_retirada') {
    const isSettled = order.settled || order.status === 'entregue'
    advanceBtnHtml = `
      <button class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold btn-order-advance flex items-center gap-1 text-xs shadow-sm" data-next="entregue">
        ${isSettled ? '✅ Concluir e Entregar' : '💳 Concluir / Baixa'}
      </button>
    `
  } else if (order.status === 'em_rota') {
    advanceBtnHtml = `
      <button class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold btn-order-advance flex items-center gap-1 text-xs shadow-sm" data-next="entregue">
        ✅ Concluir e Entregar
      </button>
    `
  }

  el.innerHTML = `
    <!-- Top Header: ID, Cancelar e Badges -->
    <div class="flex items-center justify-between pb-2 border-b border-slate-800/80">
      <div class="flex items-center gap-2">
        <span class="font-black text-white text-base font-mono">${orderNum}</span>
        <button type="button" class="w-5 h-5 rounded-full bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white flex items-center justify-center font-bold text-xs transition-colors btn-cancel-order" title="Cancelar Pedido">✕</button>
      </div>
      <div class="flex items-center gap-1 flex-wrap justify-end">
        ${payBadgeHtml}
        ${typeBadgeHtml}
      </div>
    </div>
 
    <!-- Troco se aplicável -->
    ${changeInfoHtml}

    <!-- Dados do Cliente -->
    <div>
      <div class="font-bold text-white text-sm">${escapeHtml(order.customerName || 'Cliente Balcão')}</div>
      ${phoneHtml}
      ${addressHtml}
      ${obsHtml}
    </div>

    <!-- Lista de Itens -->
    <div class="space-y-1.5 pt-2 border-t border-slate-800/80">
      ${itemsHtml}
    </div>

    <!-- Financeiro -->
    <div class="pt-2 border-t border-slate-800/80 text-xs space-y-1">
      <div class="flex justify-between text-slate-400">
        <span>Subtotal</span>
        <span class="font-mono font-medium">R$ ${subtotal.toFixed(2).replace('.', ',')}</span>
      </div>
      ${deliveryFee > 0 ? `
      <div class="flex justify-between text-slate-400">
        <span>Entrega</span>
        <span class="font-mono font-medium">R$ ${deliveryFee.toFixed(2).replace('.', ',')}</span>
      </div>
      ` : ''}
      <div class="flex justify-between font-extrabold text-white text-sm pt-0.5">
        <span>Total</span>
        <span class="font-mono text-emerald-400 font-black text-base">R$ ${total.toFixed(2).replace('.', ',')}</span>
      </div>
    </div>

    <!-- Temporizadores e Data de Criação -->
    <div class="pt-1.5 border-t border-slate-800/60 text-[11px] text-slate-400 space-y-0.5">
      <div class="flex items-center gap-1 text-slate-300 font-medium">
        <span>⏱️</span>
        <span>${escapeHtml(stageTimer)}</span>
      </div>
      <div>Criado ${createdAtFormatted}</div>
      ${stageChips.length > 0 ? `
        <div class="flex flex-wrap gap-1 mt-1">
          ${stageChips.map(c => `<span class="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-400 font-mono">${escapeHtml(c.label)}: ${escapeHtml(c.value)}</span>`).join('')}
        </div>
      ` : ''}
    </div>

    <!-- Ações: Editar, Imprimir com Seletor & Mudar Status -->
    <div class="flex items-center justify-between pt-2 border-t border-slate-800/80 gap-2">
      <div class="flex items-center gap-1.5">
        <button type="button" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold btn-edit-order-card flex items-center gap-1 text-xs transition-colors" title="Editar dados do pedido">
          ✏️ Editar
        </button>
        <button type="button" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold btn-print-order-card flex items-center gap-1 text-xs transition-colors" title="Prévia e Seleção de Impressora">
          🖨️ Imprimir
        </button>
      </div>
      <div class="flex items-center gap-1.5">
        ${advanceBtnHtml}
      </div>
    </div>
  `

  // Botão Cancelar Pedido
  el.querySelector('.btn-cancel-order')?.addEventListener('click', async (e) => {
    e.stopPropagation()
    if (await window.confirm(`Deseja realmente cancelar o pedido ${orderNum}?`)) {
      const targetId = order.id || order.localId
      if (targetId && window.api && window.api.updateOrderStatus) {
        await window.api.updateOrderStatus(targetId, 'cancelado')
        await loadLiveOrders()
      }
    }
  })

  // Botão Editar Pedido no Card
  el.querySelector('.btn-edit-order-card')?.addEventListener('click', (e) => {
    e.stopPropagation()
    openOrderEditModal(order)
  })

  // Botão Imprimir com Prévia e Seleção de Impressora
  el.querySelector('.btn-print-order-card')?.addEventListener('click', (e) => {
    e.stopPropagation()
    openOrderPrintModal(order)
  })

  // Botões Avançar Status
  el.querySelectorAll('.btn-order-advance').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const targetBtn = e.target.closest('.btn-order-advance')
      const nextSt = targetBtn?.getAttribute('data-next')
      const targetId = order.id || order.localId
      const isQuick = (!order.comandaId && !order.comanda && order.type !== 'delivery') ||
        (order.observations || '').toLowerCase().includes('rápido') ||
        (order.observations || '').toLowerCase().includes('rapido')
      const isCashDelivery = order.type === 'delivery' && (order.paymentMethod || '').toLowerCase().includes('dinheiro')
      const needsSettle = (order.type === 'retirada' || isQuick || isCashDelivery) && !order.settled && order.status !== 'entregue'

      if (nextSt === 'entregue' && needsSettle) {
        openQuickOrderCheckout(order)
        return
      }

      if (nextSt && targetId && window.api && window.api.updateOrderStatus) {
        await window.api.updateOrderStatus(targetId, nextSt)
        await loadLiveOrders()
        await refreshCashierStatus()
      }
    })
  })

  return el
}

// ==========================================
// MODAIS DE EDIÇÃO E IMPRESSÃO DE PEDIDOS
// ==========================================
let currentEditingOrder = null
let currentPrintingOrder = null

function initOrderModals() {
  // Modal de Edição
  document.getElementById('btnCloseOrderEdit')?.addEventListener('click', closeOrderEditModal)
  document.getElementById('btnCancelOrderEdit')?.addEventListener('click', closeOrderEditModal)
  document.getElementById('btnSaveOrderEdit')?.addEventListener('click', saveOrderEditAction)

  // Modal de Impressão
  document.getElementById('btnCloseOrderPrint')?.addEventListener('click', closeOrderPrintModal)
  document.getElementById('btnCancelOrderPrint')?.addEventListener('click', closeOrderPrintModal)
  document.getElementById('btnConfirmOrderPrint')?.addEventListener('click', confirmOrderPrintAction)
}

let editOrderDraftItems = []

function renderEditOrderItemsList() {
  const container = document.getElementById('editOrderItemsList')
  const countEl = document.getElementById('editOrderItemsCount')
  const subtotalEl = document.getElementById('editOrderSubtotalDisplay')
  const feeEl = document.getElementById('editOrderFeeDisplay')
  const totalEl = document.getElementById('editOrderTotalDisplay')

  if (!container) return

  if (countEl) countEl.textContent = String(editOrderDraftItems.length)

  const deliveryFee = Number(currentEditingOrder?.deliveryFee || 0)
  const computedSubtotal = editOrderDraftItems.reduce((acc, it) => {
    const itemTotal = Number(it.totalPrice !== undefined && it.totalPrice !== null ? it.totalPrice : (it.unitPrice || 0) * (it.quantity || 1))
    return acc + itemTotal
  }, 0)
  const computedTotal = computedSubtotal + deliveryFee

  if (subtotalEl) subtotalEl.textContent = `R$ ${computedSubtotal.toFixed(2).replace('.', ',')}`
  if (feeEl) feeEl.textContent = `R$ ${deliveryFee.toFixed(2).replace('.', ',')}`
  if (totalEl) totalEl.textContent = `R$ ${computedTotal.toFixed(2).replace('.', ',')}`

  if (editOrderDraftItems.length === 0) {
    container.innerHTML = '<div class="text-slate-500 text-xs text-center py-4">Nenhum item restante no pedido. Adicione produtos abaixo.</div>'
    return
  }

  container.innerHTML = editOrderDraftItems
    .map((it, idx) => {
      const qty = it.quantity || 1
      const unitP = Number(it.unitPrice || 0)
      const itTotal = Number(it.totalPrice !== undefined && it.totalPrice !== null ? it.totalPrice : unitP * qty)

      let extrasInfo = ''
      if (it.flavors && it.flavors.length > 0) {
        extrasInfo += `<div class="text-[10px] text-purple-400 font-bold">Sabores: ${escapeHtml(it.flavors.join(', '))}</div>`
      }
      if (it.extras && it.extras.length > 0) {
        it.extras.forEach((ex) => {
          const exName = ex.nameSnapshot || ex.name || 'Adicional'
          const exPrice = Number(ex.price || 0)
          const pStr = exPrice > 0 ? ` (+R$ ${exPrice.toFixed(2).replace('.', ',')})` : ''
          extrasInfo += `<div class="text-[10px] text-amber-400 font-medium">+ ${ex.quantity || 1}x ${escapeHtml(exName)}${pStr}</div>`
        })
      }
      if (it.complements && it.complements.length > 0) {
        const cNames = it.complements.map((c) => c.complement?.name || c.name || c).join(', ')
        extrasInfo += `<div class="text-[10px] text-teal-400 font-medium">🧩 ${escapeHtml(cNames)}</div>`
      }
      if (it.observations) {
        extrasInfo += `<div class="text-[10px] text-slate-400 italic">Obs: ${escapeHtml(it.observations)}</div>`
      }

      return `
        <div class="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 text-xs">
          <div class="flex-1 min-w-0">
            <div class="flex items-baseline justify-between">
              <span class="font-bold text-slate-100 truncate">${escapeHtml(it.name)}</span>
              <span class="font-mono text-emerald-400 font-bold ml-2 shrink-0">R$ ${itTotal.toFixed(2).replace('.', ',')}</span>
            </div>
            <div class="text-[10px] text-slate-400 font-mono">Un: R$ ${unitP.toFixed(2).replace('.', ',')}</div>
            ${extrasInfo}
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" class="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs active:scale-95" onclick="changeEditItemQty(${idx}, -1)" title="Diminuir quantidade">−</button>
            <span class="w-6 text-center font-bold text-white font-mono">${qty}</span>
            <button type="button" class="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs active:scale-95" onclick="changeEditItemQty(${idx}, 1)" title="Aumentar quantidade">+</button>
            <button type="button" class="w-7 h-7 ml-1 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white font-bold flex items-center justify-center text-xs transition-colors" onclick="removeEditItem(${idx})" title="Excluir este item do pedido">✕</button>
          </div>
        </div>
      `
    })
    .join('')
}

function changeEditItemQty(idx, delta) {
  const item = editOrderDraftItems[idx]
  if (!item) return
  const newQty = (item.quantity || 1) + delta
  if (newQty <= 0) {
    removeEditItem(idx)
    return
  }
  const extrasSum = (item.extras || []).reduce((acc, ex) => acc + (Number(ex.price || 0)) * (Number(ex.quantity || 1)), 0)
  const basePrice = Number(item.unitPrice || item.price || 0)
  item.quantity = newQty
  item.totalPrice = (basePrice + extrasSum) * newQty
  renderEditOrderItemsList()
}

function removeEditItem(idx) {
  editOrderDraftItems.splice(idx, 1)
  renderEditOrderItemsList()
}

window.changeEditItemQty = changeEditItemQty
window.removeEditItem = removeEditItem

function openOrderEditModal(order) {
  currentEditingOrder = order
  const modal = document.getElementById('modalOrderEdit')
  if (!modal) return

  const num = order.orderNumber ? `#${order.orderNumber}` : order.displayId ? `#${order.displayId}` : '#00'
  const title = document.getElementById('editOrderModalTitle')
  if (title) title.textContent = `✏️ Editar Pedido ${num}`

  const nameInput = document.getElementById('editOrderCustomerName')
  if (nameInput) nameInput.value = order.customerName || ''

  const phoneInput = document.getElementById('editOrderCustomerPhone')
  if (phoneInput) phoneInput.value = order.customerPhone || order.phone || ''

  const statusSelect = document.getElementById('editOrderStatus')
  if (statusSelect) statusSelect.value = order.status || 'novo'

  const addressInput = document.getElementById('editOrderAddress')
  if (addressInput) addressInput.value = order.customerAddress || order.address || ''

  const addressNumInput = document.getElementById('editOrderAddressNumber')
  if (addressNumInput) addressNumInput.value = order.addressNumber || ''

  const refInput = document.getElementById('editOrderReference')
  if (refInput) refInput.value = order.reference || ''

  const paySelect = document.getElementById('editOrderPaymentMethod')
  if (paySelect) paySelect.value = order.paymentMethod || 'dinheiro'

  const changeInput = document.getElementById('editOrderChangeFor')
  if (changeInput) changeInput.value = order.changeFor ? Number(order.changeFor) : ''

  const obsInput = document.getElementById('editOrderObs')
  if (obsInput) obsInput.value = order.observations || ''

  // Popular Select de Adição de Produtos com catálogo disponível
  const selectProd = document.getElementById('selectEditAddProduct')
  if (selectProd) {
    selectProd.innerHTML = '<option value="">-- Selecione um produto para adicionar --</option>'
    const prods = (availableProducts || []).filter((p) => p.active !== false)
    prods.forEach((p) => {
      const opt = document.createElement('option')
      opt.value = p.id
      const optNotes = []
      if (p.flavors && p.flavors.length > 0) optNotes.push(`${p.flavors.length} sabores`)
      if (p.extras && p.extras.length > 0) optNotes.push(`${p.extras.length} adicionais`)
      const hasOpts = optNotes.length > 0 ? ` (${optNotes.join(', ')})` : ''
      opt.textContent = `${p.name} - R$ ${Number(p.price || 0).toFixed(2).replace('.', ',')}${hasOpts}`
      selectProd.appendChild(opt)
    })
  }

  const btnAdd = document.getElementById('btnEditAddProduct')
  if (btnAdd) {
    btnAdd.onclick = () => {
      const selectProdEl = document.getElementById('selectEditAddProduct')
      const prodId = selectProdEl?.value
      if (!prodId) {
        showAppToast('Selecione um produto no dropdown para adicionar.', 'warning')
        return
      }
      const prod = (availableProducts || []).find((p) => p.id === prodId)
      if (!prod) return
      openProductCustomizeModal(prod, 'edit-order')
    }
  }

  // Inicializar itens rascunho com suporte completo a clone
  editOrderDraftItems = (order.items || []).map((it) => {
    let flavorsArr = []
    if (it.flavors) {
      try {
        flavorsArr = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
      } catch {}
    }
    const extrasArr = (it.extras || []).map((e) => ({
      extraId: e.extraId || e.extra?.id || e.id,
      name: e.nameSnapshot || e.extra?.name || e.name || 'Adicional',
      price: Number(e.price || e.extra?.price || 0),
      quantity: Number(e.quantity || 1),
    }))
    const complementsArr = (it.complements || []).map((c) => ({
      complementId: c.complementId || c.complement?.id || c.id,
      name: c.complement?.name || c.name || c,
    }))

    const unitPrice = Number(it.unitPrice || it.price || it.product?.price || 0)
    const qty = Number(it.quantity || 1)
    const totalPrice = Number(it.totalPrice !== undefined && it.totalPrice !== null ? it.totalPrice : unitPrice * qty)

    return {
      productId: it.productId || it.product?.id,
      name: it.product?.name || it.name || 'Produto',
      quantity: qty,
      unitPrice: unitPrice,
      totalPrice: totalPrice,
      flavors: Array.isArray(flavorsArr) ? flavorsArr : [],
      extras: extrasArr,
      complements: complementsArr,
      observations: it.observations || '',
    }
  })

  renderEditOrderItemsList()
  modal.classList.remove('hidden')
}

function closeOrderEditModal() {
  currentEditingOrder = null
  editOrderDraftItems = []
  document.getElementById('modalOrderEdit')?.classList.add('hidden')
}

async function saveOrderEditAction() {
  if (!currentEditingOrder) return
  const targetId = currentEditingOrder.id || currentEditingOrder.localId
  if (!targetId) return

  if (editOrderDraftItems.length === 0) {
    showAppToast('O pedido deve conter pelo menos um item!', 'warning')
    return
  }

  const saveBtn = document.getElementById('btnSaveOrderEdit')
  if (saveBtn) {
    saveBtn.disabled = true
    saveBtn.textContent = 'Salvando...'
  }

  const deliveryFee = Number(currentEditingOrder.deliveryFee || 0)
  const computedSubtotal = editOrderDraftItems.reduce((acc, it) => {
    return acc + Number(it.totalPrice !== undefined && it.totalPrice !== null ? it.totalPrice : (it.unitPrice || 0) * (it.quantity || 1))
  }, 0)
  const computedTotal = computedSubtotal + deliveryFee

  const changeVal = document.getElementById('editOrderChangeFor')?.value
  const payload = {
    customerName: (document.getElementById('editOrderCustomerName')?.value || '').trim() || 'Cliente Balcão',
    customerPhone: (document.getElementById('editOrderCustomerPhone')?.value || '').trim() || currentEditingOrder.customerPhone || currentEditingOrder.phone || '',
    status: document.getElementById('editOrderStatus')?.value || currentEditingOrder.status,
    customerAddress: (document.getElementById('editOrderAddress')?.value || '').trim() || null,
    addressNumber: (document.getElementById('editOrderAddressNumber')?.value || '').trim() || null,
    reference: (document.getElementById('editOrderReference')?.value || '').trim() || null,
    paymentMethod: document.getElementById('editOrderPaymentMethod')?.value || currentEditingOrder.paymentMethod,
    changeFor: changeVal ? parseFloat(changeVal) : null,
    observations: (document.getElementById('editOrderObs')?.value || '').trim(),
    items: editOrderDraftItems,
    subtotal: computedSubtotal,
    deliveryFee: deliveryFee,
    total: computedTotal,
  }

  try {
    const res = await window.api.updateOrder(targetId, payload)
    if (res && res.ok) {
      showAppToast('✓ Pedido e itens atualizados com sucesso!', 'success')
      closeOrderEditModal()
      await loadLiveOrders()
      await loadComandas()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      }
    } else {
      showAppToast(`Erro ao atualizar pedido: ${res?.error || 'Falha ao salvar dados'}`, 'error')
    }
  } catch (err) {
    showAppToast(`Erro ao atualizar pedido: ${err.message}`, 'error')
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false
      saveBtn.textContent = 'Salvar Alterações'
    }
  }
}

function openOrderPrintModal(order) {
  currentPrintingOrder = order
  const modal = document.getElementById('modalOrderPrint')
  if (!modal) return

  const num = order.orderNumber ? `#${order.orderNumber}` : order.displayId ? `#${order.displayId}` : '#00'
  const title = document.getElementById('printModalTitle')
  if (title) title.textContent = `🖨️ Imprimir Pedido ${num}`

  // Popular Select de Impressoras
  const selectPrinter = document.getElementById('selectPrintModalPrinter')
  if (selectPrinter) {
    selectPrinter.innerHTML = ''
    if (!installedPrinters || installedPrinters.length === 0) {
      selectPrinter.innerHTML = '<option value="">Impressora Padrão do Sistema</option>'
    } else {
      installedPrinters.forEach((p) => {
        const pName = typeof p === 'string' ? p : p.name || p.displayName
        const opt = document.createElement('option')
        opt.value = pName
        opt.textContent = pName
        selectPrinter.appendChild(opt)
      })
    }
  }

  // Renderizar Prévia do Cupom Térmico
  renderReceiptPreviewInModal(order)

  modal.classList.remove('hidden')
}

function closeOrderPrintModal() {
  currentPrintingOrder = null
  document.getElementById('modalOrderPrint')?.classList.add('hidden')
}

function renderReceiptPreviewInModal(order) {
  const container = document.getElementById('printModalReceiptPreview')
  if (!container) return

  const num = order.orderNumber ? `#${order.orderNumber}` : order.displayId ? `#${order.displayId}` : '#00'
  const storeName = appConfig.storeName || 'Delícias da Quiteira'
  const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleString('pt-BR') : new Date().toLocaleString('pt-BR')

  let itemsHtml = ''
  ;(order.items || []).forEach((it) => {
    const qty = it.quantity || 1
    const pName = it.product?.name || it.name || 'Item'
    const unitPrice = Number(it.unitPrice || it.price || 0)
    const itTotal = Number(it.totalPrice || unitPrice * qty || 0)

    let extraLines = ''
    if (it.flavors) {
      try {
        const fl = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
        if (Array.isArray(fl) && fl.length > 0) extraLines += `<div class="text-[10px] text-purple-400 font-bold">Sabores: ${escapeHtml(fl.join(', '))}</div>`
      } catch {}
    }
    if (it.extras && it.extras.length > 0) {
      it.extras.forEach((ex) => {
        const exName = ex.nameSnapshot || ex.name || 'Adicional'
        const exPrice = Number(ex.price || 0)
        const pStr = exPrice > 0 ? ` (+R$ ${exPrice.toFixed(2).replace('.', ',')})` : ''
        extraLines += `<div class="text-[10px] text-amber-400 font-medium">+ ${ex.quantity || 1}x ${escapeHtml(exName)}${pStr}</div>`
      })
    }
    if (it.complements && it.complements.length > 0) {
      const compNames = it.complements.map((c) => c.complement?.name || c.name || c).filter(Boolean).join(', ')
      if (compNames) extraLines += `<div class="text-[10px] text-teal-400 font-medium">🧩 ${escapeHtml(compNames)}</div>`
    }
    if (it.observations) {
      extraLines += `<div class="text-[10px] text-slate-400 italic">Obs: ${escapeHtml(it.observations)}</div>`
    }

    itemsHtml += `
      <div class="py-1.5 border-b border-dashed border-slate-700/60">
        <div class="flex justify-between items-baseline font-bold text-slate-100">
          <span>${qty}x ${escapeHtml(pName)}</span>
          <span class="font-mono text-emerald-400">R$ ${itTotal.toFixed(2).replace('.', ',')}</span>
        </div>
        ${extraLines}
      </div>
    `
  })

  const subtotal = Number(order.subtotal || 0)
  const deliveryFee = Number(order.deliveryFee || 0)
  const total = Number(order.total || subtotal + deliveryFee)
  const changeFor = order.changeFor ? Number(order.changeFor) : null
  const trocoReturn = changeFor && changeFor > total ? changeFor - total : 0

  let orderTypeLabel = 'BALCÃO'
  if (order.comanda?.number || order.comandaNumber || (order.reference && /Mesa\s*#?[0-9]+/i.test(order.reference))) {
    const mMatch = order.reference ? order.reference.match(/Mesa\s*#?([0-9]+)/i) : null
    const mNum = order.comanda?.number || order.comandaNumber || (mMatch ? mMatch[1] : 'LOCAL')
    orderTypeLabel = `MESA #${mNum}`
  } else if (order.type === 'delivery') {
    orderTypeLabel = 'DELIVERY'
  } else if (order.type === 'retirada') {
    orderTypeLabel = 'RETIRADA NO BALCÃO'
  } else if (order.type === 'rapido') {
    orderTypeLabel = 'BALCÃO / PEDIDO RÁPIDO'
  }

  const rawAddress = order.customerAddress || order.address || ''
  const addressNum = order.addressNumber ? `, Nº ${order.addressNumber}` : ''
  const addressLine = rawAddress ? `${rawAddress}${addressNum}` : ''

  let paymentsBreakdown = ''
  if (Array.isArray(order.settledPayments) && order.settledPayments.length > 0) {
    paymentsBreakdown = order.settledPayments
      .map((p) => {
        const mLabel = p.method === 'dinheiro' ? 'Dinheiro' : p.method === 'pix' ? 'PIX' : p.method === 'cartao_debito' ? 'Débito' : p.method === 'cartao_credito' ? 'Crédito' : p.method
        const trInfo = p.changeFor ? ` (Troco p/ R$ ${Number(p.changeFor).toFixed(2).replace('.', ',')})` : ''
        return `<div class="flex justify-between text-[10px] text-slate-300"><span>• ${escapeHtml(mLabel)}:</span><span class="font-mono">R$ ${Number(p.amount).toFixed(2).replace('.', ',')}${trInfo}</span></div>`
      })
      .join('')
  }

  container.innerHTML = `
    <div class="text-center border-b border-dashed border-slate-700 pb-2">
      <div class="font-black text-sm tracking-wider uppercase text-white">${escapeHtml(storeName)}</div>
      <div class="text-[11px] font-bold text-indigo-400 mt-0.5">CUPOM DE PEDIDO ${num}</div>
      <div class="text-[10px] text-slate-400">${escapeHtml(dateStr)}</div>
    </div>

    <div class="py-1.5 border-b border-dashed border-slate-700 text-[11px] space-y-0.5">
      <div><span class="font-bold text-slate-400">CLIENTE:</span> <span class="text-white font-bold">${escapeHtml(order.customerName || 'Balcão')}</span></div>
      ${order.customerPhone ? `<div><span class="font-bold text-slate-400">FONE:</span> <span class="text-slate-200">${escapeHtml(order.customerPhone)}</span></div>` : ''}
      ${addressLine ? `<div><span class="font-bold text-slate-400">END:</span> <span class="text-slate-200">${escapeHtml(addressLine)}</span></div>` : ''}
      ${order.reference ? `<div><span class="font-bold text-slate-400">REF:</span> <span class="text-slate-400">${escapeHtml(order.reference)}</span></div>` : ''}
      <div><span class="font-bold text-slate-400">TIPO:</span> <span class="text-white font-bold uppercase">${escapeHtml(orderTypeLabel)}</span></div>
      ${order.type === 'retirada' ? `
        <div class="bg-orange-500/20 text-orange-400 font-extrabold text-center py-1.5 rounded-lg border border-orange-500/30 uppercase tracking-wider text-xs my-1">
          📦 PEDIDO PARA RETIRADA NO BALCÃO
        </div>
      ` : ''}
      <div><span class="font-bold text-slate-400">PAGAMENTO:</span> <span class="text-slate-200 uppercase font-bold">${escapeHtml(order.paymentMethod || 'Não informado')}</span></div>
      ${paymentsBreakdown ? `<div class="pt-0.5 pb-0.5 space-y-0.5 border-t border-dashed border-slate-800">${paymentsBreakdown}</div>` : ''}
      ${changeFor ? `<div class="text-amber-300 font-bold">VALOR RECEBIDO: R$ ${changeFor.toFixed(2).replace('.', ',')}</div>` : ''}
      ${trocoReturn > 0 ? `<div class="text-emerald-400 font-bold">TROCO A DEVOLVER: R$ ${trocoReturn.toFixed(2).replace('.', ',')}</div>` : ''}
      ${order.observations ? `<div class="italic text-slate-300 mt-1 bg-slate-900/90 p-1.5 rounded border border-slate-800">Obs: ${escapeHtml(order.observations)}</div>` : ''}
    </div>

    <div class="py-1">
      <div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider pb-1">ITENS DO PEDIDO</div>
      ${itemsHtml}
    </div>

    <div class="border-t border-dashed border-slate-700 pt-2 text-[11px] space-y-1">
      <div class="flex justify-between text-slate-400">
        <span>Subtotal</span>
        <span class="font-mono font-bold text-slate-200">R$ ${subtotal.toFixed(2).replace('.', ',')}</span>
      </div>
      ${deliveryFee > 0 ? `
      <div class="flex justify-between text-slate-400">
        <span>Taxa de Entrega</span>
        <span class="font-mono font-bold text-slate-200">R$ ${deliveryFee.toFixed(2).replace('.', ',')}</span>
      </div>
      ` : ''}
      <div class="flex justify-between font-black text-sm text-white pt-1 border-t border-dashed border-slate-700">
        <span>TOTAL</span>
        <span class="text-emerald-400 font-mono text-base font-black">R$ ${total.toFixed(2).replace('.', ',')}</span>
      </div>
    </div>
  `
}

async function confirmOrderPrintAction() {
  if (!currentPrintingOrder) return

  const printer = document.getElementById('selectPrintModalPrinter')?.value || ''
  const paperWidth = document.getElementById('selectPrintModalWidth')?.value || '80mm'
  const btn = document.getElementById('btnConfirmOrderPrint')

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Enviando...'
  }

  try {
    const res = await window.api.printOrderDirect(currentPrintingOrder, printer, paperWidth)
    if (res && res.ok) {
      alert('🖨️ Pedido enviado com sucesso para a impressora!')
      closeOrderPrintModal()
    } else {
      alert(`⚠️ Erro ao imprimir: ${res?.error || 'Falha na comunicação com a impressora'}`)
    }
  } catch (err) {
    alert(`Erro ao imprimir: ${err.message}`)
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = '🖨️ Imprimir Agora'
    }
  }
}


// ==========================================
// PEDIDO RÁPIDO (BALCÃO & DELIVERY NO ELECTRON)
// ==========================================
let quickAccordionOpenMap = {}

function initQuickOrder() {
  const btnSubmit = document.getElementById('btnSubmitQuickOrder')
  const searchInput = document.getElementById('quickSearchInput')
  const btnClearSearch = document.getElementById('btnClearQuickSearch')
  const btnClear = document.getElementById('btnQuickClearCart')
  const inputChangeFor = document.getElementById('quickChangeFor')

  const btnTypeBalcao = document.getElementById('btnQuickTypeBalcao')
  const btnTypeDelivery = document.getElementById('btnQuickTypeDelivery')
  const customerNameBox = document.getElementById('quickCustomerNameBox')
  const deliveryFieldsBox = document.getElementById('quickDeliveryFieldsBox')

  function setQuickOrderType(type) {
    quickOrderType = type
    if (type === 'retirada') {
      btnTypeBalcao?.classList.add('bg-indigo-600', 'text-white', 'shadow')
      btnTypeBalcao?.classList.remove('text-slate-400')
      btnTypeDelivery?.classList.remove('bg-indigo-600', 'text-white', 'shadow')
      btnTypeDelivery?.classList.add('text-slate-400')
      customerNameBox?.classList.remove('hidden')
      deliveryFieldsBox?.classList.add('hidden')
      quickDeliveryFee = 0
    } else {
      btnTypeDelivery?.classList.add('bg-indigo-600', 'text-white', 'shadow')
      btnTypeDelivery?.classList.remove('text-slate-400')
      btnTypeBalcao?.classList.remove('bg-indigo-600', 'text-white', 'shadow')
      btnTypeBalcao?.classList.add('text-slate-400')
      customerNameBox?.classList.add('hidden')
      deliveryFieldsBox?.classList.remove('hidden')
      quickDeliveryFee = quickSelectedZone ? Number(quickSelectedZone.fee || 0) : 0
      loadQuickDeliveryZones().then(() => {
        initQuickDeliveryMap()
      })
      setTimeout(() => {
        if (quickMapInstance) quickMapInstance.invalidateSize()
      }, 150)
    }
    renderQuickCart()
  }

  btnTypeBalcao?.addEventListener('click', () => setQuickOrderType('retirada'))
  btnTypeDelivery?.addEventListener('click', () => setQuickOrderType('delivery'))

  // Carregar zonas de entrega disponíveis
  loadQuickDeliveryZones()

  // Botão de localização de endereço no mapa
  const btnGeocode = document.getElementById('btnQuickGeocodeAddress')
  btnGeocode?.addEventListener('click', geocodeQuickAddressAction)

  // Listener para Auto-busca de Cliente por Telefone/WhatsApp
  const phoneInput = document.getElementById('quickCustomerPhone')
  const statusSpan = document.getElementById('quickPhoneLookupStatus')
  const savedBox = document.getElementById('quickSavedAddressesBox')
  const savedList = document.getElementById('quickSavedAddressesList')
  const nameInput = document.getElementById('quickDeliveryCustomerName')
  const addrInput = document.getElementById('quickDeliveryAddress')
  const numInput = document.getElementById('quickDeliveryNumber')
  const refInput = document.getElementById('quickDeliveryReference')

  addrInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      geocodeQuickAddressAction()
    }
  })
  numInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      geocodeQuickAddressAction()
    }
  })

  let lookupTimeout = null
  phoneInput?.addEventListener('input', () => {
    let v = phoneInput.value.replace(/\D/g, '')
    if (v.length > 11) v = v.slice(0, 11)
    if (v.length > 6) {
      phoneInput.value = `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`
    } else if (v.length > 2) {
      phoneInput.value = `(${v.slice(0, 2)}) ${v.slice(2)}`
    } else if (v.length > 0) {
      phoneInput.value = `(${v}`
    }

    clearTimeout(lookupTimeout)
    if (v.length >= 10) {
      if (statusSpan) {
        statusSpan.textContent = 'Buscando cliente...'
        statusSpan.classList.remove('hidden')
      }
      lookupTimeout = setTimeout(async () => {
        try {
          const res = await window.api.customerLookup(v)
          if (res && res.found) {
            if (statusSpan) {
              statusSpan.textContent = `✅ ${res.customerName || 'Cliente identificado'}`
              statusSpan.classList.remove('hidden')
            }
            if (res.customerName && nameInput && !nameInput.value) {
              nameInput.value = res.customerName
            }
            if (res.recentAddresses && res.recentAddresses.length > 0 && savedBox && savedList) {
              savedList.innerHTML = ''
              res.recentAddresses.forEach((addr) => {
                const chip = document.createElement('button')
                chip.type = 'button'
                chip.className = 'px-2 py-1 bg-slate-800 hover:bg-indigo-600 border border-slate-700 rounded text-[11px] text-white transition text-left cursor-pointer'
                chip.textContent = `📍 ${addr.address}${addr.number ? ', ' + addr.number : ''}`
                chip.addEventListener('click', () => {
                  if (addrInput) addrInput.value = addr.address || ''
                  if (numInput) numInput.value = addr.number || ''
                  if (refInput) refInput.value = addr.reference || ''
                  if (addr.lat && addr.lng) {
                    initQuickDeliveryMap().then(() => {
                      setQuickPinLocation(addr.lat, addr.lng, true)
                    })
                  } else {
                    geocodeQuickAddressAction()
                  }
                })
                savedList.appendChild(chip)
              })
              savedBox.classList.remove('hidden')
            } else {
              savedBox?.classList.add('hidden')
            }
          } else {
            if (statusSpan) statusSpan.classList.add('hidden')
            savedBox?.classList.add('hidden')
          }
        } catch (e) {
          if (statusSpan) statusSpan.classList.add('hidden')
        }
      }, 500)
    } else {
      if (statusSpan) statusSpan.classList.add('hidden')
      savedBox?.classList.add('hidden')
    }
  })

  // Modal WhatsApp
  const modalWhatsapp = document.getElementById('modalQuickSuccessWhatsapp')
  const btnCloseModal = document.getElementById('btnCloseQuickSuccessModal')
  const btnDismissModal = document.getElementById('btnDismissQuickSuccessModal')
  const btnCopyWhatsapp = document.getElementById('btnCopyQuickWhatsappText')
  const btnOpenWhatsapp = document.getElementById('btnOpenQuickWhatsappWeb')
  const copyFeedback = document.getElementById('quickCopyFeedback')

  const closeModal = () => {
    modalWhatsapp?.classList.add('hidden')
    copyFeedback?.classList.add('hidden')
  }
  btnCloseModal?.addEventListener('click', closeModal)
  btnDismissModal?.addEventListener('click', closeModal)

  btnCopyWhatsapp?.addEventListener('click', async () => {
    const text = document.getElementById('quickWhatsappFormattedText')?.value || ''
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      if (copyFeedback) {
        copyFeedback.classList.remove('hidden')
        setTimeout(() => copyFeedback.classList.add('hidden'), 3000)
      }
    } catch (err) {
      alert('Não foi possível copiar automaticamente. Selecione o texto e use Ctrl+C.')
    }
  })

  btnOpenWhatsapp?.addEventListener('click', () => {
    if (!lastSubmittedQuickOrder) return
    const phone = String(lastSubmittedQuickOrder.customerPhone || '').replace(/\D/g, '')
    const text = document.getElementById('quickWhatsappFormattedText')?.value || ''
    const waUrl = phone ? `https://wa.me/55${phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`
    window.api.openExternalUrl(waUrl)
  })

  searchInput?.addEventListener('input', () => {
    const hasText = !!searchInput.value.trim()
    if (btnClearSearch) btnClearSearch.classList.toggle('hidden', !hasText)
    renderQuickCatalog()
  })

  btnClearSearch?.addEventListener('click', () => {
    if (searchInput) searchInput.value = ''
    btnClearSearch.classList.add('hidden')
    renderQuickCatalog()
  })

  inputChangeFor?.addEventListener('input', updateQuickChangeReturn)

  btnClear?.addEventListener('click', () => {
    quickCart = []
    renderQuickCart()
  })

  // Formas de pagamento
  document.querySelectorAll('.quick-payment-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.quick-payment-btn').forEach((b) => b.classList.remove('active', 'border-indigo-500', 'bg-indigo-600/20', 'text-indigo-400'))
      btn.classList.add('active', 'border-indigo-500', 'bg-indigo-600/20', 'text-indigo-400')
      quickPaymentMethod = btn.getAttribute('data-pay')

      const changeBox = document.getElementById('quickChangeForBox')
      if (changeBox) {
        changeBox.style.display = quickPaymentMethod === 'dinheiro' ? 'block' : 'none'
      }
      updateQuickChangeReturn()
    })
  })

  btnSubmit?.addEventListener('click', submitQuickOrderAction)
}

async function loadQuickDeliveryZones() {
  try {
    const res = await window.api.getDeliveryZones()
    if (res && res.zones) {
      quickDeliveryZones = res.zones
      if (quickMapInstance) {
        drawQuickZonePolygons()
      }
    }
  } catch (err) {
    console.warn('Erro ao carregar zonas de entrega:', err)
  }
}

async function initQuickDeliveryMap() {
  if (typeof L === 'undefined') {
    console.warn('Leaflet ainda não carregado')
    return
  }

  const mapContainer = document.getElementById('quickDeliveryMap')
  if (!mapContainer) return

  if (quickMapInstance) {
    setTimeout(() => {
      quickMapInstance.invalidateSize()
      drawQuickZonePolygons()
    }, 150)
    return
  }

  // Obter coordenadas padrão da cidade / loja
  let initialLat = -8.485794
  let initialLng = -36.236579
  try {
    const cityRes = await window.api.getCityCoords()
    if (cityRes && cityRes.ok && cityRes.lat && cityRes.lng) {
      initialLat = Number(cityRes.lat)
      initialLng = Number(cityRes.lng)
    }
  } catch (err) {}

  quickCustomerLat = initialLat
  quickCustomerLng = initialLng
  const latInput = document.getElementById('quickCustomerLat')
  const lngInput = document.getElementById('quickCustomerLng')
  if (latInput) latInput.value = initialLat
  if (lngInput) lngInput.value = initialLng

  // Inicializar o mapa Leaflet
  quickMapInstance = L.map(mapContainer, {
    zoomControl: true,
    attributionControl: false,
  }).setView([initialLat, initialLng], 15)

  // Camada de mapa de ruas em alta resolução com fallback para OSM
  const streetTiles = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
    subdomains: '0123',
    maxZoom: 20,
  })
  const osmFallback = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
  })

  streetTiles.addTo(quickMapInstance)
  streetTiles.on('tileerror', () => {
    if (quickMapInstance.hasLayer(streetTiles)) {
      quickMapInstance.removeLayer(streetTiles)
      osmFallback.addTo(quickMapInstance)
    }
  })

  // Desenhar os polígonos das zonas de entrega configuradas
  drawQuickZonePolygons()

  // Marcador arrastável SVG com visual premium e sombra
  const pinSvg = `
    <div style="width:36px;height:44px;position:relative;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.55));cursor:grab;">
      <svg viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%">
        <path d="M18 0C8.06 0 0 8.06 0 18c0 12.75 18 26 18 26s18-13.25 18-26C36 8.06 27.94 0 18 0z" fill="#ef4444"/>
        <circle cx="18" cy="18" r="8" fill="white"/>
        <circle cx="18" cy="18" r="4.5" fill="#ef4444"/>
      </svg>
    </div>
  `
  const pinIcon = L.divIcon({
    className: 'quick-delivery-pin',
    html: pinSvg,
    iconSize: [36, 44],
    iconAnchor: [18, 44],
  })

  quickMapMarker = L.marker([initialLat, initialLng], {
    draggable: true,
    icon: pinIcon,
  }).addTo(quickMapInstance)

  // Evento ao soltar o pin após arrastar
  quickMapMarker.on('dragend', () => {
    const pos = quickMapMarker.getLatLng()
    setQuickPinLocation(pos.lat, pos.lng, false)
  })

  // Evento ao clicar em qualquer ponto do mapa
  quickMapInstance.on('click', (e) => {
    setQuickPinLocation(e.latlng.lat, e.latlng.lng, true)
  })

  // Calcular a zona de entrega para o ponto inicial
  checkQuickPinZone(initialLat, initialLng)

  setTimeout(() => {
    if (quickMapInstance) quickMapInstance.invalidateSize()
  }, 200)
}

function drawQuickZonePolygons() {
  if (!quickMapInstance || typeof L === 'undefined') return

  quickMapZonePolygons.forEach((layer) => {
    try { quickMapInstance.removeLayer(layer) } catch (e) {}
  })
  quickMapZonePolygons = []

  quickDeliveryZones.forEach((z) => {
    if (!z.geometry) return
    try {
      const poly = typeof z.geometry === 'string' ? JSON.parse(z.geometry) : z.geometry
      if (Array.isArray(poly) && poly.length >= 3) {
        const layer = L.polygon(poly, {
          color: z.color || '#6366f1',
          weight: 2,
          fillColor: z.color || '#6366f1',
          fillOpacity: 0.16,
          dashArray: '3, 4',
        }).addTo(quickMapInstance)
        layer.bindTooltip(`<b>${z.name}</b><br>Taxa: R$ ${Number(z.fee || 0).toFixed(2).replace('.', ',')}`, {
          sticky: true,
          className: 'quick-zone-tooltip',
        })
        quickMapZonePolygons.push(layer)
      }
    } catch (e) {}
  })
}

function setQuickPinLocation(lat, lng, pan = true) {
  const nLat = parseFloat(lat)
  const nLng = parseFloat(lng)
  if (isNaN(nLat) || isNaN(nLng)) return

  quickCustomerLat = nLat
  quickCustomerLng = nLng
  const latInput = document.getElementById('quickCustomerLat')
  const lngInput = document.getElementById('quickCustomerLng')
  if (latInput) latInput.value = nLat
  if (lngInput) lngInput.value = nLng

  if (quickMapMarker) {
    quickMapMarker.setLatLng([nLat, nLng])
  }
  if (pan && quickMapInstance) {
    quickMapInstance.setView([nLat, nLng], Math.max(quickMapInstance.getZoom(), 16))
  }

  checkQuickPinZone(nLat, nLng)
}

let checkZoneDebounce = null
async function checkQuickPinZone(lat, lng) {
  clearTimeout(checkZoneDebounce)
  const badge = document.getElementById('quickMapZoneBadge')
  const icon = document.getElementById('quickZoneIcon')
  const title = document.getElementById('quickZoneTitle')
  const sub = document.getElementById('quickZoneSub')
  const feeDisplay = document.getElementById('quickZoneFeeDisplay')

  if (title) title.innerHTML = '<span class="text-indigo-400 font-bold animate-pulse">Calculando taxa...</span>'
  if (sub) sub.textContent = 'Verificando localização no mapa'
  if (feeDisplay) feeDisplay.textContent = '...'

  checkZoneDebounce = setTimeout(async () => {
    try {
      const res = await window.api.checkDeliveryZoneCoords(lat, lng)
      if (res && res.found && res.zone) {
        quickSelectedZone = res.zone
        quickDeliveryFee = Number(res.zone.fee || 0)
        const zoneIdInput = document.getElementById('quickDeliveryZoneId')
        if (zoneIdInput) zoneIdInput.value = res.zone.id

        if (badge) badge.className = 'p-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/30 text-xs flex items-center justify-between transition-all shadow-sm'
        if (icon) icon.textContent = '🛵'
        if (title) title.innerHTML = `<span class="text-emerald-400 font-bold">${res.zone.name}</span>`
        if (sub) sub.textContent = '✅ Área atendida para entrega'
        if (feeDisplay) {
          feeDisplay.className = 'font-mono font-black text-sm text-emerald-400'
          feeDisplay.textContent = 'R$ ' + quickDeliveryFee.toFixed(2).replace('.', ',')
        }
      } else {
        quickSelectedZone = null
        quickDeliveryFee = 0
        const zoneIdInput = document.getElementById('quickDeliveryZoneId')
        if (zoneIdInput) zoneIdInput.value = ''

        if (badge) badge.className = 'p-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs flex items-center justify-between transition-all shadow-sm'
        if (icon) icon.textContent = '⚠️'
        if (title) title.innerHTML = '<span class="text-rose-400 font-bold">Fora da área de entrega</span>'
        if (sub) sub.textContent = 'Arraste o pin para dentro de um bairro atendido'
        if (feeDisplay) {
          feeDisplay.className = 'font-mono font-black text-xs text-rose-400'
          feeDisplay.textContent = 'Não atendido'
        }
      }
    } catch (err) {
      if (title) title.innerHTML = '<span class="text-amber-400 font-bold">Erro ao verificar</span>'
      if (sub) sub.textContent = 'Não foi possível consultar a zona'
    } finally {
      renderQuickCart()
      updateQuickChangeReturn()
    }
  }, 200)
}

async function geocodeQuickAddressAction() {
  const addrInput = document.getElementById('quickDeliveryAddress')
  const numInput = document.getElementById('quickDeliveryNumber')
  const loading = document.getElementById('quickMapLoading')
  const sub = document.getElementById('quickZoneSub')

  const addr = (addrInput?.value || '').trim()
  const num = (numInput?.value || '').trim()

  if (!addr) {
    alert('Por favor, informe a rua / logradouro para localizar no mapa.')
    addrInput?.focus()
    return
  }

  if (loading) loading.classList.remove('hidden')
  try {
    const fullQuery = [addr, num].filter(Boolean).join(', ')
    let geo = await window.api.geocodeAddress(fullQuery)

    // Se falhar com número, tenta só o nome da rua
    if ((!geo || !geo.ok || !geo.lat) && num) {
      geo = await window.api.geocodeAddress(addr)
    }

    if (geo && geo.ok && geo.lat && geo.lng) {
      await initQuickDeliveryMap()
      setQuickPinLocation(geo.lat, geo.lng, true)
    } else {
      if (sub) sub.textContent = 'Endereço não localizado pelo GPS. Arraste o pin manualmente.'
    }
  } catch (err) {
    if (sub) sub.textContent = 'Falha ao buscar GPS. Arraste o pin no mapa.'
  } finally {
    if (loading) loading.classList.add('hidden')
  }
}

function formatQuickOrderWhatsapp(order, storeName = 'Delícias da Quiteira') {
  const lines = []
  const orderNum = order.orderNumber ? `#${order.orderNumber}` : order.displayId || `#${String(order.id).slice(-6)}`
  const orderTypeLabel = order.type === 'delivery' ? '🛵 DELIVERY' : order.type === 'local' ? '🍽️ CONSUMO LOCAL' : '⚡ RETIRADA / BALCÃO'
  const dateStr = order.createdAt ? new Date(order.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : new Date().toLocaleString('pt-BR')

  lines.push(`🏪 *${storeName.toUpperCase()}*`)
  lines.push(`🧾 *PEDIDO ${orderNum}* - ${orderTypeLabel}`)
  lines.push(`📅 Data: ${dateStr}`)
  lines.push('')
  lines.push(`👤 *Cliente:* ${order.customerName || 'Cliente'}`)
  if (order.customerPhone) {
    lines.push(`📱 *Telefone/WhatsApp:* ${order.customerPhone}`)
  }

  if (order.type === 'delivery') {
    lines.push('')
    lines.push(`📍 *ENDEREÇO DE ENTREGA:*`)
    const addr = `${order.customerAddress || ''}${order.addressNumber ? ', ' + order.addressNumber : ''}`
    lines.push(addr || 'Endereço a confirmar')
    if (order.reference) {
      lines.push(`Ref./Bairro: ${order.reference}`)
    }
  }

  lines.push('')
  lines.push(`📋 *ITENS DO PEDIDO:*`)
  lines.push('────────────────────────')

  const items = order.items || []
  items.forEach((item, idx) => {
    const qty = item.quantity || 1
    const pName = item.product?.name || item.name || 'Produto'
    const total = Number(item.totalPrice || item.price || 0)
    lines.push(`${idx + 1}. *${qty}x ${pName}* - R$ ${total.toFixed(2).replace('.', ',')}`)

    if (item.flavors && item.flavors.length > 0) {
      const fList = item.flavors.map((f) => (typeof f === 'string' ? f : f.name || f)).join(', ')
      lines.push(`   🍕 Sabores: ${fList}`)
    }

    if (item.extras && item.extras.length > 0) {
      item.extras.forEach((ex) => {
        const eName = ex.name || ex.nameSnapshot || ex.extra?.name || 'Adicional'
        const ePrice = Number(ex.price || ex.priceSnapshot || ex.extra?.price || 0)
        const eQty = ex.quantity || 1
        lines.push(`   ➕ ${eQty}x ${eName} (+R$ ${(ePrice * eQty).toFixed(2).replace('.', ',')})`)
      })
    }

    if (item.complements && item.complements.length > 0) {
      const cList = item.complements.map((c) => (typeof c === 'string' ? c : c.name || c.complement?.name || '')).filter(Boolean).join(', ')
      if (cList) lines.push(`   🧩 ${cList}`)
    }

    if (item.observations) {
      lines.push(`   📝 Obs: ${item.observations}`)
    }
  })

  lines.push('────────────────────────')
  const subtotal = Number(order.subtotal || 0)
  const deliveryFee = Number(order.deliveryFee || 0)
  const grandTotal = Number(order.total || 0)

  if (order.type === 'delivery') {
    lines.push(`Subtotal: R$ ${subtotal.toFixed(2).replace('.', ',')}`)
    lines.push(`Taxa de Entrega: R$ ${deliveryFee.toFixed(2).replace('.', ',')}`)
  }
  lines.push(`💰 *TOTAL: R$ ${grandTotal.toFixed(2).replace('.', ',')}*`)

  const payMap = {
    dinheiro: 'Dinheiro',
    pix: 'PIX',
    cartao_debito: 'Cartão de Débito',
    cartao_credito: 'Cartão de Crédito',
    credito: 'Cartão de Crédito',
    debito: 'Cartão de Débito',
  }
  const payLabel = payMap[order.paymentMethod] || order.paymentMethod || 'A combinar'
  lines.push(`💳 *Forma de Pagamento:* ${payLabel}`)

  if (order.changeFor && Number(order.changeFor) > grandTotal) {
    lines.push(`💵 Troco para: R$ ${Number(order.changeFor).toFixed(2).replace('.', ',')} (Troco: R$ ${(Number(order.changeFor) - grandTotal).toFixed(2).replace('.', ',')})`)
  }

  if (order.observations) {
    lines.push(`📝 *Observações Gerais:* ${order.observations}`)
  }

  // Link de rastreamento / acompanhamento do pedido em tempo real
  const rootUrl = (appConfig.serverUrl || '').replace(/\/api\/print.*$/i, '').replace(/\/+$/, '') || 'https://deliciasdaquiteira.almeida.marketing'
  const trackingId = order.id || order.localId
  if (trackingId) {
    lines.push('────────────────────────')
    lines.push('🛵 *Acompanhe seu pedido em tempo real:*')
    lines.push(`${rootUrl}/pedido/${trackingId}`)
  }

  lines.push('')
  lines.push(`Agradecemos a sua preferência! ❤️`)

  return lines.join('\n')
}

function getQuickItemTotal(item) {
  if (!item) return 0
  const extrasSum = (item.extras || []).reduce((sum, e) => sum + Number(e.price || e.priceSnapshot || 0) * Number(e.quantity || 1), 0)
  const unit = Number(item.unitPrice || item.price || 0)
  return (unit + extrasSum) * Number(item.quantity || 1)
}

function updateQuickChangeReturn() {
  const subtotal = quickCart.reduce((s, c) => s + getQuickItemTotal(c), 0)
  const deliveryFee = quickOrderType === 'delivery' ? Number(quickDeliveryFee || 0) : 0
  const total = subtotal + deliveryFee
  const inputChangeFor = document.getElementById('quickChangeFor')
  const returnBox = document.getElementById('quickChangeReturnBox')
  const returnVal = document.getElementById('quickChangeReturnVal')

  if (!inputChangeFor || !returnBox || !returnVal) return

  const changeVal = parseFloat(inputChangeFor.value || '0')
  if (quickPaymentMethod === 'dinheiro' && changeVal > total) {
    returnBox.classList.remove('hidden')
    returnVal.textContent = `R$ ${(changeVal - total).toFixed(2).replace('.', ',')}`
  } else {
    returnBox.classList.add('hidden')
  }
}

function getCategoryEmoji(name = '') {
  const n = (name || '').toLowerCase()
  if (n.includes('hamb')) return '🍔'
  if (n.includes('pizz')) return '🍕'
  if (n.includes('doce') || n.includes('sobrem')) return '🍰'
  if (n.includes('bebid') || n.includes('refrig') || n.includes('suco')) return '🥤'
  if (n.includes('lanch')) return '🥪'
  if (n.includes('pastel') || n.includes('salgad')) return '🥟'
  if (n.includes('acai') || n.includes('açaí')) return '🍧'
  return '🍽️'
}

function resolveProductImageUrl(imgPath) {
  if (!imgPath) return null
  if (imgPath.startsWith('http://') || imgPath.startsWith('https://') || imgPath.startsWith('data:')) {
    return imgPath
  }
  const rootUrl = (appConfig.serverUrl || '').replace(/\/api\/print.*$/i, '').replace(/\/+$/, '')
  if (!rootUrl) return imgPath
  const cleanPath = imgPath.startsWith('/') ? imgPath : '/' + imgPath
  return `${rootUrl}${cleanPath}`
}

function renderQuickCatalog() {
  const container = document.getElementById('quickAccordionContainer')
  const searchInput = document.getElementById('quickSearchInput')
  const feedback = document.getElementById('quickSearchFeedback')
  if (!container) return

  const query = (searchInput?.value || '').toLowerCase().trim()
  const isSearching = query.length > 0

  if (feedback) {
    if (isSearching) {
      feedback.classList.remove('hidden')
      feedback.textContent = `Resultados para: "${query}"`
    } else {
      feedback.classList.add('hidden')
    }
  }

  container.innerHTML = ''

  if (availableCategories.length === 0 && availableProducts.length === 0) {
    container.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum produto carregado. Verifique a conexão com o servidor.</div>'
    return
  }

  let totalRenderedCats = 0

  availableCategories.forEach((cat) => {
    const catProducts = availableProducts.filter((p) => {
      if (p.categoryId !== cat.id) return false
      if (isSearching) {
        const nameMatch = (p.name || '').toLowerCase().includes(query)
        const descMatch = (p.description || '').toLowerCase().includes(query)
        return nameMatch || descMatch
      }
      return true
    })

    if (isSearching && catProducts.length === 0) return

    totalRenderedCats++
    const isOpen = isSearching ? catProducts.length > 0 : !!quickAccordionOpenMap[cat.id]
    const emoji = getCategoryEmoji(cat.name)

    const card = document.createElement('div')
    card.className = 'bg-slate-950 rounded-xl border border-slate-800/80 overflow-hidden transition'

    let productsHtml = ''
    if (catProducts.length === 0) {
      productsHtml = '<div class="text-center py-4 text-xs text-slate-500">Nenhum produto nesta categoria</div>'
    } else {
      catProducts.forEach((p) => {
        const inCartCount = quickCart.filter((c) => c.productId === p.id).reduce((s, c) => s + c.quantity, 0)
        const resolvedImg = resolveProductImageUrl(p.image)
        const imgTag = resolvedImg
          ? `<img src="${escapeHtml(resolvedImg)}" class="w-12 h-12 rounded-lg object-cover bg-slate-900 flex-shrink-0" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
             <div class="w-12 h-12 rounded-lg bg-slate-900 flex items-center justify-center text-lg flex-shrink-0" style="display:none;">${emoji}</div>`
          : `<div class="w-12 h-12 rounded-lg bg-slate-900 flex items-center justify-center text-lg flex-shrink-0">${emoji}</div>`

        productsHtml += `
          <div class="bg-slate-900/80 p-2.5 rounded-xl border border-slate-800/80 hover:border-indigo-500/50 flex items-center justify-between cursor-pointer transition relative group" data-prod-id="${p.id}">
            <div class="flex items-center gap-2.5 min-w-0 flex-1 pr-2">
              ${imgTag}
              <div class="min-w-0 flex-1">
                <div class="font-bold text-xs text-white truncate group-hover:text-indigo-400 transition">${escapeHtml(p.name)}</div>
                ${p.description ? `<div class="text-[10px] text-slate-400 truncate mt-0.5">${escapeHtml(p.description)}</div>` : ''}
                <div class="font-mono font-bold text-xs text-emerald-400 mt-1">R$ ${Number(p.price).toFixed(2)}</div>
              </div>
            </div>
            <button class="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center justify-center text-sm flex-shrink-0">
              +
            </button>
            ${inCartCount > 0 ? `<span class="absolute top-1 right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-indigo-600 text-white">${inCartCount}</span>` : ''}
          </div>
        `
      })
    }

    card.innerHTML = `
      <button type="button" class="w-full p-2.5 px-3 flex items-center justify-between hover:bg-slate-900/60 transition text-left cursor-pointer accordion-cat-header">
        <div class="flex items-center gap-2">
          <div class="w-6 h-6 rounded-lg bg-slate-900 flex items-center justify-center text-xs flex-shrink-0">${emoji}</div>
          <div>
            <h3 class="font-bold text-xs text-white leading-tight">${escapeHtml(cat.name)}</h3>
            <span class="text-[10px] text-slate-400 font-medium">${catProducts.length} ${catProducts.length === 1 ? 'produto' : 'produtos'}</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 font-bold border border-slate-800">${catProducts.length}</span>
          <span class="text-[10px] text-slate-400 transition transform ${isOpen ? 'rotate-180' : ''}">▼</span>
        </div>
      </button>

      <div class="p-2.5 pt-0 border-t border-slate-900 ${isOpen ? 'block' : 'hidden'}">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
          ${productsHtml}
        </div>
      </div>
    `

    // Header click
    card.querySelector('.accordion-cat-header').onclick = () => {
      quickAccordionOpenMap[cat.id] = !quickAccordionOpenMap[cat.id]
      renderQuickCatalog()
    }

    // Product click
    card.querySelectorAll('[data-prod-id]').forEach((pEl) => {
      const pId = pEl.getAttribute('data-prod-id')
      const prod = availableProducts.find((p) => p.id === pId)
      if (prod) {
        pEl.onclick = () => {
          const hasFlavors = prod.type === 'variavel' || (prod.flavors && prod.flavors.length > 0)
          const hasExtras = prod.extras && prod.extras.length > 0
          const hasComplements = prod.complements && prod.complements.length > 0
          if (hasFlavors || hasExtras || hasComplements) {
            openProductCustomizeModal(prod, 'quick')
          } else {
            addProductToQuickCart(prod)
          }
        }
      }
    })

    container.appendChild(card)
  })

  if (totalRenderedCats === 0 && isSearching) {
    container.innerHTML = '<div class="text-center py-10 text-xs text-slate-500">Nenhum produto corresponde à busca.</div>'
  }
}

function addProductToQuickCart(p) {
  const existing = quickCart.find((c) => c.productId === p.id && !c.observations && (!c.flavors || c.flavors.length === 0) && (!c.extras || c.extras.length === 0))
  if (existing) {
    existing.quantity++
  } else {
    quickCart.push({
      productId: p.id,
      name: p.name,
      categoryId: p.categoryId,
      unitPrice: Number(p.price),
      quantity: 1,
      flavors: [],
      extras: [],
      complements: [],
      observations: '',
    })
  }
  renderQuickCart()
  renderQuickCatalog()
}

function renderQuickCart() {
  const list = document.getElementById('quickCartList')
  const countBadge = document.getElementById('quickCartCount')
  const totalVal = document.getElementById('quickTotalValue')
  if (!list || !countBadge || !totalVal) return

  const count = quickCart.reduce((s, c) => s + c.quantity, 0)
  const subtotal = quickCart.reduce((s, c) => s + getQuickItemTotal(c), 0)
  const deliveryFee = quickOrderType === 'delivery' ? Number(quickDeliveryFee || 0) : 0
  const grandTotal = subtotal + deliveryFee

  countBadge.textContent = count
  totalVal.textContent = `R$ ${grandTotal.toFixed(2).replace('.', ',')}`

  const subtotalRow = document.getElementById('quickSubtotalRow')
  const subtotalVal = document.getElementById('quickSubtotalValue')
  const feeRow = document.getElementById('quickDeliveryFeeRow')
  const feeVal = document.getElementById('quickDeliveryFeeValue')

  if (quickOrderType === 'delivery') {
    subtotalRow?.classList.remove('hidden')
    if (subtotalVal) subtotalVal.textContent = `R$ ${subtotal.toFixed(2).replace('.', ',')}`
    feeRow?.classList.remove('hidden')
    if (feeVal) feeVal.textContent = `R$ ${deliveryFee.toFixed(2).replace('.', ',')}`
  } else {
    subtotalRow?.classList.add('hidden')
    feeRow?.classList.add('hidden')
  }

  updateQuickChangeReturn()

  if (quickCart.length === 0) {
    list.innerHTML = '<div class="text-center py-8 text-xs text-slate-500">Nenhum produto adicionado</div>'
    return
  }

  list.innerHTML = ''
  quickCart.forEach((item, index) => {
    const row = document.createElement('div')
    row.className = 'bg-slate-950 p-2.5 rounded-lg border border-slate-800/80 text-xs space-y-1'

    let flavorsHtml = ''
    if (item.flavors && item.flavors.length > 0) {
      flavorsHtml = `<div class="text-purple-400 text-[10px] font-medium">Sabores: ${escapeHtml(item.flavors.join(', '))}</div>`
    }
    let extrasHtml = ''
    if (item.extras && item.extras.length > 0) {
      extrasHtml = item.extras.map((ex) => `<div class="text-amber-400 text-[10px] font-medium">+ ${ex.quantity || 1}x ${escapeHtml(ex.name || ex.nameSnapshot)} (R$ ${Number(ex.price || 0).toFixed(2)})</div>`).join('')
    }
    let complementsHtml = ''
    if (item.complements && item.complements.length > 0) {
      complementsHtml = `<div class="text-teal-400 text-[10px] font-medium">🧩 ${escapeHtml(item.complements.join(', '))}</div>`
    }
    let obsHtml = ''
    if (item.observations) {
      obsHtml = `<div class="text-slate-400 text-[10px] italic">Obs: ${escapeHtml(item.observations)}</div>`
    }

    const rowTotal = getQuickItemTotal(item)

    row.innerHTML = `
      <div class="flex items-center justify-between">
        <div class="flex-1 truncate pr-2">
          <div class="font-bold text-white truncate">${escapeHtml(item.name)}</div>
          <div class="text-slate-400 text-[11px]">R$ ${rowTotal.toFixed(2).replace('.', ',')}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button class="w-6 h-6 rounded bg-slate-800 text-slate-200 font-bold hover:bg-slate-700" onclick="changeQuickQty(${index}, -1)">-</button>
          <span class="w-5 text-center font-bold text-white">${item.quantity}</span>
          <button class="w-6 h-6 rounded bg-slate-800 text-slate-200 font-bold hover:bg-slate-700" onclick="changeQuickQty(${index}, 1)">+</button>
          <button class="text-red-400 hover:text-red-300 ml-1" onclick="removeQuickItem(${index})">🗑️</button>
        </div>
      </div>
      ${flavorsHtml}
      ${extrasHtml}
      ${complementsHtml}
      ${obsHtml}
    `
    list.appendChild(row)
  })
}

window.changeQuickQty = function (idx, delta) {
  quickCart[idx].quantity += delta
  if (quickCart[idx].quantity <= 0) {
    quickCart.splice(idx, 1)
  }
  renderQuickCart()
  renderQuickCatalog()
}

window.removeQuickItem = function (idx) {
  quickCart.splice(idx, 1)
  renderQuickCart()
  renderQuickCatalog()
}

async function submitQuickOrderAction() {
  if (quickCart.length === 0) {
    alert('Adicione produtos ao pedido rápido.')
    return
  }

  const isDelivery = quickOrderType === 'delivery'
  let customerName = ''
  let customerPhone = null
  let customerAddress = null
  let addressNumber = null
  let reference = null
  let deliveryZoneId = null

  if (isDelivery) {
    customerName = (document.getElementById('quickDeliveryCustomerName')?.value || '').trim()
    customerPhone = (document.getElementById('quickCustomerPhone')?.value || '').trim()
    customerAddress = (document.getElementById('quickDeliveryAddress')?.value || '').trim()
    addressNumber = (document.getElementById('quickDeliveryNumber')?.value || '').trim()
    reference = (document.getElementById('quickDeliveryReference')?.value || '').trim()
    deliveryZoneId = quickSelectedZone?.id || document.getElementById('quickDeliveryZoneId')?.value || null

    if (!customerPhone) {
      alert('Por favor, informe o WhatsApp / Telefone do cliente.')
      document.getElementById('quickCustomerPhone')?.focus()
      return
    }
    if (!customerName) {
      alert('Por favor, informe o nome do cliente para a entrega.')
      document.getElementById('quickDeliveryCustomerName')?.focus()
      return
    }
    if (!customerAddress) {
      alert('Por favor, informe a rua / logradouro de entrega.')
      document.getElementById('quickDeliveryAddress')?.focus()
      return
    }
    if (!addressNumber) {
      alert('Por favor, informe o número da residência/estabelecimento.')
      document.getElementById('quickDeliveryNumber')?.focus()
      return
    }
    if (!deliveryZoneId || !quickSelectedZone) {
      alert('O local selecionado no mapa está fora da área de entrega. Por favor, ajuste o pin no mapa para uma região atendida.')
      return
    }
  } else {
    customerName = (document.getElementById('quickCustomerName')?.value || '').trim() || 'Balcão'
  }

  const autoPrint = document.getElementById('quickAutoPrint')?.checked ?? true
  const observations = (document.getElementById('quickObs')?.value || '').trim()
  const changeForInput = document.getElementById('quickChangeFor')
  const subtotal = quickCart.reduce((s, c) => s + getQuickItemTotal(c), 0)
  const deliveryFee = isDelivery ? Number(quickDeliveryFee || 0) : 0
  const total = subtotal + deliveryFee
  const changeFor = quickPaymentMethod === 'dinheiro' && changeForInput?.value ? parseFloat(changeForInput.value) : null

  const orderData = {
    type: isDelivery ? 'delivery' : 'retirada',
    customerName,
    customerPhone,
    customerAddress,
    addressNumber,
    reference,
    customerLat: isDelivery ? quickCustomerLat : null,
    customerLng: isDelivery ? quickCustomerLng : null,
    deliveryZoneId: isDelivery ? deliveryZoneId : null,
    deliveryFee,
    paymentMethod: quickPaymentMethod,
    changeFor: changeFor && changeFor > total ? changeFor : null,
    observations: observations || (isDelivery ? 'Pedido Delivery Express' : 'Pedido Rápido (Balcão)'),
    autoPrint,
    items: quickCart.map((it) => ({
      productId: it.productId,
      name: it.name,
      categoryId: it.categoryId,
      unitPrice: it.unitPrice || it.price,
      quantity: it.quantity,
      flavors: it.flavors || [],
      extras: (it.extras || []).map((e) => ({
        extraId: e.extraId || e.id,
        nameSnapshot: e.name || e.nameSnapshot,
        price: Number(e.price || e.priceSnapshot || 0),
        priceSnapshot: Number(e.price || e.priceSnapshot || 0),
        quantity: e.quantity || 1,
      })),
      complements: (it.complements || []).map((c) => ({
        name: typeof c === 'string' ? c : c.name || '',
      })),
      observations: it.observations || '',
    })),
  }

  const btn = document.getElementById('btnSubmitQuickOrder')
  btn.disabled = true
  btn.innerHTML = '⏳ Lançando e Imprimindo...'

  try {
    const res = await window.api.submitQuickOrder(orderData)
    if (res.ok && res.order) {
      lastSubmittedQuickOrder = res.order
      const waText = formatQuickOrderWhatsapp(res.order, appConfig.storeName || 'Delícias da Quiteira')
      
      const textEl = document.getElementById('quickWhatsappFormattedText')
      if (textEl) textEl.value = waText

      const modalWhatsapp = document.getElementById('modalQuickSuccessWhatsapp')
      modalWhatsapp?.classList.remove('hidden')

      // Limpar formulário e carrinho
      quickCart = []
      const balcaoNameInput = document.getElementById('quickCustomerName')
      if (balcaoNameInput) balcaoNameInput.value = ''
      const delNameInput = document.getElementById('quickDeliveryCustomerName')
      if (delNameInput) delNameInput.value = ''
      const phoneInput = document.getElementById('quickCustomerPhone')
      if (phoneInput) phoneInput.value = ''
      const addrInput = document.getElementById('quickDeliveryAddress')
      if (addrInput) addrInput.value = ''
      const numInput = document.getElementById('quickDeliveryNumber')
      if (numInput) numInput.value = ''
      const refInput = document.getElementById('quickDeliveryReference')
      if (refInput) refInput.value = ''
      const obsInput = document.getElementById('quickObs')
      if (obsInput) obsInput.value = ''
      if (changeForInput) changeForInput.value = ''

      quickSelectedZone = null
      quickDeliveryFee = 0
      const zoneIdInput = document.getElementById('quickDeliveryZoneId')
      if (zoneIdInput) zoneIdInput.value = ''
      const latInput = document.getElementById('quickCustomerLat')
      if (latInput) latInput.value = ''
      const lngInput = document.getElementById('quickCustomerLng')
      if (lngInput) lngInput.value = ''

      const zoneBadge = document.getElementById('quickMapZoneBadge')
      const zoneIcon = document.getElementById('quickZoneIcon')
      const zoneTitle = document.getElementById('quickZoneTitle')
      const zoneSub = document.getElementById('quickZoneSub')
      const zoneFeeDisp = document.getElementById('quickZoneFeeDisplay')
      if (zoneBadge) zoneBadge.className = 'p-2.5 rounded-xl border border-slate-800 bg-slate-900/90 text-xs flex items-center justify-between transition-all'
      if (zoneIcon) zoneIcon.textContent = '📍'
      if (zoneTitle) zoneTitle.textContent = 'Aguardando localização'
      if (zoneSub) zoneSub.textContent = 'Arraste o marcador ou digite o endereço'
      if (zoneFeeDisp) {
        zoneFeeDisp.className = 'font-mono font-black text-sm text-indigo-400'
        zoneFeeDisp.textContent = 'R$ 0,00'
      }

      document.getElementById('quickPhoneLookupStatus')?.classList.add('hidden')
      document.getElementById('quickSavedAddressesBox')?.classList.add('hidden')

      const searchInput = document.getElementById('quickSearchInput')
      if (searchInput) searchInput.value = ''
      document.getElementById('btnClearQuickSearch')?.classList.add('hidden')
      document.getElementById('quickSearchFeedback')?.classList.add('hidden')

      const returnBox = document.getElementById('quickChangeReturnBox')
      if (returnBox) returnBox.classList.add('hidden')
      const changeBox = document.getElementById('quickChangeForBox')
      if (changeBox) changeBox.style.display = 'none'

      quickPaymentMethod = 'dinheiro'
      document.querySelectorAll('.quick-payment-btn').forEach((b) => {
        const isDinheiro = b.getAttribute('data-pay') === 'dinheiro'
        b.classList.toggle('active', isDinheiro)
        b.classList.toggle('border-indigo-500', isDinheiro)
        b.classList.toggle('bg-indigo-600/20', isDinheiro)
        b.classList.toggle('text-indigo-400', isDinheiro)
      })

      renderQuickCart()
      renderQuickCatalog()
      await loadLiveOrders()
    } else {
      alert(`Erro ao lançar pedido: ${res.error || 'Falha ao processar'}`)
    }
  } catch (e) {
    alert(`Erro ao lançar pedido: ${e.message}`)
  } finally {
    btn.disabled = false
    btn.innerHTML = '🚀 Lançar Pedido Rápido'
  }
}

// ==========================================
// EVENTOS EM TEMPO REAL VIA IPC
// ==========================================
function setupRealtimeListeners() {
  if (!window.api) return

  // Status da Nuvem VPS
  window.api.onVpsStatusChanged((data) => {
    const badge = document.getElementById('vpsStatusBadge')
    const text = document.getElementById('vpsStatusText')

    if (data.online) {
      badge.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
      badge.querySelector('span').className = 'w-2 h-2 rounded-full bg-emerald-400'
      text.textContent = 'Nuvem Conectada'
    } else {
      badge.className = 'flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20'
      badge.querySelector('span').className = 'w-2 h-2 rounded-full bg-amber-400'
      text.textContent = 'Modo Local (Offline)'
    }

    updateQueueBadge(data.queueCount || 0)
  })

  // Novo Log de Impressão
  window.api.onPrintLogAdded((entry) => {
    printLogs.unshift(entry)
    if (printLogs.length > 150) printLogs.pop()
    renderLogsTable()
  })

  // Catálogo Atualizado
  window.api.onCatalogUpdated((data) => {
    if (data.categories) availableCategories = data.categories
    if (data.products) availableProducts = data.products
    renderCards()
    renderQuickCatalog()
  })

  // Fila esvaziada
  window.api.onQueueFlushed(() => {
    updateQueueBadge(0)
  })

  // Pedido Local Criado
  window.api.onLocalOrderCreated?.(() => {
    loadLiveOrders()
  })

  // Pedido Atualizado em Tempo Real (SSE ou Nuvem)
  window.api.onLiveOrdersUpdated?.(() => {
    loadLiveOrders()
    refreshCashierStatus()
  })

  // Adaptador Local Atualizado
  window.api.onLocalInfoUpdated?.((info) => {
    updateLocalInfoUI(info)
  })

  // Comandas Atualizadas em Tempo Real
  window.api.onComandasUpdated?.(() => {
    loadComandas()
    loadLiveOrders()
    refreshCashierStatus()
  })

  // Eventos de Caixa em Tempo Real
  window.api.onCashierOpened?.(() => {
    refreshCashierStatus()
  })

  window.api.onCashierClosed?.(() => {
    refreshCashierStatus()
    loadLiveOrders()
  })

  window.api.onCashierTransaction?.(() => {
    refreshCashierStatus()
  })
}

function setupEventListeners() {
  // Eventos da Barra Global de Caixa e Modais
  document.getElementById('btnToggleCashier')?.addEventListener('click', () => {
    if (currentCashierState.isOpen) {
      openCloseCashierModal()
    } else {
      openOpenCashierModal()
    }
  })

  document.getElementById('btnOpenModalEntrada')?.addEventListener('click', () => {
    openTransactionModal('ENTRADA')
  })

  document.getElementById('btnOpenModalRetirada')?.addEventListener('click', () => {
    openTransactionModal('RETIRADA')
  })

  document.getElementById('btnCancelOpenCashier')?.addEventListener('click', closeOpenCashierModal)
  document.getElementById('btnConfirmOpenCashier')?.addEventListener('click', handleConfirmOpenCashier)

  document.getElementById('btnCancelTransaction')?.addEventListener('click', closeTransactionModal)
  document.getElementById('btnConfirmTransaction')?.addEventListener('click', handleConfirmTransaction)

  document.getElementById('btnCancelCloseCashier')?.addEventListener('click', closeCloseCashierModal)
  document.getElementById('btnConfirmCloseCashier')?.addEventListener('click', confirmCloseCashierFromModal)

  document.getElementById('btnRefreshUsers')?.addEventListener('click', loadUsersTable)
  document.getElementById('btnOpenCreateUserModal')?.addEventListener('click', openCreateUserModal)
  document.getElementById('btnCancelCreateUser')?.addEventListener('click', closeCreateUserModal)
  document.getElementById('btnConfirmCreateUser')?.addEventListener('click', handleConfirmCreateUser)

  document.getElementById('btnRefreshPrinters')?.addEventListener('click', async () => {
    await loadPrinters()
    renderCards()
    alert('Lista de impressoras atualizada!')
  })

  document.getElementById('btnAddCard')?.addEventListener('click', addNewCard)
  document.getElementById('btnRefreshLiveOrders')?.addEventListener('click', loadLiveOrders)

  document.getElementById('btnSaveConfig')?.addEventListener('click', async () => {
    const serverUrl = document.getElementById('inputServerUrl').value.trim()
    const apiPassword = document.getElementById('inputApiPassword').value.trim()
    const localPort = parseInt(document.getElementById('inputLocalPort').value) || 3333

    await window.api.saveConfig({ serverUrl, apiPassword, localServerPort: localPort })
    alert('Configurações salvas!')
  })

  document.getElementById('btnTestConn')?.addEventListener('click', async () => {
    const url = document.getElementById('inputServerUrl').value.trim()
    const pwd = document.getElementById('inputApiPassword').value.trim()
    const resBox = document.getElementById('testConnResult')

    resBox.className = 'p-3 rounded-xl text-xs bg-slate-950 border border-slate-800'
    resBox.textContent = 'Testando conexão com a VPS...'
    resBox.classList.remove('hidden')

    const res = await window.api.testConnection(url, pwd)
    if (res.ok) {
      resBox.className = 'p-3 rounded-xl text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
      resBox.textContent = `✓ Conexão OK! Loja: ${res.storeName} (${res.categories.length} categorias carregadas)`
    } else {
      resBox.className = 'p-3 rounded-xl text-xs bg-red-500/10 text-red-400 border border-red-500/20'
      resBox.textContent = `✗ Falha: ${res.error}`
    }
  })

  document.getElementById('btnSyncNow')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnSyncNow')
    btn.textContent = '⏳ Sincronizando...'
    const res = await window.api.syncNow()
    if (res.ok) {
      updateQueueBadge(res.queueCount || 0)
    }
    btn.textContent = '🔄 Sincronizar'
  })

  document.getElementById('btnCopyLocalUrl')?.addEventListener('click', () => {
    const text = document.getElementById('localUrlText').textContent
    navigator.clipboard.writeText(text)
    alert('URL copiada!')
  })

  document.getElementById('btnOpenLocalQr')?.addEventListener('click', () => {
    document.querySelector('.nav-tab[data-tab="tab-local"]')?.click()
  })

  document.getElementById('btnClearLogs')?.addEventListener('click', async () => {
    await window.api.clearLogs()
    printLogs = []
    renderLogsTable()
  })
}

// ==========================================
// HELPERS
// ==========================================
function updateQueueBadge(count) {
  const badge = document.getElementById('queueBadge')
  const indicator = document.getElementById('queueCountIndicator')
  const emptyState = document.getElementById('queueEmptyState')

  if (badge) badge.textContent = `${count} na fila`
  if (indicator) indicator.textContent = `${count} pendentes`

  if (count > 0) {
    if (badge) badge.className = 'badge-amber'
    if (emptyState) emptyState.classList.add('hidden')
  } else {
    if (badge) badge.className = 'badge'
    if (emptyState) emptyState.classList.remove('hidden')
  }
}

function renderLogsTable() {
  const tbody = document.getElementById('logsTableBody')
  if (!tbody) return
  tbody.innerHTML = ''

  if (printLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-500">Nenhuma impressão registrada nesta sessão.</td></tr>`
    return
  }

  printLogs.forEach((log) => {
    const tr = document.createElement('tr')
    tr.className = 'hover:bg-slate-800/40'

    const time = new Date(log.timestamp).toLocaleTimeString('pt-BR')
    const statusHtml =
      log.status === 'success'
        ? `<span class="text-emerald-400 font-bold">✓ Impresso</span>`
        : `<span class="text-red-400 font-bold" title="${escapeHtml(log.error || '')}">✗ Falha</span>`

    tr.innerHTML = `
      <td class="py-2.5 px-4 text-slate-400">${time}</td>
      <td class="py-2.5 px-4 font-bold text-white">#${log.orderNumber || '00'}</td>
      <td class="py-2.5 px-4 text-indigo-300 font-semibold">${escapeHtml(log.cardTitle || '-')}</td>
      <td class="py-2.5 px-4 text-slate-300">${escapeHtml(log.printerName || '-')}</td>
      <td class="py-2.5 px-4 text-slate-400">${log.itemsCount} itens</td>
      <td class="py-2.5 px-4">${statusHtml}</td>
    `
    tbody.appendChild(tr)
  })
}

function escapeHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

// ==========================================
// GESTÃO DE MESAS E COMANDAS
// ==========================================
let comandasData = []
let comandaFilter = 'todas'
let comandaSearchTerm = ''

async function loadComandas() {
  if (!window.api?.getComandas) return
  try {
    const res = await window.api.getComandas()
    if (res && res.ok && Array.isArray(res.comandas)) {
      comandasData = res.comandas
      renderComandasStats()
      renderComandasGrid()

      // Se estiver na tela dedicada de uma comanda, atualiza o conteúdo
      if (selectedDedicatedComandaId) {
        const refreshed = comandasData.find((c) => c.id === selectedDedicatedComandaId)
        if (refreshed) {
          renderComandaDedicatedView(refreshed)
        }
      }
    }
  } catch (err) {
    console.warn('Erro ao carregar comandas:', err.message)
  }
}

function renderComandasStats() {
  const total = comandasData.length
  const ocupadas = comandasData.filter((c) => c.status === 'ocupada')
  const livres = comandasData.filter((c) => c.status === 'livre')
  const totalConsumo = ocupadas.reduce((sum, c) => {
    const comandaTotal = (c.orders || []).reduce((s, o) => s + Number(o.total || 0), 0)
    return sum + comandaTotal
  }, 0)

  const statTotal = document.getElementById('statTotalMesas')
  const statOcupadas = document.getElementById('statOcupadasMesas')
  const statLivres = document.getElementById('statLivresMesas')
  const statConsumo = document.getElementById('statTotalConsumo')
  const badge = document.getElementById('comandasActiveBadge')

  if (statTotal) statTotal.textContent = total
  if (statOcupadas) statOcupadas.textContent = ocupadas.length
  if (statLivres) statLivres.textContent = livres.length
  if (statConsumo) statConsumo.textContent = `R$ ${totalConsumo.toFixed(2).replace('.', ',')}`
  if (badge) badge.textContent = ocupadas.length
}

function renderComandasGrid() {
  const grid = document.getElementById('comandasGrid')
  if (!grid) return

  let filtered = [...comandasData]

  if (comandaFilter === 'ocupada') {
    filtered = filtered.filter((c) => c.status === 'ocupada')
  } else if (comandaFilter === 'livre') {
    filtered = filtered.filter((c) => c.status === 'livre')
  }

  if (comandaSearchTerm.trim()) {
    const term = comandaSearchTerm.trim().toLowerCase()
    filtered = filtered.filter(
      (c) =>
        String(c.number).includes(term) ||
        (c.responsibleName && c.responsibleName.toLowerCase().includes(term))
    )
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full text-center py-12 text-slate-500 text-xs border border-dashed border-slate-800 rounded-2xl">
        Nenhuma mesa encontrada com os filtros selecionados
      </div>
    `
    return
  }

  grid.innerHTML = filtered
    .map((c) => {
      const isOcupada = c.status === 'ocupada'
      const activeOrders = c.orders || []
      const comandaTotal = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0)
      const totalItemsCount = activeOrders.reduce(
        (cnt, o) => cnt + (o.items || []).reduce((ic, it) => ic + Number(it.quantity || 1), 0),
        0
      )

      return `
        <div class="bg-slate-900/90 rounded-2xl border ${
          isOcupada ? 'border-orange-500/40 shadow-lg shadow-orange-950/20' : 'border-slate-800 opacity-80 hover:opacity-100'
        } p-4 flex flex-col justify-between transition-all hover:scale-[1.02] cursor-pointer" onclick="handleComandaCardClick('${c.id}')">
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-base font-black text-white font-mono flex items-center gap-1.5">
                🍽️ Mesa #${c.number}
              </span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                isOcupada ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
              }">
                ${isOcupada ? 'Ocupada' : 'Livre'}
              </span>
            </div>

            <div class="text-xs text-slate-400 truncate mb-3" title="${escapeHtml(c.responsibleName || 'Sem responsável')}">
              👤 ${escapeHtml(c.responsibleName || (isOcupada ? 'Mesa Ocupada' : 'Disponível'))}
            </div>

            ${
              isOcupada
                ? `
              <div class="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800/80 mb-3">
                <div class="text-[10px] text-slate-500 font-medium">Consumo acumulado:</div>
                <div class="text-lg font-black text-emerald-400 font-mono">
                  R$ ${comandaTotal.toFixed(2).replace('.', ',')}
                </div>
                <div class="text-[10px] text-slate-400 mt-0.5">${totalItemsCount} iten(s) em ${activeOrders.length} pedido(s)</div>
              </div>
            `
                : `
              <div class="bg-slate-950/30 rounded-xl p-4 border border-dashed border-slate-800/60 mb-3 text-center text-slate-600 text-[11px]">
                Mesa livre
              </div>
            `
            }
          </div>

          ${
            isOcupada
              ? `
            <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/60" onclick="event.stopPropagation()">
              <button onclick="handlePrintComandaBill('${c.id}')" class="btn-secondary py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-slate-800" title="Imprimir pré-conta térmica para o cliente">
                🖨️ Conta
              </button>
              <button onclick="openComandaCheckout('${c.id}')" class="btn-primary py-2 px-2 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 flex items-center justify-center gap-1" title="Fechar comanda e realizar checkout">
                💳 Fechar
              </button>
            </div>
          `
              : ''
          }
        </div>
      `
    })
    .join('')
}

// ==========================================
// CONTROLE DE DELIVERY, CASA E CAIXA
// ==========================================
let isDeliveryOpen = true
let isHouseOpen = true

async function loadDeliveryStatus() {
  try {
    if (!window.api?.getDeliveryStatus) return
    const res = await window.api.getDeliveryStatus()
    if (res && res.ok) {
      updateDeliveryUI(res.enabled)
    }
  } catch (err) {
    console.warn('Erro ao carregar status do delivery:', err)
  }
}

function updateDeliveryUI(enabled) {
  isDeliveryOpen = Boolean(enabled)
  const btn = document.getElementById('btnToggleDelivery')
  const dot = document.getElementById('dotToggleDelivery')
  const txt = document.getElementById('txtToggleDelivery')
  if (!btn || !txt) return

  if (isDeliveryOpen) {
    btn.className = 'px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/30'
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse'
    txt.textContent = '🟢 Delivery Aberto'
  } else {
    btn.className = 'px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30'
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-red-400'
    txt.textContent = '🔴 Delivery Fechado'
  }
}

async function handleToggleDelivery() {
  const btn = document.getElementById('btnToggleDelivery')
  if (btn) btn.disabled = true
  try {
    const nextStatus = !isDeliveryOpen
    const res = await window.api.setDeliveryStatus(nextStatus)
    if (res && res.ok) {
      updateDeliveryUI(nextStatus)
      await loadLiveOrders()
    } else {
      alert(`⚠️ Erro ao alterar delivery: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert('Erro: ' + err.message)
  } finally {
    if (btn) btn.disabled = false
  }
}

async function loadHouseStatus() {
  try {
    if (!window.api?.getHouseStatus) return
    const res = await window.api.getHouseStatus()
    if (res && res.ok) {
      updateHouseUI(res.enabled)
    }
  } catch (err) {
    console.warn('Erro ao carregar status da casa:', err)
  }
}

function updateHouseUI(enabled) {
  isHouseOpen = Boolean(enabled)
  const btn = document.getElementById('btnToggleHouse')
  const dot = document.getElementById('dotToggleHouse')
  const txt = document.getElementById('txtToggleHouse')
  if (!btn || !txt) return

  if (isHouseOpen) {
    btn.className = 'px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-500/30'
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-indigo-400'
    txt.textContent = '🟢 Casa Aberta'
  } else {
    btn.className = 'px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30'
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-red-400'
    txt.textContent = '🔴 Casa Fechada'
  }
}

async function handleToggleHouse() {
  const btn = document.getElementById('btnToggleHouse')
  if (btn) btn.disabled = true
  try {
    const nextStatus = !isHouseOpen
    const res = await window.api.setHouseStatus(nextStatus)
    if (res && res.ok) {
      updateHouseUI(nextStatus)
    } else {
      alert(`⚠️ Erro ao alterar status da casa: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert('Erro: ' + err.message)
  } finally {
    if (btn) btn.disabled = false
  }
}

// ==========================================
// CAIXA GERAL & TURNOS OPERACIONAIS (ELECTRON)
// ==========================================
let currentCashierState = {
  isOpen: false,
  session: null,
  currentCashBalance: 0,
  totalSales: 0,
  cashSales: 0,
  pixSales: 0,
  cardSales: 0,
  reasons: [],
  operatorName: null,
}
let cashierUsersList = []

async function refreshCashierStatus() {
  try {
    const res = await window.api.getCashierStatus()
    if (res && res.ok) {
      currentCashierState = {
        isOpen: Boolean(res.isOpen),
        session: res.session,
        currentCashBalance: Number(res.currentCashBalance || 0),
        totalSales: Number(res.totalSales || 0),
        cashSales: Number(res.cashSales || 0),
        pixSales: Number(res.pixSales || 0),
        cardSales: Number(res.cardSales || 0),
        reasons: res.reasons || [],
        operatorName: res.operatorName || (res.session ? res.session.operatorName : null),
      }
      updateCashierGlobalUI()
    }
  } catch (err) {
    console.warn('[Renderer] Erro ao obter status do caixa:', err.message)
  }
}

function updateCashierGlobalUI() {
  const statusIndicator = document.getElementById('cashierStatusIndicator')
  const statusDot = document.getElementById('cashierStatusDot')
  const statusText = document.getElementById('cashierStatusText')
  const operatorText = document.getElementById('cashierOperatorText')
  const balanceText = document.getElementById('cashierBalanceText')
  const totalSalesBox = document.getElementById('cashierTotalSalesBox')
  const totalSalesText = document.getElementById('cashierTotalSalesText')
  const btnEntrada = document.getElementById('btnOpenModalEntrada')
  const btnRetirada = document.getElementById('btnOpenModalRetirada')
  const btnToggle = document.getElementById('btnToggleCashier')

  if (balanceText) {
    balanceText.textContent = `R$ ${Number(currentCashierState.currentCashBalance || 0).toFixed(2).replace('.', ',')}`
  }

  if (totalSalesText) {
    totalSalesText.textContent = `R$ ${Number(currentCashierState.totalSales || 0).toFixed(2).replace('.', ',')}`
  }
  if (totalSalesBox) {
    totalSalesBox.style.display = currentCashierState.isOpen ? 'inline-flex' : 'none'
  }

  if (currentCashierState.isOpen) {
    if (statusIndicator) {
      statusIndicator.className = 'flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
    }
    if (statusDot) statusDot.className = 'w-2 h-2 rounded-full bg-emerald-400'
    if (statusText) statusText.textContent = 'CAIXA ABERTO'
    if (operatorText) operatorText.textContent = currentCashierState.operatorName || 'Operador'
    if (btnEntrada) btnEntrada.style.display = 'inline-flex'
    if (btnRetirada) btnRetirada.style.display = 'inline-flex'
    if (btnToggle) {
      btnToggle.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-500 transition shadow-lg shadow-rose-950/50 flex items-center gap-1.5'
      btnToggle.innerHTML = '🔒 Fechar Caixa'
    }
  } else {
    if (statusIndicator) {
      statusIndicator.className = 'flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20'
    }
    if (statusDot) statusDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse'
    if (statusText) statusText.textContent = 'CAIXA FECHADO'
    if (operatorText) operatorText.textContent = 'Nenhum'
    if (btnEntrada) btnEntrada.style.display = 'none'
    if (btnRetirada) btnRetirada.style.display = 'none'
    if (btnToggle) {
      btnToggle.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-500 transition shadow-lg shadow-indigo-600/30 flex items-center gap-1.5'
      btnToggle.innerHTML = '🔓 Abrir Caixa'
    }
  }
}

async function openOpenCashierModal() {
  const modal = document.getElementById('modalOpenCashier')
  const select = document.getElementById('selectOpenCashierOperator')
  const errBox = document.getElementById('openCashierError')
  const inputPwd = document.getElementById('inputOpenCashierPassword')
  const inputInit = document.getElementById('inputOpenCashierInitial')

  if (errBox) {
    errBox.textContent = ''
    errBox.classList.add('hidden')
  }
  if (inputPwd) inputPwd.value = ''
  if (inputInit) inputInit.value = '0.00'

  if (select) {
    select.innerHTML = '<option value="">Carregando colaboradores...</option>'
    try {
      const users = await window.api.getUsers()
      cashierUsersList = users || []
      const eligible = (users || []).filter(u => u.active !== false)
      if (eligible.length === 0) {
        select.innerHTML = '<option value="">Nenhum colaborador encontrado (crie na aba Usuários)</option>'
      } else {
        select.innerHTML = '<option value="">Selecione o operador...</option>' +
          eligible.map(u => {
            const roleLabel = u.role === 'operador' ? 'Operador' : u.role === 'admin' ? 'Administrador' : u.role === 'entregador' ? 'Entregador' : 'Garçom'
            return `<option value="${u.id}" data-name="${u.name}">${u.name} (${roleLabel})</option>`
          }).join('')
      }
    } catch {
      select.innerHTML = '<option value="">Erro ao carregar colaboradores</option>'
    }
  }

  if (modal) modal.classList.remove('hidden')
}

function closeOpenCashierModal() {
  const modal = document.getElementById('modalOpenCashier')
  if (modal) modal.classList.add('hidden')
}

async function handleConfirmOpenCashier() {
  const select = document.getElementById('selectOpenCashierOperator')
  const inputPwd = document.getElementById('inputOpenCashierPassword')
  const inputInit = document.getElementById('inputOpenCashierInitial')
  const errBox = document.getElementById('openCashierError')
  const btn = document.getElementById('btnConfirmOpenCashier')

  const operatorId = select ? select.value : ''
  const selectedOpt = select ? select.options[select.selectedIndex] : null
  const operatorName = selectedOpt ? selectedOpt.getAttribute('data-name') : ''
  const password = inputPwd ? inputPwd.value : ''
  const initialAmount = inputInit ? parseFloat(inputInit.value) : 0

  if (!operatorName) {
    if (errBox) {
      errBox.textContent = 'Selecione o operador responsável.'
      errBox.classList.remove('hidden')
    }
    return
  }
  if (!password) {
    if (errBox) {
      errBox.textContent = 'Informe a senha do operador.'
      errBox.classList.remove('hidden')
    }
    return
  }
  if (isNaN(initialAmount) || initialAmount < 0) {
    if (errBox) {
      errBox.textContent = 'Informe um valor de abertura válido (>= 0).'
      errBox.classList.remove('hidden')
    }
    return
  }

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Abrindo Caixa...'
  }
  if (errBox) errBox.classList.add('hidden')

  try {
    const res = await window.api.openCashier({
      operatorId,
      operatorName,
      password,
      initialAmount,
    })

    if (res && res.ok) {
      closeOpenCashierModal()
      alert(`✅ Caixa aberto com sucesso para o operador ${operatorName}!\nFundo inicial: R$ ${initialAmount.toFixed(2).replace('.', ',')}\nComprovante emitido na impressora térmica.`)
      await refreshCashierStatus()
      await loadLiveOrders()
    } else {
      if (errBox) {
        errBox.textContent = res?.error || 'Erro ao abrir o caixa'
        errBox.classList.remove('hidden')
      }
    }
  } catch (err) {
    if (errBox) {
      errBox.textContent = 'Falha: ' + err.message
      errBox.classList.remove('hidden')
    }
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Abrir Caixa'
    }
  }
}

function openTransactionModal(type = 'ENTRADA') {
  const modal = document.getElementById('modalCashierTransaction')
  const inputType = document.getElementById('inputTransactionType')
  const title = document.getElementById('modalTransactionTitle')
  const subtitle = document.getElementById('modalTransactionSubtitle')
  const iconBox = document.getElementById('modalTransactionIconBox')
  const selectReason = document.getElementById('selectTransactionReason')
  const inputAmount = document.getElementById('inputTransactionAmount')
  const inputDesc = document.getElementById('inputTransactionDesc')
  const errBox = document.getElementById('transactionError')
  const btn = document.getElementById('btnConfirmTransaction')

  if (errBox) {
    errBox.textContent = ''
    errBox.classList.add('hidden')
  }
  if (inputAmount) inputAmount.value = ''
  if (inputDesc) inputDesc.value = ''
  if (inputType) inputType.value = type

  const isEntrada = String(type || '').toLowerCase().trim() === 'entrada'
  const normType = isEntrada ? 'entrada' : 'retirada'
  if (inputType) inputType.value = normType

  if (title) title.textContent = isEntrada ? 'Entrada / Suprimento' : 'Retirada / Sangria'
  if (subtitle) subtitle.textContent = isEntrada ? 'Adicione dinheiro à gaveta do caixa' : 'Retire dinheiro da gaveta do caixa'
  if (iconBox) {
    iconBox.className = isEntrada
      ? 'w-10 h-10 rounded-2xl bg-emerald-950/60 border border-emerald-500/30 flex items-center justify-center flex-shrink-0 text-emerald-400 text-lg'
      : 'w-10 h-10 rounded-2xl bg-rose-950/60 border border-rose-500/30 flex items-center justify-center flex-shrink-0 text-rose-400 text-lg'
    iconBox.textContent = isEntrada ? '➕' : '➖'
  }
  if (btn) {
    btn.className = isEntrada
      ? 'flex-1 btn-primary py-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 shadow-lg shadow-emerald-950/50'
      : 'flex-1 btn-primary py-3 text-xs font-bold bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-950/50'
  }

  if (selectReason) {
    const reasons = (currentCashierState.reasons || []).filter(r => {
      if (r.active === false) return false
      const rType = String(r.type || '').toLowerCase().trim()
      return rType === normType || rType === 'ambos'
    })

    if (reasons.length > 0) {
      selectReason.innerHTML = `<option value="">Selecione o motivo de ${isEntrada ? 'entrada' : 'retirada'} (obrigatório)...</option>` +
        reasons.map(r => `<option value="${r.title}">${r.title}</option>`).join('') +
        '<option value="Outro">Outro Motivo</option>'
    } else {
      selectReason.innerHTML = isEntrada
        ? '<option value="">Selecione o motivo de entrada (obrigatório)...</option><option value="Aporte de Troco Inicial">Aporte de Troco Inicial</option><option value="Suprimento Administrativo">Suprimento Administrativo</option><option value="Reforço de Caixa / Moedas">Reforço de Caixa / Moedas</option><option value="Outro">Outro Motivo</option>'
        : '<option value="">Selecione o motivo de retirada (obrigatório)...</option><option value="Sangria de Segurança">Sangria de Segurança</option><option value="Pagamento de Fornecedor">Pagamento de Fornecedor</option><option value="Adiantamento / Vale Funcionário">Adiantamento / Vale Funcionário</option><option value="Despesa Operacional">Despesa Operacional</option><option value="Troco de Moedas / Câmbio">Troco de Moedas / Câmbio</option><option value="Outro">Outro Motivo</option>'
    }
  }

  if (modal) modal.classList.remove('hidden')
}

function closeTransactionModal() {
  const modal = document.getElementById('modalCashierTransaction')
  if (modal) modal.classList.add('hidden')
}

async function handleConfirmTransaction() {
  const inputType = document.getElementById('inputTransactionType')
  const inputAmount = document.getElementById('inputTransactionAmount')
  const selectReason = document.getElementById('selectTransactionReason')
  const inputDesc = document.getElementById('inputTransactionDesc')
  const errBox = document.getElementById('transactionError')
  const btn = document.getElementById('btnConfirmTransaction')

  const rawType = inputType ? inputType.value : 'entrada'
  const isEntrada = String(rawType || '').toLowerCase().trim() === 'entrada'
  const type = isEntrada ? 'entrada' : 'retirada'
  const amount = inputAmount ? parseFloat(inputAmount.value) : 0
  const reason = selectReason ? selectReason.value : ''
  const description = inputDesc ? inputDesc.value.trim() : ''

  if (isNaN(amount) || amount <= 0) {
    if (errBox) {
      errBox.textContent = 'Informe um valor válido maior que zero.'
      errBox.classList.remove('hidden')
    }
    return
  }

  if (!reason) {
    if (errBox) {
      errBox.textContent = `Selecione um motivo de ${isEntrada ? 'entrada' : 'retirada'} para continuar (obrigatório).`
      errBox.classList.remove('hidden')
    }
    return
  }

  if (type === 'retirada' && amount > (currentCashierState.currentCashBalance || 0)) {
    if (!confirm(`Atenção: O valor de sangria (R$ ${amount.toFixed(2)}) é maior que o saldo atual registrado em gaveta (R$ ${Number(currentCashierState.currentCashBalance || 0).toFixed(2)}). Deseja continuar mesmo assim?`)) {
      return
    }
  }

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Registrando...'
  }
  if (errBox) errBox.classList.add('hidden')

  try {
    const res = await window.api.cashierTransaction({
      type,
      amount,
      reason,
      description,
    })

    if (res && res.ok) {
      closeTransactionModal()
      alert(`✅ ${isEntrada ? 'Entrada / Suprimento' : 'Retirada / Sangria'} de R$ ${amount.toFixed(2).replace('.', ',')} realizada com sucesso!\nComprovante emitido na impressora térmica.`)
      await refreshCashierStatus()
    } else {
      if (errBox) {
        errBox.textContent = res?.error || 'Erro ao registrar operação'
        errBox.classList.remove('hidden')
      }
    }
  } catch (err) {
    if (errBox) {
      errBox.textContent = 'Erro: ' + err.message
      errBox.classList.remove('hidden')
    }
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Confirmar e Imprimir'
    }
  }
}

function updateCloseCashierDiff() {
  const finalInput = document.getElementById('inputCloseCashierFinalAmount')
  const diffDisplay = document.getElementById('closeCashierDiffDisplay')
  if (!finalInput || !diffDisplay) return

  const expected = Number(currentCashierState.currentCashBalance || 0)
  const val = parseFloat(finalInput.value || '0')
  const diff = val - expected

  diffDisplay.classList.remove('hidden')
  if (Math.abs(diff) < 0.005) {
    diffDisplay.className = 'text-xs font-bold px-2.5 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
    diffDisplay.textContent = '✓ Conferência bateu exatamente (Diferença: R$ 0,00)'
  } else if (diff > 0) {
    diffDisplay.className = 'text-xs font-bold px-2.5 py-1.5 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
    diffDisplay.textContent = `+ Sobra de Caixa: R$ ${diff.toFixed(2).replace('.', ',')}`
  } else {
    diffDisplay.className = 'text-xs font-bold px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20'
    diffDisplay.textContent = `- Falta no Caixa (Quebra): R$ ${Math.abs(diff).toFixed(2).replace('.', ',')}`
  }
}

function openCloseCashierModal() {
  const modal = document.getElementById('modalCloseCashier')
  const display = document.getElementById('closeCashierBalanceDisplay')
  const totalDisplay = document.getElementById('closeCashierTotalSalesDisplay')
  const finalInput = document.getElementById('inputCloseCashierFinalAmount')
  const notes = document.getElementById('inputCloseCashierNotes')
  const expected = Number(currentCashierState.currentCashBalance || 0)
  const totalSales = Number(currentCashierState.totalSales || 0)

  if (display) {
    display.textContent = `R$ ${expected.toFixed(2).replace('.', ',')}`
  }
  if (totalDisplay) {
    totalDisplay.textContent = `R$ ${totalSales.toFixed(2).replace('.', ',')}`
  }
  if (finalInput) {
    finalInput.value = expected > 0 ? expected.toFixed(2) : '0.00'
    finalInput.oninput = updateCloseCashierDiff
  }
  updateCloseCashierDiff()
  if (notes) notes.value = ''
  if (modal) modal.classList.remove('hidden')
}

function closeCloseCashierModal() {
  const modal = document.getElementById('modalCloseCashier')
  if (modal) modal.classList.add('hidden')
}

async function confirmCloseCashierFromModal() {
  const btn = document.getElementById('btnConfirmCloseCashier')
  const notes = document.getElementById('inputCloseCashierNotes')?.value || ''
  const finalInput = document.getElementById('inputCloseCashierFinalAmount')
  const finalAmount = finalInput && finalInput.value !== '' ? parseFloat(finalInput.value) : Number(currentCashierState.currentCashBalance || 0)

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Fechando Caixa...'
  }
  try {
    const res = await window.api.closeCashier({ notes, finalAmount })
    if (res && res.ok) {
      closeCloseCashierModal()
      const diff = finalAmount - Number(currentCashierState.currentCashBalance || 0)
      const diffMsg = Math.abs(diff) < 0.005
        ? 'Diferença: R$ 0,00 (Caixa Exato)'
        : (diff > 0 ? `Sobra: +R$ ${diff.toFixed(2).replace('.', ',')}` : `Falta: -R$ ${Math.abs(diff).toFixed(2).replace('.', ',')}`)

      alert(`✅ Caixa fechado com sucesso!\n\nSaldo Esperado: R$ ${Number(currentCashierState.currentCashBalance || 0).toFixed(2).replace('.', ',')}\nContagem Física: R$ ${finalAmount.toFixed(2).replace('.', ',')}\n${diffMsg}\n\nComprovante de fechamento impresso e arquivado no Caixa Geral.`)
      await refreshCashierStatus()
      await loadLiveOrders()
    } else {
      alert(`⚠️ Erro ao fechar caixa: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert('Erro: ' + err.message)
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Confirmar Fechamento'
    }
  }
}

// ==========================================
// GESTÃO DE USUÁRIOS & GARÇONS (ELECTRON)
// ==========================================
async function loadUsersTable() {
  const tbody = document.getElementById('usersTableBody')
  if (!tbody) return
  tbody.innerHTML = '<tr><td colspan="5" class="py-4 text-center text-xs text-slate-400">Carregando colaboradores...</td></tr>'

  try {
    const users = await window.api.getUsers()
    cashierUsersList = users || []

    if (!Array.isArray(users) || users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-xs text-slate-500">Nenhum usuário cadastrado. Clique em "+ Novo Usuário" para começar.</td></tr>'
      return
    }

    tbody.innerHTML = users.map(u => {
      const roleLabel = u.role === 'operador'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">Operador de Caixa</span>'
        : u.role === 'admin'
        ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">Administrador</span>'
        : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Garçom (Wi-Fi)</span>'

      return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="py-3 px-4 font-bold text-white text-xs flex items-center gap-2">
            <span>👤</span>
            <span>${escapeHtml(u.name)}</span>
          </td>
          <td class="py-3 px-4 text-slate-300 text-xs font-mono">${escapeHtml(u.email || '-')}</td>
          <td class="py-3 px-4 text-xs">${roleLabel}</td>
          <td class="py-3 px-4 text-xs">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400">Ativo</span>
          </td>
          <td class="py-3 px-4 text-xs text-right">
            <button class="px-2.5 py-1 text-xs font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 rounded-lg border border-rose-500/20 transition cursor-pointer btn-delete-user" data-id="${u.id}" data-name="${escapeHtml(u.name)}">
              🗑️ Excluir
            </button>
          </td>
        </tr>
      `
    }).join('')

    tbody.querySelectorAll('.btn-delete-user').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id')
        const name = btn.getAttribute('data-name')
        if (!confirm(`Tem certeza que deseja excluir o colaborador "${name}"?`)) return
        try {
          const res = await window.api.deleteUser(id)
          if (res && res.ok) {
            alert(`Colaborador "${name}" excluído.`)
            loadUsersTable()
          } else {
            alert(`Erro ao excluir: ${res?.error || 'Falha desconhecida'}`)
          }
        } catch (e) {
          alert('Erro: ' + e.message)
        }
      })
    })
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-4 text-center text-xs text-rose-400">Falha ao carregar colaboradores: ${err.message}</td></tr>`
  }
}

function openCreateUserModal() {
  const modal = document.getElementById('modalCreateUser')
  const name = document.getElementById('inputCreateUserName')
  const email = document.getElementById('inputCreateUserEmail')
  const pwd = document.getElementById('inputCreateUserPassword')
  const errBox = document.getElementById('createUserError')

  if (name) name.value = ''
  if (email) email.value = ''
  if (pwd) pwd.value = ''
  if (errBox) {
    errBox.textContent = ''
    errBox.classList.add('hidden')
  }
  if (modal) modal.classList.remove('hidden')
}

function closeCreateUserModal() {
  const modal = document.getElementById('modalCreateUser')
  if (modal) modal.classList.add('hidden')
}

async function handleConfirmCreateUser() {
  const name = document.getElementById('inputCreateUserName')?.value.trim()
  const email = document.getElementById('inputCreateUserEmail')?.value.trim()
  const password = document.getElementById('inputCreateUserPassword')?.value
  const role = document.getElementById('selectCreateUserRole')?.value || 'garcom'
  const errBox = document.getElementById('createUserError')
  const btn = document.getElementById('btnConfirmCreateUser')

  if (!name || !email || !password) {
    if (errBox) {
      errBox.textContent = 'Preencha nome, login/email e senha.'
      errBox.classList.remove('hidden')
    }
    return
  }

  if (btn) {
    btn.disabled = true
    btn.textContent = 'Cadastrando...'
  }
  if (errBox) errBox.classList.add('hidden')

  try {
    const res = await window.api.createUser({ name, email, password, role })
    if (res && res.ok) {
      closeCreateUserModal()
      alert(`✅ Colaborador "${name}" cadastrado com sucesso!`)
      loadUsersTable()
    } else {
      if (errBox) {
        errBox.textContent = res?.error || 'Erro ao cadastrar'
        errBox.classList.remove('hidden')
      }
    }
  } catch (e) {
    if (errBox) {
      errBox.textContent = 'Erro: ' + e.message
      errBox.classList.remove('hidden')
    }
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Cadastrar Usuário'
    }
  }
}

// ==========================================
// GESTÃO DE MESAS E COMANDAS (TELAS DEDICADAS)
// ==========================================
let selectedDedicatedComandaId = null
let migratingItemId = null
let comandaDraftCart = []
let comandaCatalogActiveCategoryId = null
let comandaCatalogSearchTerm = ''
let selectedComandaForCheckout = null
let checkoutComandaPaymentMethod = 'dinheiro'
let checkoutComandaPayments = []

function handleComandaCardClick(comandaId) {
  showComandaDedicatedView(comandaId)
}

function showComandasGrid() {
  selectedDedicatedComandaId = null
  const gridView = document.getElementById('comandasGridView')
  const dedicatedView = document.getElementById('comandaDedicatedView')
  const catalogView = document.getElementById('comandaCatalogView')

  if (gridView) gridView.classList.remove('hidden')
  if (dedicatedView) dedicatedView.classList.add('hidden')
  if (catalogView) catalogView.classList.add('hidden')

  renderComandasStats()
  renderComandasGrid()
}

function showComandaDedicatedView(comandaId) {
  selectedDedicatedComandaId = comandaId
  const comanda = comandasData.find((c) => c.id === comandaId)
  if (!comanda) {
    showComandasGrid()
    return
  }

  const gridView = document.getElementById('comandasGridView')
  const dedicatedView = document.getElementById('comandaDedicatedView')
  const catalogView = document.getElementById('comandaCatalogView')

  if (gridView) gridView.classList.add('hidden')
  if (catalogView) catalogView.classList.add('hidden')
  if (dedicatedView) dedicatedView.classList.remove('hidden')

  renderComandaDedicatedView(comanda)
}

function renderComandaDedicatedView(comanda) {
  const statusBadge = document.getElementById('comandaDedicatedStatusBadge')
  const respInput = document.getElementById('comandaDedicatedRespInput')
  const totalEl = document.getElementById('comandaDedicatedTotal')
  const itemsContainer = document.getElementById('comandaDedicatedItemsList')
  const toggleActiveBtn = document.getElementById('btnDedicatedToggleActive')

  const isOcupada = comanda.status === 'ocupada'

  if (statusBadge) {
    if (isOcupada) {
      statusBadge.className = 'px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30'
      statusBadge.textContent = `COMANDA #${comanda.number} — OCUPADA`
    } else {
      statusBadge.className = 'px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
      statusBadge.textContent = `COMANDA #${comanda.number} — LIVRE`
    }
  }

  if (respInput) {
    const isEditing = document.activeElement === respInput
    if (!isEditing) {
      respInput.value = comanda.responsibleName || ''
    }
  }

  const activeOrders = comanda.orders || []
  const comandaTotal = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0)

  if (totalEl) totalEl.textContent = `R$ ${comandaTotal.toFixed(2).replace('.', ',')}`
  if (toggleActiveBtn) {
    toggleActiveBtn.textContent = comanda.active ? 'Inativar Mesa' : 'Ativar Mesa'
  }

  if (!itemsContainer) return

  if (activeOrders.length === 0) {
    itemsContainer.innerHTML = `
      <div class="bg-slate-900/60 rounded-2xl p-8 text-center border border-dashed border-slate-800 text-slate-500 text-xs">
        Nenhum produto lançado nesta comanda ainda.<br>
        <span class="text-slate-400">Clique em <b>➕ Adicionar Produtos</b> abaixo para lançar itens na mesa.</span>
      </div>
    `
    return
  }

  itemsContainer.innerHTML = activeOrders
    .map((order, oIdx) => {
      const orderItems = order.items || []
      const orderTime = order.createdAt ? formatDate(order.createdAt) : ''

      const statusLabels = {
        novo: 'Novo',
        em_preparo: 'Em Preparo',
        pronto_retirada: 'Pronto Retirada',
        em_rota: 'Em Rota',
        entregue: 'Entregue',
      }
      const stLabel = statusLabels[order.status] || order.status || 'Entregue'
      const stBadgeColor = order.status === 'entregue'
        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
        : order.status === 'em_preparo'
        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
        : 'bg-slate-800 text-slate-300'

      return `
        <div class="bg-slate-900 rounded-2xl border border-slate-800 p-4 space-y-3 shadow-sm">
          <div class="flex items-center justify-between text-xs font-bold text-slate-400 pb-2 border-b border-slate-800/80">
            <span class="flex items-center gap-2">
              <span>LANÇADO NO PEDIDO #${order.orderNumber || (oIdx + 1)}</span>
              ${orderTime ? `<span class="text-[10px] text-slate-500">(${orderTime})</span>` : ''}
            </span>
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${stBadgeColor}">
                ${stLabel}
              </span>
              <span class="font-mono text-emerald-400 font-black">R$ ${Number(order.total || 0).toFixed(2).replace('.', ',')}</span>
            </div>
          </div>

          <div class="divide-y divide-slate-800/50">
            ${orderItems
              .map((it) => {
                const extrasPrice = (it.extras || []).reduce(
                  (sum, ex) => sum + Number(ex.price || ex.extra?.price || 0) * Number(ex.quantity || 1),
                  0
                )
                const itTotal = (Number(it.unitPrice || 0) + extrasPrice) * Number(it.quantity || 1)

                let flavorsList = ''
                if (it.flavors) {
                  try {
                    const fl = typeof it.flavors === 'string' ? JSON.parse(it.flavors) : it.flavors
                    if (Array.isArray(fl) && fl.length > 0) {
                      flavorsList = `<div class="text-[11px] text-purple-400 pl-4 font-medium">Sabores: ${escapeHtml(fl.join(', '))}</div>`
                    }
                  } catch {}
                }

                let extrasList = ''
                if (it.extras && it.extras.length > 0) {
                  extrasList = it.extras
                    .map(
                      (e) =>
                        `<div class="text-[11px] text-slate-400 pl-4">+ ${e.quantity || 1}x ${escapeHtml(
                          e.name || e.extra?.name || 'Adicional'
                        )}</div>`
                    )
                    .join('')
                }

                let compList = ''
                if (it.complements && it.complements.length > 0) {
                  compList = it.complements
                    .map((c) => `<div class="text-[11px] text-teal-400 pl-4 font-medium">🧩 ${escapeHtml(c.complement?.name || c.name || '')}</div>`)
                    .join('')
                }

                return `
                  <div class="py-3 flex justify-between items-start gap-4">
                    <div class="flex-1 space-y-0.5">
                      <div class="flex items-center gap-1.5">
                        <span class="font-extrabold text-indigo-400 text-sm">${it.quantity}x</span>
                        <span class="font-bold text-white text-sm">${escapeHtml(it.product?.name || it.name || 'Produto')}</span>
                      </div>
                      ${flavorsList}
                      ${extrasList}
                      ${compList}
                      ${it.observations ? `<div class="text-xs text-slate-400 italic pl-4">Obs: ${escapeHtml(it.observations)}</div>` : ''}
                    </div>

                    <div class="flex flex-col items-end gap-2">
                      <span class="font-extrabold text-sm text-slate-200 font-mono">R$ ${itTotal.toFixed(2).replace('.', ',')}</span>
                      <div class="flex items-center gap-1.5">
                        <button onclick="openMigrateItemModal('${it.id}', '${escapeHtml(it.product?.name || it.name)}')" class="p-1.5 text-slate-400 hover:text-indigo-400 bg-slate-950 hover:bg-indigo-950/40 rounded-lg transition border border-slate-800" title="Transferir este item para outra mesa">
                          ↔️
                        </button>
                        <button onclick="handleDeleteComandaItem('${it.id}')" class="p-1.5 text-slate-400 hover:text-red-400 bg-slate-950 hover:bg-red-950/40 rounded-lg transition border border-slate-800" title="Excluir item da comanda">
                          🗑️
                        </button>
                      </div>
                    </div>
                  </div>
                `
              })
              .join('')}
          </div>
        </div>
      `
    })
    .join('')
}

async function handleDeleteComandaItem(itemId) {
  if (!(await window.confirm('Deseja realmente remover este item da comanda?'))) return
  try {
    const res = await window.api.deleteComandaItem(itemId)
    if (res && res.ok) {
      await loadComandas()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      }
    } else {
      alert(`⚠️ Erro ao excluir item: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

async function handleSaveDedicatedResponsible() {
  if (!selectedDedicatedComandaId) return
  const input = document.getElementById('comandaDedicatedRespInput')
  const name = input ? input.value.trim() : ''
  try {
    const res = await window.api.updateComandaResponsible({
      comandaId: selectedDedicatedComandaId,
      responsibleName: name,
    })
    if (res && res.ok) {
      await loadComandas()
      alert('Responsável da mesa salvo com sucesso!')
    } else {
      alert(`⚠️ Erro ao salvar responsável: ${res?.error || 'Falha'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

async function handleReleaseDedicatedComanda(comandaId) {
  const targetId = comandaId || selectedDedicatedComandaId
  if (!targetId) return
  const comanda = comandasData.find((c) => c.id === targetId)
  if (!(await window.confirm(`Deseja realmente liberar a Mesa #${comanda?.number || ''}? Todos os pedidos ativos serão finalizados e desvinculados.`))) return

  try {
    const res = await window.api.releaseComanda(targetId)
    if (res && res.ok) {
      await loadComandas()
      await loadLiveOrders()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      }
      alert(`Mesa #${comanda?.number || ''} liberada com sucesso!`)
    } else {
      alert(`⚠️ Erro ao liberar mesa: ${res?.error || 'Falha'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

async function handleToggleActiveComanda(comandaId) {
  const targetId = comandaId || selectedDedicatedComandaId
  if (!targetId) return
  try {
    const res = await window.api.toggleComandaActive(targetId)
    if (res && res.ok) {
      await loadComandas()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      }
    } else {
      alert(`⚠️ Erro ao alterar status da mesa: ${res?.error || 'Falha'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

async function handleDeleteComanda(comandaId) {
  const targetId = comandaId || selectedDedicatedComandaId
  if (!targetId) return
  const comanda = comandasData.find((c) => c.id === targetId)
  if (!(await window.confirm(`Deseja realmente EXCLUIR a Mesa #${comanda?.number || ''}? Esta ação não pode ser desfeita.`))) return

  try {
    const res = await window.api.deleteComanda(targetId)
    if (res && res.ok) {
      alert('Mesa excluída com sucesso!')
      await loadComandas()
      showComandasGrid()
    } else {
      alert(`⚠️ Erro ao excluir comanda: ${res?.error || 'Falha'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

// ----------------------------------------------------
// TELA DEDICADA DE CATÁLOGO (ADICIONAR PRODUTOS)
// ----------------------------------------------------
function showComandaCatalogView() {
  if (!selectedDedicatedComandaId) {
    showComandasGrid()
    return
  }
  const comanda = comandasData.find((c) => c.id === selectedDedicatedComandaId)
  if (!comanda) {
    showComandasGrid()
    return
  }

  const gridView = document.getElementById('comandasGridView')
  const dedicatedView = document.getElementById('comandaDedicatedView')
  const catalogView = document.getElementById('comandaCatalogView')

  if (gridView) gridView.classList.add('hidden')
  if (dedicatedView) dedicatedView.classList.add('hidden')
  if (catalogView) catalogView.classList.remove('hidden')

  const headerNum = document.getElementById('catalogViewComandaNumber')
  if (headerNum) headerNum.textContent = `#${comanda.number}`

  const searchInput = document.getElementById('comandaCatalogSearchInput')
  if (searchInput) searchInput.value = ''
  comandaCatalogSearchTerm = ''
  comandaCatalogActiveCategoryId = null
  comandaDraftCart = []

  renderComandaCatalogCategoryTabs()
  renderComandaCatalogProductsGrid()
  updateComandaCatalogCartSummary()
}

function renderComandaCatalogCategoryTabs() {
  const tabsContainer = document.getElementById('comandaCatalogCategoryTabs')
  if (!tabsContainer) return

  let html = `
    <button class="catalog-cat-btn px-4 py-2 rounded-full text-xs font-black whitespace-nowrap transition ${
      !comandaCatalogActiveCategoryId
        ? 'bg-indigo-600 text-white shadow-md'
        : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
    }" data-cat-id="">
      Todos
    </button>
  `

  availableCategories.forEach((cat) => {
    const isSel = comandaCatalogActiveCategoryId === cat.id
    html += `
      <button class="catalog-cat-btn px-4 py-2 rounded-full text-xs font-black whitespace-nowrap transition ${
        isSel ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
      }" data-cat-id="${cat.id}">
        ${escapeHtml(cat.name)}
      </button>
    `
  })

  tabsContainer.innerHTML = html

  tabsContainer.querySelectorAll('.catalog-cat-btn').forEach((btn) => {
    btn.onclick = () => {
      comandaCatalogActiveCategoryId = btn.getAttribute('data-cat-id') || null
      renderComandaCatalogCategoryTabs()
      renderComandaCatalogProductsGrid()
    }
  })
}

function renderComandaCatalogProductsGrid() {
  const grid = document.getElementById('comandaCatalogProductsGrid')
  if (!grid) return

  const term = (comandaCatalogSearchTerm || '').toLowerCase().trim()

  const filtered = availableProducts.filter((p) => {
    if (comandaCatalogActiveCategoryId && p.categoryId !== comandaCatalogActiveCategoryId) return false
    if (term) {
      const nameMatch = (p.name || '').toLowerCase().includes(term)
      const descMatch = (p.description || '').toLowerCase().includes(term)
      return nameMatch || descMatch
    }
    return true
  })

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full text-center py-12 text-slate-500 text-xs border border-dashed border-slate-800 rounded-2xl">
        Nenhum produto cadastrado nesta categoria.
      </div>
    `
    return
  }

  grid.innerHTML = filtered
    .map((p) => {
      const cat = availableCategories.find((c) => c.id === p.categoryId)
      const emoji = getCategoryEmoji(cat?.name || '')
      const inDraftCount = comandaDraftCart
        .filter((c) => c.productId === p.id)
        .reduce((sum, c) => sum + c.quantity, 0)

      const resolvedImg = resolveProductImageUrl(p.image)
      const imgTag = resolvedImg
        ? `<img src="${escapeHtml(resolvedImg)}" alt="${escapeHtml(p.name)}" class="w-full h-24 object-cover rounded-xl mb-3 bg-slate-900" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
           <div class="w-full h-24 rounded-xl mb-3 bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-indigo-500/20 border border-amber-500/20 flex items-center justify-center text-3xl" style="display:none;">${emoji}</div>`
        : `<div class="w-full h-24 rounded-xl mb-3 bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-indigo-500/20 border border-amber-500/20 flex items-center justify-center text-3xl">${emoji}</div>`

      return `
        <div class="bg-slate-900 rounded-2xl border border-slate-800 hover:border-indigo-500/50 p-3.5 flex flex-col justify-between cursor-pointer transition shadow-sm hover:shadow-md relative group" onclick="handleProductClickForCatalog('${p.id}')">
          <div>
            ${imgTag}
            <h4 class="font-black text-sm text-white line-clamp-2 leading-tight group-hover:text-indigo-300 transition">${escapeHtml(p.name)}</h4>
          </div>
          <div class="flex items-center justify-between mt-3 pt-2 border-t border-slate-800/60">
            <span class="text-emerald-400 font-mono font-black text-sm">
              R$ ${Number(p.price || 0).toFixed(2).replace('.', ',')}
            </span>
            <span class="w-8 h-8 bg-indigo-600/20 group-hover:bg-indigo-600 rounded-xl flex items-center justify-center text-indigo-400 group-hover:text-white transition font-bold text-base shadow-inner">
              +
            </span>
          </div>
          ${
            inDraftCount > 0
              ? `<span class="absolute top-2 right-2 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-indigo-600 text-white shadow-md">${inDraftCount}</span>`
              : ''
          }
        </div>
      `
    })
    .join('')
}

function handleProductClickForCatalog(productId) {
  const p = availableProducts.find((prod) => prod.id === productId)
  if (!p) return

  const hasFlavors = p.type === 'variavel' || (p.flavors && p.flavors.length > 0)
  const hasExtras = p.extras && p.extras.length > 0
  const hasComplements = p.complements && p.complements.length > 0

  if (hasFlavors || hasExtras || hasComplements) {
    openProductCustomizeModal(p)
  } else {
    const existing = comandaDraftCart.find((it) => it.productId === p.id && !it.observations)
    if (existing) {
      existing.quantity++
    } else {
      comandaDraftCart.push({
        productId: p.id,
        name: p.name,
        price: Number(p.price || 0),
        quantity: 1,
        flavors: [],
        extras: [],
        complements: [],
        observations: '',
      })
    }
    updateComandaCatalogCartSummary()
    renderComandaCatalogProductsGrid()
  }
}

function updateComandaCatalogCartSummary() {
  const summaryEl = document.getElementById('catalogCartSummary')
  const btnClear = document.getElementById('btnClearCatalogCart')
  const totalCount = comandaDraftCart.reduce((s, c) => s + c.quantity, 0)
  const totalSum = comandaDraftCart.reduce((s, c) => {
    const extrasSum = (c.extras || []).reduce((sum, e) => sum + Number(e.price || e.priceSnapshot || 0) * Number(e.quantity || 1), 0)
    const unit = Number(c.unitPrice || c.price || 0)
    return s + (unit + extrasSum) * Number(c.quantity || 1)
  }, 0)

  if (summaryEl) {
    summaryEl.textContent = `${totalCount} item(s) • R$ ${totalSum.toFixed(2).replace('.', ',')}`
  }

  if (btnClear) {
    if (totalCount > 0) btnClear.classList.remove('hidden')
    else btnClear.classList.add('hidden')
  }
}

async function submitCatalogOrder() {
  if (!selectedDedicatedComandaId) return
  if (comandaDraftCart.length === 0) {
    alert('Adicione pelo menos um produto antes de lançar na comanda.')
    return
  }

  const btnSubmit = document.getElementById('btnSubmitCatalogOrder')
  if (btnSubmit) {
    btnSubmit.disabled = true
    btnSubmit.textContent = 'Enviando...'
  }

  try {
    const items = comandaDraftCart.map((it) => ({
      productId: it.productId,
      quantity: it.quantity,
      observations: it.observations || '',
      flavors: it.flavors || [],
      complements: it.complements || [],
      extras: (it.extras || []).map((e) => ({
        extraId: e.extraId,
        quantity: e.quantity || 1,
      })),
    }))

    const res = await window.api.addComandaOrder({
      comandaId: selectedDedicatedComandaId,
      items,
    })

    if (res && res.ok) {
      alert('🚀 Pedido lançado com sucesso na comanda!')
      comandaDraftCart = []
      await loadComandas()
      showComandaDedicatedView(selectedDedicatedComandaId)
    } else {
      alert(`⚠️ Erro ao lançar na comanda: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false
      btnSubmit.textContent = '🚀 Lançar na Comanda'
    }
  }
}

// ----------------------------------------------------
// MODAL DE MIGRAÇÃO DE ITEM ENTRE COMANDAS
// ----------------------------------------------------
function openMigrateItemModal(itemId, itemName) {
  migratingItemId = itemId
  const nameEl = document.getElementById('migrateItemName')
  const selectEl = document.getElementById('migrateTargetComandaSelect')
  const modal = document.getElementById('modalMigrateItem')

  if (nameEl) nameEl.textContent = itemName || 'Produto'
  if (selectEl) {
    const otherComandas = comandasData.filter((c) => c.id !== selectedDedicatedComandaId)
    if (otherComandas.length === 0) {
      alert('Não há outras mesas cadastradas para onde transferir.')
      return
    }
    selectEl.innerHTML = otherComandas
      .map(
        (c) => `
      <option value="${c.id}">
        Mesa #${c.number} (${c.status === 'ocupada' ? 'Ocupada' : 'Livre'}${c.responsibleName ? ' - ' + escapeHtml(c.responsibleName) : ''})
      </option>
    `
      )
      .join('')
  }

  if (modal) modal.classList.remove('hidden')
}

function closeMigrateItemModal() {
  migratingItemId = null
  const modal = document.getElementById('modalMigrateItem')
  if (modal) modal.classList.add('hidden')
}

async function confirmMigrateItem() {
  if (!migratingItemId) return
  const selectEl = document.getElementById('migrateTargetComandaSelect')
  const targetComandaId = selectEl?.value
  if (!targetComandaId) {
    alert('Selecione uma mesa de destino')
    return
  }

  try {
    const res = await window.api.migrateComandaItem({
      orderItemId: migratingItemId,
      targetComandaId,
    })

    if (res && res.ok) {
      alert('↔️ Item transferido com sucesso!')
      closeMigrateItemModal()
      await loadComandas()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      }
    } else {
      alert(`⚠️ Erro ao transferir item: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

// ----------------------------------------------------
// MODAL DE CUSTOMIZAÇÃO DO PRODUTO (SABORES/ADICIONAIS)
// ----------------------------------------------------
let currentCustProduct = null
let currentCustMode = 'comanda' // 'comanda' ou 'quick'
let custSelectedFlavors = []
let custQuantity = 1

function openProductCustomizeModal(product, mode = 'comanda') {
  currentCustProduct = product
  currentCustMode = mode
  custSelectedFlavors = []
  custQuantity = 1

  const nameEl = document.getElementById('custProdName')
  const priceEl = document.getElementById('custProdPrice')
  const qtyEl = document.getElementById('custProdQty')
  const container = document.getElementById('custProdOptionsContainer')

  if (nameEl) nameEl.textContent = product.name
  if (priceEl) priceEl.textContent = `R$ ${Number(product.price).toFixed(2).replace('.', ',')}`
  if (qtyEl) qtyEl.textContent = '1'

  if (container) {
    let html = ''

    if (product.flavors && product.flavors.length > 0) {
      const maxF = product.maxFlavors || 1
      html += `
        <div class="space-y-2">
          <div class="text-[10px] font-extrabold text-purple-400 uppercase tracking-wider">
            Selecione até ${maxF} sabor(es)
          </div>
          <div class="grid grid-cols-2 gap-2" id="custFlavorsList">
            ${product.flavors
              .map(
                (f) => {
                  const fPrice = Number(f.price || 0)
                  const pStr = fPrice > 0 ? ` (+R$ ${fPrice.toFixed(2).replace('.', ',')})` : ''
                  return `
              <button type="button" class="cust-flavor-btn p-2 rounded-xl text-xs font-bold text-left border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 transition" data-flavor-name="${escapeHtml(
                f.name
              )}" data-flavor-price="${fPrice}">
                ${escapeHtml(f.name)}${pStr}
              </button>
            `
                }
              )
              .join('')}
          </div>
        </div>
      `
    }

    if (product.extras && product.extras.length > 0) {
      html += `
        <div class="space-y-2">
          <div class="text-[10px] font-extrabold text-amber-400 uppercase tracking-wider">
            Adicionais
          </div>
          <div class="space-y-1.5" id="custExtrasList">
            ${product.extras
              .map((pe) => {
                const ex = pe.extra || pe
                return `
                <div class="flex items-center justify-between p-2 rounded-xl border border-slate-800 bg-slate-950 text-xs">
                  <div>
                    <span class="font-bold text-slate-200 block">${escapeHtml(ex.name)}</span>
                    <span class="text-[11px] text-emerald-400 font-mono">+ R$ ${Number(ex.price || 0).toFixed(2).replace('.', ',')}</span>
                  </div>
                  <input type="checkbox" class="cust-extra-chk w-4 h-4 rounded text-indigo-600 bg-slate-900 border-slate-700 cursor-pointer" data-extra-id="${ex.id}" data-extra-name="${escapeHtml(ex.name)}" data-extra-price="${ex.price}">
                </div>
              `
              })
              .join('')}
          </div>
        </div>
      `
    }

    if (product.complements && product.complements.length > 0) {
      html += `
        <div class="space-y-2">
          <div class="text-[10px] font-extrabold text-teal-400 uppercase tracking-wider">
            Complementos
          </div>
          <div class="space-y-1.5" id="custComplementsList">
            ${product.complements
              .map((pc) => {
                const comp = pc.complement || pc
                return `
                <label class="flex items-center justify-between p-2 rounded-xl border border-slate-800 bg-slate-950 text-xs cursor-pointer">
                  <span class="font-bold text-slate-200">🧩 ${escapeHtml(comp.name)}</span>
                  <input type="checkbox" class="cust-comp-chk w-4 h-4 rounded text-indigo-600 bg-slate-900 border-slate-700" data-comp-name="${escapeHtml(comp.name)}">
                </label>
              `
              })
              .join('')}
          </div>
        </div>
      `
    }

    html += `
      <div class="space-y-1.5">
        <label class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">Observações do Item</label>
        <input type="text" id="custObsInput" placeholder="Ex: Sem cebola, bem passado..." class="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 font-medium">
      </div>
    `

    container.innerHTML = html

    const maxF = product.maxFlavors || 1
    container.querySelectorAll('.cust-flavor-btn').forEach((btn) => {
      btn.onclick = () => {
        const fname = btn.getAttribute('data-flavor-name')
        if (custSelectedFlavors.includes(fname)) {
          custSelectedFlavors = custSelectedFlavors.filter((f) => f !== fname)
          btn.className = 'cust-flavor-btn p-2 rounded-xl text-xs font-bold text-left border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 transition'
        } else {
          if (custSelectedFlavors.length >= maxF) {
            alert(`Você pode selecionar no máximo ${maxF} sabor(es)`)
            return
          }
          custSelectedFlavors.push(fname)
          btn.className = 'cust-flavor-btn p-2 rounded-xl text-xs font-bold text-left border border-purple-500 bg-purple-950/40 text-purple-300 transition'
        }
        updateProductCustomizePrice()
      }
    })

    container.querySelectorAll('.cust-extra-chk').forEach((chk) => {
      chk.onchange = () => {
        updateProductCustomizePrice()
      }
    })
  }

  updateProductCustomizePrice()
  const modal = document.getElementById('modalProductCustomize')
  if (modal) modal.classList.remove('hidden')
}

function updateProductCustomizePrice() {
  if (!currentCustProduct) return
  let basePrice = Number(currentCustProduct.price || 0)
  if (currentCustProduct.flavors && currentCustProduct.flavors.length > 0 && custSelectedFlavors.length > 0) {
    const matched = currentCustProduct.flavors.filter((f) => custSelectedFlavors.includes(f.name))
    const flavorPrices = matched.map((f) => Number(f.price || 0)).filter((p) => p > 0)
    if (flavorPrices.length > 0) {
      basePrice = Math.max(...flavorPrices)
    }
  }

  let extrasTotal = 0
  const container = document.getElementById('custProdOptionsContainer')
  if (container) {
    container.querySelectorAll('.cust-extra-chk:checked').forEach((chk) => {
      extrasTotal += Number(chk.getAttribute('data-extra-price') || 0)
    })
  }
  const itemTotal = (basePrice + extrasTotal) * custQuantity
  const totalEl = document.getElementById('custProdTotalPrice')
  if (totalEl) totalEl.textContent = `R$ ${itemTotal.toFixed(2).replace('.', ',')}`
}

function confirmProductCustomize() {
  if (!currentCustProduct) return

  if (currentCustProduct.flavors && currentCustProduct.flavors.length > 0 && custSelectedFlavors.length === 0) {
    alert(`Por favor, selecione ao menos 1 sabor para ${currentCustProduct.name}!`)
    return
  }

  let basePrice = Number(currentCustProduct.price || 0)
  if (currentCustProduct.flavors && currentCustProduct.flavors.length > 0 && custSelectedFlavors.length > 0) {
    const matched = currentCustProduct.flavors.filter((f) => custSelectedFlavors.includes(f.name))
    const flavorPrices = matched.map((f) => Number(f.price || 0)).filter((p) => p > 0)
    if (flavorPrices.length > 0) {
      basePrice = Math.max(...flavorPrices)
    }
  }

  const container = document.getElementById('custProdOptionsContainer')
  const obsInput = document.getElementById('custObsInput')

  const extras = []
  if (container) {
    container.querySelectorAll('.cust-extra-chk:checked').forEach((chk) => {
      extras.push({
        extraId: chk.getAttribute('data-extra-id'),
        name: chk.getAttribute('data-extra-name'),
        price: Number(chk.getAttribute('data-extra-price') || 0),
        quantity: 1,
      })
    })
  }

  const complements = []
  if (container) {
    container.querySelectorAll('.cust-comp-chk:checked').forEach((chk) => {
      complements.push(chk.getAttribute('data-comp-name'))
    })
  }

  const obs = obsInput ? obsInput.value.trim() : ''
  const extrasTotal = extras.reduce((sum, e) => sum + e.price, 0)
  const itemUnitPrice = basePrice
  const itemTotalPrice = (basePrice + extrasTotal) * custQuantity

  const customItem = {
    productId: currentCustProduct.id,
    name: currentCustProduct.name,
    unitPrice: itemUnitPrice,
    price: itemUnitPrice,
    quantity: custQuantity,
    totalPrice: itemTotalPrice,
    flavors: [...custSelectedFlavors],
    extras,
    complements,
    observations: obs,
  }

  if (currentCustMode === 'quick') {
    quickCart.push(customItem)
    closeProductCustomizeModal()
    renderQuickCart()
    renderQuickCatalog()
  } else if (currentCustMode === 'edit-order') {
    editOrderDraftItems.push(customItem)
    closeProductCustomizeModal()
    renderEditOrderItemsList()
    showAppToast(`✓ ${customItem.name} adicionado ao pedido!`, 'success')
  } else {
    comandaDraftCart.push(customItem)
    closeProductCustomizeModal()
    updateComandaCatalogCartSummary()
    renderComandaCatalogProductsGrid()
  }
}

function closeProductCustomizeModal() {
  currentCustProduct = null
  const modal = document.getElementById('modalProductCustomize')
  if (modal) modal.classList.add('hidden')
}

// ----------------------------------------------------
// IMPRESSÃO DE PRÉ-CONTA E CHECKOUT
// ----------------------------------------------------
async function handlePrintComandaBill(comandaId) {
  const comanda = comandasData.find((c) => c.id === comandaId)
  if (!comanda) return

  const activeOrders = comanda.orders || []
  if (activeOrders.length === 0) {
    alert('Esta comanda não possui consumo registrado para impressão.')
    return
  }

  const allItems = activeOrders.flatMap((o) =>
    (o.items || []).map((it) => ({
      name: it.product?.name || it.name || 'Produto',
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      flavors: it.flavors,
      extras: (it.extras || []).map((e) => ({
        name: e.extra?.name || e.name || 'Adicional',
        price: e.extra?.price || e.price || 0,
        quantity: e.quantity || 1,
      })),
      complements: (it.complements || []).map((c) => ({
        name: c.complement?.name || c.name || '',
      })),
      observations: it.observations,
    }))
  )

  const total = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0)

  const billPayload = {
    comandaId: comanda.id,
    comandaNumber: comanda.number,
    responsibleName: comanda.responsibleName,
    items: allItems,
    subtotal: total,
    total: total,
  }

  try {
    const res = await window.api.printComandaBill(billPayload)
    if (res && res.ok) {
      alert(`🖨️ Pré-conta da Mesa #${comanda.number} enviada para impressão!`)
    } else {
      alert(`⚠️ Erro ao imprimir: ${res?.error || 'Impressora indisponível'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  }
}

function openComandaCheckout(comandaId) {
  const comanda = comandasData.find((c) => c.id === comandaId)
  if (!comanda) return
  selectedComandaForCheckout = comanda
  checkoutComandaPaymentMethod = 'dinheiro'
  checkoutComandaPayments = []

  const title = document.getElementById('comandaCheckoutTitle')
  if (title) title.textContent = `💳 Pagamento da Mesa #${comanda.number}`

  const activeOrders = comanda.orders || []
  const allItems = activeOrders.flatMap((o) => o.items || [])
  const summaryEl = document.getElementById('comandaCheckoutItemsSummary')
  if (summaryEl) {
    if (allItems.length === 0) {
      summaryEl.innerHTML = '<div class="text-slate-500 text-xs text-center py-1">Nenhum item lançado</div>'
    } else {
      summaryEl.innerHTML = allItems
        .map((it) => {
          let extraSum = 0
          if (it.extras && it.extras.length > 0) {
            it.extras.forEach((e) => {
              extraSum += Number(e.price || e.extra?.price || e.priceSnapshot || 0) * Number(e.quantity || 1)
            })
          }
          const itemSubtotal = it.totalPrice !== undefined && it.totalPrice !== null && Number(it.totalPrice) > 0
            ? Number(it.totalPrice)
            : (Number(it.unitPrice || it.price || 0) + extraSum) * Number(it.quantity || 1)
          return `
            <div class="flex justify-between text-xs py-1 border-b border-slate-800/50">
              <span class="text-slate-300">${it.quantity}x ${escapeHtml(it.product?.name || it.name || 'Item')}</span>
              <span class="font-mono text-slate-300 font-bold">R$ ${itemSubtotal.toFixed(2).replace('.', ',')}</span>
            </div>
          `
        })
        .join('')
    }
  }

  updateComandaCheckoutUI()

  const modal = document.getElementById('modalComandaCheckout')
  if (modal) modal.classList.remove('hidden')

  setTimeout(() => {
    const inputAmount = document.getElementById('comandaInputAmountToPay')
    inputAmount?.focus()
    inputAmount?.select()
  }, 80)
}

function updateComandaCheckoutUI() {
  if (!selectedComandaForCheckout) return
  const activeOrders = selectedComandaForCheckout.orders || []
  const comandaTotal = Math.round((activeOrders.reduce((s, o) => s + Number(o.total || 0), 0) + Number.EPSILON) * 100) / 100
  const totalPaid = Math.round((checkoutComandaPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number.EPSILON) * 100) / 100
  const remaining = Math.max(0, Math.round((comandaTotal - totalPaid + Number.EPSILON) * 100) / 100)

  const totalEl = document.getElementById('comandaCheckoutTotal')
  const paidEl = document.getElementById('comandaCheckoutPaid')
  const remainingEl = document.getElementById('comandaCheckoutRemaining')
  const remainingBox = document.getElementById('comandaRemainingBox')
  const inputAmount = document.getElementById('comandaInputAmountToPay')
  const inputCashGiven = document.getElementById('comandaInputCashGiven')
  const trocoVal = document.getElementById('comandaTrocoValue')
  const cashFieldsContainer = document.getElementById('comandaCashFieldsContainer')
  const btnConfirm = document.getElementById('btnConfirmComandaCheckout')

  if (totalEl) totalEl.textContent = `R$ ${comandaTotal.toFixed(2).replace('.', ',')}`
  if (paidEl) paidEl.textContent = `R$ ${totalPaid.toFixed(2).replace('.', ',')}`
  if (remainingEl) remainingEl.textContent = `R$ ${remaining.toFixed(2).replace('.', ',')}`

  if (remainingBox) {
    if (remaining <= 0.001) {
      remainingBox.className = 'bg-emerald-950/40 p-3 rounded-xl border border-emerald-500/30 text-center'
      if (remainingEl) remainingEl.className = 'text-base font-black text-emerald-400 font-mono'
    } else {
      remainingBox.className = 'bg-amber-950/40 p-3 rounded-xl border border-amber-500/30 text-center'
      if (remainingEl) remainingEl.className = 'text-base font-black text-amber-400 font-mono'
    }
  }

  // Seletor de botões de método
  const payBtns = document.querySelectorAll('.comanda-pay-btn')
  payBtns.forEach((btn) => {
    if (btn.getAttribute('data-method') === checkoutComandaPaymentMethod) {
      btn.className = 'comanda-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-indigo-600 text-white border-indigo-500 flex flex-col items-center gap-0.5 shadow-sm'
    } else {
      btn.className = 'comanda-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-slate-900 border-slate-800 text-slate-300 hover:text-white flex flex-col items-center gap-0.5'
    }
  })

  // Mostrar campos de troco apenas para dinheiro
  if (cashFieldsContainer) {
    cashFieldsContainer.classList.toggle('hidden', checkoutComandaPaymentMethod !== 'dinheiro')
  }

  // Pre-popular input com o saldo restante
  if (inputAmount) {
    inputAmount.value = remaining > 0 ? remaining.toFixed(2) : ''
  }
  if (inputCashGiven) {
    inputCashGiven.value = ''
  }
  if (trocoVal) {
    trocoVal.textContent = 'R$ 0,00'
  }

  renderComandaPaymentsList()

  // Habilitar botão apenas quando o saldo restante estiver zerado
  if (btnConfirm) {
    btnConfirm.disabled = !(remaining <= 0.001 && (checkoutComandaPayments.length > 0 || comandaTotal === 0))
  }
}

function renderComandaPaymentsList() {
  const listEl = document.getElementById('comandaPaymentsList')
  if (!listEl) return

  if (checkoutComandaPayments.length === 0) {
    listEl.innerHTML = '<div class="text-slate-500 text-xs py-2 italic text-center">Nenhum pagamento adicionado ainda</div>'
    return
  }

  const methodIcons = {
    dinheiro: '💵 Dinheiro',
    pix: '📱 PIX',
    cartao_debito: '💳 Débito',
    cartao_credito: '💳 Crédito',
  }

  listEl.innerHTML = checkoutComandaPayments
    .map((p, idx) => {
      let trocoHtml = ''
      const trocoVal = p.changeReturn ?? (p.cashGiven && p.cashGiven > p.amount ? Number((p.cashGiven - p.amount).toFixed(2)) : null)
      if (trocoVal && trocoVal > 0) {
        trocoHtml = `<span class="text-amber-300 font-mono text-[11px] block">(Recebido: R$ ${p.cashGiven.toFixed(2).replace('.', ',')} | Troco: R$ ${trocoVal.toFixed(2).replace('.', ',')})</span>`
      }
      return `
        <div class="flex items-center justify-between bg-slate-900 px-3 py-2 rounded-xl border border-slate-800 text-xs">
          <div>
            <span class="font-bold text-white">${methodIcons[p.method] || p.method}</span>
            ${trocoHtml}
          </div>
          <div class="flex items-center gap-2">
            <span class="font-black text-emerald-400 font-mono text-sm">R$ ${p.amount.toFixed(2).replace('.', ',')}</span>
            <button type="button" class="w-5 h-5 rounded-full bg-red-500/20 text-red-400 hover:bg-red-500 hover:text-white flex items-center justify-center text-xs font-bold transition btn-remove-payment" data-index="${idx}" title="Remover">
              ✕
            </button>
          </div>
        </div>
      `
    })
    .join('')

  listEl.querySelectorAll('.btn-remove-payment').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-index'))
      checkoutComandaPayments.splice(idx, 1)
      updateComandaCheckoutUI()
    })
  })
}

async function handleAddComandaPayment() {
  if (!selectedComandaForCheckout) return
  const activeOrders = selectedComandaForCheckout.orders || []
  const comandaTotal = Math.round((activeOrders.reduce((s, o) => s + Number(o.total || 0), 0) + Number.EPSILON) * 100) / 100
  const totalPaid = Math.round((checkoutComandaPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number.EPSILON) * 100) / 100
  const remaining = Math.max(0, Math.round((comandaTotal - totalPaid + Number.EPSILON) * 100) / 100)

  const inputAmount = document.getElementById('comandaInputAmountToPay')
  const inputCashGiven = document.getElementById('comandaInputCashGiven')
  const amount = parseFloat(inputAmount?.value || '0')

  if (!amount || amount <= 0) {
    alert('⚠️ Informe um valor válido para abater!')
    return
  }

  if (amount > remaining + 0.01) {
    alert(`⚠️ O valor informado (R$ ${amount.toFixed(2).replace('.', ',')}) ultrapassa o saldo restante (R$ ${remaining.toFixed(2).replace('.', ',')})!`)
    return
  }

  let cashGiven = null
  let changeFor = null

  if (checkoutComandaPaymentMethod === 'dinheiro') {
    const cashVal = parseFloat(inputCashGiven?.value || '0')
    if (cashVal > 0) {
      if (cashVal < amount) {
        alert('⚠️ O valor entregue pelo cliente não pode ser menor que o valor a abater!')
        return
      }
      cashGiven = cashVal
      if (cashVal > amount) {
        changeFor = cashVal
        const changeNeeded = cashVal - amount
        if (currentCashierState.isOpen && changeNeeded > (currentCashierState.currentCashBalance || 0)) {
          const proceed = await window.confirm(`⚠️ ATENÇÃO: O troco a devolver (R$ ${changeNeeded.toFixed(2).replace('.', ',')}) é MAIOR que o saldo disponível na gaveta (R$ ${Number(currentCashierState.currentCashBalance || 0).toFixed(2).replace('.', ',')})!\n\nDeseja continuar mesmo assim?`)
          if (!proceed) {
            return
          }
        }
      }
    }
  }

  checkoutComandaPayments.push({
    id: Date.now(),
    method: checkoutComandaPaymentMethod,
    amount: Number(amount.toFixed(2)),
    cashGiven,
    changeFor,
    changeReturn: cashGiven && cashGiven > amount ? Number((cashGiven - amount).toFixed(2)) : null,
  })

  updateComandaCheckoutUI()
}

function closeComandaCheckoutModal() {
  selectedComandaForCheckout = null
  checkoutComandaPayments = []
  const modal = document.getElementById('modalComandaCheckout')
  if (modal) modal.classList.add('hidden')
}

async function handleConfirmComandaCheckout() {
  if (!selectedComandaForCheckout) return

  const activeOrders = selectedComandaForCheckout.orders || []
  const comandaTotal = Math.round((activeOrders.reduce((s, o) => s + Number(o.total || 0), 0) + Number.EPSILON) * 100) / 100
  const totalPaid = Math.round((checkoutComandaPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number.EPSILON) * 100) / 100
  const remaining = Math.max(0, Math.round((comandaTotal - totalPaid + Number.EPSILON) * 100) / 100)

  if (remaining > 0.001) {
    alert(`⚠️ Ainda resta um saldo de R$ ${remaining.toFixed(2).replace('.', ',')} a pagar!`)
    return
  }

  const wantPrint = await window.confirm('Deseja imprimir a conferência / cupom da comanda?')
  if (wantPrint) {
    try {
      await handlePrintComandaBill(selectedComandaForCheckout.id)
    } catch (pe) {
      console.warn('Erro ao imprimir conferência no checkout:', pe)
    }
  }

  const btnConfirm = document.getElementById('btnConfirmComandaCheckout')
  if (btnConfirm) {
    btnConfirm.disabled = true
    btnConfirm.textContent = 'Encerrando...'
  }

  try {
    const res = await window.api.closeComanda({
      comandaId: selectedComandaForCheckout.id,
      paymentMethod: checkoutComandaPayments[0]?.method || 'dinheiro',
      changeFor: checkoutComandaPayments[0]?.changeFor || null,
      payments: checkoutComandaPayments,
    })

    if (res && res.ok) {
      alert(`✅ Mesa #${selectedComandaForCheckout.number} finalizada com sucesso!`)
      closeComandaCheckoutModal()
      await loadComandas()
      await loadLiveOrders()
      await refreshCashierStatus()
      if (selectedDedicatedComandaId) {
        showComandaDedicatedView(selectedDedicatedComandaId)
      } else {
        showComandasGrid()
      }
    } else {
      alert(`⚠️ Erro ao finalizar: ${res?.error || 'Falha no servidor'}`)
    }
  } catch (err) {
    alert(`Erro: ${err.message}`)
  } finally {
    if (btnConfirm) {
      btnConfirm.disabled = false
      btnConfirm.textContent = '✓ Finalizar e Liberar Mesa'
    }
  }
}

// ----------------------------------------------------
// INICIALIZAÇÃO DE LISTENERS DE COMANDAS & DELIVERY
// ----------------------------------------------------
function initComandas() {
  const filterBtns = document.querySelectorAll('.comanda-filter-btn')
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterBtns.forEach((b) => {
        b.className = 'comanda-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 hover:text-white'
      })
      btn.className = 'comanda-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm'
      comandaFilter = btn.getAttribute('data-filter')
      renderComandasGrid()
    })
  })

  const searchInput = document.getElementById('comandasSearchInput')
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      comandaSearchTerm = e.target.value
      renderComandasGrid()
    })
  }

  const btnRefresh = document.getElementById('btnRefreshComandas')
  if (btnRefresh) {
    btnRefresh.addEventListener('click', () => {
      loadComandas()
      alert('Mesas atualizadas!')
    })
  }

  document.getElementById('btnBackToComandasGrid')?.addEventListener('click', showComandasGrid)
  document.getElementById('btnSaveDedicatedResp')?.addEventListener('click', handleSaveDedicatedResponsible)

  document.getElementById('btnDedicatedCloseComanda')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) openComandaCheckout(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedPrintBill')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) handlePrintComandaBill(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedPrintBillBottom')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) handlePrintComandaBill(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedReleaseComanda')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) handleReleaseDedicatedComanda(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedToggleActive')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) handleToggleActiveComanda(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedDeleteComanda')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) handleDeleteComanda(selectedDedicatedComandaId)
  })
  document.getElementById('btnDedicatedAddProducts')?.addEventListener('click', showComandaCatalogView)

  document.getElementById('btnBackFromCatalogToDedicated')?.addEventListener('click', () => {
    if (selectedDedicatedComandaId) showComandaDedicatedView(selectedDedicatedComandaId)
    else showComandasGrid()
  })

  const catalogSearchInput = document.getElementById('comandaCatalogSearchInput')
  const btnClearCatalogSearch = document.getElementById('btnClearCatalogSearch')
  if (catalogSearchInput) {
    catalogSearchInput.addEventListener('input', (e) => {
      comandaCatalogSearchTerm = e.target.value
      if (btnClearCatalogSearch) {
        if (comandaCatalogSearchTerm) btnClearCatalogSearch.classList.remove('hidden')
        else btnClearCatalogSearch.classList.add('hidden')
      }
      renderComandaCatalogProductsGrid()
    })
  }
  if (btnClearCatalogSearch) {
    btnClearCatalogSearch.addEventListener('click', () => {
      comandaCatalogSearchTerm = ''
      if (catalogSearchInput) catalogSearchInput.value = ''
      btnClearCatalogSearch.classList.add('hidden')
      renderComandaCatalogProductsGrid()
    })
  }

  document.getElementById('btnClearCatalogCart')?.addEventListener('click', () => {
    comandaDraftCart = []
    updateComandaCatalogCartSummary()
    renderComandaCatalogProductsGrid()
  })

  document.getElementById('btnSubmitCatalogOrder')?.addEventListener('click', submitCatalogOrder)

  document.getElementById('btnCloseMigrateModal')?.addEventListener('click', closeMigrateItemModal)
  document.getElementById('btnCancelMigrate')?.addEventListener('click', closeMigrateItemModal)
  document.getElementById('btnConfirmMigrate')?.addEventListener('click', confirmMigrateItem)

  document.getElementById('btnCloseProductCustomize')?.addEventListener('click', closeProductCustomizeModal)
  document.getElementById('btnCustQtyMinus')?.addEventListener('click', () => {
    if (custQuantity > 1) {
      custQuantity--
      const qtyEl = document.getElementById('custProdQty')
      if (qtyEl) qtyEl.textContent = custQuantity
      updateProductCustomizePrice()
    }
  })
  document.getElementById('btnCustQtyPlus')?.addEventListener('click', () => {
    custQuantity++
    const qtyEl = document.getElementById('custProdQty')
    if (qtyEl) qtyEl.textContent = custQuantity
    updateProductCustomizePrice()
  })
  document.getElementById('btnConfirmProductCustomize')?.addEventListener('click', confirmProductCustomize)

  document.getElementById('btnCloseComandaCheckout')?.addEventListener('click', closeComandaCheckoutModal)
  document.getElementById('btnCancelComandaCheckout')?.addEventListener('click', closeComandaCheckoutModal)
  document.getElementById('btnConfirmComandaCheckout')?.addEventListener('click', handleConfirmComandaCheckout)
  document.getElementById('btnAddComandaPayment')?.addEventListener('click', handleAddComandaPayment)

  const payBtns = document.querySelectorAll('.comanda-pay-btn')
  payBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      checkoutComandaPaymentMethod = btn.getAttribute('data-method')
      updateComandaCheckoutUI()
    })
  })

  const calcTroco = () => {
    const inputAmount = document.getElementById('comandaInputAmountToPay')
    const inputCashGiven = document.getElementById('comandaInputCashGiven')
    const trocoVal = document.getElementById('comandaTrocoValue')
    const amt = parseFloat(inputAmount?.value || '0')
    const cash = parseFloat(inputCashGiven?.value || '0')
    if (cash > amt) {
      if (trocoVal) trocoVal.textContent = `R$ ${(cash - amt).toFixed(2).replace('.', ',')}`
    } else {
      if (trocoVal) trocoVal.textContent = 'R$ 0,00'
    }
  }
  document.getElementById('comandaInputAmountToPay')?.addEventListener('input', calcTroco)
  document.getElementById('comandaInputCashGiven')?.addEventListener('input', calcTroco)

  // Botões do Topo: Delivery, Casa e Caixa
  document.getElementById('btnToggleDelivery')?.addEventListener('click', handleToggleDelivery)
  document.getElementById('btnToggleHouse')?.addEventListener('click', handleToggleHouse)
  document.getElementById('btnCloseCashier')?.addEventListener('click', openCloseCashierModal)
  document.getElementById('btnCancelCloseCashier')?.addEventListener('click', closeCloseCashierModal)
  document.getElementById('btnConfirmCloseCashier')?.addEventListener('click', confirmCloseCashierFromModal)

  loadDeliveryStatus()
  loadHouseStatus()

  if (window.api?.onDeliveryStatusChanged) {
    window.api.onDeliveryStatusChanged((data) => {
      if (data && typeof data.enabled !== 'undefined') {
        updateDeliveryUI(data.enabled)
        loadLiveOrders()
      }
    })
  }
  if (window.api?.onHouseStatusChanged) {
    window.api.onHouseStatusChanged((data) => {
      if (data && typeof data.enabled !== 'undefined') {
        updateHouseUI(data.enabled)
      }
    })
  }
  if (window.api?.onCashierClosed) {
    window.api.onCashierClosed(() => {
      loadLiveOrders()
    })
  }
}

window.handleComandaCardClick = handleComandaCardClick
window.handlePrintComandaBill = handlePrintComandaBill
window.openComandaCheckout = openComandaCheckout
window.handleDeleteComandaItem = handleDeleteComandaItem
window.openMigrateItemModal = openMigrateItemModal
window.handleProductClickForCatalog = handleProductClickForCatalog

// =========================================================================
// ABA DE PEDIDOS RÁPIDOS (CAIXA BALCÃO COM BAIXA FRACIONADA / MULTI-PAGAMENTO)
// =========================================================================
let quickOrdersFilter = 'pendentes' // 'pendentes' | 'todos'
let quickOrdersSearchQuery = ''
let selectedQuickOrderForCheckout = null
let quickCheckoutPayments = []
let quickCheckoutPaymentMethod = 'dinheiro'

function initQuickOrdersTab() {
  const refreshBtn = document.getElementById('btnRefreshQuickOrders')
  refreshBtn?.addEventListener('click', async () => {
    await loadLiveOrders()
    renderQuickOrdersTab()
  })

  document.querySelectorAll('.quick-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.quick-filter-btn').forEach((b) => {
        b.classList.remove('bg-indigo-600', 'text-white')
        b.classList.add('bg-slate-800', 'text-slate-300')
      })
      btn.classList.remove('bg-slate-800', 'text-slate-300')
      btn.classList.add('bg-indigo-600', 'text-white')
      quickOrdersFilter = btn.getAttribute('data-filter')
      renderQuickOrdersTab()
    })
  })

  const searchInput = document.getElementById('quickOrdersSearchInput')
  searchInput?.addEventListener('input', (e) => {
    quickOrdersSearchQuery = e.target.value.toLowerCase().trim()
    renderQuickOrdersTab()
  })

  initQuickCheckoutModal()
}

function renderQuickOrdersTab() {
  // Proteção contra perda de foco: se o usuário estiver digitando, não atualiza o DOM
  if (isUserInteractingWithForm || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    return
  }

  const grid = document.getElementById('quickOrdersGrid')
  if (!grid) return

  // Pedidos rápidos: sem comanda, não delivery (ou com observações/tipo indicando balcão ou pedido rápido)
  const quickOrders = currentLiveOrders.filter((o) => {
    const isQuick = (!o.comandaId && !o.comanda && o.type !== 'delivery') ||
      (o.observations || '').toLowerCase().includes('rápido') ||
      (o.observations || '').toLowerCase().includes('rapido')
    return isQuick
  })

  let filtered = quickOrders
  if (quickOrdersFilter === 'pendentes') {
    filtered = filtered.filter((o) => o.status !== 'entregue' && o.status !== 'cancelado' && !o.settled)
  }

  if (quickOrdersSearchQuery) {
    const q = quickOrdersSearchQuery.replace(/^#/, '')
    filtered = filtered.filter((o) => {
      const num = String(o.orderNumber || o.displayId || o.localSeq || o.localId || '').toLowerCase()
      const name = String(o.customerName || '').toLowerCase()
      const phone = String(o.customerPhone || o.phone || '').toLowerCase()
      return num.includes(q) || name.includes(quickOrdersSearchQuery) || phone.includes(quickOrdersSearchQuery)
    })
  }

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full text-center py-16 bg-slate-900/40 rounded-2xl border border-dashed border-slate-800">
        <div class="text-3xl mb-2">⚡</div>
        <div class="text-sm font-bold text-slate-300">Nenhum pedido rápido encontrado</div>
        <div class="text-xs text-slate-500 mt-1">${quickOrdersFilter === 'pendentes' ? 'Não há pedidos rápidos aguardando baixa no momento.' : 'Nenhum pedido registrado hoje.'}</div>
      </div>
    `
    return
  }

  grid.innerHTML = ''
  filtered.forEach((order) => {
    grid.appendChild(createQuickOrderCard(order))
  })
}

function createQuickOrderCard(order) {
  const el = document.createElement('div')
  el.className = 'bg-slate-950 p-4 rounded-2xl border border-slate-800 text-xs space-y-3 shadow-md hover:border-slate-700 transition'

  const orderNum = order.orderNumber
    ? `#${order.orderNumber}`
    : order.displayId
      ? `#${order.displayId}`
      : order.localSeq
        ? `#OFF-${String(order.localSeq).padStart(3, '0')}`
        : order.localId
          ? `#OFF-${String(order.localId).split('-').pop()}`
          : '#00'

  const isSettled = order.status === 'entregue' || order.settled

  const statusBadgeHtml = isSettled
    ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400">✓ BAIXA CONCLUÍDA</span>`
    : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 animate-pulse">⏳ AGUARDANDO BAIXA</span>`

  let payBadgeHtml = ''
  if (order.paymentMethod === 'pix') {
    payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-green-500/20 text-green-400">📱 PIX</span>`
  } else if (order.paymentMethod === 'dinheiro') {
    payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400">💵 Dinheiro</span>`
  } else if (order.paymentMethod === 'cartao_credito') {
    payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400">💳 Crédito</span>`
  } else if (order.paymentMethod === 'cartao_debito') {
    payBadgeHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400">💳 Débito</span>`
  }

  const items = order.items || []
  let itemsSummaryHtml = items
    .slice(0, 4)
    .map((it) => {
      const qty = it.quantity || 1
      const name = it.product?.name || it.name || 'Item'
      const price = Number(it.totalPrice || (it.unitPrice || it.price || 0) * qty)
      return `
        <div class="flex justify-between text-xs text-slate-300 py-0.5">
          <span>${qty}x ${escapeHtml(name)}</span>
          <span class="font-mono text-slate-400">R$ ${price.toFixed(2).replace('.', ',')}</span>
        </div>
      `
    })
    .join('')

  if (items.length > 4) {
    itemsSummaryHtml += `<div class="text-[10px] text-slate-500 pt-0.5">+ mais ${items.length - 4} item(ns)...</div>`
  }

  const total = Number(order.total || 0)
  const createdAtFormatted = order.createdAt ? formatDate(order.createdAt) : ''

  el.innerHTML = `
    <div class="flex items-center justify-between pb-2 border-b border-slate-800/80">
      <div class="flex items-center gap-2">
        <span class="font-black text-white text-base font-mono">${orderNum}</span>
        ${!isSettled ? `
          <button type="button" class="w-5 h-5 rounded-full bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white flex items-center justify-center font-bold text-xs transition-colors btn-cancel-quick-order" title="Cancelar Pedido Rápido">✕</button>
        ` : ''}
        ${statusBadgeHtml}
      </div>
      <div class="flex items-center gap-1">
        ${payBadgeHtml}
      </div>
    </div>

    <div>
      <div class="font-bold text-white text-sm">${escapeHtml(order.customerName || 'Cliente Balcão')}</div>
      ${order.customerPhone ? `<div class="text-xs text-emerald-400 font-semibold">📞 ${escapeHtml(order.customerPhone)}</div>` : ''}
      <div class="text-[11px] text-slate-400 mt-0.5">Criado: ${createdAtFormatted}</div>
    </div>

    <div class="bg-slate-900/60 p-2 rounded-xl border border-slate-800/60">
      ${itemsSummaryHtml}
    </div>

    <div class="flex justify-between items-baseline pt-1 border-t border-slate-800/80">
      <span class="text-slate-400 font-medium">Valor Total:</span>
      <span class="font-mono text-emerald-400 font-black text-base">R$ ${total.toFixed(2).replace('.', ',')}</span>
    </div>

    <div class="pt-2 flex items-center gap-2 border-t border-slate-800/80">
      ${!isSettled ? `
        <button class="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs btn-open-quick-checkout flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/40">
          💳 Dar Baixa no Valor
        </button>
      ` : `
        <div class="flex-1 py-2 text-center text-xs font-bold text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 rounded-xl">
          ✓ Totalmente Pago
        </div>
      `}
      <button class="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs btn-print-quick flex items-center justify-center gap-1" title="Imprimir Cupom">
        🖨️
      </button>
    </div>
  `

  el.querySelector('.btn-open-quick-checkout')?.addEventListener('click', () => {
    openQuickOrderCheckout(order)
  })

  el.querySelector('.btn-cancel-quick-order')?.addEventListener('click', async (e) => {
    e.stopPropagation()
    if (await window.confirm(`Deseja realmente cancelar o pedido rápido ${orderNum}? Ele será cancelado e não entrará na baixa.`)) {
      const targetId = order.id || order.localId
      if (targetId && window.api && window.api.updateOrderStatus) {
        await window.api.updateOrderStatus(targetId, 'cancelado')
        await loadLiveOrders()
        renderQuickOrdersTab()
      }
    }
  })

  el.querySelector('.btn-print-quick')?.addEventListener('click', () => {
    openOrderPrintModal(order)
  })

  return el
}

function initQuickCheckoutModal() {
  document.getElementById('btnCloseQuickCheckout')?.addEventListener('click', closeQuickOrderCheckout)
  document.getElementById('btnCancelQuickCheckout')?.addEventListener('click', closeQuickOrderCheckout)

  // Seletores de forma de pagamento na baixa
  document.querySelectorAll('.quick-modal-pay-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.quick-modal-pay-btn').forEach((b) => {
        b.className = 'quick-modal-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-slate-900 border-slate-800 text-slate-300 hover:text-white flex flex-col items-center gap-0.5'
      })
      btn.className = 'quick-modal-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-indigo-600 text-white border-indigo-500 flex flex-col items-center gap-0.5'
      quickCheckoutPaymentMethod = btn.getAttribute('data-method')

      const cashContainer = document.getElementById('quickCashFieldsContainer')
      if (cashContainer) {
        cashContainer.style.display = quickCheckoutPaymentMethod === 'dinheiro' ? 'block' : 'none'
      }
      updateQuickTrocoCalc()
    })
  })

  const inputCashGiven = document.getElementById('quickInputCashGiven')
  inputCashGiven?.addEventListener('input', updateQuickTrocoCalc)

  const btnAdd = document.getElementById('btnAddQuickPayment')
  btnAdd?.addEventListener('click', addQuickPaymentEntry)

  const btnConfirm = document.getElementById('btnConfirmQuickCheckout')
  btnConfirm?.addEventListener('click', confirmQuickCheckoutAction)
}

function openQuickOrderCheckout(order) {
  selectedQuickOrderForCheckout = order
  quickCheckoutPayments = []
  quickCheckoutPaymentMethod = 'dinheiro'

  const orderNum = order.orderNumber ? `#${order.orderNumber}` : order.displayId ? `#${order.displayId}` : '#00'
  const title = document.getElementById('quickCheckoutTitle')
  if (title) title.textContent = `💳 Baixa no Pedido ${orderNum}`

  const summaryEl = document.getElementById('quickCheckoutItemsSummary')
  if (summaryEl) {
    summaryEl.innerHTML = (order.items || [])
      .map((it) => {
        const qty = it.quantity || 1
        const name = it.product?.name || it.name || 'Item'
        const price = Number(it.totalPrice || (it.unitPrice || it.price || 0) * qty)
        return `
          <div class="flex justify-between text-xs py-0.5">
            <span class="text-slate-300">${qty}x ${escapeHtml(name)}</span>
            <span class="font-mono text-slate-300 font-bold">R$ ${price.toFixed(2).replace('.', ',')}</span>
          </div>
        `
      })
      .join('') || '<div class="text-slate-500 text-xs text-center">Nenhum item</div>'
  }

  let initialMethod = 'dinheiro'
  const rawM = (order.paymentMethod || '').toLowerCase()
  if (rawM.includes('pix')) initialMethod = 'pix'
  else if (rawM.includes('crédito') || rawM.includes('credito')) initialMethod = 'cartao_credito'
  else if (rawM.includes('débito') || rawM.includes('debito')) initialMethod = 'cartao_debito'

  quickCheckoutPaymentMethod = initialMethod

  // Selecionar botão de método de acordo com o pedido
  document.querySelectorAll('.quick-modal-pay-btn').forEach((b) => {
    const isSel = b.getAttribute('data-method') === initialMethod
    b.className = isSel
      ? 'quick-modal-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-indigo-600 text-white border-indigo-500 flex flex-col items-center gap-0.5'
      : 'quick-modal-pay-btn py-2 px-2 rounded-xl text-xs font-bold border transition bg-slate-900 border-slate-800 text-slate-300 hover:text-white flex flex-col items-center gap-0.5'
  })

  const cashContainer = document.getElementById('quickCashFieldsContainer')
  if (cashContainer) cashContainer.style.display = initialMethod === 'dinheiro' ? 'block' : 'none'

  updateQuickCheckoutUI()

  // Se o pedido já tiver troco definido (ex: delivery em dinheiro com troco p/ R$ 50)
  if (initialMethod === 'dinheiro' && order.changeFor && Number(order.changeFor) > Number(order.total || 0)) {
    const inputCash = document.getElementById('quickInputCashGiven')
    if (inputCash) {
      inputCash.value = Number(order.changeFor).toFixed(2)
      updateQuickTrocoCalc()
    }
  }

  const modal = document.getElementById('modalQuickOrderCheckout')
  if (modal) modal.classList.remove('hidden')

  setTimeout(() => {
    const inputAmount = document.getElementById('quickInputAmountToPay')
    inputAmount?.focus()
    inputAmount?.select()
  }, 80)
}

function closeQuickOrderCheckout() {
  selectedQuickOrderForCheckout = null
  quickCheckoutPayments = []
  document.getElementById('modalQuickOrderCheckout')?.classList.add('hidden')
}

function updateQuickCheckoutUI() {
  if (!selectedQuickOrderForCheckout) return
  const total = Math.round((Number(selectedQuickOrderForCheckout.total || 0) + Number.EPSILON) * 100) / 100
  const totalPaid = Math.round((quickCheckoutPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number.EPSILON) * 100) / 100
  const remaining = Math.max(0, Math.round((total - totalPaid + Number.EPSILON) * 100) / 100)

  const totalEl = document.getElementById('quickCheckoutTotal')
  const paidEl = document.getElementById('quickCheckoutPaid')
  const remainingEl = document.getElementById('quickCheckoutRemaining')
  const remainingBox = document.getElementById('quickRemainingBox')
  const inputAmount = document.getElementById('quickInputAmountToPay')
  const inputCash = document.getElementById('quickInputCashGiven')
  const btnConfirm = document.getElementById('btnConfirmQuickCheckout')

  if (totalEl) totalEl.textContent = `R$ ${total.toFixed(2).replace('.', ',')}`
  if (paidEl) paidEl.textContent = `R$ ${totalPaid.toFixed(2).replace('.', ',')}`
  if (remainingEl) remainingEl.textContent = `R$ ${remaining.toFixed(2).replace('.', ',')}`

  if (remainingBox) {
    if (remaining <= 0.001) {
      remainingBox.className = 'bg-emerald-950/40 p-3 rounded-xl border border-emerald-500/30 text-center'
      if (remainingEl) remainingEl.className = 'text-base font-black text-emerald-400 font-mono'
    } else {
      remainingBox.className = 'bg-amber-950/40 p-3 rounded-xl border border-amber-500/30 text-center'
      if (remainingEl) remainingEl.className = 'text-base font-black text-amber-400 font-mono'
    }
  }

  if (inputAmount) {
    inputAmount.value = remaining > 0 ? remaining.toFixed(2) : ''
  }
  if (inputCash) {
    inputCash.value = ''
  }
  updateQuickTrocoCalc()

  renderQuickPaymentsList()

  if (btnConfirm) {
    btnConfirm.disabled = remaining > 0.001
  }
}

function updateQuickTrocoCalc() {
  const inputAmount = document.getElementById('quickInputAmountToPay')
  const inputCash = document.getElementById('quickInputCashGiven')
  const trocoVal = document.getElementById('quickTrocoValue')

  if (!inputAmount || !inputCash || !trocoVal) return

  const amount = parseFloat(inputAmount.value) || 0
  const cashGiven = parseFloat(inputCash.value) || 0

  if (quickCheckoutPaymentMethod === 'dinheiro' && cashGiven > amount) {
    const troco = cashGiven - amount
    trocoVal.textContent = `R$ ${troco.toFixed(2).replace('.', ',')}`
    trocoVal.className = 'font-mono text-sm font-black text-emerald-400'
  } else {
    trocoVal.textContent = 'R$ 0,00'
    trocoVal.className = 'font-mono text-sm font-black text-slate-500'
  }
}

async function addQuickPaymentEntry() {
  if (!selectedQuickOrderForCheckout) return
  const inputAmount = document.getElementById('quickInputAmountToPay')
  const inputCash = document.getElementById('quickInputCashGiven')

  const amount = parseFloat(inputAmount?.value || '0')
  if (!amount || amount <= 0) {
    alert('Informe um valor válido maior que zero.')
    return
  }

  const total = Number(selectedQuickOrderForCheckout.total || 0)
  const currentPaid = quickCheckoutPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
  const remaining = Number((total - currentPaid).toFixed(2))

  if (amount > remaining + 0.01) {
    alert(`O valor (R$ ${amount.toFixed(2)}) não pode ser superior ao saldo restante (R$ ${remaining.toFixed(2)}).`)
    return
  }

  const cashGiven = quickCheckoutPaymentMethod === 'dinheiro' && inputCash?.value ? parseFloat(inputCash.value) : null
  const changeFor = cashGiven && cashGiven > amount ? cashGiven : null

  if (changeFor && currentCashierState.isOpen) {
    const changeNeeded = cashGiven - amount
    if (changeNeeded > (currentCashierState.currentCashBalance || 0)) {
      const proceed = await window.confirm(`⚠️ ATENÇÃO: O troco a devolver (R$ ${changeNeeded.toFixed(2).replace('.', ',')}) é MAIOR que o saldo disponível na gaveta (R$ ${Number(currentCashierState.currentCashBalance || 0).toFixed(2).replace('.', ',')})!\n\nDeseja continuar mesmo assim?`)
      if (!proceed) {
        return
      }
    }
  }

  quickCheckoutPayments.push({
    method: quickCheckoutPaymentMethod,
    amount: amount,
    cashGiven: cashGiven,
    changeFor: changeFor,
  })

  updateQuickCheckoutUI()
}

function removeQuickPaymentEntry(index) {
  quickCheckoutPayments.splice(index, 1)
  updateQuickCheckoutUI()
}

function renderQuickPaymentsList() {
  const container = document.getElementById('quickPaymentsList')
  if (!container) return

  if (quickCheckoutPayments.length === 0) {
    container.innerHTML = '<div class="text-slate-500 text-xs text-center py-2">Nenhum pagamento registrado ainda.</div>'
    return
  }

  const getMethodLabel = (m) => {
    if (m === 'dinheiro') return '💵 Dinheiro'
    if (m === 'pix') return '📱 PIX'
    if (m === 'cartao_debito') return '💳 Débito'
    if (m === 'cartao_credito') return '💳 Crédito'
    return m
  }

  container.innerHTML = quickCheckoutPayments
    .map((p, idx) => {
      const trocoText = p.changeFor ? ` (Entregue: R$ ${p.cashGiven.toFixed(2)} / Troco: R$ ${(p.cashGiven - p.amount).toFixed(2)})` : ''
      return `
        <div class="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800 text-xs">
          <div>
            <span class="font-bold text-slate-200">${getMethodLabel(p.method)}</span>
            <span class="text-slate-400 font-mono ml-2 font-bold">R$ ${p.amount.toFixed(2).replace('.', ',')}</span>
            <span class="text-[10px] text-amber-300 ml-1 font-mono">${trocoText}</span>
          </div>
          <button type="button" class="text-red-400 hover:text-red-300 font-bold px-2 py-0.5" onclick="removeQuickPaymentEntry(${idx})">
            ✕
          </button>
        </div>
      `
    })
    .join('')
}

window.removeQuickPaymentEntry = removeQuickPaymentEntry

async function confirmQuickCheckoutAction() {
  if (!selectedQuickOrderForCheckout) return
  if (quickCheckoutPayments.length === 0) {
    alert('Adicione pelo menos um pagamento para dar baixa no pedido.')
    return
  }

  const total = Math.round((Number(selectedQuickOrderForCheckout.total || 0) + Number.EPSILON) * 100) / 100
  const totalPaid = Math.round((quickCheckoutPayments.reduce((s, p) => s + Number(p.amount || 0), 0) + Number.EPSILON) * 100) / 100
  const remaining = Math.max(0, Math.round((total - totalPaid + Number.EPSILON) * 100) / 100)

  if (remaining > 0.001) {
    alert(`⚠️ Ainda resta um saldo de R$ ${remaining.toFixed(2).replace('.', ',')} a pagar! Complete o valor antes de finalizar a baixa.`)
    return
  }

  const targetId = selectedQuickOrderForCheckout.id || selectedQuickOrderForCheckout.localId
  const btn = document.getElementById('btnConfirmQuickCheckout')
  if (btn) {
    btn.disabled = true
    btn.textContent = 'Gravando Baixa...'
  }

  const payload = {
    paymentMethod: quickCheckoutPayments[0]?.method || 'dinheiro',
    changeFor: quickCheckoutPayments[0]?.changeFor || null,
    payments: quickCheckoutPayments.map((p) => ({
      method: p.method,
      amount: p.amount,
      changeFor: p.changeFor || null,
    })),
  }

  try {
    const res = await window.api.settleQuickOrder(targetId, payload)
    if (res && res.ok) {
      alert('✓ Baixa do pedido rápido realizada com sucesso!')
      closeQuickOrderCheckout()
      await loadLiveOrders()
      await refreshCashierStatus()
      renderQuickOrdersTab()
    } else {
      alert(`Erro ao registrar baixa: ${res?.error || 'Falha ao processar'}`)
    }
  } catch (err) {
    alert(`Erro ao registrar baixa: ${err.message}`)
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = '✓ Finalizar Baixa do Pedido'
    }
  }
}

