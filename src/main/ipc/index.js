import fs from 'fs'
import path from 'path'
import { app, screen, Notification, clipboard } from 'electron'
import {
  expandIslandWindow,
  collapseIslandWindow,
  applyIslandAlwaysOnTop,
  setIslandActiveBounds,
  getActiveIslandGeometry,
  setNativeDialogOpen,
  applyNativeIgnore,
  setHideDuringSnipping,
  setContentProtection,
  isOverlaySuppressed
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
  getLoginItemState,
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
import {
  initHardwareHud,
  stopHardwareHud,
  setMasterVolume,
  toggleMasterMute,
  setScreenBrightness,
  getHardwareHudState,
  sendTestNotification,
  activateNotification,
  clearAllNotifications,
  dismissNotification
} from '../hardwareHudManager.js'
import { fetchLyrics } from '../lyricsService.js'
import {
  pickConverterFiles,
  inspectConverterPaths,
  getConverterCapabilities,
  convertFiles,
  readFileBufferSafelyAsync,
  openConvertedFile,
  showConvertedFileInFolder
} from '../converterService.js'
import { bootLog } from '../bootLog.js'
import { BrowserWindow } from 'electron'
import {
  pauseToggleHotkey,
  resumeToggleHotkey,
  getToggleHotkeyState
} from '../hotkeyManager.js'

let hasGreetingPlayedInSession = false
let systemScreenLocked = false
let resetExpandedStateHandler = null

export function setSystemScreenLocked(locked) {
  systemScreenLocked = Boolean(locked)
}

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
      setIslandActiveBounds({ mode: 'idle', width: 220, height: 44 })
      applyNativeIgnore(win, true)
    } catch {}
    if (win.webContents) {
      try {
        win.webContents.send('island:request-collapse')
        win.webContents.send('island:cursor-outside-collapse')
      } catch {}
    }
  }
}

