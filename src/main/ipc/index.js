import fs from 'fs'
import path from 'path'
import { app, screen, Notification } from 'electron'
import { expandIslandWindow, collapseIslandWindow } from '../window.js'
import { isFullscreenActive } from '../fullscreenDetector.js'
import { getLatestMediaState, mediaActions } from '../mediaBridge.js'

let hasGreetingPlayedInSession = false

export function isGreetingPlayed() {
  return hasGreetingPlayedInSession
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

export function registerIpcHandlers(ipcMain, getWindow) {
  // App lifecycle & information handlers
  ipcMain.handle('app:ping', () => 'pong')

  ipcMain.handle('app:get-info', () => {
    return {
      name: 'Milu',
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch
    }
  })

  ipcMain.handle('app:minimize', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.minimize()
  })

  ipcMain.handle('app:close', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.close()
  })

  ipcMain.handle('app:toggle-pin', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      const isPinned = !win.isAlwaysOnTop()
      win.setAlwaysOnTop(isPinned, 'floating')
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
    const settings = readSettings()
    event.returnValue = (key ? settings[key] : settings) ?? null
  })

  ipcMain.handle('settings:get', (event, key) => {
    const settings = readSettings()
    return key ? settings[key] : settings
  })

  ipcMain.handle('settings:set', (event, { key, value }) => {
    const settings = readSettings()
    settings[key] = value
    writeSettings(settings)
    return { success: true }
  })

  ipcMain.on('settings:set-sync', (event, { key, value }) => {
    const settings = readSettings()
    settings[key] = value
    writeSettings(settings)
    event.returnValue = true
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

  function startReconcileTimer(win) {
    stopReconcileTimer()
    cursorReconcileInterval = setInterval(() => {
      if (!win || win.isDestroyed() || !isExpanded) {
        stopReconcileTimer()
        return
      }
      try {
        const cursor = screen.getCursorScreenPoint()
        const bounds = win.getBounds()
        const localX = cursor.x - bounds.x
        const localY = cursor.y - bounds.y
        const diffX = Math.abs(localX - bounds.width / 2)

        // Expanded panel interactive area: generous bounds covering panel (462px) and bottom nav bar with tolerance for DPI scaling
        const insideExpanded = localY >= -20 && localY <= 240 && diffX <= 275

        if (insideExpanded) {
          outsideCount = 0
        } else {
          outsideCount++
          if (outsideCount >= 6) {
            // Cursor physically verified outside expanded panel for >= 360ms: trigger collapse & restore click-through
            isExpanded = false
            setNativeIgnore(win, true)
            stopReconcileTimer()
            if (!win.isDestroyed() && win.webContents) {
              win.webContents.send('island:request-collapse')
            }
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
      isInsideExpanded: localY >= 0 && localY <= 175 && diffX <= 224,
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

  // System desktop notification dispatch
  ipcMain.handle('notification:show', (_event, { title, body, silent } = {}) => {
    try {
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
}
