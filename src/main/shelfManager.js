import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import { app, dialog, nativeImage, shell } from 'electron'
import { bootLog } from './bootLog.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const MAX_PATH_LENGTH = 1024
const MAX_INSPECT_BATCH = 60
const MAX_THUMBNAIL_SOURCE_BYTES = 15 * 1024 * 1024 // 15 MB safety cap
const THUMBNAIL_MAX_DIM = 64

// Image formats safe for fast nativeImage thumbnail downscaling
const THUMBNAIL_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])

// Executable / script formats that must never be auto-executed from renderer input;
// opening these reveals them safely in Windows Explorer instead.
const EXECUTABLE_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.msp',
  '.ps1',
  '.vbs',
  '.vbe',
  '.jse',
  '.wsf',
  '.wsh',
  '.scr',
  '.pif',
  '.reg',
  '.hta',
  '.cpl'
])

// Session allowlist of normalized file paths explicitly picked or loaded into the shelf
const registeredPaths = new Set()

function toRegistryKey(filePath) {
  return process.platform === 'win32' ? filePath.toLowerCase() : filePath
}

export function normalizeValidFilePath(rawPath) {
  if (typeof rawPath !== 'string') return null
  const trimmed = rawPath.trim()
  if (!trimmed || trimmed.length > MAX_PATH_LENGTH || trimmed.includes('\0')) {
    return null
  }
  // Reject URI schemes (http:, file:, javascript:, etc.) while allowing Windows drive letters (C:\...)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]+:\/\//.test(trimmed)) {
    return null
  }
  const normalized = path.normalize(trimmed)
  if (!path.isAbsolute(normalized)) {
    return null
  }
  return normalized
}

export function isShelfPathRegistered(rawPath) {
  const normalized = normalizeValidFilePath(rawPath)
  if (!normalized) return false
  return registeredPaths.has(toRegistryKey(normalized))
}

function generateSafeThumbnail(filePath, extLower, sizeBytes) {
  if (!THUMBNAIL_EXTENSIONS.has(extLower)) return null
  if (typeof sizeBytes !== 'number' || sizeBytes <= 0 || sizeBytes > MAX_THUMBNAIL_SOURCE_BYTES) {
    return null
  }
  try {
    const img = nativeImage.createFromPath(filePath)
    if (!img || img.isEmpty()) return null
    const { width, height } = img.getSize()
    if (!width || !height) return null

    const resized =
      width >= height
        ? img.resize({ width: Math.min(width, THUMBNAIL_MAX_DIM), quality: 'good' })
        : img.resize({ height: Math.min(height, THUMBNAIL_MAX_DIM), quality: 'good' })

    if (!resized || resized.isEmpty()) return null
    return resized.toDataURL()
  } catch {
    return null
  }
}

async function inspectSingleFile(rawPath) {
  const normalized = normalizeValidFilePath(rawPath)
  if (!normalized) return null

  registeredPaths.add(toRegistryKey(normalized))

  const baseName = path.basename(normalized) || normalized
  const extWithDot = path.extname(normalized).toLowerCase()
  const ext = extWithDot.replace(/^\./, '')
  const isExecutable = EXECUTABLE_EXTENSIONS.has(extWithDot)

  try {
    const stat = await fs.promises.stat(normalized)
    const isDirectory = stat.isDirectory()
    const isFile = stat.isFile()
    const sizeBytes = isFile ? stat.size : null
    const thumbnail = isFile ? generateSafeThumbnail(normalized, extWithDot, sizeBytes) : null

    return {
      path: normalized,
      name: baseName,
      ext: isDirectory ? 'folder' : ext,
      sizeBytes,
      isDirectory,
      exists: true,
      isExecutable: !isDirectory && isExecutable,
      thumbnail
    }
  } catch {
    return {
      path: normalized,
      name: baseName,
      ext,
      sizeBytes: null,
      isDirectory: false,
      exists: false,
      isExecutable,
      thumbnail: null
    }
  }
}

