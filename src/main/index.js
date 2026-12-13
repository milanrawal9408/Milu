const t0 = Date.now()
const logStartup = (msg) => console.log(`[Startup] ${msg}: +${Date.now() - t0}ms`)

import path from 'path'
import { app, BrowserWindow, ipcMain, screen, powerMonitor } from 'electron'

// Isolate development userData into AppData\Roaming\Milu-Dev so dev/test runs
// NEVER pollute production AppData\Roaming\Milu used by packaged builds.
if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Milu-Dev'))
}

// Silence verbose console logging in packaged production mode to save CPU
if (app.isPackaged) {
  console.log = () => {}
  console.debug = () => {}
}
import { initBootLog, bootLog } from './bootLog.js'
import { createIslandWindow } from './window.js'
import { initTray, destroyTray } from './tray.js'
import { registerIpcHandlers, setSystemScreenLocked } from './ipc/index.js'
import { initMediaBridge, stopMediaBridge } from './mediaBridge.js'
import { initHardwareHud, stopHardwareHud } from './hardwareHudManager.js'
import { initFullscreenDetection, isFullscreenActive } from './fullscreenDetector.js'
import {
  syncClipboardMonitoring,
  stopClipboardMonitoring,
  notifySystemSuspendOrLock,
  notifySystemWakeOrUnlock
} from './clipboardManager.js'
import { initSystemMonitor, stopSystemMonitoring } from './systemMonitor.js'
import { getAppSettings, syncOpenAtLogin } from './settingsStore.js'
import { initToggleHotkey, stopToggleHotkey } from './hotkeyManager.js'

process.on('uncaughtException', (err) => {
  bootLog('FATAL', `uncaughtException: ${err?.stack || err}`)
  console.error('[Main] uncaughtException:', err)
})

process.on('unhandledRejection', (reason) => {
  bootLog('FATAL', `unhandledRejection: ${reason?.stack || reason}`)
  console.error('[Main] unhandledRejection:', reason)
})

const isAutostartLaunch = process.argv.includes('--autostart')

function isDisplayValid(display) {
  return Boolean(
    display?.bounds?.width > 0 &&
      display?.bounds?.height > 0 &&
      display?.workAreaSize?.width > 0 &&
      display?.workAreaSize?.height > 0
  )
}

async function waitForValidPrimaryDisplay(maxWaitMs = 1500) {
  try {
    const immediate = screen.getPrimaryDisplay()
    if (isDisplayValid(immediate)) {
      return immediate
    }
  } catch {}

  const start = Date.now()
  while (Date.now() - start < maxWaitMs) {
    await new Promise((r) => setTimeout(r, 50))
    try {
      const display = screen.getPrimaryDisplay()
      if (isDisplayValid(display)) {
        return display
      }
    } catch {}
  }
  return null
}

let mainWindow = null
let deferredTimers = []
let postPaintScheduled = false
let isQuittingApp = false
let isScreenLocked = false
let wasSuspendedOrLocked = false
let lastWakeGreetingSentAt = 0
let wakeGreetingTimer = null
let resumeGreetingTimer = null
let osIdleTimer = null
let isSystemSleeping = false
const WAKE_GREETING_COOLDOWN_MS = 15000
const OS_SLEEP_THRESHOLD_SECONDS = 60
const OS_WAKE_ACTIVE_SECONDS = 2

function stopOsIdleWatcher() {
  if (osIdleTimer) {
    clearTimeout(osIdleTimer)
    osIdleTimer = null
  }
}

function emitCompanionIdleState(win, payload) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return
  try {
    win.webContents.send('companion:idle-state', payload)
  } catch {}
}

function startOsIdleWatcher(win) {
  stopOsIdleWatcher()
  if (isQuittingApp || !win || win.isDestroyed()) return

  const pollOnce = () => {
    if (isQuittingApp || !win || win.isDestroyed()) return

    let idleSeconds = 0
    try {
      idleSeconds = powerMonitor.getSystemIdleTime()
    } catch {}

    if (isScreenLocked) {
      if (isSystemSleeping) {
        isSystemSleeping = false
        emitCompanionIdleState(win, { sleeping: false, wokeFromSleep: false })
      }
      osIdleTimer = setTimeout(pollOnce, 1500)
      return
    }

    if (!isSystemSleeping && idleSeconds >= OS_SLEEP_THRESHOLD_SECONDS) {
      isSystemSleeping = true
      emitCompanionIdleState(win, { sleeping: true, wokeFromSleep: false })
    } else if (isSystemSleeping && idleSeconds < OS_WAKE_ACTIVE_SECONDS) {
      isSystemSleeping = false
      emitCompanionIdleState(win, { sleeping: false, wokeFromSleep: true })
    }

    const nextInterval =
      isSystemSleeping || idleSeconds >= OS_SLEEP_THRESHOLD_SECONDS - 5 ? 350 : 1500
    osIdleTimer = setTimeout(pollOnce, nextInterval)
  }

  osIdleTimer = setTimeout(pollOnce, 1500)
}

