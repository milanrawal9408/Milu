import { app, Menu, nativeImage, shell, Tray } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { bootLog } from './bootLog.js'
import { openSettingsWindow } from './settingsWindow.js'
import {
  getAppSettings,
  onAppSettingsChanged,
  updateAppSettings
} from './settingsStore.js'
import {
  getIslandWindow,
  isIslandManuallyHidden,
  showIsland,
  toggleIslandVisibility
} from './window.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Keep tray at module scope so Electron/V8 never garbage-collects it.
let tray = null
let unsubscribeSettingsListener = null

/**
 * Resolves the best available icon path in both development and packaged builds,
 * preferring `.ico` on Windows for crisp 16px/32px DPI scaling.
 * Never touches `process.cwd()` when running packaged.
 * @returns {string | null}
 */
export function resolveTrayIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'resources', 'icon.ico'),
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(process.resourcesPath || '', 'resources', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(app.getAppPath(), 'resources', 'icon.ico'),
    path.join(app.getAppPath(), 'resources', 'icon.png'),
    path.join(__dirname, '../../resources', 'icon.ico'),
    path.join(__dirname, '../../resources', 'icon.png')
  ]

  if (!app.isPackaged) {
    candidates.push(
      path.join(process.cwd(), 'resources', 'icon.ico'),
      path.join(process.cwd(), 'resources', 'icon.png')
    )
  }

  return candidates.find((p) => p && fs.existsSync(p)) || null
}

function buildContextMenu() {
  const settings = getAppSettings()
  return Menu.buildFromTemplate([
    { label: 'Milu', enabled: false },
    { type: 'separator' },
    {
      label: 'Open Settings',
      click: () => {
        openSettingsWindow()
      }
    },
    {
      label: 'Show / Hide Island',
      click: () => {
        toggleIslandVisibility()
      }
    },
    {
      label: 'Launch on Windows Startup',
      type: 'checkbox',
      checked: Boolean(settings.openAtLogin),
      click: (menuItem) => {
        updateAppSettings({ openAtLogin: Boolean(menuItem.checked) })
      }
    },
    { type: 'separator' },
    {
      label: 'Open Boot Log Folder',
      click: () => {
        shell.openPath(app.getPath('userData'))
      }
    },
    {
      label: 'Restart Milu',
      click: () => {
        app.isQuitting = true
        app.relaunch()
        app.quit()
      }
    },
    {
      label: 'Quit Milu',
      click: () => {
        app.isQuitting = true
        app.quit()
      }
    }
  ])
}

export function refreshTrayMenu() {
  if (tray && !tray.isDestroyed()) {
    try {
      tray.setContextMenu(buildContextMenu())
    } catch (err) {
      bootLog('Tray', `Failed to refresh tray context menu: ${err?.message || err}`)
    }
  }
}

/**
 * Creates the persistent Windows system tray icon and context menu.
 * Safe to call repeatedly; returns the existing instance if already active.
 * @returns {Tray | null}
 */
export function initTray() {
  if (tray && !tray.isDestroyed()) {
    return tray
  }

  const iconPath = resolveTrayIconPath()
  if (!iconPath) {
    bootLog('Tray', 'FAILED: Could not locate icon.ico or icon.png in candidate resource paths')
    console.error('[Tray] Failed to locate icon.ico or icon.png in resource paths')
    return null
  }

  const image = nativeImage.createFromPath(iconPath)
  const empty = !image || image.isEmpty()
  bootLog('Tray', `Resolved iconPath=${iconPath}, isEmpty=${empty}`)

  if (empty) {
    console.error(`[Tray] Loaded tray icon image is empty at path: ${iconPath}`)
    return null
  }

  try {
    tray = new Tray(image)
    tray.setToolTip('Milu')
    tray.setContextMenu(buildContextMenu())

    tray.on('click', () => {
      const win = getIslandWindow()
      if (isIslandManuallyHidden()) {
        showIsland(win)
      } else {
        openSettingsWindow()
      }
    })

    tray.on('double-click', () => {
      openSettingsWindow()
    })

    if (!unsubscribeSettingsListener) {
      unsubscribeSettingsListener = onAppSettingsChanged(() => {
        refreshTrayMenu()
      })
    }

    console.log(`[Tray] Initialized system tray icon from: ${iconPath}`)
    return tray
  } catch (err) {
    bootLog('Tray', `FAILED creating Tray: ${err?.stack || err}`)
    console.error('[Tray] Failed to create system tray:', err)
    tray = null
    return null
  }
}

export const createTray = initTray

export function getTray() {
  return tray && !tray.isDestroyed() ? tray : null
}

export function destroyTray() {
  if (unsubscribeSettingsListener) {
    try {
      unsubscribeSettingsListener()
    } catch {}
    unsubscribeSettingsListener = null
  }
  if (tray) {
    try {
      if (!tray.isDestroyed()) {
        tray.destroy()
      }
    } catch (err) {
      console.warn('[Tray] Error destroying tray:', err)
    } finally {
      tray = null
    }
  }
}
