# AllDelivery Print — Especificação do Aplicativo Electron

## Visão Geral

Aplicativo desktop (Electron) que se conecta ao sistema AllDelivery via API e imprime pedidos automaticamente nas impressoras do sistema operacional. Cada coluna do kanban de pedidos (Novos Pedidos, Em Preparo, Em Rota, Entregues) pode ser associada a uma impressora diferente, permitindo que cozinha, balcão e expedição recebam impressões automaticamente.

---

## Stack Tecnológico

- **Electron** (última versão estável)
- **electron-builder** para empacotamento (Windows installer)
- **electron-store** para persistência de configurações locais
- **Node.js nativo** para comunicação HTTP/SSE (não precisa de framework front-end pesado)
- **HTML/CSS** simples para a UI (ou React se preferir, mas mantenha simples)

---

## Arquitetura

```
┌─────────────────────────────────────────────┐
│              AllDelivery Print               │
│                  (Electron)                  │
│                                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │ Tela de  │  │ Tela de  │  │  System  │  │
│  │ Conexão  │→ │Impressoras│  │   Tray   │  │
│  └──────────┘  └──────────┘  └──────────┘  │
│        │              │             │        │
│        ▼              ▼             ▼        │
│  ┌──────────────────────────────────────┐   │
│  │         EventSource (SSE)            │   │
│  │   /api/print/events?password=xxx     │   │
│  └──────────────────────────────────────┘   │
│        │                                     │
│        ▼                                     │
│  ┌──────────────────────────────────────┐   │
│  │     Print Queue (node-thermal)       │   │
│  │  Formata e envia para impressora     │   │
│  └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────┐
│         AllDelivery (Next.js API)            │
│                                              │
│  POST /api/print/auth     → Validar conexão │
│  GET  /api/print/events   → Stream SSE      │
│  GET  /api/print/orders   → Listar pedidos  │
└─────────────────────────────────────────────┘
```

---

## API Disponível no AllDelivery

### 1. Autenticação — `POST /api/print/auth`

Valida a conexão do Electron com o servidor.

**Request:**
```json
{
  "password": "senha_configurada_no_admin"
}
```

**Response 200:**
```json
{
  "ok": true,
  "storeName": "Nome da Loja",
  "columns": [
    { "key": "novo", "label": "Novos Pedidos" },
    { "key": "em_preparo", "label": "Em Preparo" },
    { "key": "em_rota", "label": "Em Rota" },
    { "key": "entregue", "label": "Entregues" }
  ]
}
```

**Response 401:** `{ "error": "Senha inválida" }`
**Response 403:** `{ "error": "Impressão não está habilitada" }`

### 2. Stream de Eventos — `GET /api/print/events?password=xxx`

Conexão SSE (Server-Sent Events) de longa duração. O servidor envia eventos toda vez que um pedido muda de status.

**Eventos recebidos:**

```
event: order_status_changed
data: {
  "type": "order_status_changed",
  "newStatus": "em_preparo",
  "previousStatus": "novo",
  "order": {
    "id": "cuid...",
    "orderNumber": 42,
    "status": "em_preparo",
    "type": "delivery",
    "customerName": "João Silva",
    "customerPhone": "5581999999999",
    "customerAddress": "Rua Exemplo, 123",
    "addressNumber": "123",
    "reference": "Próximo ao mercado",
    "observations": "Sem cebola",
    "paymentMethod": "pix",
    "pixConfirmed": false,
    "changeFor": null,
    "subtotal": 45.90,
    "deliveryFee": 5.00,
    "total": 50.90,
    "comanda": null,
    "createdAt": "2026-04-15T14:30:00.000Z",
    "items": [
      {
        "id": "...",
        "quantity": 2,
        "unitPrice": 18.95,
        "observations": "Bem passado",
        "flavors": "[\"Calabresa\",\"Frango\"]",
        "product": { "name": "Pizza Grande" },
        "extras": [
          {
            "quantity": 1,
            "price": 4.00,
            "extra": { "name": "Borda Recheada", "price": 4.00 }
          }
        ],
        "complements": [
          {
            "complement": { "name": "Molho Extra" }
          }
        ]
      }
    ]
  }
}
```

**Evento de heartbeat (a cada 25s):**
```
event: ping
data: {}
```

