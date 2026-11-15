import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'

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

  detector.stdout.on('data', (chunk) => {
    const text = chunk.toString()
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

    for (const line of lines) {
      if (!win || win.isDestroyed()) return

      if (line === '1') {
        if (!isHiddenByFullscreen) {
          isHiddenByFullscreen = true
          console.log('[FullscreenDetector] External full-screen app detected on monitor. Hiding Milu.')
          win.hide()
        }
      } else if (line === '0') {
        if (isHiddenByFullscreen) {
          isHiddenByFullscreen = false
          console.log('[FullscreenDetector] Full-screen app exited or switched. Restoring Milu.')
          win.showInactive()
          if (!win.isDestroyed() && win.webContents) {
            win.webContents.send('greeting:trigger-delayed')
          }
        }
      }
    }
  })

  detector.on('error', (err) => {
    console.warn('[FullscreenDetector] Error spawning detector process:', err)
  })

  detector.on('exit', (code) => {
    console.log(`[FullscreenDetector] Detector process exited with code ${code}`)
  })

  win.on('closed', () => {
    try {
      detector.kill()
    } catch { }
  })

  app.on('before-quit', () => {
    try {
      detector.kill()
    } catch { }
  })

  return detector
}