function clearWakeGreetingTimers() {
  if (wakeGreetingTimer) {
    clearTimeout(wakeGreetingTimer)
    wakeGreetingTimer = null
  }
  if (resumeGreetingTimer) {
    clearTimeout(resumeGreetingTimer)
    resumeGreetingTimer = null
  }
}

function dispatchWakeGreeting(reason = 'wake') {
  if (isQuittingApp || isScreenLocked || isFullscreenActive()) return
  const now = Date.now()
  if (now - lastWakeGreetingSentAt < WAKE_GREETING_COOLDOWN_MS) return
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents) return
  lastWakeGreetingSentAt = now
  wasSuspendedOrLocked = false
  bootLog('Greeting', `Dispatching island:show-greeting (${reason})`)
  try {
    mainWindow.webContents.send('island:show-greeting', { reason })
  } catch {}
}

/**
 * Staggers all non-paint initialization strictly AFTER `window-shown` (first paint)
 * so the island notch appears immediately on cold launch & Windows --autostart.
 */
function schedulePostPaintTasks(win) {
  if (postPaintScheduled || !win || win.isDestroyed() || isQuittingApp) return
  postPaintScheduled = true
  logStartup('post-paint tasks scheduled')

  // +50ms after first paint: Windows System Tray & Global Hotkey
  const tTray = setTimeout(() => {
    if (isQuittingApp || !win || win.isDestroyed()) return
    try {
      initTray()
      bootLog('Milestone', 'tray-ready')
    } catch (err) {
      bootLog('Tray', `initTray error: ${err?.stack || err}`)
    }
    try {
      initToggleHotkey(() => mainWindow)
    } catch (err) {
      bootLog('Hotkey', `initToggleHotkey error: ${err?.stack || err}`)
    }
  }, 50)

  // +250ms after first paint: media-bridge.exe
  const tMedia = setTimeout(() => {
    if (isQuittingApp || !win || win.isDestroyed()) return
    try {
      const proc = initMediaBridge(() => win)
      bootLog('Helpers', `media-bridge started=${Boolean(proc)}`)
    } catch (err) {
      bootLog('Helpers', `Failed to initialize media bridge: ${err?.stack || err}`)
      console.error('[Startup] Failed to initialize media bridge:', err)
    }
  }, 250)

  // +600ms after first paint: hardware-hud-helper.exe, fullscreen-detector.exe, system monitor
  const tHudFullscreen = setTimeout(() => {
    if (isQuittingApp || !win || win.isDestroyed()) return
    try {
      initHardwareHud(() => win)
      const fsProc = initFullscreenDetection(win)
      initSystemMonitor(() => win)
      bootLog('Helpers', `hardware-hud & fullscreen-detector started=${Boolean(fsProc)}`)
      bootLog('Milestone', 'helpers-started')
    } catch (err) {
      bootLog('Helpers', `Failed to initialize HUD/fullscreen helpers: ${err?.stack || err}`)
      console.error('[Startup] Failed to initialize HUD/fullscreen helpers:', err)
    }
  }, 600)

  // +1000ms after first paint: clipboardManager (+ clipboard-helper readiness)
  const tClipboard = setTimeout(() => {
    if (isQuittingApp || !win || win.isDestroyed()) return
    try {
      syncClipboardMonitoring(Boolean(getAppSettings().enabledModules?.clipboard))
      bootLog('Helpers', 'clipboard monitoring synced')
    } catch (err) {
      bootLog('Helpers', `Failed to sync clipboard monitoring: ${err?.stack || err}`)
    }
  }, 1000)

  // +1500ms after first paint: OS-wide 60s idle sleep + instant wake-wave watcher
  const tOsIdle = setTimeout(() => {
    if (isQuittingApp || !win || win.isDestroyed()) return
    startOsIdleWatcher(win)
  }, 1500)

  // +3500ms after first paint: non-blocking async startup registry check/repair
  const tStartupReg = setTimeout(() => {
    if (isQuittingApp) return
    try {
      const settings = getAppSettings()
      Promise.resolve(syncOpenAtLogin(settings.openAtLogin))
        .then(() => {
          bootLog('Milestone', 'startup-registry-verified')
        })
        .catch((err) => {
          bootLog('Startup', `syncOpenAtLogin boot error: ${err?.message || err}`)
        })
    } catch (err) {
      bootLog('Startup', `syncOpenAtLogin boot error: ${err?.message || err}`)
    }
  }, 3500)

  deferredTimers.push(tTray, tMedia, tHudFullscreen, tClipboard, tOsIdle, tStartupReg)
}

function clearPendingDeferredTimers() {
  isQuittingApp = true
  stopOsIdleWatcher()
  clearWakeGreetingTimers()
  for (const t of deferredTimers) {
    clearTimeout(t)
  }
  deferredTimers = []
}

