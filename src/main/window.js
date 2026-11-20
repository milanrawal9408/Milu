import { BrowserWindow, shell, screen } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { initFullscreenDetection, isFullscreenActive } from './fullscreenDetector.js'
import { getAppSettings } from './settingsStore.js'
import { closeSettingsWindow } from './settingsWindow.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const ISLAND_CONFIG = {
  width: 550,
  height: 308
}

// Use 'screen-saver' topmost band on Windows so DWM / Snipping Tool overlays never demote
// Milu behind maximized desktop windows. Genuine fullscreen apps still trigger win.hide().
export const ISLAND_ALWAYS_ON_TOP_LEVEL = 'screen-saver'

export function applyIslandAlwaysOnTop(win, enabled) {
  if (!win || win.isDestroyed()) return
  if (enabled) {
    win.setAlwaysOnTop(true, ISLAND_ALWAYS_ON_TOP_LEVEL)
    if (win.isVisible()) {
      win.moveTop()
    }
  } else {
    win.setAlwaysOnTop(false)
  }
}

/**
 * Calculates window bounds centered horizontally at the top edge of the target display.
 * Uses targetDisplay.bounds to ensure flush attachment to the physical top display bezel.
 * The native window is permanently sized to contain both the compact island and the expanded navigation panel.
 * @param {BrowserWindow | null} win
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function getIslandBounds(win = null) {
  let targetDisplay = null

  if (win && !win.isDestroyed()) {
    try {
      targetDisplay = screen.getDisplayMatching(win.getBounds())
    } catch {
      targetDisplay = null
    }
  }

  if (!targetDisplay) {
    try {
      const cursorPoint = screen.getCursorScreenPoint()
      targetDisplay = screen.getDisplayNearestPoint(cursorPoint)
    } catch {
      targetDisplay = screen.getPrimaryDisplay()
    }
  }

  // Use bounds to anchor directly to the physical top bezel with zero gap, centered horizontally
  const { x, y, width: screenWidth } = targetDisplay.bounds
  const winX = Math.round(x + (screenWidth - ISLAND_CONFIG.width) / 2)
  const winY = Math.round(y)

  return {
    x: winX,
    y: winY,
    width: ISLAND_CONFIG.width,
    height: ISLAND_CONFIG.height
  }
}

export function createIslandWindow() {
  const preloadMjs = path.join(__dirname, '../preload/index.mjs')
  const preloadJs = path.join(__dirname, '../preload/index.js')
  const preloadPath = fs.existsSync(preloadMjs) ? preloadMjs : preloadJs

  const initialBounds = getIslandBounds()

  const win = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })

  const initialAlwaysOnTop = Boolean(getAppSettings().alwaysOnTop)

  // Apply topmost level consistently (survives Snipping Tool / DWM overlays on Windows 11)
  applyIslandAlwaysOnTop(win, initialAlwaysOnTop)

  // Initialize in click-through mode from frame 1 so transparent areas never block underlying apps.
  // Note: Omit { forward: true } initially to eliminate global WH_MOUSE_LL hook overhead during gaming/desktop use.
  win.setIgnoreMouseEvents(true)

  // Initialize Windows full-screen application detection
  initFullscreenDetection(win)

  win.on('ready-to-show', () => {
    if (isFullscreenActive()) {
      console.log('[Window] Skipping initial show() because an external fullscreen app is active')
      return
    }
    win.show()
    applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
  })

  // Ensure window respects always-on-top preference whenever shown or restored
  win.on('show', () => {
    if (!win.isDestroyed()) {
      applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
    }
  })

  win.on('restore', () => {
    if (!win.isDestroyed()) {
      applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
    }
  })

  // Multi-display & resolution change handler: reposition gracefully to active display top-center
  const handleDisplayChange = () => {
    if (win && !win.isDestroyed()) {
      const newBounds = getIslandBounds(win)
      win.setBounds(newBounds)
    }
  }

  screen.on('display-metrics-changed', handleDisplayChange)
  screen.on('display-added', handleDisplayChange)
  screen.on('display-removed', handleDisplayChange)

  win.on('closed', () => {
    screen.removeListener('display-metrics-changed', handleDisplayChange)
    screen.removeListener('display-added', handleDisplayChange)
    screen.removeListener('display-removed', handleDisplayChange)
    closeSettingsWindow()
  })

  win.webContents.on('did-finish-load', () => {
    console.log('[Window] Island renderer did-finish-load successfully')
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

export function expandIslandWindow(win) {
  if (!win || win.isDestroyed()) return null
  return win.getBounds()
}

export function collapseIslandWindow(win) {
  if (!win || win.isDestroyed()) return null
  return win.getBounds()
}
