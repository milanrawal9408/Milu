import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'
import { bootLog } from './bootLog.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export const DEFAULT_MEDIA_STATE = {
  hasMedia: false,
  sourceApp: '',
  title: '',
  artist: '',
  album: '',
  status: 'none',
  duration: 0,
  durationMs: 0,
  position: 0,
  positionMs: 0,
  playbackRate: 1.0,
  canPlay: false,
  canPause: false,
  canNext: false,
  canPrev: false,
  canSeek: false,
  artwork: null,
  isMuted: false,
  lastUpdatedTimeMs: 0
}

let bridgeProcess = null
let cachedState = { ...DEFAULT_MEDIA_STATE }
let stdoutBuffer = ''
let getWindowRef = null
let isQuitting = false

// Restart control to prevent infinite loops
let restartCount = 0
let lastRestartTime = 0
const MAX_RESTARTS_IN_WINDOW = 5
const RESTART_WINDOW_MS = 30000
let restartTimeout = null

const stateListeners = new Set()

/**
 * Resolves the path to media-bridge.exe across development and packaged environments.
 * @returns {string | null}
 */
export function resolveMediaBridgePath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'resources', 'media-bridge.exe'),
    path.join(process.resourcesPath || '', 'media-bridge.exe'),
    path.join(app.getAppPath(), 'resources/media-bridge.exe'),
    path.join(__dirname, '../../resources/media-bridge.exe')
  ]
  if (!app.isPackaged) {
    candidates.push(path.join(process.cwd(), 'resources/media-bridge.exe'))
  }

  const found = candidates.filter(Boolean).find((p) => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  })

  return found || null
}

/**
 * Broadcasts media state to all in-process listeners and the active BrowserWindow.
 * @param {object} state
 */
function broadcastState(state) {
  cachedState = state

  // Notify internal listeners
  for (const listener of stateListeners) {
    try {
      listener(cachedState)
    } catch (err) {
      console.warn('[MediaBridge] Listener error:', err)
    }
  }

  // Notify renderer window if available and ready
  if (getWindowRef) {
    try {
      const win = getWindowRef()
      if (win && !win.isDestroyed() && win.webContents) {
        win.webContents.send('media:state-changed', cachedState)
      }
    } catch (err) {
      console.warn('[MediaBridge] Error sending state to window:', err)
    }
  }
}

/**
 * Processes incoming stdout stream chunks from media-bridge.exe.
 * Handles partial and multiple JSON Lines in a single chunk safely.
 * @param {Buffer | string} chunk
 */
function handleStdoutChunk(chunk) {
  stdoutBuffer += chunk.toString('utf8')
  const lines = stdoutBuffer.split(/\r?\n/)

  // Retain the trailing incomplete line segment in the buffer
  stdoutBuffer = lines.pop()

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    try {
      const parsed = JSON.parse(line)
      if (typeof parsed === 'object' && parsed !== null && 'hasMedia' in parsed) {
        broadcastState(parsed)
      }
    } catch (err) {
      console.warn('[MediaBridge] Failed to parse JSON Line:', line.substring(0, 100), err.message)
    }
  }
}

/**
 * Starts the native media bridge process if not already running.
 */
function startBridgeProcess() {
  if (isQuitting) return
  if (bridgeProcess && !bridgeProcess.killed) {
    console.log('[MediaBridge] Helper process is already running.')
    return
  }

  const exePath = resolveMediaBridgePath()
  if (!exePath) {
    bootLog('MediaBridge', 'Helper binary not found')
    console.warn('[MediaBridge] Helper binary not found. Media integration disabled.')
    broadcastState({ ...DEFAULT_MEDIA_STATE })
    return
  }

  bootLog('MediaBridge', `Spawning helper: ${exePath}`)
  console.log(`[MediaBridge] Spawning native helper: ${exePath}`)

  try {
    bridgeProcess = spawn(exePath, [], {
      cwd: path.dirname(exePath),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
  } catch (err) {
    bootLog('MediaBridge', `Failed to spawn helper: ${err?.message || err}`)
    console.error('[MediaBridge] Failed to spawn helper process:', err)
    scheduleRestart()
    return
  }

  stdoutBuffer = ''

  bridgeProcess.stdout.on('data', handleStdoutChunk)

  bridgeProcess.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8').trim()
    if (text) {
      console.log(`[MediaBridge:stderr] ${text}`)
    }
  })

  bridgeProcess.on('error', (err) => {
    console.error('[MediaBridge] Process error:', err)
  })

  bridgeProcess.on('close', (code, signal) => {
    console.log(`[MediaBridge] Process closed with code ${code}, signal ${signal}`)
    bridgeProcess = null

    if (!isQuitting) {
      // Transition to empty state until helper reconnects
      broadcastState({ ...DEFAULT_MEDIA_STATE })
      scheduleRestart()
    }
  })
}