// Enforce single instance lock
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  console.log('[Main] Another instance of Milu is already running. Exiting secondary process.')
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    logStartup('app.whenReady')
    initBootLog()
    bootLog('Milestone', 'app-ready')

    if (process.platform === 'win32') {
      app.setAppUserModelId('com.milu.productivityisland')
    }

    // Wait briefly ONLY on --autostart AND only if DWM hasn't reported a valid primary display yet
    if (isAutostartLaunch) {
      try {
        const currentDisplay = screen.getPrimaryDisplay()
        if (!isDisplayValid(currentDisplay)) {
          bootLog('Startup', 'Detected --autostart launch with invalid display; waiting for DWM')
          await waitForValidPrimaryDisplay(1500)
        }
      } catch {
        await waitForValidPrimaryDisplay(1500)
      }
    }

    // Register lightweight IPC handlers first (zero eager loading of heavy converter deps / COM)
    registerIpcHandlers(ipcMain, () => mainWindow)

    let didHandleWindowShown = false
    const handleWindowShown = (win) => {
      if (didHandleWindowShown) return
      didHandleWindowShown = true
      logStartup('island window shown')
      bootLog('Milestone', 'window-shown')
      schedulePostPaintTasks(win || mainWindow)
    }

    // Create and show Main Island Window immediately (window-first boot)
    mainWindow = createIslandWindow({ onWindowShown: handleWindowShown })
    logStartup('island window created')
    bootLog('Milestone', 'window-created')

    // Safety fallback ONLY if ready-to-show was suppressed (e.g., launched over active fullscreen)
    const fallbackTimer = setTimeout(() => {
      if (!didHandleWindowShown && mainWindow && !mainWindow.isDestroyed()) {
        bootLog('Window', 'ready-to-show suppressed/delayed; running post-paint tasks via 5000ms fallback')
        schedulePostPaintTasks(mainWindow)
      }
    }, 5000)
    deferredTimers.push(fallbackTimer)

    // System sleep / lock / resume / unlock monitoring:
    powerMonitor.on('suspend', () => {
      wasSuspendedOrLocked = true
      if (isSystemSleeping) {
        isSystemSleeping = false
        emitCompanionIdleState(mainWindow, { sleeping: false, wokeFromSleep: false })
      }
      clearWakeGreetingTimers()
      notifySystemSuspendOrLock()
      bootLog('Power', 'System suspend -> clipboard wake guard armed')
    })

    powerMonitor.on('lock-screen', () => {
      isScreenLocked = true
      wasSuspendedOrLocked = true
      if (isSystemSleeping) {
        isSystemSleeping = false
        emitCompanionIdleState(mainWindow, { sleeping: false, wokeFromSleep: false })
      }
      setSystemScreenLocked(true)
      clearWakeGreetingTimers()
      notifySystemSuspendOrLock()
      bootLog('Power', 'Screen locked -> clipboard wake guard armed')
    })

    powerMonitor.on('unlock-screen', () => {
      isScreenLocked = false
      setSystemScreenLocked(false)
      notifySystemWakeOrUnlock()
      clearWakeGreetingTimers()
      bootLog('Power', `Screen unlocked (wasSuspendedOrLocked=${wasSuspendedOrLocked})`)
      if (wasSuspendedOrLocked) {
        wakeGreetingTimer = setTimeout(() => {
          wakeGreetingTimer = null
          if (!isScreenLocked && wasSuspendedOrLocked) {
            dispatchWakeGreeting('unlock')
          }
        }, 900)
      }
    })

    powerMonitor.on('resume', () => {
      notifySystemWakeOrUnlock()
      if (resumeGreetingTimer) {
        clearTimeout(resumeGreetingTimer)
      }
      bootLog('Power', `System resume (isScreenLocked=${isScreenLocked}, wasSuspendedOrLocked=${wasSuspendedOrLocked})`)
      resumeGreetingTimer = setTimeout(() => {
        resumeGreetingTimer = null
        if (!isScreenLocked && wasSuspendedOrLocked) {
          dispatchWakeGreeting('resume')
        }
      }, 1500)
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        postPaintScheduled = false
        didHandleWindowShown = false
        mainWindow = createIslandWindow({ onWindowShown: handleWindowShown })
      }
    })
  })

  const handleQuitCleanup = () => {
    clearPendingDeferredTimers()
    stopOsIdleWatcher()
    try {
      destroyTray()
    } catch {}
    try {
      stopMediaBridge()
    } catch {}
    try {
      stopHardwareHud()
    } catch {}
    try {
      stopClipboardMonitoring()
    } catch {}
    try {
      stopSystemMonitoring(true)
    } catch {}
    try {
      stopToggleHotkey()
    } catch {}
  }

  app.on('before-quit', handleQuitCleanup)
  app.on('will-quit', handleQuitCleanup)

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