function readAppPackageMetadata() {
  const candidates = [path.join(app.getAppPath(), 'package.json')]
  if (!app.isPackaged) {
    candidates.push(path.join(process.cwd(), 'package.json'))
  }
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

  ipcMain.handle('greeting:can-show', () => {
    return !systemScreenLocked && !isFullscreenActive() && !isOverlaySuppressed()
  })

  ipcMain.handle('app:is-fullscreen-suppressed', () => {
    return isFullscreenActive()
  })

  // Durable settings persistence handlers (persisted to userData/settings.json)
  const FORBIDDEN_SETTING_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
  const VALID_SETTING_KEY_RE = /^[a-zA-Z0-9_.-]{1,64}$/
  const MAX_SETTING_VALUE_BYTES = 65536
  const isValidSettingKey = (key) =>
    typeof key === 'string' && VALID_SETTING_KEY_RE.test(key) && !FORBIDDEN_SETTING_KEYS.has(key)
  const isAllowedSettingValueSize = (value) => {
    if (value === undefined) return true
    try {
      const serialized = JSON.stringify(value)
      return typeof serialized === 'string' && serialized.length <= MAX_SETTING_VALUE_BYTES
    } catch {
      return false
    }
  }

  ipcMain.on('settings:get-sync', (event, key) => {
    if (!key) {
      event.returnValue = getAppSettings()
      return
    }
    if (!isValidSettingKey(key)) {
      event.returnValue = null
      return
    }
    const raw = readRawSettingsFile()
    const sanitized = getAppSettings()
    const val = Object.prototype.hasOwnProperty.call(sanitized, key)
      ? sanitized[key]
      : Object.prototype.hasOwnProperty.call(raw, key)
        ? raw[key]
        : null
    event.returnValue = val ?? null
  })

  ipcMain.handle('settings:get', (_event, key) => {
    if (!key) return getAppSettings()
    if (!isValidSettingKey(key)) return null
    const raw = readRawSettingsFile()
    const sanitized = getAppSettings()
    const val = Object.prototype.hasOwnProperty.call(sanitized, key)
      ? sanitized[key]
      : Object.prototype.hasOwnProperty.call(raw, key)
        ? raw[key]
        : null
    return val ?? null
  })

  ipcMain.handle('settings:get-all', () => {
    return getAppSettings()
  })

  ipcMain.handle('settings:get-login-item-state', async () => {
    return await getLoginItemState()
  })

  ipcMain.handle('settings:get-hotkey-status', () => {
    return getToggleHotkeyState()
  })

  ipcMain.handle('settings:pause-hotkey', () => {
    return pauseToggleHotkey()
  })

  ipcMain.handle('settings:resume-hotkey', () => {
    return resumeToggleHotkey()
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
    if (win && !win.isDestroyed()) {
      if (typeof patch.alwaysOnTop === 'boolean') {
        applyIslandAlwaysOnTop(win, next.alwaysOnTop)
      }
      if (typeof patch.hideDuringSnipping === 'boolean') {
        setHideDuringSnipping(patch.hideDuringSnipping, win)
      }
      if (typeof patch.excludeFromCapture === 'boolean') {
        setContentProtection(win, patch.excludeFromCapture)
      }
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
      setHideDuringSnipping(true, win)
      setContentProtection(win, false)
    }
    return { success: true, settings: next }
  })

  ipcMain.handle('settings:set', (_event, { key, value } = {}) => {
    if (!isValidSettingKey(key) || !isAllowedSettingValueSize(value)) return { success: false }
    const sanitizedKeys = getAppSettings()
    if (Object.prototype.hasOwnProperty.call(sanitizedKeys, key)) {
      const next = updateAppSettings({ [key]: value })
      syncClipboardMonitoring(Boolean(next.enabledModules?.clipboard))
      if (next.enabledModules?.system === false) {
        stopSystemMonitoring(true)
      }
      const win = getWindow()
      if (win && !win.isDestroyed()) {
        if (key === 'alwaysOnTop') {
          applyIslandAlwaysOnTop(win, next.alwaysOnTop)
        } else if (key === 'hideDuringSnipping') {
          setHideDuringSnipping(value, win)
        } else if (key === 'excludeFromCapture') {
          setContentProtection(win, value)
        }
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
    if (!isValidSettingKey(key) || !isAllowedSettingValueSize(value)) {
      event.returnValue = false
      return
    }
    const sanitizedKeys = getAppSettings()
    if (Object.prototype.hasOwnProperty.call(sanitizedKeys, key)) {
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

  // Window control & content protection handlers
  ipcMain.handle('window:set-hide-during-snipping', (_event, enabled) => {
    const win = getWindow()
    setHideDuringSnipping(enabled, win)
    updateAppSettings({ hideDuringSnipping: enabled })
    return true
  })

  ipcMain.handle('window:set-content-protection', (_event, enabled) => {
    const win = getWindow()
    setContentProtection(win, enabled)
    updateAppSettings({ excludeFromCapture: enabled })
    return true
  })

  // Dynamic mouse hit-testing & click-through management
  // Authoritative hit-testing is performed in window.js (50ms physical cursor poller)
  function resetExpandedState(targetWin = null) {
    const w = targetWin || getWindow()
    setIslandActiveBounds({ mode: 'idle', width: 220, height: 44 })
    if (w && !w.isDestroyed()) {
      applyNativeIgnore(w, true)
      if (w.webContents && !w.webContents.isDestroyed()) {
        try {
          w.webContents.send('island:request-collapse')
          w.webContents.send('island:cursor-outside-collapse')
        } catch {}
      }
    }
  }
  resetExpandedStateHandler = resetExpandedState

  ipcMain.on('island:set-bounds', (_event, bounds) => {
    setIslandActiveBounds(bounds)
  })

  ipcMain.on('island:set-ignore-mouse-events', (_event, ignore) => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      applyNativeIgnore(win, ignore)
    }
  })

  ipcMain.on('island:set-expanded', (_event, expanded) => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    if (expanded && (!win.isVisible() || isFullscreenActive())) {
      resetExpandedState(win)
      return
    }
    const isExp = Boolean(expanded)
    if (!isExp) {
      setIslandActiveBounds({
        mode: 'idle',
        width: 220,
        height: 44
      })
    } else {
      // Do NOT clobber activeIslandGeometry.width back to 462 if already set (e.g. 680px expanded lyrics)
      const currentWidth = getActiveIslandGeometry()?.width
      const resolvedWidth = currentWidth && currentWidth >= 462 ? currentWidth : 462
      setIslandActiveBounds({
        mode: 'expanded',
        width: resolvedWidth,
        height: 200
      })
      applyNativeIgnore(win, false)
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
      bootLog('Notification', 'Notification.isSupported() returned false')
    } catch (err) {
      bootLog('Notification', `Failed to show desktop notification: ${err?.message || err}`)
      console.error('[Notification] Failed to show notification:', err)
    }
    return { success: false }
  })

  // =========================================================================
  // Quick File Shelf Handlers (validated local file operations only)
  // =========================================================================
  ipcMain.handle('shelf:pick-files', async () => {
    const win = getWindow()
    setNativeDialogOpen(true)
    try {
      return await pickShelfFiles(win)
    } catch (err) {
      console.error('[Shelf] Failed to pick files:', err)
      return { canceled: true, files: [], error: 'Failed to open file dialog' }
    } finally {
      setNativeDialogOpen(false)
    }
  })

  ipcMain.handle('shelf:pick-folders', async () => {
    const win = getWindow()
    setNativeDialogOpen(true)
    try {
      return await pickShelfFolders(win)
    } catch (err) {
      console.error('[Shelf] Failed to pick folders:', err)
      return { canceled: true, files: [], error: 'Failed to open folder dialog' }
    } finally {
      setNativeDialogOpen(false)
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
  app.on('before-quit', () => {
    stopClipboardMonitoring()
    stopSystemMonitoring(true)
    stopHardwareHud()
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

  // =========================================================================
  // Hardware Awareness & Interactive HUD Handlers (Volume, Brightness, Bluetooth, Wi-Fi)
  // =========================================================================
  ipcMain.handle('hud:get-state', () => {
    return getHardwareHudState()
  })

  ipcMain.handle('hud:set-volume', (_event, level) => {
    setMasterVolume(level)
    return { success: true }
  })

  ipcMain.handle('hud:toggle-mute', () => {
    return toggleMasterMute()
  })

  ipcMain.handle('hud:set-brightness', (_event, level) => {
    setScreenBrightness(level)
    return { success: true }
  })

  // =========================================================================
  // Windows 11 Notification Pipeline & OTP Copy Handlers
  // =========================================================================
  ipcMain.handle('notifications:copy-otp', (_event, code) => {
    if (code && typeof code === 'string' && code.length <= 64) {
      clipboard.writeText(code)
      return true
    }
    return false
  })

  ipcMain.handle('notifications:test', (_event, payload) => {
    return sendTestNotification(payload)
  })

  ipcMain.handle('notifications:activate', (_event, notif) => {
    return activateNotification(notif)
  })

  ipcMain.handle('notifications:clear-all', (_event, primaryIds) => {
    return clearAllNotifications(primaryIds)
  })

  ipcMain.handle('notifications:dismiss', (_event, notif) => {
    return dismissNotification(notif)
  })

  // =========================================================================
  // LRCLIB Synchronized Lyrics Handler
  // =========================================================================
  ipcMain.handle('lyrics:fetch', (_event, payload) => {
    return fetchLyrics(payload)
  })

  // =========================================================================
  // Local File Converter Handlers
  // =========================================================================
  ipcMain.handle('converter:pick-files', async () => {
    const win = getWindow()
    setNativeDialogOpen(true)
    try {
      return await pickConverterFiles(win)
    } catch (err) {
      console.error('[Converter] Failed to pick files:', err)
      return { canceled: true, files: [], error: 'Failed to open file dialog' }
    } finally {
      setNativeDialogOpen(false)
      if (win && !win.isDestroyed()) {
        try { win.setSkipTaskbar(true) } catch {}
      }
    }
  })

  ipcMain.handle('converter:inspect-files', (_event, paths) => {
    return { ok: true, files: inspectConverterPaths(paths) }
  })

  ipcMain.handle('converter:get-capabilities', async () => {
    return await getConverterCapabilities()
  })

  ipcMain.handle('converter:read-file-bytes', async (_event, filePath) => {
    try {
      const buf = await readFileBufferSafelyAsync(filePath)
      return { ok: true, data: new Uint8Array(buf) }
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to read file' }
    }
  })

  ipcMain.handle('converter:convert', async (_event, payload) => {
    return await convertFiles(payload)
  })

  ipcMain.handle('converter:open-file', async (_event, filePath) => {
    return await openConvertedFile(filePath)
  })

  ipcMain.handle('converter:show-in-folder', (_event, filePath) => {
    return showConvertedFileInFolder(filePath)
  })
}