### 3. Listar Pedidos — `GET /api/print/orders?password=xxx&status=em_preparo`

Busca pedidos por status. Útil para sincronização inicial quando o Electron inicia e precisa saber quais pedidos já existem.

**Query params:**
- `password` (obrigatório) — senha da API
- `status` (opcional) — filtrar por status: `novo`, `em_preparo`, `em_rota`, `entregue`

**Response 200:** Array de objetos Order (mesmo formato do `order` no evento SSE)

---

## Telas do Aplicativo

### Tela 1: Conexão

Exibida na primeira execução ou quando não há conexão salva.

**Campos:**
- **URL do Servidor** — Campo de texto. Ex: `https://meudelivery.com.br/api/print`
- **Senha** — Campo de texto (tipo password com botão de revelar)
- **Botão "Conectar"** — Faz `POST /api/print/auth` com a senha

**Fluxo:**
1. Usuário preenche URL e senha
2. Clica em "Conectar"
3. App faz POST para `{URL_BASE}/auth` (a URL informada já termina em `/api/print`, então concatenar `/auth`)
4. Se 200: salvar URL + senha no `electron-store`, exibir toast "Conectado a {storeName}!", ir para Tela 2
5. Se 401: exibir "Senha inválida"
6. Se 403: exibir "Impressão não está habilitada no sistema"
7. Se erro de rede: exibir "Não foi possível conectar ao servidor"

**Persistência:** URL e senha são salvos localmente via `electron-store`. Na próxima abertura, tentar reconectar automaticamente.

### Tela 2: Mapeamento de Impressoras

Exibida após conexão bem-sucedida. Tela principal do aplicativo.

**Layout:**
```
┌─────────────────────────────────────────────────────────┐
│  🟢 Conectado a "Pizzaria do João"     [Desconectar]   │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  Mapeamento de Impressoras                               │
│                                                          │
│  Para cada coluna, selecione uma impressora:             │
│                                                          │
│  ┌─ Novos Pedidos ─────────────────────────────────┐    │
│  │  [▾ Selecione uma impressora      ]  [✓ Ativo]  │    │
│  └──────────────────────────────────────────────────┘    │
│                                                          │
│  ┌─ Em Preparo ────────────────────────────────────┐    │
│  │  [▾ EPSON TM-T20              ]     [✓ Ativo]   │    │
│  └──────────────────────────────────────────────────┘    │
│                                                          │
│  ┌─ Em Rota ───────────────────────────────────────┐    │
│  │  [▾ Nenhuma (desativado)      ]     [  Ativo]   │    │
│  └──────────────────────────────────────────────────┘    │
│                                                          │
│  ┌─ Entregues ─────────────────────────────────────┐    │
│  │  [▾ Nenhuma (desativado)      ]     [  Ativo]   │    │
│  └──────────────────────────────────────────────────┘    │
│                                                          │
│  [🔄 Atualizar Impressoras]  [🖨️ Teste de Impressão]   │
│                                                          │
│  ── Log de Impressão ──────────────────────────────      │
│  14:32 ✓ Pedido #42 impresso em EPSON TM-T20            │
│  14:30 ✓ Pedido #41 impresso em EPSON TM-T20            │
│  14:28 ✗ Erro ao imprimir Pedido #40: impressora offline │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

**Funcionalidades:**
1. **Listar impressoras do sistema:** Usar `electron` API `webContents.getPrintersInfo()` ou o módulo `pdf-to-printer` / `node-thermal-printer` para listar impressoras instaladas
2. **Dropdown por coluna:** Cada uma das 4 colunas tem um `<select>` com as impressoras disponíveis + opção "Nenhuma (desativado)"
3. **Toggle "Ativo":** Checkbox para habilitar/desabilitar impressão para aquela coluna sem perder a impressora selecionada
4. **Botão "Atualizar Impressoras":** Re-escaneia as impressoras do sistema
5. **Botão "Teste de Impressão":** Imprime um ticket de teste na primeira impressora mapeada ativa
6. **Log de impressão:** Lista rolável mostrando os últimos 50 eventos de impressão (sucesso/erro)

**Persistência:** Mapeamentos salvos em `electron-store`:
```json
{
  "connection": {
    "url": "https://meudelivery.com.br/api/print",
    "password": "abc123"
  },
  "printerMap": {
    "novo": { "printer": "EPSON TM-T20", "enabled": true },
    "em_preparo": { "printer": "EPSON TM-T20", "enabled": true },
    "em_rota": { "printer": null, "enabled": false },
    "entregue": { "printer": null, "enabled": false }
  }
}
```

---

## Lógica de Impressão

### Fluxo SSE → Impressão

```
1. EventSource recebe evento `order_status_changed`
2. Extrair `newStatus` do evento
3. Verificar se `printerMap[newStatus]` existe e está `enabled`
4. Se sim: formatar recibo e enviar para a impressora mapeada
5. Se não: ignorar o evento (log: "Coluna X sem impressora mapeada")
6. Registrar no log de impressão (sucesso/erro)
```

### Formato do Recibo (Impressora Térmica 80mm)

O recibo deve ser formatado para impressoras térmicas de 80mm (padrão POS). Use a biblioteca `escpos` ou `node-thermal-printer` para formatar.

```
================================================
            NOME DA LOJA
