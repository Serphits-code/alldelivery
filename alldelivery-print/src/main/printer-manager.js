const { BrowserWindow } = require('electron')
const { exec } = require('child_process')
const { formatReceiptHTML } = require('./receipt-formatter')

class PrinterManager {
  constructor() {
    this.cachedPrinters = []
  }

  /**
   * Obtém a lista de impressoras instaladas no sistema operacional
   */
  async getPrinters(targetWindow = null) {
    try {
      if (targetWindow && targetWindow.webContents) {
        const printers = await targetWindow.webContents.getPrintersAsync()
        if (printers && printers.length > 0) {
          this.cachedPrinters = printers.map((p) => ({
            name: p.name,
            displayName: p.displayName || p.name,
            isDefault: p.isDefault || false,
            status: p.status,
          }))
          return this.cachedPrinters
        }
      }
    } catch (err) {
      console.warn('Erro ao ler impressoras via getPrintersAsync, tentando fallback:', err.message)
    }

    // Fallback para Windows via PowerShell/wmic
    if (process.platform === 'win32') {
      try {
        const printers = await this._getWindowsPrintersFallback()
        if (printers && printers.length > 0) {
          this.cachedPrinters = printers
          return printers
        }
      } catch (err) {
        console.warn('Fallback Windows falhou:', err.message)
      }
    }

    // Fallback para Linux via lpstat
    if (process.platform === 'linux') {
      try {
        const printers = await this._getLinuxPrintersFallback()
        if (printers && printers.length > 0) {
          this.cachedPrinters = printers
          return printers
        }
      } catch (err) {
        console.warn('Fallback Linux falhou:', err.message)
      }
    }

    return this.cachedPrinters
  }

  _getWindowsPrintersFallback() {
    return new Promise((resolve) => {
      exec(
        'powershell -Command "Get-CimInstance Win32_Printer | Select-Object Name, Default | ConvertTo-Json"',
        { timeout: 4000 },
        (error, stdout) => {
          if (error || !stdout) return resolve([])
          try {
            const data = JSON.parse(stdout)
            const list = Array.isArray(data) ? data : [data]
            const result = list
              .filter((p) => p && p.Name)
              .map((p) => ({
                name: p.Name,
                displayName: p.Name,
                isDefault: !!p.Default,
              }))
            resolve(result)
          } catch {
            resolve([])
          }
        }
      )
    })
  }

  _getLinuxPrintersFallback() {
    return new Promise((resolve) => {
      exec('lpstat -p', { timeout: 3000 }, (error, stdout) => {
        if (error || !stdout) return resolve([])
        const lines = stdout.split('\n')
        const printers = []
        for (const line of lines) {
          const match = line.match(/^printer\s+(\S+)/i)
          if (match) {
            printers.push({
              name: match[1],
              displayName: match[1],
              isDefault: false,
            })
          }
        }
        resolve(printers)
      })
    })
  }

  /**
   * Executa a impressão silenciosa de um conteúdo HTML em uma impressora
   */
  async printHTML({ printerName, htmlContent, paperWidth = '80mm', copies = 1 }) {
    return new Promise((resolve, reject) => {
      let printWindow = new BrowserWindow({
        show: false,
        width: 350,
        height: 600,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
        },
      })

      const timeoutTimer = setTimeout(() => {
        if (printWindow && !printWindow.isDestroyed()) {
          printWindow.destroy()
        }
        reject(new Error('Tempo limite excedido na impressão'))
      }, 15000)

      printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`)

      printWindow.webContents.on('did-finish-load', () => {
        const is58mm = paperWidth === '58mm'
        const widthMicrons = is58mm ? 58000 : 80000
        const heightMicrons = 300000 // bobina contínua térmica

        const printOptions = {
          silent: true,
          printBackground: true,
          margins: { marginType: 'none' },
          pageSize: { width: widthMicrons, height: heightMicrons },
          copies: copies || 1,
        }

        if (printerName && printerName.trim().length > 0) {
          printOptions.deviceName = printerName.trim()
        }

        printWindow.webContents.print(printOptions, (success, errorType) => {
          clearTimeout(timeoutTimer)
          if (!printWindow.isDestroyed()) {
            printWindow.close()
          }

          if (success) {
            resolve({ success: true })
          } else {
            reject(new Error(`Falha de impressão: ${errorType}`))
          }
        })
      })

      printWindow.webContents.on('did-fail-load', (e, code, desc) => {
        clearTimeout(timeoutTimer)
        if (!printWindow.isDestroyed()) {
          printWindow.close()
        }
        reject(new Error(`Falha ao renderizar cupom: ${desc}`))
      })
    })
  }

  /**
   * Imprime um cupom de teste para calibrar e verificar a impressora do card
   */
  async testPrintCard(card, storeName = 'Delícias da Quiteira') {
    if (!card.printerName) {
      throw new Error('Nenhuma impressora selecionada neste card.')
    }

    const testOrder = {
      orderNumber: 99,
      comandaNumber: 12,
      type: 'local',
      customerName: 'Cliente Teste',
      observations: 'Cupom de teste de impressão e alinhamento',
      paymentMethod: 'pix',
      subtotal: 45.0,
      total: 45.0,
      createdAt: new Date().toISOString(),
    }

    const testItems = [
      {
        quantity: 1,
        unitPrice: 28.0,
        product: { name: 'X-Burger Teste Especial' },
        extras: [{ quantity: 1, price: 4.0, extra: { name: 'Bacon Extra' } }],
        complements: [{ complement: { name: 'Molho Especial' } }],
        observations: 'Ponto da carne: bem passado',
      },
      {
        quantity: 2,
        unitPrice: 8.5,
        product: { name: 'Refrigerante Lata 350ml' },
      },
    ]

    const html = formatReceiptHTML({
      title: card.title || 'TESTE DE IMPRESSÃO',
      order: testOrder,
      items: testItems,
      storeName,
      paperWidth: card.paperWidth || '80mm',
      showPrices: card.showPrices || false,
      isTest: true,
    })

    return this.printHTML({
      printerName: card.printerName,
      htmlContent: html,
      paperWidth: card.paperWidth || '80mm',
      copies: 1,
    })
  }
}

module.exports = new PrinterManager()
