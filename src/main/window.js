import { app, BrowserWindow, shell, screen } from 'electron'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { isFullscreenActive } from './fullscreenDetector.js'
import { getAppSettings } from './settingsStore.js'
import { closeSettingsWindow } from './settingsWindow.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const ISLAND_CONFIG = {
  width: 800,
  height: 308
}

// Use 'screen-saver' topmost band on Windows so DWM / Snipping Tool overlays never demote
// Milu behind maximized desktop windows. Genuine fullscreen apps still trigger win.hide().
export const ISLAND_ALWAYS_ON_TOP_LEVEL = 'screen-saver'

let activeIslandGeometry = {
  mode: 'idle', // 'idle' | 'hud' | 'peek' | 'expanded'
  width: 242,
  height: 44
}
let lastAppliedIgnore = null
let cursorPollerInterval = null
let outsideCollapseTimer = null
let isNativeDialogOpen = false
let currentIslandWindow = null
let openedViaHotkey = false
let hotkeyGraceUntil = 0

let hideReasons = {
  fullscreen: false,
  snipping: false,
  manual: false
}
let hideDuringSnippingEnabled = true
let contentProtectionEnabled = false

export function getIslandWindow() {
  return currentIslandWindow
}

export function isOverlaySuppressed() {
  return (
    hideReasons.fullscreen ||
    (hideReasons.snipping && hideDuringSnippingEnabled) ||
    hideReasons.manual
  )
}

export function isIslandManuallyHidden() {
  return Boolean(hideReasons.manual)
}

export function showIsland(targetWin = null) {
  const win = targetWin || currentIslandWindow
  updateHideReason('manual', false, win)
}

export function toggleIslandVisibility(targetWin = null) {
  const win = targetWin || currentIslandWindow
  if (!win || win.isDestroyed()) return false
  const nextManualHidden = hideReasons.manual ? false : win.isVisible()
  updateHideReason('manual', nextManualHidden, win)
  return !nextManualHidden
}

export function setHideDuringSnipping(enabled, win = null) {
  hideDuringSnippingEnabled = Boolean(enabled)
  if (!hideDuringSnippingEnabled && hideReasons.snipping) {
    hideReasons.snipping = false
  }
  const shouldHide = isOverlaySuppressed()
  syncOverlayVisibility(win || currentIslandWindow, shouldHide)
}

export function setContentProtection(win, enabled) {
  contentProtectionEnabled = Boolean(enabled)
  const target = win || currentIslandWindow
  if (target && !target.isDestroyed()) {
    try {
      target.setContentProtection(contentProtectionEnabled)
    } catch (err) {
      console.warn('[Window] setContentProtection error:', err)
    }
  }
}

export function updateHideReason(reason, active, targetWin = null) {
  if (reason === 'snipping' && !hideDuringSnippingEnabled && active) {
    return
  }
  hideReasons[reason] = Boolean(active)
  const shouldHide = isOverlaySuppressed()
  const win = targetWin || currentIslandWindow
  syncOverlayVisibility(win, shouldHide)
}

export function syncOverlayVisibility(win, shouldHide) {
  if (!win || win.isDestroyed()) return
  if (shouldHide) {
    if (win.isVisible()) {
      // Collapse expanded navigation or notification peek back to idle
      if (win.webContents && !win.webContents.isDestroyed()) {
        try {
          win.webContents.send('island:request-collapse')
          win.webContents.send('island:cursor-outside-collapse')
        } catch {}
      }
      setIslandActiveBounds({ mode: 'idle', width: 242, height: 44 })
      applyNativeIgnore(win, true)
      win.hide()
    }
  } else {
    if (!win.isVisible() && !win.isMinimized()) {
      win.showInactive()
      try { win.setSkipTaskbar(true) } catch {}
      applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
      setIslandActiveBounds({ mode: 'idle', width: 242, height: 44 })
      applyNativeIgnore(win, true)
      if (win.webContents && !win.webContents.isDestroyed()) {
        try {
          win.webContents.invalidate?.()
        } catch {}
      }
    }
  }
}

export function getActiveIslandGeometry() {
  return activeIslandGeometry
}

