import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'
import { isGreetingPlayed } from './ipc/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const MAX_DETECTOR_RESTARTS = 5
const DETECTOR_RESTART_DELAY_MS = 1500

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
  let currentDetector = null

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
    // Re-assert floating topmost Z-order so Milu is not obscured behind active windows
    win.setAlwaysOnTop(true, 'floating')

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
    restartCount += 1
    restartTimer = setTimeout(() => {
      restartTimer = null
      if (!isShuttingDown && win && !win.isDestroyed()) {
        console.log(
          `[FullscreenDetector] Respawning detector (attempt ${restartCount}/${MAX_DETECTOR_RESTARTS})`
        )
        spawnDetector()
      }
    }, DETECTOR_RESTART_DELAY_MS)
  }

  const spawnDetector = () => {
    console.log(`[FullscreenDetector] Spawning detector: ${exePath} with Milu HWND: ${hwndArg}`)

    const proc = spawn(exePath, [hwndArg], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    })
    currentDetector = proc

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
      console.warn('[FullscreenDetector] Error spawning detector process:', err)
      if (isHiddenByFullscreen) {
        restoreMilu('Detector process error fallback')
      }
    })

    proc.on('exit', (code) => {
      if (proc !== currentDetector) return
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
    }
  }, 2500)

  const cleanup = () => {
    isShuttingDown = true
    clearInterval(watchdogInterval)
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
