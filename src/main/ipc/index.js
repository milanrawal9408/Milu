import fs from 'fs'
import path from 'path'
import { app, screen, Notification } from 'electron'
import {
  expandIslandWindow,
  collapseIslandWindow,
  applyIslandAlwaysOnTop
} from '../window.js'
import { isFullscreenActive } from '../fullscreenDetector.js'
import { getLatestMediaState, mediaActions } from '../mediaBridge.js'
import {
  inspectShelfFiles,
  pickShelfFiles,
  pickShelfFolders,
  openShelfFile,
  revealShelfFile,
  copyShelfFiles
} from '../shelfManager.js'
import {
  getAppSettings,
  updateAppSettings,
  resetAppSettingsToDefaults,
  readRawSettingsFile,
  writeRawSettingsFile,
  getSettingsFilePath,
  MODULE_IDS
} from '../settingsStore.js'
import {
  openSettingsWindow,
  closeSettingsWindow,
  isSettingsWindowOpen
} from '../settingsWindow.js'
import {
  syncClipboardMonitoring,
  stopClipboardMonitoring,
  getClipboardPauseState,
  toggleClipboardPause,
  getClipboardHistory,
  getClipboardHistoryCount,
  copyClipboardItem,
  togglePinClipboardItem,
  deleteClipboardItem,
  clearUnpinnedClipboardItems,
  clearAllClipboardHistory,
  openClipboardUrl
} from '../clipboardManager.js'
import {
  initSystemMonitor,
  getSystemSnapshot,
  startSystemMonitoring,
  stopSystemMonitoring
} from '../systemMonitor.js'
import {
  searchCities,
  getWeather
} from '../weatherService.js'
import { BrowserWindow } from 'electron'

let hasGreetingPlayedInSession = false
let resetExpandedStateHandler = null

export function isGreetingPlayed() {
  return hasGreetingPlayedInSession
}

export function resetIslandExpandedState(win = null) {
  if (typeof resetExpandedStateHandler === 'function') {
    resetExpandedStateHandler(win)
    return
  }
  if (win && !win.isDestroyed()) {
    try {
      win.setIgnoreMouseEvents(true, { forward: true })
    } catch {}
    if (win.webContents) {
      try {
        win.webContents.send('island:request-collapse')
      } catch {}
    }
  }
}

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json')
}

function readSettings() {
  try {
    const filePath = getSettingsPath()
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8')
      return JSON.parse(data) || {}
    }
  } catch (err) {
    console.error('[Settings] Failed to read settings.json:', err)
  }
  return {}
}

function writeSettings(settings) {
  try {
    const filePath = getSettingsPath()
    const dir = path.dirname(filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), 'utf8')
    return true
  } catch (err) {
    console.error('[Settings] Failed to write settings.json:', err)
    return false
  }
}

function readAppPackageMetadata() {
  const candidates = [
    path.join(app.getAppPath(), 'package.json'),
    path.join(process.cwd(), 'package.json')
  ]
  for (const pkgPath of candidates) {
    try {
      if (fs.existsSync(pkgPath)) {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
        if (parsed && typeof parsed === 'object') {
          return {
            name: typeof parsed.productName === 'string' ? parsed.productName : 'Milu',
            version: typeof parsed.version === 'string' ? parsed.version : app.getVersion(),
            description: typeof parsed.description === 'string' ? parsed.description : '',
            author: typeof parsed.author === 'string' ? parsed.author : ''
          }
        }
      }
    } catch {}
  }
  return {
    name: 'Milu',
    version: app.getVersion(),
    description: '',
    author: ''
  }
}