export function setIslandActiveBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return
  const nextMode = bounds.mode || 'idle'
  const nextW = Math.max(100, Number(bounds.width) || 242)
  const nextH = Math.max(30, Number(bounds.height) || 44)

  activeIslandGeometry = {
    mode: nextMode,
    width: nextW,
    height: nextH
  }

  // Clear pending collapse failsafe immediately when explicitly transitioning to expanded
  if (nextMode === 'expanded' && outsideCollapseTimer) {
    clearTimeout(outsideCollapseTimer)
    outsideCollapseTimer = null
  }
  if (nextMode !== 'expanded') {
    openedViaHotkey = false
    hotkeyGraceUntil = 0
  }
}

export function notifyHotkeyToggled() {
  const willExpand = activeIslandGeometry.mode !== 'expanded'
  if (outsideCollapseTimer) {
    clearTimeout(outsideCollapseTimer)
    outsideCollapseTimer = null
  }
  if (willExpand) {
    openedViaHotkey = true
    hotkeyGraceUntil = Date.now() + 850
  } else {
    openedViaHotkey = false
    hotkeyGraceUntil = 0
  }
}

export function setNativeDialogOpen(open) {
  isNativeDialogOpen = Boolean(open)
  if (isNativeDialogOpen && outsideCollapseTimer) {
    clearTimeout(outsideCollapseTimer)
    outsideCollapseTimer = null
  }
}

export function applyNativeIgnore(win, ignore) {
  if (!win || win.isDestroyed()) return
  const targetIgnore = Boolean(ignore)
  if (lastAppliedIgnore === targetIgnore) return
  lastAppliedIgnore = targetIgnore

  try {
    // Strictly NO { forward: true } when ignore is true, eliminating WH_MOUSE_LL overhead & gaming stutter
    win.setIgnoreMouseEvents(targetIgnore)
  } catch (err) {
    console.error('[Window] setIgnoreMouseEvents error:', err)
  }
}

