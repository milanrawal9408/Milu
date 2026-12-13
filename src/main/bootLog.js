import fs from 'fs'
import path from 'path'
import { app } from 'electron'

export const BOOT_T0 = Date.now()
const BOOT_T0_ISO = new Date(BOOT_T0).toISOString()

const MAX_LOG_BYTES = 20 * 1024
let initialized = false
let logFilePath = null
let currentBytes = 0
let overflowLogged = false

export function getBootElapsedMs() {
  return Math.max(0, Date.now() - BOOT_T0)
}

function formatElapsedTag(elapsedMs = getBootElapsedMs()) {
  return `+${String(Math.max(0, Math.round(elapsedMs))).padStart(4, '0')}ms`
}

export function getBootLogPath() {
  if (!logFilePath) {
    try {
      logFilePath = path.join(app.getPath('userData'), 'milu-boot.log')
    } catch {
      return null
    }
  }
  return logFilePath
}

/**
 * Initializes the fresh per-launch boot log file at `<userData>/milu-boot.log`.
 * Overwrites any previous log so file size stays bounded (< 20 KB).
 */
export function initBootLog() {
  if (initialized) return getBootLogPath()
  initialized = true
  const filePath = getBootLogPath()
  if (!filePath) return null

  try {
    const dir = path.dirname(filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    const header =
      `=== Milu Boot Log (${BOOT_T0_ISO}) ===\n` +
      `isPackaged=${app.isPackaged} | platform=${process.platform} | arch=${process.arch} | version=${app.getVersion()}\n` +
      `execPath=${process.execPath}\n` +
      `cwd=${process.cwd()}\n` +
      `argv=${JSON.stringify(process.argv)}\n` +
      `------------------------------------------------------------\n` +
      `[${formatElapsedTag(0)}] [${BOOT_T0_ISO}] [Milestone] main-entry\n`

    fs.writeFileSync(filePath, header, 'utf8')
    currentBytes = Buffer.byteLength(header, 'utf8')
    overflowLogged = false
  } catch (err) {
    console.error('[BootLog] Failed to initialize boot log:', err)
  }
  return filePath
}

/**
 * Appends a single timestamped + elapsed-ms line to `milu-boot.log` (bounded to 20 KB).
 * Safe to call even before `initBootLog()` completes.
 */
export function bootLog(tag, message) {
  const text = typeof message === 'string' ? message : JSON.stringify(message)
  const line = `[${formatElapsedTag()}] [${new Date().toISOString()}] [${tag}] ${text}\n`

  try {
    if (!initialized) {
      initBootLog()
    }
    const filePath = getBootLogPath()
    if (!filePath) return

    const lineBytes = Buffer.byteLength(line, 'utf8')
    if (currentBytes + lineBytes <= MAX_LOG_BYTES) {
      fs.appendFileSync(filePath, line, 'utf8')
      currentBytes += lineBytes
    } else if (!overflowLogged) {
      overflowLogged = true
      fs.appendFileSync(
        filePath,
        `[${formatElapsedTag()}] [${new Date().toISOString()}] [BootLog] Log cap (20 KB) reached.\n`,
        'utf8'
      )
    }
  } catch {
    // Never throw from logging
  }
}