export function registerIpcHandlers(ipcMain, getWindow) {
  // App lifecycle & information handlers
  ipcMain.handle('app:ping', () => 'pong')

  ipcMain.handle('app:get-info', () => {
    const meta = readAppPackageMetadata()
    return {
      name: meta.name || 'Milu',
      version: meta.version || app.getVersion(),
      description: meta.description || '',
      author: meta.author || '',
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron || ''
    }
  })

  ipcMain.handle('app:minimize', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.minimize()
  })

  ipcMain.handle('app:close', () => {
    closeSettingsWindow()
    const win = getWindow()
    if (win && !win.isDestroyed()) win.close()
  })

  ipcMain.handle('app:toggle-pin', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      const isPinned = !win.isAlwaysOnTop()
      applyIslandAlwaysOnTop(win, isPinned)
      updateAppSettings({ alwaysOnTop: isPinned })
      return isPinned
    }
    return false
  })

  ipcMain.handle('app:is-pinned', () => {
    const win = getWindow()
    return win && !win.isDestroyed() ? win.isAlwaysOnTop() : false
  })

  // Startup greeting coordination handlers (in-memory once per process launch)
  ipcMain.handle('greeting:claim-startup', () => {
    if (hasGreetingPlayedInSession) {
      return { shouldGreet: false, reason: 'already-played' }
    }
    if (isFullscreenActive()) {
      return { shouldGreet: false, reason: 'fullscreen-suppressed' }
    }
    hasGreetingPlayedInSession = true
    return { shouldGreet: true }
  })

  ipcMain.handle('greeting:reset-session', () => {
    hasGreetingPlayedInSession = false
    return { success: true }
  })

  ipcMain.handle('app:is-fullscreen-suppressed', () => {
    return isFullscreenActive()
  })

  // Durable settings persistence handlers (persisted to userData/settings.json)
  ipcMain.on('settings:get-sync', (event, key) => {
    if (!key) {
      event.returnValue = getAppSettings()
      return
    }
    const raw = readRawSettingsFile()
    const sanitized = getAppSettings()
    event.returnValue = (key in sanitized ? sanitized[key] : raw[key]) ?? null
  })

  ipcMain.handle('settings:get', (_event, key) => {
    if (!key) return getAppSettings()
    const raw = readRawSettingsFile()
    const sanitized = getAppSettings()
    return (key in sanitized ? sanitized[key] : raw[key]) ?? null
  })

  ipcMain.handle('settings:get-all', () => {
    return getAppSettings()
  })

  ipcMain.handle('settings:update', (_event, patch) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { success: false, settings: getAppSettings() }
    }
    const next = updateAppSettings(patch)
    syncClipboardMonitoring(Boolean(next.enabledModules?.clipboard))
    if (next.enabledModules?.system === false) {
      stopSystemMonitoring(true)
    }
    const win = getWindow()
    if (win && !win.isDestroyed() && typeof patch.alwaysOnTop === 'boolean') {
      applyIslandAlwaysOnTop(win, next.alwaysOnTop)
    }
    return { success: true, settings: next }
  })

  ipcMain.handle('settings:reset-defaults', () => {
    const next = resetAppSettingsToDefaults()
    syncClipboardMonitoring(Boolean(next.enabledModules?.clipboard))
    if (next.enabledModules?.system === false) {
      stopSystemMonitoring(true)
    }
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      applyIslandAlwaysOnTop(win, next.alwaysOnTop)
    }
    return { success: true, settings: next }
  })

  ipcMain.handle('settings:set', (_event, { key, value } = {}) => {
    if (typeof key !== 'string' || !key) return { success: false }
    const sanitizedKeys = getAppSettings()
    if (key in sanitizedKeys) {
      const next = updateAppSettings({ [key]: value })
      syncClipboardMonitoring(Boolean(next.enabledModules?.clipboard))
      if (next.enabledModules?.system === false) {
        stopSystemMonitoring(true)
      }
      const win = getWindow()
      if (win && !win.isDestroyed() && key === 'alwaysOnTop') {
        applyIslandAlwaysOnTop(win, next.alwaysOnTop)
      }
      return { success: true, settings: next }
    }
    const raw = readRawSettingsFile()
    raw[key] = value
    writeRawSettingsFile(raw)
    // If Pomodoro module updated its own notification/sound flags, mirror into top-level app settings
    if (key === 'milu_pomodoro_settings' && value && typeof value === 'object') {
      const patch = {}
      if (typeof value.notificationsEnabled === 'boolean') {
        patch.pomodoroNotifications = value.notificationsEnabled
      }
      if (typeof value.soundEnabled === 'boolean') {
        patch.pomodoroSound = value.soundEnabled
      }
      if (Object.keys(patch).length > 0) {
        updateAppSettings(patch)
      }
    }
    return { success: true }
  })

  ipcMain.on('settings:set-sync', (event, { key, value } = {}) => {
    if (typeof key !== 'string' || !key) {
      event.returnValue = false
      return
    }
    const sanitizedKeys = getAppSettings()
    if (key in sanitizedKeys) {
      const next = updateAppSettings({ [key]: value })
      syncClipboardMonitoring(Boolean(next.enabledModules?.clipboard))
      if (next.enabledModules?.system === false) {
        stopSystemMonitoring(true)
      }
    } else {
      const raw = readRawSettingsFile()
      raw[key] = value
      writeRawSettingsFile(raw)
    }
    event.returnValue = true
  })

  // Dedicated Settings BrowserWindow handlers
  ipcMain.handle('settings:open-window', (_event, section = null) => {
    openSettingsWindow(typeof section === 'string' ? section : null)
    return { success: true, isOpen: true }
  })

  ipcMain.handle('settings:close-window', () => {
    closeSettingsWindow()
    return { success: true, isOpen: false }
  })

  ipcMain.handle('settings:is-window-open', () => {
    return isSettingsWindowOpen()
  })

  // Local storage summary & safe module data reset broadcast
  ipcMain.handle('settings:get-storage-info', () => {
    const filePath = getSettingsFilePath()
    let settingsFileBytes = 0
    try {
      if (fs.existsSync(filePath)) {
        settingsFileBytes = fs.statSync(filePath).size
      }
    } catch {}
    return {
      userDataDirName: path.basename(app.getPath('userData')),
      settingsFileName: path.basename(filePath),
      settingsFileBytes,
      clipboardCount: getClipboardHistoryCount(),
      storageMode: 'local-only'
    }
  })

  ipcMain.handle('settings:clear-module-data', (_event, moduleId) => {
    if (!MODULE_IDS.includes(moduleId)) {
      return { success: false, error: 'Invalid module identifier' }
    }
    if (moduleId === 'clipboard') {
      clearAllClipboardHistory()
    }
    for (const w of BrowserWindow.getAllWindows()) {
      if (w && !w.isDestroyed() && w.webContents) {
        try {
          w.webContents.send('settings:module-data-cleared', { moduleId })
        } catch {}
      }
    }
    return { success: true, moduleId }
  })

  // Island dynamic window sizing handlers
  ipcMain.handle('island:expand', () => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return { success: false }
    const bounds = expandIslandWindow(win)
    return { success: true, bounds }
  })

  ipcMain.handle('island:collapse', () => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return { success: false }
    const bounds = collapseIslandWindow(win)
    return { success: true, bounds }
  })

  ipcMain.handle('island:get-bounds', () => {
    const win = getWindow()
    return win && !win.isDestroyed() ? win.getBounds() : null
  })

  // Dynamic mouse hit-testing & click-through management
  let isExpanded = false
  let isNativeDialogOpen = false
  let cursorReconcileInterval = null
  let outsideCount = 0
  let currentNativeIgnore = true

  function setNativeIgnore(win, ignore) {
    if (!win || win.isDestroyed()) return
    if (currentNativeIgnore === ignore) return
    currentNativeIgnore = ignore
    if (ignore) {
      win.setIgnoreMouseEvents(true, { forward: true })
    } else {
      win.setIgnoreMouseEvents(false)
    }
  }

  function stopReconcileTimer() {
    if (cursorReconcileInterval) {
      clearInterval(cursorReconcileInterval)
      cursorReconcileInterval = null
    }
    outsideCount = 0
  }

  function resetExpandedState(targetWin = null) {
    const w = targetWin || getWindow()
    const wasExpanded = isExpanded
    isExpanded = false
    stopReconcileTimer()
    if (w && !w.isDestroyed()) {
      setNativeIgnore(w, true)
      if (wasExpanded && w.webContents) {
        try {
          w.webContents.send('island:request-collapse')
        } catch {}
      }
    }
  }
  resetExpandedStateHandler = resetExpandedState

  function startReconcileTimer(win) {
    stopReconcileTimer()
    cursorReconcileInterval = setInterval(() => {
      if (!win || win.isDestroyed() || !isExpanded) {
        stopReconcileTimer()
        return
      }
      if (!win.isVisible() || isFullscreenActive()) {
        resetExpandedState(win)
        return
      }
      if (isNativeDialogOpen) {
        outsideCount = 0
        return
      }
      try {
        const cursor = screen.getCursorScreenPoint()
        const bounds = win.getBounds()
        const localX = cursor.x - bounds.x
        const localY = cursor.y - bounds.y
        const diffX = Math.abs(localX - bounds.width / 2)

        // Expanded panel interactive area: generous bounds covering panel (462x200px) and bottom nav bar with tolerance for DPI scaling
        const insideExpanded = localY >= -20 && localY <= 258 && diffX <= 275

        if (insideExpanded) {
          outsideCount = 0
        } else {
          outsideCount++
          if (outsideCount >= 6) {
            // Cursor physically verified outside expanded panel for >= 360ms: trigger collapse & restore click-through
            resetExpandedState(win)
          }
        }
      } catch {
        stopReconcileTimer()
      }
    }, 60)
  }

  ipcMain.on('island:set-ignore-mouse-events', (event, ignore) => {
    const win = getWindow()
    setNativeIgnore(win, ignore)
  })

  ipcMain.on('island:set-expanded', (event, expanded) => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    if (expanded && (!win.isVisible() || isFullscreenActive())) {
      resetExpandedState(win)
      return
    }
    isExpanded = expanded
    if (expanded) {
      setNativeIgnore(win, false)
      startReconcileTimer(win)
    } else {
      stopReconcileTimer()
      setNativeIgnore(win, true)
    }
  })

  // Authoritative physical OS cursor hit-testing relative to top-edge notch
  ipcMain.handle('island:get-cursor-status', () => {
    const win = getWindow()
    if (!win || win.isDestroyed()) {
      return {
        isInsideCompact: false,
        isInsideExpanded: false,
        isInsideWindow: false,
        localX: 0,
        localY: 0
      }
    }
    const cursor = screen.getCursorScreenPoint()
    const bounds = win.getBounds()
    const localX = cursor.x - bounds.x
    const localY = cursor.y - bounds.y
    const notchCenterX = bounds.width / 2
    const diffX = Math.abs(localX - notchCenterX)

    const mediaState = getLatestMediaState()
    const isNowPlayingActive =
      mediaState &&
      mediaState.hasMedia &&
      mediaState.status === 'playing' &&
      !mediaState.isMuted
    const compactHalfWidth = isNowPlayingActive ? 146 : 122

    return {
      isInsideCompact: localY >= 0 && localY <= 44 && diffX <= compactHalfWidth,
      isInsideExpanded: localY >= 0 && localY <= 200 && diffX <= 231,
      isInsideWindow: localX >= 0 && localX < bounds.width && localY >= 0 && localY < bounds.height,
      localX,
      localY
    }
  })

  // =========================================================================
  // Windows GSMTC Media Session Handlers
  // =========================================================================
  ipcMain.handle('media:get-state', () => {
    return getLatestMediaState()
  })

  ipcMain.handle('media:play', async () => {
    return await mediaActions.play()
  })

  ipcMain.handle('media:pause', async () => {
    return await mediaActions.pause()
  })

  ipcMain.handle('media:toggle', async () => {
    return await mediaActions.toggle()
  })

  ipcMain.handle('media:next', async () => {
    return await mediaActions.next()
  })

  ipcMain.handle('media:prev', async () => {
    return await mediaActions.prev()
  })

  ipcMain.handle('media:seek', async (_event, seconds) => {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
      return { success: false, error: 'Invalid seek position: must be a finite non-negative number' }
    }
    return await mediaActions.seek(seconds)
  })

  // System desktop notification dispatch (respects global Milu notification setting)
  ipcMain.handle('notification:show', (_event, { title, body, silent } = {}) => {
    try {
      const appSettings = getAppSettings()
      if (!appSettings.notificationsEnabled) {
        return { success: false, reason: 'notifications-disabled' }
      }
      if (Notification.isSupported()) {
        const notif = new Notification({
          title: title || 'Milu Pomodoro',
          body: body || '',
          silent: silent !== undefined ? !!silent : true
        })
        notif.show()
        return { success: true }
      }
    } catch (err) {
      console.error('[Notification] Failed to show notification:', err)
    }
    return { success: false }
  })

  // =========================================================================
  // Quick File Shelf Handlers (validated local file operations only)
  // =========================================================================
  ipcMain.handle('shelf:pick-files', async () => {
    const win = getWindow()
    isNativeDialogOpen = true
    outsideCount = 0
    try {
      return await pickShelfFiles(win)
    } catch (err) {
      console.error('[Shelf] Failed to pick files:', err)
      return { canceled: true, files: [], error: 'Failed to open file dialog' }
    } finally {
      isNativeDialogOpen = false
      outsideCount = 0
    }
  })

  ipcMain.handle('shelf:pick-folders', async () => {
    const win = getWindow()
    isNativeDialogOpen = true
    outsideCount = 0
    try {
      return await pickShelfFolders(win)
    } catch (err) {
      console.error('[Shelf] Failed to pick folders:', err)
      return { canceled: true, files: [], error: 'Failed to open folder dialog' }
    } finally {
      isNativeDialogOpen = false
      outsideCount = 0
    }
  })

  ipcMain.handle('shelf:inspect-files', async (_event, paths) => {
    try {
      return await inspectShelfFiles(paths)
    } catch (err) {
      console.error('[Shelf] Failed to inspect files:', err)
      return { success: false, files: [], error: 'Failed to inspect files' }
    }
  })

  ipcMain.handle('shelf:open-file', async (_event, filePath) => {
    try {
      return await openShelfFile(filePath)
    } catch (err) {
      console.error('[Shelf] Failed to open file:', err)
      return { success: false, code: 'OPEN_FAILED', error: 'Unable to open file' }
    }
  })

  ipcMain.handle('shelf:reveal-file', async (_event, filePath) => {
    try {
      return await revealShelfFile(filePath)
    } catch (err) {
      console.error('[Shelf] Failed to reveal file:', err)
      return { success: false, code: 'REVEAL_FAILED', error: 'Unable to reveal file' }
    }
  })

  ipcMain.handle('shelf:copy-files', async (_event, paths) => {
    try {
      return await copyShelfFiles(paths)
    } catch (err) {
      console.error('[Shelf] Failed to copy files to clipboard:', err)
      return { success: false, code: 'COPY_FAILED', error: 'Unable to copy to clipboard' }
    }
  })

  // =========================================================================
  // Universal Clipboard Handlers (opt-in monitoring managed strictly in main)
  // =========================================================================
  syncClipboardMonitoring(Boolean(getAppSettings().enabledModules?.clipboard))
  initSystemMonitor(getWindow)
  app.on('before-quit', () => {
    stopClipboardMonitoring()
    stopSystemMonitoring(true)
    try {
      if (getAppSettings().clipboardAutoClearOnQuit === true) {
        clearUnpinnedClipboardItems({ silent: true })
      }
    } catch (err) {
      console.error('[Clipboard] Auto-clear unpinned on quit failed:', err)
    }
  })

  ipcMain.handle('clipboard:get-history', () => {
    return getClipboardHistory()
  })

  ipcMain.handle('clipboard:get-pause-state', () => {
    return getClipboardPauseState()
  })

  ipcMain.handle('clipboard:toggle-pause', () => {
    return toggleClipboardPause()
  })

  ipcMain.handle('clipboard:copy-item', (_event, id) => {
    if (typeof id !== 'string' || !id.trim()) {
      return { success: false, error: 'Invalid clipboard item ID' }
    }
    return copyClipboardItem(id)
  })

  ipcMain.handle('clipboard:toggle-pin', (_event, id) => {
    if (typeof id !== 'string' || !id.trim()) {
      return { success: false, error: 'Invalid clipboard item ID' }
    }
    return togglePinClipboardItem(id)
  })

  ipcMain.handle('clipboard:delete-item', (_event, id) => {
    if (typeof id !== 'string' || !id.trim()) {
      return { success: false, error: 'Invalid clipboard item ID' }
    }
    return deleteClipboardItem(id)
  })

  ipcMain.handle('clipboard:clear-unpinned', () => {
    return clearUnpinnedClipboardItems()
  })

  ipcMain.handle('clipboard:open-url', async (_event, url) => {
    return await openClipboardUrl(url)
  })

  // =========================================================================
  // System Monitor Handlers (on-demand telemetry, zero background CPU)
  // =========================================================================
  ipcMain.handle('system:get-snapshot', async () => {
    return await getSystemSnapshot()
  })

  ipcMain.handle('system:start-monitoring', () => {
    return startSystemMonitoring()
  })

  ipcMain.handle('system:stop-monitoring', () => {
    return stopSystemMonitoring()
  })

  // =========================================================================
  // Clock & Weather Handlers (Open-Meteo, zero API key, free)
  // =========================================================================
  ipcMain.handle('weather:search-cities', async (_event, query) => {
    return await searchCities(query)
  })

  ipcMain.handle('weather:get-weather', async (_event, params) => {
    return await getWeather(params)
  })
}
