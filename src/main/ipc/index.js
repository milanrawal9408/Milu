import { app, screen } from 'electron'
import { expandIslandWindow, collapseIslandWindow } from '../window.js'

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

        // Expanded panel interactive area: 420px wide (|dx| <= 224 with ears), 165px high (localY <= 175)
        const insideExpanded = localY >= 0 && localY <= 175 && diffX <= 224

        if (insideExpanded) {
          outsideCount = 0
        } else {
          outsideCount++
          if (outsideCount >= 2) {
            // Cursor physically verified outside expanded panel for >= 120ms: trigger collapse & restore click-through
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

    return {
      isInsideCompact: localY >= 0 && localY <= 44 && diffX <= 122,
      isInsideExpanded: localY >= 0 && localY <= 175 && diffX <= 224,
      isInsideWindow: localX >= 0 && localX < bounds.width && localY >= 0 && localY < bounds.height,
      localX,
      localY
    }
  })
}
