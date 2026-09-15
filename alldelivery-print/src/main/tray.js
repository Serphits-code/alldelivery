const { Tray, Menu, nativeImage, app } = require('electron')
const path = require('path')

class TrayManager {
  constructor() {
    this.tray = null
    this.mainWindow = null
    this.statusText = 'Iniciando...'
  }

  init(mainWindow) {
    this.mainWindow = mainWindow

    // Criação de ícone nativo simples caso não haja imagem png
    let icon = null
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png')

    try {
      icon = nativeImage.createFromPath(iconPath)
      if (icon.isEmpty()) {
        icon = this._createDefaultIcon()
      }
    } catch {
      icon = this._createDefaultIcon()
    }

    this.tray = new Tray(icon.resize({ width: 16, height: 16 }))
    this.tray.setToolTip('AllDelivery Print — Monitor de Impressão')

    this.updateMenu()

    this.tray.on('double-click', () => {
      this.showWindow()
    })
  }

  _createDefaultIcon() {
    // Ícone fallback de 16x16 em buffer (quadrado colorido)
    return nativeImage.createFromBuffer(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAA7SURBVDhPY/wPBAwUACZGBgYGRkYkMRBmoBpjGBhoF4xqwKgGDAwYwDDy//9/FDF0TG4YjGrAqAYMDAD7wRMR4B1ZvwAAAABJRU5ErkJggg==',
        'base64'
      )
    )
  }

  updateStatus(text) {
    this.statusText = text
    this.updateMenu()
  }

  updateMenu() {
    if (!this.tray) return

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'AllDelivery Print Desktop',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: `Status: ${this.statusText}`,
        enabled: false,
      },
      { type: 'separator' },
      {
        label: 'Abrir Painel de Controle',
        click: () => this.showWindow(),
      },
      {
        label: 'Minimizar para a Bandeja',
        click: () => {
          if (this.mainWindow) this.mainWindow.hide()
        },
      },
      { type: 'separator' },
      {
        label: 'Fechar Aplicativo',
        click: () => {
          app.isQuitting = true
          app.quit()
        },
      },
    ])

    this.tray.setContextMenu(contextMenu)
  }

  showWindow() {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) this.mainWindow.restore()
      this.mainWindow.show()
      this.mainWindow.focus()
    }
  }
}

module.exports = new TrayManager()