export function startIslandCursorPoller(win) {
  if (cursorPollerInterval) return
  let wasInside = false
  let lastProximityActive = false
  let lastProximityX = 0
  let lastProximityY = 0
  let lastProximitySentAt = 0
  const PROXIMITY_RADIUS_PX = 95

  const emitProximityReset = () => {
    if (!lastProximityActive) return
    lastProximityActive = false
    lastProximityX = 0
    lastProximityY = 0
    lastProximitySentAt = Date.now()
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      try {
        win.webContents.send('island:cursor-proximity', { active: false, x: 0, y: 0 })
      } catch {}
    }
  }

  cursorPollerInterval = setInterval(() => {
    if (!win || win.isDestroyed()) return

    if (!win.isVisible() || isFullscreenActive() || isOverlaySuppressed()) {
      if (outsideCollapseTimer) {
        clearTimeout(outsideCollapseTimer)
        outsideCollapseTimer = null
      }
      emitProximityReset()
      applyNativeIgnore(win, true)
      wasInside = false
      return
    }

    if (isNativeDialogOpen) {
      if (outsideCollapseTimer) {
        clearTimeout(outsideCollapseTimer)
        outsideCollapseTimer = null
      }
      return
    }

    let cursor
    let winBounds
    try {
      cursor = screen.getCursorScreenPoint()
      winBounds = win.getBounds()
    } catch {
      return
    }

    // Exact screen bounding rect of the rendered island, centered horizontally on top display edge
    const centerX = winBounds.x + winBounds.width / 2
    const topY = winBounds.y
    const isExpanded = activeIslandGeometry.mode === 'expanded'
    const halfW = isExpanded
      ? activeIslandGeometry.width / 2 + 28 // Generous horizontal forgiveness covering Settings gear and outward ears
      : activeIslandGeometry.width / 2 + 2 // Razor-tight idle hit-box matching actual visible pill
    const bottomY = topY + activeIslandGeometry.height + (isExpanded ? 24 : 2)

    const isInside =
      cursor.x >= centerX - halfW &&
      cursor.x <= centerX + halfW &&
      cursor.y >= topY - 4 && // 4px top bleed for monitor bezel attachment
      cursor.y <= bottomY

    if (isInside) {
      // Cancel pending outside collapse failsafe immediately
      if (outsideCollapseTimer) {
        clearTimeout(outsideCollapseTimer)
        outsideCollapseTimer = null
      }
      emitProximityReset()

      // Authoritatively ensure window receives all clicks, hovers, and drags
      applyNativeIgnore(win, false)

      // Once user moves cursor into hotkey-opened expanded notch after grace window, allow normal leave collapse
      if (isExpanded && openedViaHotkey && Date.now() >= hotkeyGraceUntil) {
        openedViaHotkey = false
      }

      // Notify renderer if cursor entered from outside while idle or in HUD toast
      if (!wasInside && (activeIslandGeometry.mode === 'idle' || activeIslandGeometry.mode === 'hud')) {
        if (win.webContents && !win.webContents.isDestroyed()) {
          try {
            win.webContents.send('island:cursor-entered-bounds')
          } catch {}
        }
      }
      wasInside = true
    } else {
      wasInside = false
      // Cursor is outside active island bounds: enable click-through with NO forward hook
      applyNativeIgnore(win, true)

      // Subtle Cursor Proximity Glance (~95px halo when closed & idle)
      if (activeIslandGeometry.mode === 'idle') {
        const clampedX = Math.max(centerX - halfW, Math.min(cursor.x, centerX + halfW))
        const clampedY = Math.max(topY, Math.min(cursor.y, bottomY))
        const dist = Math.hypot(cursor.x - clampedX, cursor.y - clampedY)
        if (dist <= PROXIMITY_RADIUS_PX) {
          const normX = Math.max(-1, Math.min(1, (cursor.x - centerX) / (halfW + PROXIMITY_RADIUS_PX)))
          const normY = Math.max(
            0,
            Math.min(1, (cursor.y - (topY + activeIslandGeometry.height * 0.45)) / PROXIMITY_RADIUS_PX)
          )
          const gx = Math.round(normX * 4 * 10) / 10
          const gy = Math.round(normY * 2.2 * 10) / 10
          const now = Date.now()
          if (
            (!lastProximityActive || gx !== lastProximityX || gy !== lastProximityY) &&
            now - lastProximitySentAt >= 60
          ) {
            lastProximityActive = true
            lastProximityX = gx
            lastProximityY = gy
            lastProximitySentAt = now
            if (win.webContents && !win.webContents.isDestroyed()) {
              try {
                win.webContents.send('island:cursor-proximity', { active: true, x: gx, y: gy })
              } catch {}
            }
          }
        } else {
          emitProximityReset()
        }
      } else {
        emitProximityReset()
      }

      // Guaranteed Auto-Collapse Failsafe for expanded dock or notification peek
      // Skip auto-collapse while opened by hotkey (until cursor enters & leaves, Esc, or second hotkey press)
      const inHotkeyHold =
        activeIslandGeometry.mode === 'expanded' &&
        (openedViaHotkey || Date.now() < hotkeyGraceUntil)
      if (!inHotkeyHold && (activeIslandGeometry.mode === 'expanded' || activeIslandGeometry.mode === 'peek')) {
        if (!outsideCollapseTimer) {
          outsideCollapseTimer = setTimeout(() => {
            outsideCollapseTimer = null
            if (!win || win.isDestroyed()) return
            if (activeIslandGeometry.mode === 'expanded' && (openedViaHotkey || Date.now() < hotkeyGraceUntil)) {
              return
            }
            try {
              const cur = screen.getCursorScreenPoint()
              const curWinBounds = win.getBounds()
              const curCenterX = curWinBounds.x + curWinBounds.width / 2
              const curIsExpanded = activeIslandGeometry.mode === 'expanded'
              const curHalfW = curIsExpanded
                ? activeIslandGeometry.width / 2 + 28
                : activeIslandGeometry.width / 2 + 2
              const curBottomY = curWinBounds.y + activeIslandGeometry.height + (curIsExpanded ? 24 : 2)
              const curInside =
                cur.x >= curCenterX - curHalfW &&
                cur.x <= curCenterX + curHalfW &&
                cur.y >= curWinBounds.y - 4 &&
                cur.y <= curBottomY

              if (!curInside && (activeIslandGeometry.mode === 'expanded' || activeIslandGeometry.mode === 'peek')) {
                if (win.webContents && !win.webContents.isDestroyed()) {
                  win.webContents.send('island:cursor-outside-collapse')
                }
              }
            } catch {}
          }, 260)
        }
      } else {
        if (outsideCollapseTimer) {
          clearTimeout(outsideCollapseTimer)
          outsideCollapseTimer = null
        }
      }
    }
  }, 50)
}

