import { BrowserWindow, screen, shell, app } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const SETTINGS_WIN_CONFIG = {
  width: 920,
  height: 660,
  minWidth: 760,
  minHeight: 540
}

let settingsWindow = null

function resolvePreloadPath() {
  const candidates = [
    path.join(__dirname, '../preload/index.js'),
    path.join(__dirname, '../preload/index.mjs'),
    path.join(app.getAppPath(), 'out/preload/index.js'),
    path.join(process.cwd(), 'out/preload/index.js')
  ]
  return candidates.find((p) => p && fs.existsSync(p)) || candidates[0]
}

function resolveRendererHtmlPath() {
  const candidates = [
    path.join(__dirname, '../renderer/index.html'),
    path.join(app.getAppPath(), 'out/renderer/index.html'),
    path.join(process.cwd(), 'out/renderer/index.html')
  ]
  return candidates.find((p) => p && fs.existsSync(p)) || candidates[0]
}

function resolveIconPath() {
  const candidates = [
    path.join(process.cwd(), 'resources/icon.png'),
    path.join(app.getAppPath(), 'resources/icon.png'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, '../../resources/icon.png')
  ]
  return candidates.find((p) => p && fs.existsSync(p))
}

function broadcastWindowState(isOpen) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win !== settingsWindow && win.webContents) {
      try {
        win.webContents.send('settings:window-state', { isOpen })
      } catch {}
    }
  }
}

export function getSettingsWindow() {
  return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : null
}

export function isSettingsWindowOpen() {
  return Boolean(getSettingsWindow())
}

export function closeSettingsWindow() {
  const existing = getSettingsWindow()
  if (existing) {
    existing.close()
  }
}

export function openSettingsWindow(initialSection = null) {
  const existing = getSettingsWindow()
  if (existing) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    existing.moveTop()
    if (initialSection && typeof initialSection === 'string') {
      try {
        existing.webContents.send('settings:navigate-section', initialSection)
      } catch {}
    }
    return existing
  }

  // Target the display where cursor/island is currently located
  let targetDisplay = null
  try {
    const cursor = screen.getCursorScreenPoint()
    targetDisplay = screen.getDisplayNearestPoint(cursor)
  } catch {
    targetDisplay = screen.getPrimaryDisplay()
  }
  if (!targetDisplay) {
    targetDisplay = screen.getPrimaryDisplay()
  }

  const workArea = targetDisplay?.workArea || { x: 0, y: 0, width: 1280, height: 800 }
  const width = Math.min(SETTINGS_WIN_CONFIG.width, Math.max(SETTINGS_WIN_CONFIG.minWidth, workArea.width - 80))
  const height = Math.min(SETTINGS_WIN_CONFIG.height, Math.max(SETTINGS_WIN_CONFIG.minHeight, workArea.height - 80))
  const x = Math.round(workArea.x + (workArea.width - width) / 2)
  const y = Math.round(workArea.y + (workArea.height - height) / 2)

  const iconPath = resolveIconPath()

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: SETTINGS_WIN_CONFIG.minWidth,
    minHeight: SETTINGS_WIN_CONFIG.minHeight,
    title: 'Milu Settings',
    icon: iconPath,
    frame: true,
    transparent: false,
    resizable: true,
    minimizable: true,
    maximizable: true,
    autoHideMenuBar: true,
    show: false,
    skipTaskbar: false,
    backgroundColor: '#0A0B0E',
    webPreferences: {
      preload: resolvePreloadPath(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  settingsWindow = win
  win.setMenuBarVisibility(false)

  // Guaranteed Foreground Display & Focus Management
  let hasShown = false
  const showWindowSafely = () => {
    if (hasShown || win.isDestroyed()) return
    hasShown = true
    win.show()
    win.focus()
    win.moveTop()
    // Momentary topmost pulse so Windows 11 raises it directly over background apps
    try {
      win.setAlwaysOnTop(true, 'normal')
      setTimeout(() => {
        if (!win.isDestroyed()) {
          win.setAlwaysOnTop(false)
        }
      }, 400)
    } catch {}
  }

  win.once('ready-to-show', showWindowSafely)
  win.webContents.on('did-finish-load', showWindowSafely)

  // Failsafe timer: ensure window is revealed even if ready-to-show is delayed
  const failsafeTimer = setTimeout(() => {
    showWindowSafely()
  }, 350)

  win.on('closed', () => {
    clearTimeout(failsafeTimer)
    if (settingsWindow === win) {
      settingsWindow = null
    }
    broadcastWindowState(false)
  })

  win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('[Settings] did-fail-load:', errorCode, errorDescription, validatedURL)
    if (!win.isDestroyed()) {
      try {
        win.loadFile(resolveRendererHtmlPath())
      } catch {}
    }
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

  const query = { window: 'settings' }
  if (initialSection && typeof initialSection === 'string') {
    query.section = initialSection
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    const base = process.env['ELECTRON_RENDERER_URL'].replace(/\/$/, '')
    const qs = new URLSearchParams(query).toString()
    win.loadURL(`${base}/?${qs}`)
  } else {
    win.loadFile(resolveRendererHtmlPath(), { query })
  }

  broadcastWindowState(true)
  return win
}