================================================
Pedido #42                    15/04/2026 14:30
------------------------------------------------
Status: EM PREPARO
Tipo: Delivery
------------------------------------------------
Cliente: João Silva
Tel: (81) 99999-9999
End: Rua Exemplo, 123
Ref: Próximo ao mercado
------------------------------------------------
ITENS:
------------------------------------------------
2x Pizza Grande               R$ 37,90
   Sabores: Calabresa, Frango
   + Borda Recheada (1x)       R$ 4,00
   + Molho Extra
   Obs: Bem passado

1x Coca-Cola 2L                R$ 12,00
------------------------------------------------
Subtotal:                      R$ 53,90
Taxa de Entrega:                R$ 5,00
                               ────────
TOTAL:                         R$ 58,90
------------------------------------------------
Pagamento: PIX
Obs Geral: Sem cebola
================================================
```

**Regras de formatação:**
- Largura fixa: 48 caracteres (80mm térmica)
- Nome da loja: centralizado, negrito
- Número do pedido e data: na mesma linha
- Status do pedido: em destaque (negrito)
- Itens: quantidade × nome + preço alinhado à direita
- Sabores: indentados abaixo do item (quando `flavors` não é null, fazer `JSON.parse(flavors)` e listar)
- Extras: indentados com "+" prefixo, quantidade e preço
- Complementos: indentados com "+" prefixo, apenas nome
- Observações do item: indentadas, em itálico se possível
- Totais: alinhados à direita
- Pagamento: mostrar método. Se `paymentMethod === 'dinheiro'` e `changeFor` existe, mostrar "Troco para R$ X"
- Se `comanda` existe: mostrar "Mesa #X" no tipo
- Se `type === 'retirada'`: mostrar "Retirada no Balcão"

### Impressão com Electron

**Opção Recomendada: `electron` built-in print:**

```javascript
// No main process
const { BrowserWindow } = require('electron')