export async function inspectShelfFiles(rawPaths) {
  if (!Array.isArray(rawPaths)) {
    return { success: false, files: [], error: 'Expected an array of file paths' }
  }

  const batch = rawPaths.slice(0, MAX_INSPECT_BATCH)
  const settled = await Promise.all(batch.map((p) => inspectSingleFile(p)))
  const files = settled.filter(Boolean)

  return { success: true, files }
}

export async function pickShelfFiles(win) {
  const parentWin = win && !win.isDestroyed() ? win : undefined
  const result = await dialog.showOpenDialog(parentWin, {
    title: 'Add files to Milu Shelf',
    properties: ['openFile', 'multiSelections']
  })

  if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
    return { canceled: true, files: [] }
  }

  const inspected = await inspectShelfFiles(result.filePaths)
  return {
    canceled: false,
    files: inspected.files
  }
}

export async function pickShelfFolders(win) {
  const parentWin = win && !win.isDestroyed() ? win : undefined
  const result = await dialog.showOpenDialog(parentWin, {
    title: 'Add folders to Milu Shelf',
    properties: ['openDirectory', 'multiSelections']
  })

  if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
    return { canceled: true, files: [] }
  }

  const inspected = await inspectShelfFiles(result.filePaths)
  return {
    canceled: false,
    files: inspected.files
  }
}

export async function openShelfFile(rawPath) {
  const normalized = normalizeValidFilePath(rawPath)
  if (!normalized) {
    return { success: false, code: 'INVALID_PATH', error: 'Invalid file path' }
  }

  if (!registeredPaths.has(toRegistryKey(normalized))) {
    return { success: false, code: 'UNREGISTERED', error: 'File is not registered on the shelf' }
  }

  let stat
  try {
    stat = await fs.promises.stat(normalized)
  } catch {
    return {
      success: false,
      code: 'NOT_FOUND',
      error: 'File was moved or deleted'
    }
  }

  const extWithDot = path.extname(normalized).toLowerCase()
  if (stat.isFile() && EXECUTABLE_EXTENSIONS.has(extWithDot)) {
    shell.showItemInFolder(normalized)
    return {
      success: true,
      action: 'revealed',
      message: 'Shown in Explorer for safety'
    }
  }

  const errorMessage = await shell.openPath(normalized)
  if (errorMessage) {
    return {
      success: false,
      code: 'OPEN_FAILED',
      error: errorMessage
    }
  }

  return { success: true, action: 'opened' }
}

export async function revealShelfFile(rawPath) {
  const normalized = normalizeValidFilePath(rawPath)
  if (!normalized) {
    return { success: false, code: 'INVALID_PATH', error: 'Invalid file path' }
  }

  if (!registeredPaths.has(toRegistryKey(normalized))) {
    return { success: false, code: 'UNREGISTERED', error: 'File is not registered on the shelf' }
  }

  try {
    await fs.promises.stat(normalized)
  } catch {
    return {
      success: false,
      code: 'NOT_FOUND',
      error: 'File was moved or deleted'
    }
  }

  shell.showItemInFolder(normalized)
  return { success: true, action: 'revealed' }
}

function resolveClipboardHelperPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'resources', 'clipboard-helper.exe'),
    path.join(process.resourcesPath || '', 'clipboard-helper.exe'),
    path.join(app.getAppPath(), 'resources/clipboard-helper.exe'),
    path.join(__dirname, '../../resources/clipboard-helper.exe')
  ]
  if (!app.isPackaged) {
    candidates.push(path.join(process.cwd(), 'resources/clipboard-helper.exe'))
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null
}

