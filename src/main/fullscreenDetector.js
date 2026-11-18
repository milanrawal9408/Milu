import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'
import { isGreetingPlayed, resetIslandExpandedState } from './ipc/index.js'
import { getAppSettings } from './settingsStore.js'
import { applyIslandAlwaysOnTop } from './window.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const MAX_DETECTOR_RESTARTS = 5
const DETECTOR_RESTART_BASE_DELAY_MS = 1500
const DETECTOR_RESTART_MAX_DELAY_MS = 30000
const DETECTOR_HEALTHY_UPTIME_MS = 60000

let isHiddenByFullscreen = false

/**
 * Returns whether Milu is currently suppressed/hidden by an external full-screen application.
 * @returns {boolean}
 */
export function isFullscreenActive() {
  return isHiddenByFullscreen
}

/**
 * Parses a detector stdout line of the form "1|details", "0|details", "1", or "0".
 * @param {string} rawLine
 * @returns {{ state: '1' | '0', details: string } | null}
 */
export function parseDetectorLine(rawLine) {
  const trimmed = (rawLine || '').trim()
  if (!trimmed) return null
  if (trimmed === '1' || trimmed.startsWith('1|')) {
    return { state: '1', details: trimmed.length > 2 ? trimmed.slice(2) : '' }
  }
  if (trimmed === '0' || trimmed.startsWith('0|')) {
    return { state: '0', details: trimmed.length > 2 ? trimmed.slice(2) : '' }
  }
  return null
}

/**
 * Initializes native Windows event-hook based full-screen application detection.
 * Automatically hides Milu when another application enters confirmed full screen,
 * and restores it via showInactive() when returning to the desktop.
 * @param {import('electron').BrowserWindow} win
 */
