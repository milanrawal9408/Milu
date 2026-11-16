import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'
import { isGreetingPlayed } from './ipc/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let isHiddenByFullscreen = false

/**
 * Returns whether Milu is currently suppressed/hidden by an external full-screen application.
 * @returns {boolean}
 */
export function isFullscreenActive() {
  return isHiddenByFullscreen
}

/**
 * Initializes native Windows event-hook based full-screen application detection.
 * Automatically hides Milu when another application enters full screen,
 * and restores it via showInactive() when returning to the desktop.
 * @param {import('electron').BrowserWindow} win
 */
export function initFullscreenDetection(win) {
  if (process.platform !== 'win32') return null

  // Check multiple candidate locations for the helper binary (dev and prod)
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
    hwndArg = handle.length === 8 ? handle.readBigInt64LE(0).toString() : handle.readInt32LE(0).toString()
  } catch (err) {
    console.warn('[FullscreenDetector] Could not read native window handle:', err)
  }

  console.log(`[FullscreenDetector] Spawning detector: ${exePath} with Milu HWND: ${hwndArg}`)

  const detector = spawn(exePath, [hwndArg], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true
  })

  isHiddenByFullscreen = false

  const logDiagnostics = (event, reason) => {
    try {
      const isVisible = win && !win.isDestroyed() ? win.isVisible() : false
      const bounds = win && !win.isDestroyed() ? win.getBounds() : null
      console.log(`[FullscreenDetector][Diagnostics] ${event} | Reason: ${reason} | Visible: ${isVisible} | HiddenState: ${isHiddenByFullscreen} | Bounds: ${JSON.stringify(bounds)} | HWND: ${hwndArg}`)
    } catch (e) {
      console.warn('[FullscreenDetector] Error logging diagnostics:', e)
    }
  }

  const restoreMilu = (reason) => {
    if (!win || win.isDestroyed()) return
    isHiddenByFullscreen = false
    logDiagnostics('RESTORE', reason)

    // Restore without stealing focus
    win.showInactive()
    // Always re-assert floating topmost Z-order to prevent being covered by other windows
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
    if (!win || win.isDestroyed()) return
    isHiddenByFullscreen = true
    logDiagnostics('HIDE', reason)
    win.hide()
  }

  detector.stdout.on('data', (chunk) => {
    const text = chunk.toString()
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

    for (const line of lines) {
      if (!win || win.isDestroyed()) return

      if (line === '1') {
        if (!isHiddenByFullscreen) {
          hideMilu('External genuine fullscreen app detected on monitor')
        }
      } else if (line === '0') {
        if (isHiddenByFullscreen || !win.isVisible()) {
          restoreMilu('External fullscreen app exited or switched to non-fullscreen window')
        }
      }
    }
  })

  detector.on('error', (err) => {
    console.warn('[FullscreenDetector] Error spawning detector process:', err)
    if (isHiddenByFullscreen) {
      restoreMilu('Detector process error fallback')
    }
  })

  detector.on('exit', (code) => {
    console.log(`[FullscreenDetector] Detector process exited with code ${code}`)
    if (isHiddenByFullscreen) {
      restoreMilu(`Detector process exited with code ${code}`)
    }
  })

  // Stale-state watchdog timer: guarantees Milu never remains hidden if detector terminates or drops an event
  const watchdogInterval = setInterval(() => {
    if (!win || win.isDestroyed()) {
      clearInterval(watchdogInterval)
      return
    }

    if (detector.killed || detector.exitCode !== null) {
      if (isHiddenByFullscreen || !win.isVisible()) {
        restoreMilu('Watchdog: detector process terminated unexpectedly')
      }
    }
  }, 2500)

  win.on('closed', () => {
    clearInterval(watchdogInterval)
    try {
      detector.kill()
    } catch { }
  })

  app.on('before-quit', () => {
    clearInterval(watchdogInterval)
    try {
      detector.kill()
    } catch { }
  })

  return detector
}