function invokeClipboardHelper(exePath, validPaths) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      resolve(result)
    }

    let child
    try {
      child = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      })
    } catch (err) {
      bootLog('ShelfManager', `Failed to spawn clipboard helper (${exePath}): ${err?.message || err}`)
      finish({ success: false, code: 'SPAWN_FAILED', error: err?.message || 'Failed to launch clipboard helper' })
      return
    }

    const timeoutId = setTimeout(() => {
      try {
        child.kill()
      } catch {}
      finish({ success: false, code: 'TIMEOUT', error: 'Clipboard operation timed out' })
    }, 5000)

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
    })

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
    })

    child.on('error', (err) => {
      finish({ success: false, code: 'HELPER_ERROR', error: err?.message || 'Clipboard helper error' })
    })

    child.on('close', (code) => {
      const trimmed = stdout.trim()
      if (trimmed) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && parsed.ok) {
            finish({ success: true, count: parsed.count || validPaths.length })
            return
          }
          finish({
            success: false,
            code: parsed?.code || 'COPY_FAILED',
            error: parsed?.error || 'Could not copy to clipboard'
          })
          return
        } catch {}
      }
      finish({
        success: false,
        code: 'COPY_FAILED',
        error: stderr.trim() || `Clipboard helper exited with code ${code}`
      })
    })

    try {
      child.stdin.write(validPaths.join('\n') + '\n', 'utf8')
      child.stdin.end()
    } catch (err) {
      finish({ success: false, code: 'STDIN_FAILED', error: err?.message || 'Failed to pass paths to clipboard helper' })
    }
  })
}

export async function copyShelfFiles(rawInput) {
  if (process.platform !== 'win32') {
    return { success: false, code: 'UNSUPPORTED_PLATFORM', error: 'File clipboard copy is supported on Windows' }
  }

  const rawList = Array.isArray(rawInput) ? rawInput : [rawInput]
  if (rawList.length === 0) {
    return { success: false, code: 'INVALID_PATH', error: 'No files provided to copy' }
  }

  const validPaths = []
  const missingPaths = []
  const inaccessiblePaths = []
  const seen = new Set()

  for (const rawPath of rawList.slice(0, MAX_INSPECT_BATCH)) {
    const normalized = normalizeValidFilePath(rawPath)
    if (!normalized) {
      return { success: false, code: 'INVALID_PATH', error: 'Invalid file path' }
    }

    const regKey = toRegistryKey(normalized)
    if (!registeredPaths.has(regKey)) {
      return { success: false, code: 'UNREGISTERED', error: 'File is not registered on the shelf' }
    }

    if (seen.has(regKey)) continue
    seen.add(regKey)

    try {
      const stat = await fs.promises.stat(normalized)
      if (!stat.isFile() && !stat.isDirectory()) {
        inaccessiblePaths.push(normalized)
        continue
      }
      await fs.promises.access(normalized, fs.constants.R_OK)
    } catch (err) {
      const errCode = err?.code
      if (errCode === 'ENOENT' || errCode === 'ENOTDIR') {
        missingPaths.push(normalized)
      } else {
        inaccessiblePaths.push(normalized)
      }
      continue
    }

    validPaths.push(normalized)
  }

  if (validPaths.length === 0) {
    if (missingPaths.length > 0) {
      return {
        success: false,
        code: 'NOT_FOUND',
        error: missingPaths.length === 1 ? 'File was moved or deleted' : 'Selected files were moved or deleted',
        missingPaths,
        inaccessiblePaths
      }
    }
    if (inaccessiblePaths.length > 0) {
      return {
        success: false,
        code: 'INACCESSIBLE',
        error: 'File is inaccessible',
        missingPaths,
        inaccessiblePaths
      }
    }
    return { success: false, code: 'NOT_FOUND', error: 'No valid files found to copy' }
  }

  const helperPath = resolveClipboardHelperPath()
  if (!helperPath) {
    return { success: false, code: 'HELPER_MISSING', error: 'Clipboard helper executable not found' }
  }

  const helperRes = await invokeClipboardHelper(helperPath, validPaths)
  return {
    ...helperRes,
    missingPaths,
    inaccessiblePaths
  }
}