export function initFullscreenDetection(win) {
  if (process.platform !== 'win32') return null

  const candidates = [
    path.join(process.cwd(), 'resources/fullscreen-detector.exe'),
    path.join(app.getAppPath(), 'resources/fullscreen-detector.exe'),
    path.join(process.resourcesPath, 'resources', 'fullscreen-detector.exe'),
    path.join(process.resourcesPath, 'fullscreen-detector.exe'),
    path.join(__dirname, '../../resources/fullscreen-detector.exe')
  ]

  const exePath = candidates.find((p) => fs.existsSync(p))

  if (!exePath) {
    console.warn('[FullscreenDetector] Helper binary not found in candidate paths:', candidates)
    return null
  }

  let hwndArg = '0'
  try {
    const handle = win.getNativeWindowHandle()
    hwndArg =
      handle.length === 8 ? handle.readBigInt64LE(0).toString() : handle.readInt32LE(0).toString()
  } catch (err) {
    console.warn('[FullscreenDetector] Could not read native window handle:', err)
  }

  isHiddenByFullscreen = false
  let isShuttingDown = false
  let hasShownOnce = Boolean(win && !win.isDestroyed() && win.isVisible())
  let restartCount = 0
  let restartTimer = null
  let healthyUptimeTimer = null
  let currentDetector = null

  const clearHealthyUptimeTimer = () => {
    if (healthyUptimeTimer) {
      clearTimeout(healthyUptimeTimer)
      healthyUptimeTimer = null
    }
  }

  win.on('show', () => {
    hasShownOnce = true
  })

  const logDiagnostics = (event, reason) => {
    try {
      const isVisible = win && !win.isDestroyed() ? win.isVisible() : false
      const bounds = win && !win.isDestroyed() ? win.getBounds() : null
      console.log(
        `[FullscreenDetector][Diagnostics] ${event} | Reason: ${reason} | Visible: ${isVisible} | HiddenState: ${isHiddenByFullscreen} | Bounds: ${JSON.stringify(bounds)} | HWND: ${hwndArg}`
      )
    } catch (e) {
      console.warn('[FullscreenDetector] Error logging diagnostics:', e)
    }
  }

  const restoreMilu = (reason) => {
    if (!win || win.isDestroyed() || isShuttingDown) return
    isHiddenByFullscreen = false
    logDiagnostics('RESTORE', reason)

    // Restore without stealing focus
    win.showInactive()
    // Respect user's alwaysOnTop preference from settings.json (with screen-saver band + moveTop)
    applyIslandAlwaysOnTop(win, Boolean(getAppSettings().alwaysOnTop))

    // Force compositor invalidation for transparent window DWM surface
    if (win.webContents) {
      try {
        win.webContents.invalidate?.()
      } catch {}
      if (!isGreetingPlayed()) {
        win.webContents.send('greeting:trigger-delayed')
      }
    }
  }

  const hideMilu = (reason) => {
    if (!win || win.isDestroyed() || isShuttingDown) return
    isHiddenByFullscreen = true
    logDiagnostics('HIDE', reason)
    // Collapse any hover-expanded panel & restore click-through before hiding
    resetIslandExpandedState(win)
    win.hide()
  }

  const scheduleRestart = (exitCode) => {
    if (isShuttingDown || !win || win.isDestroyed()) return
    if (restartCount >= MAX_DETECTOR_RESTARTS) {
      console.warn(
        `[FullscreenDetector] Max restarts (${MAX_DETECTOR_RESTARTS}) reached after exit code ${exitCode}; keeping Milu visible.`
      )
      return
    }
    if (restartTimer) return
    const delayMs = Math.min(
      DETECTOR_RESTART_MAX_DELAY_MS,
      DETECTOR_RESTART_BASE_DELAY_MS * Math.pow(2, restartCount)
    )
    restartCount += 1
    restartTimer = setTimeout(() => {
      restartTimer = null
      if (!isShuttingDown && win && !win.isDestroyed()) {
        console.log(
          `[FullscreenDetector] Respawning detector (attempt ${restartCount}/${MAX_DETECTOR_RESTARTS}, backoff ${delayMs}ms)`
        )
        spawnDetector()
      }
    }, delayMs)
  }

  const spawnDetector = () => {
    clearHealthyUptimeTimer()
    console.log(`[FullscreenDetector] Spawning detector: ${exePath} with Milu HWND: ${hwndArg}`)

    const proc = spawn(exePath, [hwndArg], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })
    currentDetector = proc

    // Reset restart budget once the helper stays running cleanly for 60s
    healthyUptimeTimer = setTimeout(() => {
      healthyUptimeTimer = null
      if (!isShuttingDown && proc === currentDetector && proc.exitCode === null && !proc.killed) {
        if (restartCount > 0) {
          console.log('[FullscreenDetector] Helper healthy for 60s; resetting restart count to 0')
          restartCount = 0
        }
      }
    }, DETECTOR_HEALTHY_UPTIME_MS)

    let stdoutBuffer = ''
    proc.stdout.on('data', (chunk) => {
      if (proc !== currentDetector || isShuttingDown || !win || win.isDestroyed()) return
      stdoutBuffer += chunk.toString()
      const parts = stdoutBuffer.split(/\r?\n/)
      stdoutBuffer = parts.pop() || ''

      for (const rawLine of parts) {
        const parsed = parseDetectorLine(rawLine)
        if (!parsed) continue

        if (parsed.state === '1') {
          if (!isHiddenByFullscreen) {
            const reason = parsed.details
              ? `Confirmed fullscreen (${parsed.details})`
              : 'External genuine fullscreen app detected on monitor'
            hideMilu(reason)
          }
        } else if (parsed.state === '0') {
          if (isHiddenByFullscreen || (hasShownOnce && !win.isVisible() && !win.isMinimized())) {
            const reason = parsed.details
              ? `Fullscreen ended (${parsed.details})`
              : 'External fullscreen app exited or switched to non-fullscreen window'
            restoreMilu(reason)
          }
        }
      }
    })

    proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString().trim()
      if (msg) {
        console.warn(`[FullscreenDetector][stderr] ${msg}`)
      }
    })

    proc.on('error', (err) => {
      if (proc !== currentDetector) return
      clearHealthyUptimeTimer()
      console.warn('[FullscreenDetector] Error spawning detector process:', err)
      if (isHiddenByFullscreen) {
        restoreMilu('Detector process error fallback')
      }
    })

    proc.on('exit', (code) => {
      if (proc !== currentDetector) return
      clearHealthyUptimeTimer()
      console.log(`[FullscreenDetector] Detector process exited with code ${code}`)
      if (!isShuttingDown) {
        if (isHiddenByFullscreen || (hasShownOnce && !win.isVisible() && !win.isMinimized())) {
          restoreMilu(`Detector process exited with code ${code}`)
        }
        scheduleRestart(code)
      }
    })

    return proc
  }

  spawnDetector()

  // Recovery watchdog: never hides Milu; guarantees Milu never stays trapped invisible
  // if the detector terminates or an external visibility anomaly occurs.
  const watchdogInterval = setInterval(() => {
    if (isShuttingDown || !win || win.isDestroyed()) {
      clearInterval(watchdogInterval)
      return
    }

    const detectorDead = !currentDetector || currentDetector.killed || currentDetector.exitCode !== null

    if (detectorDead) {
      if (isHiddenByFullscreen || (hasShownOnce && !win.isVisible() && !win.isMinimized())) {
        restoreMilu('Watchdog: detector process not running')
      }
      return
    }

    if (!isHiddenByFullscreen && hasShownOnce && !win.isVisible() && !win.isMinimized()) {
      restoreMilu('Watchdog: window became invisible while not suppressed by fullscreen')
      return
    }

    // Z-order self-healing: if Windows Snipping Tool or a DWM overlay demotes Milu's topmost
    // band behind a maximized window while win.isVisible() stays true, re-assert screen-saver
    // always-on-top + moveTop() without stealing focus (strictly respecting alwaysOnTop setting).
    if (
      !isHiddenByFullscreen &&
      hasShownOnce &&
      win.isVisible() &&
      !win.isMinimized() &&
      getAppSettings().alwaysOnTop === true
    ) {
      applyIslandAlwaysOnTop(win, true)
    }
  }, 2500)

  const cleanup = () => {
    isShuttingDown = true
    clearInterval(watchdogInterval)
    clearHealthyUptimeTimer()
    if (restartTimer) {
      clearTimeout(restartTimer)
      restartTimer = null
    }
    try {
      currentDetector?.kill()
    } catch {}
    currentDetector = null
  }

  win.on('closed', cleanup)
  app.on('before-quit', cleanup)

  return currentDetector
}