function printOrder(printerName, htmlContent) {
  const printWindow = new BrowserWindow({ show: false })
  printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`)
  
  printWindow.webContents.on('did-finish-load', () => {
    printWindow.webContents.print({
      silent: true,           // Não mostrar diálogo de impressão
      printBackground: true,
      deviceName: printerName, // Nome da impressora
      margins: { marginType: 'none' },
      pageSize: { width: 80000, height: 297000 } // 80mm width em microns
    }, (success, errorType) => {
      if (!success) console.error('Erro de impressão:', errorType)
      printWindow.close()
    })
  })
}
```

**Opção Alternativa: `node-thermal-printer` (para impressoras ESC/POS via USB/rede):**

```javascript
const ThermalPrinter = require('node-thermal-printer').printer
const Types = require('node-thermal-printer').types

async function printOrder(printerConfig, orderData) {
  const printer = new ThermalPrinter({
    type: Types.EPSON,
    interface: printerConfig.interface, // 'tcp://192.168.1.100' ou '/dev/usb/lp0'
  })
  
  printer.alignCenter()
  printer.bold(true)
  printer.println(storeName)
  printer.bold(false)
  printer.drawLine()
  // ... formatar conforme layout acima
  printer.cut()
  await printer.execute()
}
```

**Recomendação:** Comece com a abordagem de `BrowserWindow` hidden + `webContents.print()`. É mais simples, funciona com qualquer impressora que o Windows tenha driver instalado, e permite usar HTML/CSS para formatação. Só migre para ESC/POS se precisar de corte automático de papel ou funcionalidades específicas de impressoras térmicas.

---

## Conexão SSE e Reconexão

```javascript
const EventSource = require('eventsource') // polyfill para Node.js

let eventSource = null
let reconnectTimeout = null

function connectSSE(url, password) {
  if (eventSource) eventSource.close()
  
  eventSource = new EventSource(`${url}/events?password=${encodeURIComponent(password)}`)
  
  eventSource.addEventListener('order_status_changed', (e) => {
    const data = JSON.parse(e.data)
    handlePrintEvent(data) // Função que verifica mapeamento e imprime
  })
  
  eventSource.addEventListener('ping', () => {
    // Heartbeat recebido — conexão ativa
    updateStatus('connected')
  })
  
  eventSource.onerror = () => {
    updateStatus('disconnected')
    eventSource?.close()
    // Reconectar após 5 segundos
    reconnectTimeout = setTimeout(() => connectSSE(url, password), 5000)
  }
  
  eventSource.onopen = () => {
    updateStatus('connected')
  }
}

function disconnect() {
  if (reconnectTimeout) clearTimeout(reconnectTimeout)
  if (eventSource) eventSource.close()
  eventSource = null
  updateStatus('disconnected')
}
```

---

## System Tray

O aplicativo deve rodar na bandeja do sistema (system tray) para não ocupar espaço na barra de tarefas.

```javascript
const { Tray, Menu, nativeImage } = require('electron')

let tray = null

function createTray() {
  const icon = nativeImage.createFromPath('assets/icon-tray.png')
  tray = new Tray(icon)
  
  const contextMenu = Menu.buildFromTemplate([
    { label: 'AllDelivery Print', enabled: false },
    { type: 'separator' },
    { label: '🟢 Conectado', enabled: false, id: 'status' },
    { type: 'separator' },
    { label: 'Abrir Painel', click: () => mainWindow.show() },
    { label: 'Desconectar', click: () => disconnect() },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() }
  ])
  
  tray.setToolTip('AllDelivery Print')
  tray.setContextMenu(contextMenu)
  
  // Clique duplo abre a janela
  tray.on('double-click', () => mainWindow.show())
}
```

**Comportamentos:**
- Fechar a janela (X) minimiza para o tray, não fecha o app
- Ícone do tray muda de cor baseado no status: 🟢 conectado, 🔴 desconectado
- Menu de contexto mostra status e ações rápidas

---

## Estrutura de Pastas Sugerida

```
alldelivery-print/
├── package.json
├── electron-builder.yml
├── src/
│   ├── main/
│   │   ├── index.js          # Entry point do Electron
│   │   ├── tray.js           # System tray
│   │   ├── printer.js        # Lógica de formatação e impressão
│   │   ├── sse-client.js     # Cliente SSE com reconexão
│   │   └── store.js          # electron-store wrapper
│   ├── renderer/
│   │   ├── index.html        # HTML principal
│   │   ├── styles.css        # Estilos
│   │   └── app.js            # Lógica da UI (conexão + mapeamento)
│   └── assets/
│       ├── icon.png           # Ícone do app (256x256)
│       ├── icon-tray.png      # Ícone da tray (16x16 ou 32x32)
│       └── icon-tray-off.png  # Ícone da tray desconectado
├── .gitignore
└── README.md
```

---

## package.json

```json
{
  "name": "alldelivery-print",
  "version": "1.0.0",
  "description": "Aplicativo de impressão automática para AllDelivery",
  "main": "src/main/index.js",
  "scripts": {
    "start": "electron .",
    "build": "electron-builder --win",
    "build:linux": "electron-builder --linux"
  },
  "dependencies": {
    "electron-store": "^8.1.0",
    "eventsource": "^2.0.2"
  },
  "devDependencies": {
    "electron": "^30.0.0",
    "electron-builder": "^24.0.0"
  },
  "build": {
    "appId": "com.alldelivery.print",
    "productName": "AllDelivery Print",
    "win": {
      "target": "nsis",
      "icon": "src/assets/icon.png"
    },
    "linux": {
      "target": "AppImage",
      "icon": "src/assets/icon.png"
    },
    "nsis": {
      "oneClick": true,
      "allowToChangeInstallationDirectory": false
    }
  }
}
```

---

## Comportamentos Essenciais

### Inicialização
1. Ler configurações de `electron-store`
2. Se existe conexão salva: tentar `POST /auth` silenciosamente
3. Se autenticação ok: conectar SSE, mostrar tela de mapeamento + status "Conectado"
4. Se autenticação falhar: mostrar tela de conexão com mensagem "Conexão anterior inválida"
5. Se não tem conexão salva: mostrar tela de conexão

### Fila de Impressão
- Se a impressora estiver ocupada ou offline, enfileirar o pedido
- Tentar reimprimir a cada 10 segundos (máximo 3 tentativas)
- Após 3 falhas, marcar como erro no log e passar para o próximo

### Deduplicação
- Manter no `electron-store` um array `printedOrderIds` com os IDs dos últimos 200 pedidos impressos
- Antes de imprimir, verificar se `order.id + newStatus` já está na lista
- Isso evita re-impressões quando o SSE reconecta e re-envia eventos

### Prevenção de Impressão Duplicada na Reconexão
- Quando o SSE reconecta, o servidor NÃO re-envia pedidos antigos (o SSE é live, só eventos novos)
- Porém, para segurança, manter a deduplicação por `order.id + newStatus`

### Múltiplas Impressoras para o Mesmo Card
- Numa primeira versão, cada coluna mapeia para UMA impressora
- Futura expansão: permitir múltiplas impressoras por coluna (ex: cópia para cozinha + balcão)

---

## Tratamento de Erros

| Cenário | Ação |
|---------|------|
| Servidor offline | Status "Desconectado", reconectar a cada 5s |
| Senha alterada no admin | SSE retorna 401, desconectar e mostrar tela de conexão |
| Impressão desabilitada no admin | SSE retorna 403, mostrar aviso "Impressão desabilitada" |
| Impressora offline | Enfileirar, tentar 3x, depois marcar erro |
| Impressora removida do sistema | Ao detectar, desativar mapeamento e avisar no log |
| Erro de rede temporário | SSE reconecta automaticamente após 5s |

---

## Fluxo Completo (Exemplo)

1. Loja abre o delivery no AllDelivery web
2. Operador inicia o AllDelivery Print no computador da cozinha
3. App lê a conexão salva, autenticar com `/api/print/auth`
4. Conexão SSE estabelecida em `/api/print/events?password=xxx`
5. Operador mapeia "Em Preparo" → "EPSON TM-T20" (impressora da cozinha)
6. Cliente faz pedido no cardápio web → pedido entra como "Novo"
7. Operador no painel web arrasta pedido para "Em Preparo"
8. Servidor emite evento SSE `order_status_changed` com `newStatus: "em_preparo"`
9. AllDelivery Print recebe o evento → verifica mapeamento → `em_preparo` → "EPSON TM-T20"
10. Formata recibo e envia para impressão silenciosa
11. Cozinheiro vê o ticket impresso e prepara o pedido
12. Log mostra: "✓ Pedido #42 impresso em EPSON TM-T20"

---

## Notas para Desenvolvimento

- O EventSource nativo do browser não funciona no main process do Electron → use o pacote `eventsource` do npm
- Para listar impressoras: `mainWindow.webContents.getPrintersInfo()` (deprecated em versões novas) ou `require('electron').webContents.getAllWebContents()[0].getPrintersInfo()`. Alternativa robusta: `const { exec } = require('child_process'); exec('wmic printer list brief')` no Windows
- A senha é armazenada localmente em texto plano via `electron-store`. Para ambientes mais seguros, considere usar `safeStorage` do Electron para criptografar
- O app deve iniciar com o sistema (auto-launch). Use `electron-builder` com a config `"nsis": { "runAfterFinish": true }` e `app.setLoginItemSettings({ openAtLogin: true })`
- Testar com `curl` antes de implementar no Electron:
  ```bash
  # Autenticar
  curl -X POST https://seusite.com/api/print/auth \
    -H "Content-Type: application/json" \
    -d '{"password":"sua_senha"}'
  
  # Stream SSE
  curl -N "https://seusite.com/api/print/events?password=sua_senha"
  
  # Listar pedidos
  curl "https://seusite.com/api/print/orders?password=sua_senha&status=em_preparo"
  ```
