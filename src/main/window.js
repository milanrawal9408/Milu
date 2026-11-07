import { BrowserWindow, shell } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export function createIslandWindow() {
  const preloadMjs = path.join(__dirname, '../preload/index.mjs')
  const preloadJs = path.join(__dirname, '../preload/index.js')
  const preloadPath = fs.existsSync(preloadMjs) ? preloadMjs : preloadJs

  const win = new BrowserWindow({
    width: 440,
    height: 640,
    minWidth: 380,
    minHeight: 500,
    frame: false,
    transparent: true,
    hasShadow: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.webContents.on('did-finish-load', () => {
    console.log('[Window] Renderer did-finish-load successfully')
  })

  win.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[Renderer Console] ${message}`)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault()
      if (url.startsWith('https:') || url.startsWith('http:')) {
        shell.openExternal(url)
      }
    }
  })

  // Load renderer
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}