export function stopIslandCursorPoller() {
  if (cursorPollerInterval) {
    clearInterval(cursorPollerInterval)
    cursorPollerInterval = null
  }
  if (outsideCollapseTimer) {
    clearTimeout(outsideCollapseTimer)
    outsideCollapseTimer = null
  }
  lastAppliedIgnore = null
}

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

function resolveIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'resources', 'icon.ico'),
    path.join(process.resourcesPath || '', 'resources', 'icon.png'),
    path.join(process.resourcesPath || '', 'icon.ico'),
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
  return candidates.find((p) => p && fs.existsSync(p))
}

export function createIslandWindow({ onWindowShown } = {}) {
  const preloadMjs = path.join(__dirname, '../preload/index.mjs')
  const preloadJs = path.join(__dirname, '../preload/index.js')
  const preloadPath = fs.existsSync(preloadMjs) ? preloadMjs : preloadJs

  const initialBounds = getIslandBounds()

  const win = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    icon: resolveIconPath(),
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

  currentIslandWindow = win

  const initialSettings = getAppSettings()
  const initialAlwaysOnTop = Boolean(initialSettings.alwaysOnTop)
  if (initialSettings.excludeFromCapture) {
    try {
      win.setContentProtection(true)
    } catch {}
  }
  if (typeof initialSettings.hideDuringSnipping === 'boolean') {
    hideDuringSnippingEnabled = initialSettings.hideDuringSnipping
  }

  // Apply topmost level consistently (survives Snipping Tool / DWM overlays on Windows 11)
  applyIslandAlwaysOnTop(win, initialAlwaysOnTop)

  // Initialize in click-through mode from frame 1 so transparent areas never block underlying apps.
  // Note: Strictly NO { forward: true } to eliminate global WH_MOUSE_LL hook overhead during gaming/desktop use.
  applyNativeIgnore(win, true)

  // Start authoritative physical OS cursor poller (50ms interval)
  startIslandCursorPoller(win)

  win.once('ready-to-show', () => {
    if (isFullscreenActive() || isOverlaySuppressed()) {
      console.log('[Window] Skipping initial show() because external fullscreen or snipping is active')
      return
    }
    win.showInactive()
    try { win.setSkipTaskbar(true) } catch {}
    applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
    onWindowShown?.(win)
  })

  // When window blurs while expanded or in peek, trigger failsafe collapse so Milu never freezes
  win.on('blur', () => {
    try { win.setSkipTaskbar(true) } catch {}
    if (Date.now() < hotkeyGraceUntil) return
    if (activeIslandGeometry.mode === 'expanded' || activeIslandGeometry.mode === 'peek') {
      if (win && !win.isDestroyed() && win.webContents) {
        try {
          win.webContents.send('island:cursor-outside-collapse')
        } catch {}
      }
    }
  })

  // Ensure window respects always-on-top preference whenever shown or restored
  win.on('show', () => {
    if (!win.isDestroyed()) {
      try { win.setSkipTaskbar(true) } catch {}
      applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))
    }
  })

  win.on('restore', () => {
    if (!win.isDestroyed()) {
      try { win.setSkipTaskbar(true) } catch {}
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
    currentIslandWindow = null
    stopIslandCursorPoller()
    screen.removeListener('display-metrics-changed', handleDisplayChange)
    screen.removeListener('display-added', handleDisplayChange)
    screen.removeListener('display-removed', handleDisplayChange)
    closeSettingsWindow()
  })

  win.webContents.once('dom-ready', () => {
    import('./bootLog.js').then(({ bootLog }) => bootLog('Window', 'renderer dom-ready')).catch(() => {})
  })

  win.webContents.on('did-finish-load', () => {
    import('./bootLog.js').then(({ bootLog }) => bootLog('Window', 'renderer did-finish-load')).catch(() => {})
    console.log('[Window] Island renderer did-finish-load successfully')
  })

  win.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[Renderer Console] ${message}`)
  })

  const openSafeExternalUrl = (rawUrl) => {
    if (typeof rawUrl !== 'string' || rawUrl.length > 4096) return
    try {
      const parsed = new URL(rawUrl)
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
        shell.openExternal(parsed.toString())
      }
    } catch {}
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternalUrl(url)
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault()
      openSafeExternalUrl(url)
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