/**
 * Schedules a controlled restart of the helper with rate limiting and exponential backoff.
 */
function scheduleRestart() {
  if (isQuitting) return

  const now = Date.now()
  if (now - lastRestartTime > RESTART_WINDOW_MS) {
    restartCount = 0
    lastRestartTime = now
  }

  restartCount++

  if (restartCount > MAX_RESTARTS_IN_WINDOW) {
    console.error(`[MediaBridge] Exceeded ${MAX_RESTARTS_IN_WINDOW} restarts in ${RESTART_WINDOW_MS / 1000}s. Halting restart loop.`)
    return
  }

  const delayMs = Math.min(1000 * Math.pow(2, restartCount - 1), 10000)
  console.log(`[MediaBridge] Scheduling restart #${restartCount} in ${delayMs}ms...`)

  if (restartTimeout) clearTimeout(restartTimeout)
  restartTimeout = setTimeout(() => {
    startBridgeProcess()
  }, delayMs)
}

/**
 * Sends a raw text command to media-bridge.exe via stdin.
 * @param {string} commandStr
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export function sendBridgeCommand(commandStr) {
  if (!bridgeProcess || bridgeProcess.killed || !bridgeProcess.stdin || !bridgeProcess.stdin.writable) {
    return Promise.resolve({
      success: false,
      error: 'Media bridge process is not running or stdin is unavailable.'
    })
  }

  return new Promise((resolve) => {
    try {
      const sanitized = commandStr.replace(/[\r\n]/g, '').trim()
      bridgeProcess.stdin.write(sanitized + '\n', 'utf8', (err) => {
        if (err) {
          console.warn('[MediaBridge] Write error:', err)
          resolve({ success: false, error: err.message })
        } else {
          resolve({ success: true })
        }
      })
    } catch (err) {
      console.warn('[MediaBridge] Exception writing command:', err)
      resolve({ success: false, error: err.message })
    }
  })
}

/**
 * Initializes the media bridge system.
 * Idempotent: safe to call multiple times or across window recreations.
 * @param {() => (import('electron').BrowserWindow | null)} getWindow
 */
export function initMediaBridge(getWindow) {
  if (getWindow) {
    getWindowRef = getWindow
  }

  if (process.platform !== 'win32') {
    console.log('[MediaBridge] Non-Windows platform detected. Media bridge skipped.')
    return
  }

  if (!bridgeProcess || bridgeProcess.killed) {
    startBridgeProcess()
  }

  // Handle application shutdown cleanly
  const handleAppQuit = () => {
    stopMediaBridge()
  }

  app.once('before-quit', handleAppQuit)
  app.once('will-quit', handleAppQuit)
  return bridgeProcess
}

/**
 * Stops the media bridge process cleanly.
 */
export function stopMediaBridge() {
  isQuitting = true

  if (restartTimeout) {
    clearTimeout(restartTimeout)
    restartTimeout = null
  }

  if (bridgeProcess && !bridgeProcess.killed) {
    try {
      if (bridgeProcess.stdin && bridgeProcess.stdin.writable) {
        bridgeProcess.stdin.write('exit\n')
      }
    } catch { }

    const procToKill = bridgeProcess
    bridgeProcess = null

    // Give it a brief grace period to terminate cleanly, otherwise force kill
    setTimeout(() => {
      try {
        if (!procToKill.killed) {
          procToKill.kill()
        }
      } catch { }
    }, 200)
  }
}

/**
 * Returns the current cached media state.
 * @returns {object}
 */
export function getLatestMediaState() {
  return cachedState
}

/**
 * High-level control actions for IPC handlers.
 */
export const mediaActions = {
  play: () => sendBridgeCommand('play'),
  pause: () => sendBridgeCommand('pause'),
  toggle: () => sendBridgeCommand('toggle'),
  next: () => sendBridgeCommand('next'),
  prev: () => sendBridgeCommand('prev'),
  seek: (seconds) => {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
      return Promise.resolve({
        success: false,
        error: 'Invalid seek position. Must be a finite non-negative number.'
      })
    }
    return sendBridgeCommand(JSON.stringify({ command: 'seek', position: seconds }))
  }
}
