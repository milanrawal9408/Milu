import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { app, clipboard, nativeImage, BrowserWindow, shell } from 'electron'

const POLL_INTERVAL_MS = 800
const MAX_UNPINNED_ITEMS = 50
const MAX_TEXT_LENGTH = 250000 // 250 KB character cap for fast local JSON persistence
const MAX_PREVIEW_LENGTH = 220
const MAX_TOAST_PREVIEW_LENGTH = 96
const MAX_DISK_IMAGE_PNG_BYTES = 12 * 1024 * 1024 // 12 MB safety ceiling for full-res disk PNG
const TILE_THUMB_WIDTH = 320
const TILE_THUMB_JPEG_QUALITY = 75
const TILE_THUMB_TINY_PNG_LIMIT = 16384 // Keep tiny images as crisp PNG; larger ones use JPEG 75
const TOAST_THUMB_EDGE = 64

let history = []
let isHistoryLoaded = false
let pollTimer = null
let isMonitoring = false
let isPaused = false
let lastClipboardSignature = null
let isSystemSuspendedOrLocked = false
let suppressUnchangedToastUntil = 0
let consecutiveEmptyPolls = 0
const WAKE_SUPPRESS_MS = 2500
const CONSECUTIVE_EMPTY_RESET_THRESHOLD = 3

function getHistoryFilePath() {
  return path.join(app.getPath('userData'), 'clipboard-history.json')
}

export function getClipboardImagesDirPath() {
  return path.join(app.getPath('userData'), 'clipboard-images')
}

function ensureImagesDir() {
  const dir = getClipboardImagesDirPath()
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  return dir
}

/**
 * Resolves a stored imageFile strictly inside userData/clipboard-images/.
 * Never accepts directory traversal or arbitrary paths.
 */
function resolveSafeImageFilePath(imageFile) {
  if (typeof imageFile !== 'string') return null
  const trimmed = imageFile.trim()
  if (!trimmed || trimmed.length > 160) return null
  const base = path.basename(trimmed)
  if (!base || base !== trimmed || !/^[a-zA-Z0-9._-]+\.png$/i.test(base)) {
    return null
  }
  const dir = path.resolve(getClipboardImagesDirPath())
  const resolved = path.resolve(dir, base)
  if (!resolved.startsWith(dir + path.sep)) return null
  return resolved
}

function deleteImageFileSafely(imageFile) {
  const fullPath = resolveSafeImageFilePath(imageFile)
  if (!fullPath) return
  try {
    fs.unlinkSync(fullPath)
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      console.warn('[ClipboardManager] Failed to delete image file:', fullPath, err?.message)
    }
  }
}

function writeImageFileSafely(imageFile, pngBuffer) {
  const fullPath = resolveSafeImageFilePath(imageFile)
  if (!fullPath || !Buffer.isBuffer(pngBuffer) || pngBuffer.length === 0) return false
  try {
    ensureImagesDir()
    fs.writeFileSync(fullPath, pngBuffer)
    return true
  } catch (err) {
    console.error('[ClipboardManager] Failed to write image file:', fullPath, err)
    return false
  }
}

function createTileThumbnailDataUrl(img, origPngBuffer = null) {
  if (!img || img.isEmpty()) return null
  try {
    const size = img.getSize()
    if (!size || size.width <= 0 || size.height <= 0) return null

    // Keep very small PNGs crisp as PNG without extra re-encoding loss
    if (
      size.width <= TILE_THUMB_WIDTH &&
      origPngBuffer &&
      origPngBuffer.length > 0 &&
      origPngBuffer.length <= TILE_THUMB_TINY_PNG_LIMIT
    ) {
      return `data:image/png;base64,${origPngBuffer.toString('base64')}`
    }

    const thumbImg =
      size.width > TILE_THUMB_WIDTH
        ? img.resize({ width: TILE_THUMB_WIDTH, quality: 'good' })
        : img

    const smallPng = thumbImg.toPNG()
    if (smallPng && smallPng.length > 0 && smallPng.length <= TILE_THUMB_TINY_PNG_LIMIT) {
      return `data:image/png;base64,${smallPng.toString('base64')}`
    }

    const jpegBuf = thumbImg.toJPEG(TILE_THUMB_JPEG_QUALITY)
    if (jpegBuf && jpegBuf.length > 0) {
      return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`
    }

    if (smallPng && smallPng.length > 0) {
      return `data:image/png;base64,${smallPng.toString('base64')}`
    }
    return null
  } catch {
    return null
  }
}

function hashText(text) {
  return crypto.createHash('sha256').update(`text:${text}`).digest('hex')
}

function hashImageBuffer(buf) {
  return crypto.createHash('sha256').update('img:').update(buf).digest('hex')
}

function makeTextPreview(text) {
  const collapsed = text.trim().replace(/\s+/g, ' ')
  if (collapsed.length <= MAX_PREVIEW_LENGTH) return collapsed
  return `${collapsed.slice(0, MAX_PREVIEW_LENGTH - 1)}…`
}

function sortHistory(items) {
  return [...items].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1
    }
    return (b.timestamp || 0) - (a.timestamp || 0)
  })
}

function enforceUnpinnedLimitWithEvictions(items) {
  const sorted = sortHistory(items)
  const pinned = []
  const unpinned = []
  for (const item of sorted) {
    if (item.pinned) pinned.push(item)
    else unpinned.push(item)
  }
  const keptUnpinned = unpinned.slice(0, MAX_UNPINNED_ITEMS)
  const evicted = unpinned.slice(MAX_UNPINNED_ITEMS)
  for (const ev of evicted) {
    if (ev.type === 'image' && ev.imageFile) {
      deleteImageFileSafely(ev.imageFile)
    }
  }
  return [...pinned, ...keptUnpinned]
}

function cleanupOrphanImageFiles(activeItems) {
  try {
    const dir = getClipboardImagesDirPath()
    if (!fs.existsSync(dir)) return
    const referenced = new Set()
    for (const item of activeItems) {
      if (item.type === 'image' && item.imageFile) {
        referenced.add(path.basename(item.imageFile))
      }
    }
    const entries = fs.readdirSync(dir)
    for (const name of entries) {
      if (!/^[a-zA-Z0-9._-]+\.png$/i.test(name)) continue
      if (!referenced.has(name)) {
        deleteImageFileSafely(name)
      }
    }
  } catch (err) {
    console.warn('[ClipboardManager] Orphan image cleanup warning:', err?.message)
  }
}

function sanitizeAndMigrateHistoryItem(raw) {
  if (!raw || typeof raw !== 'object') return { item: null, migrated: false }
  const type = raw.type === 'image' ? 'image' : raw.type === 'text' ? 'text' : null
  if (!type) return { item: null, migrated: false }

  const id =
    typeof raw.id === 'string' && raw.id.trim() && /^[a-zA-Z0-9._-]+$/.test(raw.id.trim())
      ? raw.id.trim()
      : crypto.randomUUID()
  const timestamp =
    typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
      ? raw.timestamp
      : Date.now()
  const pinned = Boolean(raw.pinned)

  if (type === 'text') {
    if (typeof raw.content !== 'string' || !raw.content.trim()) {
      return { item: null, migrated: false }
    }
    const preview =
      typeof raw.preview === 'string' && raw.preview ? raw.preview : makeTextPreview(raw.content)
    const hash = typeof raw.hash === 'string' && raw.hash ? raw.hash : hashText(raw.content)
    return {
      item: {
        id,
        type: 'text',
        content: raw.content,
        preview,
        timestamp,
        pinned,
        hash
      },
      migrated: false
    }
  }

  // Image item: supports both new disk-backed format (`imageFile` + thumbnail `content`)
  // and legacy inline base64 `content` (migrated transparently on startup).
  let migrated = false
  let imageFile =
    typeof raw.imageFile === 'string' && resolveSafeImageFilePath(raw.imageFile)
      ? path.basename(raw.imageFile.trim())
      : null
  let content =
    typeof raw.content === 'string' && raw.content.startsWith('data:image/') ? raw.content : null
  let width = typeof raw.width === 'number' && Number.isFinite(raw.width) ? raw.width : undefined
  let height = typeof raw.height === 'number' && Number.isFinite(raw.height) ? raw.height : undefined
  let hash = typeof raw.hash === 'string' && raw.hash ? raw.hash : ''

  // Backwards-compatible migration: legacy inline full data URL without imageFile on disk
  if (!imageFile && content) {
    try {
      const img = nativeImage.createFromDataURL(content)
      if (img && !img.isEmpty()) {
        const pngBuf = img.toPNG()
        if (pngBuf && pngBuf.length > 0) {
          const targetFile = `${id}.png`
          if (writeImageFileSafely(targetFile, pngBuf)) {
            imageFile = targetFile
            const size = img.getSize()
            if (!width && size?.width > 0) width = size.width
            if (!height && size?.height > 0) height = size.height
            if (!hash) hash = hashImageBuffer(pngBuf)
            const thumb = createTileThumbnailDataUrl(img, pngBuf)
            if (thumb) content = thumb
            migrated = true
          }
        }
      }
    } catch (err) {
      console.warn('[ClipboardManager] Legacy image migration failed for item:', id, err?.message)
    }
  }

  // If imageFile exists on disk but thumbnail content is missing, regenerate thumbnail
  if (imageFile && !content) {
    const fullPath = resolveSafeImageFilePath(imageFile)
    if (fullPath && fs.existsSync(fullPath)) {
      try {
        const img = nativeImage.createFromPath(fullPath)
        if (img && !img.isEmpty()) {
          const thumb = createTileThumbnailDataUrl(img)
          if (thumb) {
            content = thumb
            migrated = true
          }
          const size = img.getSize()
          if (!width && size?.width > 0) width = size.width
          if (!height && size?.height > 0) height = size.height
        }
      } catch {}
    }
  }

  if (!content && !imageFile) {
    return { item: null, migrated: false }
  }

  if (!hash) {
    hash = crypto.createHash('sha256').update(`imgref:${imageFile || content}`).digest('hex')
  }

  const preview =
    typeof raw.preview === 'string' && raw.preview
      ? raw.preview
      : width && height
        ? `Image (${width} × ${height})`
        : 'Image'

  const item = {
    id,
    type: 'image',
    content: content || '',
    preview,
    timestamp,
    pinned,
    hash
  }
  if (imageFile) item.imageFile = imageFile
  if (width) item.width = width
  if (height) item.height = height

  return { item, migrated }
}

function loadHistoryFromDisk() {
  if (isHistoryLoaded) return history
  isHistoryLoaded = true
  let didMigrate = false
  try {
    const filePath = getHistoryFilePath()
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const cleaned = []
        for (const entry of parsed) {
          const res = sanitizeAndMigrateHistoryItem(entry)
          if (res.migrated) didMigrate = true
          if (res.item) cleaned.push(res.item)
        }
        const beforeLimit = cleaned.length
        history = enforceUnpinnedLimitWithEvictions(cleaned)
        if (didMigrate || history.length !== beforeLimit) {
          saveHistoryToDisk()
        }
        cleanupOrphanImageFiles(history)
        return history
      }
    }
  } catch (err) {
    console.error('[ClipboardManager] Failed to read clipboard-history.json (starting empty):', err)
  }
  history = []
  cleanupOrphanImageFiles(history)
  return history
}

function saveHistoryToDisk() {
  try {
    const filePath = getHistoryFilePath()
    const dir = path.dirname(filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    fs.writeFileSync(filePath, JSON.stringify(history, null, 2), 'utf8')
    return true
  } catch (err) {
    console.error('[ClipboardManager] Failed to write clipboard-history.json:', err)
    return false
  }
}

function toPublicItems(items) {
  return items.map(({ hash: _hash, ...pub }) => pub)
}

function broadcastHistoryUpdated() {
  const payload = toPublicItems(history)
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents) {
      try {
        win.webContents.send('clipboard:history-updated', payload)
      } catch {}
    }
  }
}

function broadcastPauseChanged() {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents) {
      try {
        win.webContents.send('clipboard:pause-changed', isPaused)
      } catch {}
    }
  }
}

function makeToastThumbnail(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null
  try {
    const img = nativeImage.createFromDataURL(dataUrl)
    if (!img || img.isEmpty()) return dataUrl
    const size = img.getSize()
    if (!size || size.width <= 0 || size.height <= 0) return dataUrl
    if (size.width <= TOAST_THUMB_EDGE && size.height <= TOAST_THUMB_EDGE) {
      return dataUrl
    }
    const resized =
      size.width >= size.height
        ? img.resize({ width: TOAST_THUMB_EDGE, quality: 'good' })
        : img.resize({ height: TOAST_THUMB_EDGE, quality: 'good' })
    const pngBuf = resized.toPNG()
    if (!pngBuf || pngBuf.length === 0) return dataUrl
    return `data:image/png;base64,${pngBuf.toString('base64')}`
  } catch {
    return dataUrl
  }
}

function broadcastItemCopied(item) {
  if (!item || !isMonitoring || isPaused) return

  let preview = item.preview || ''
  if (item.type === 'text') {
    const collapsed = makeTextPreview(item.content)
    preview =
      collapsed.length <= MAX_TOAST_PREVIEW_LENGTH
        ? collapsed
        : `${collapsed.slice(0, MAX_TOAST_PREVIEW_LENGTH - 1)}…`
  }

  const payload = {
    id: item.id,
    type: item.type,
    preview,
    timestamp: item.timestamp
  }

  if (item.type === 'image') {
    payload.thumbnail = makeToastThumbnail(item.content)
    if (typeof item.width === 'number' && Number.isFinite(item.width)) {
      payload.width = item.width
    }
    if (typeof item.height === 'number' && Number.isFinite(item.height)) {
      payload.height = item.height
    }
  }

  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents) {
      try {
        win.webContents.send('clipboard:item-copied', payload)
      } catch {}
    }
  }
}

/**
 * Reads the current system clipboard safely and returns a normalized snapshot
 * or null if empty/unsupported/too large.
 */
function readCurrentClipboardSnapshot() {
  let formats = []
  try {
    formats = clipboard.availableFormats() || []
  } catch {
    formats = []
  }

  // Check text first if plain text is present
  let text = ''
  try {
    text = clipboard.readText()
  } catch {
    text = ''
  }

  if (typeof text === 'string' && text.trim().length > 0) {
    if (text.length > MAX_TEXT_LENGTH) return null
    const signature = hashText(text)
    return {
      type: 'text',
      content: text,
      preview: makeTextPreview(text),
      signature
    }
  }

  // Only decode bitmap image when clipboard actually advertises an image format (or formats list unavailable)
  const mayHaveImage =
    formats.length === 0 || formats.some((f) => typeof f === 'string' && f.startsWith('image/'))
  if (!mayHaveImage) return null

  try {
    const image = clipboard.readImage()
    if (!image || image.isEmpty()) return null

    const origSize = image.getSize()
    if (!origSize || origSize.width <= 0 || origSize.height <= 0) return null

    const pngBuf = image.toPNG()
    if (!pngBuf || pngBuf.length === 0 || pngBuf.length > MAX_DISK_IMAGE_PNG_BYTES) return null

    const signature = hashImageBuffer(pngBuf)
    const thumbnailDataUrl =
      createTileThumbnailDataUrl(image, pngBuf) ||
      `data:image/png;base64,${pngBuf.toString('base64')}`

    return {
      type: 'image',
      pngBuffer: pngBuf,
      content: thumbnailDataUrl,
      isThumbnail: true,
      preview: `Image (${origSize.width} × ${origSize.height})`,
      width: origSize.width,
      height: origSize.height,
      signature
    }
  } catch {
    return null
  }
}

function recordSnapshot(snapshot) {
  if (!snapshot) return false
  loadHistoryFromDisk()

  const existingIdx = history.findIndex(
    (item) => item.type === snapshot.type && item.hash === snapshot.signature
  )

  let recordedItem = null

  if (existingIdx !== -1) {
    const existing = history[existingIdx]
    const updated = {
      ...existing,
      timestamp: Date.now()
    }
    // Ensure disk file still exists for deduplicated image
    if (updated.type === 'image') {
      const existingPath = resolveSafeImageFilePath(updated.imageFile)
      if ((!existingPath || !fs.existsSync(existingPath)) && snapshot.pngBuffer) {
        const targetFile = updated.imageFile || `${updated.id}.png`
        if (writeImageFileSafely(targetFile, snapshot.pngBuffer)) {
          updated.imageFile = targetFile
        }
      }
    }
    recordedItem = updated
    const rest = history.filter((_, idx) => idx !== existingIdx)
    history = enforceUnpinnedLimitWithEvictions([updated, ...rest])
  } else {
    const id = crypto.randomUUID()
    const newItem = {
      id,
      type: snapshot.type,
      content: snapshot.content,
      preview: snapshot.preview,
      timestamp: Date.now(),
      pinned: false,
      hash: snapshot.signature
    }

    if (snapshot.type === 'image') {
      let pngBuf = Buffer.isBuffer(snapshot.pngBuffer) ? snapshot.pngBuffer : null
      let thumbContent = snapshot.content

      // Support callers passing an image data URL or raw pngBuffer without pre-built thumbnail
      if (!pngBuf && typeof snapshot.content === 'string' && snapshot.content.startsWith('data:image/')) {
        try {
          const decoded = nativeImage.createFromDataURL(snapshot.content)
          if (decoded && !decoded.isEmpty()) {
            pngBuf = decoded.toPNG()
            const lightThumb = createTileThumbnailDataUrl(decoded, pngBuf)
            if (lightThumb) thumbContent = lightThumb
          }
        } catch {}
      } else if (pngBuf && !snapshot.isThumbnail) {
        try {
          const decoded = nativeImage.createFromBuffer(pngBuf)
          if (decoded && !decoded.isEmpty()) {
            const lightThumb = createTileThumbnailDataUrl(decoded, pngBuf)
            if (lightThumb) thumbContent = lightThumb
          }
        } catch {}
      }

      if (pngBuf && pngBuf.length > 0) {
        const imageFile = `${id}.png`
        if (writeImageFileSafely(imageFile, pngBuf)) {
          newItem.imageFile = imageFile
        }
      }
      newItem.content = thumbContent
      if (typeof snapshot.width === 'number' && Number.isFinite(snapshot.width)) {
        newItem.width = snapshot.width
      }
      if (typeof snapshot.height === 'number' && Number.isFinite(snapshot.height)) {
        newItem.height = snapshot.height
      }
    }

    recordedItem = newItem
    history = enforceUnpinnedLimitWithEvictions([newItem, ...history])
  }

  saveHistoryToDisk()
  broadcastHistoryUpdated()
  broadcastItemCopied(recordedItem)
  return true
}

function pollClipboardOnce() {
  if (!isMonitoring || isPaused || isSystemSuspendedOrLocked) return
  try {
    const snapshot = readCurrentClipboardSnapshot()
    if (!snapshot) {
      // Do NOT clear lastClipboardSignature on transient empty/locked OS reads (e.g. sleep/wake).
      // Only reset after consecutive genuinely empty reads outside any wake suppression window.
      if (Date.now() >= suppressUnchangedToastUntil) {
        consecutiveEmptyPolls += 1
        if (consecutiveEmptyPolls >= CONSECUTIVE_EMPTY_RESET_THRESHOLD) {
          lastClipboardSignature = null
        }
      }
      return
    }
    consecutiveEmptyPolls = 0

    if (snapshot.signature === lastClipboardSignature) {
      return
    }

    // During post-wake/unlock stabilization window, silently drop if signature matches top history item
    if (Date.now() < suppressUnchangedToastUntil) {
      loadHistoryFromDisk()
      if (history.length > 0 && history[0].hash === snapshot.signature) {
        lastClipboardSignature = snapshot.signature
        return
      }
    }

    lastClipboardSignature = snapshot.signature
    recordSnapshot(snapshot)
  } catch (err) {
    console.warn('[ClipboardManager] Poll error:', err)
  }
}

/**
 * Called by main process on powerMonitor 'suspend' and 'lock-screen'.
 * Prevents transient Windows clipboard lock errors from wiping lastClipboardSignature.
 */
export function notifySystemSuspendOrLock() {
  isSystemSuspendedOrLocked = true
  consecutiveEmptyPolls = 0
}

/**
 * Called by main process on powerMonitor 'resume' and 'unlock-screen'.
 * Silently refreshes lastClipboardSignature from the OS clipboard and suppresses
 * unchanged/stale clipboard toast re-emissions for WAKE_SUPPRESS_MS (2500ms),
 * while still allowing genuinely new clipboard copies immediately.
 */
export function notifySystemWakeOrUnlock() {
  isSystemSuspendedOrLocked = false
  consecutiveEmptyPolls = 0
  suppressUnchangedToastUntil = Date.now() + WAKE_SUPPRESS_MS

  if (!isMonitoring || isPaused) return

  try {
    const current = readCurrentClipboardSnapshot()
    if (current?.signature) {
      if (lastClipboardSignature === null) {
        loadHistoryFromDisk()
        if (history.length > 0 && history[0].hash === current.signature) {
          lastClipboardSignature = current.signature
          return
        }
      }
      if (current.signature === lastClipboardSignature) {
        return
      }
      // If clipboard matches an existing recent item immediately upon wake, absorb silently
      loadHistoryFromDisk()
      if (history.some((item) => item.hash === current.signature)) {
        lastClipboardSignature = current.signature
      }
    }
  } catch {}
}

export function startClipboardMonitoring() {
  loadHistoryFromDisk()
  if (isMonitoring && pollTimer) return true

  // Seed lastClipboardSignature with whatever is already on the clipboard so enabling
  // does not retroactively import pre-existing clipboard contents.
  try {
    const initial = readCurrentClipboardSnapshot()
    lastClipboardSignature = initial ? initial.signature : (history[0]?.hash || null)
  } catch {
    lastClipboardSignature = history[0]?.hash || null
  }
  consecutiveEmptyPolls = 0

  isMonitoring = true
  pollTimer = setInterval(pollClipboardOnce, POLL_INTERVAL_MS)
  return true
}

export function stopClipboardMonitoring() {
  isMonitoring = false
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  return true
}

export function syncClipboardMonitoring(enabled) {
  if (enabled) {
    startClipboardMonitoring()
  } else {
    stopClipboardMonitoring()
  }
  return isMonitoring
}

export function isClipboardMonitoringActive() {
  return isMonitoring && pollTimer !== null
}

export function getClipboardPauseState() {
  return isPaused
}

export function setClipboardPaused(nextPaused) {
  const target = Boolean(nextPaused)
  if (target === isPaused) return isPaused

  if (!target) {
    // Resuming: capture current OS clipboard signature FIRST so anything copied while
    // paused is NOT retroactively recorded on the next poll tick.
    try {
      const current = readCurrentClipboardSnapshot()
      lastClipboardSignature = current ? current.signature : null
    } catch {
      lastClipboardSignature = null
    }
    consecutiveEmptyPolls = 0
    isPaused = false
  } else {
    isPaused = true
  }

  broadcastPauseChanged()
  return isPaused
}

export function toggleClipboardPause() {
  return setClipboardPaused(!isPaused)
}

export function getClipboardHistory() {
  loadHistoryFromDisk()
  return toPublicItems(history)
}

export function getClipboardHistoryCount() {
  loadHistoryFromDisk()
  return history.length
}

export function copyClipboardItem(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 128) {
    return { success: false, error: 'Invalid clipboard item ID' }
  }
  loadHistoryFromDisk()
  const item = history.find((entry) => entry.id === id)
  if (!item) {
    return { success: false, error: 'Clipboard item not found' }
  }

  try {
    if (item.type === 'text') {
      lastClipboardSignature = item.hash
      clipboard.writeText(item.content)
      return { success: true, type: 'text' }
    }

    if (item.type === 'image') {
      let img = null
      const fullPath = resolveSafeImageFilePath(item.imageFile)
      if (fullPath && fs.existsSync(fullPath)) {
        img = nativeImage.createFromPath(fullPath)
      }
      if ((!img || img.isEmpty()) && typeof item.content === 'string' && item.content.startsWith('data:image/')) {
        img = nativeImage.createFromDataURL(item.content)
      }
      if (!img || img.isEmpty()) {
        return { success: false, error: 'Image data is invalid or missing' }
      }
      lastClipboardSignature = item.hash
      clipboard.writeImage(img)
      // Re-hash what Windows actually exposes after DIB conversion so next poll never re-adds a duplicate
      const readBack = readCurrentClipboardSnapshot()
      if (readBack?.signature) {
        lastClipboardSignature = readBack.signature
      }
      return { success: true, type: 'image' }
    }

    return { success: false, error: 'Unsupported clipboard item type' }
  } catch (err) {
    console.error('[ClipboardManager] Failed to copy item back to clipboard:', err)
    return { success: false, error: 'Failed to write to system clipboard' }
  }
}

export function togglePinClipboardItem(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 128) {
    return { success: false, error: 'Invalid clipboard item ID' }
  }
  loadHistoryFromDisk()
  const idx = history.findIndex((entry) => entry.id === id)
  if (idx === -1) {
    return { success: false, error: 'Clipboard item not found' }
  }

  const next = history.map((entry, i) =>
    i === idx ? { ...entry, pinned: !entry.pinned } : entry
  )
  history = enforceUnpinnedLimitWithEvictions(next)
  saveHistoryToDisk()
  broadcastHistoryUpdated()
  return { success: true, items: toPublicItems(history) }
}

export function deleteClipboardItem(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 128) {
    return { success: false, error: 'Invalid clipboard item ID' }
  }
  loadHistoryFromDisk()
  const target = history.find((entry) => entry.id === id)
  if (!target) {
    return { success: false, error: 'Clipboard item not found' }
  }
  history = history.filter((entry) => entry.id !== id)
  if (target.type === 'image' && target.imageFile) {
    deleteImageFileSafely(target.imageFile)
  }
  saveHistoryToDisk()
  broadcastHistoryUpdated()
  return { success: true, items: toPublicItems(history) }
}

export function clearUnpinnedClipboardItems({ silent = false } = {}) {
  loadHistoryFromDisk()
  const removed = history.filter((entry) => !entry.pinned)
  for (const item of removed) {
    if (item.type === 'image' && item.imageFile) {
      deleteImageFileSafely(item.imageFile)
    }
  }
  history = sortHistory(history.filter((entry) => entry.pinned))
  saveHistoryToDisk()
  if (!silent) {
    broadcastHistoryUpdated()
  }
  return { success: true, items: toPublicItems(history) }
}

export function clearAllClipboardHistory({ silent = false } = {}) {
  loadHistoryFromDisk()
  for (const item of history) {
    if (item.type === 'image' && item.imageFile) {
      deleteImageFileSafely(item.imageFile)
    }
  }
  history = []
  saveHistoryToDisk()
  cleanupOrphanImageFiles(history)
  if (!silent) {
    broadcastHistoryUpdated()
  }
  return { success: true, items: [] }
}

/**
 * Opens an http/https URL in the user's default browser with strict protocol validation.
 */
export async function openClipboardUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { success: false, error: 'Invalid URL' }
  }
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.length > 4096) {
    return { success: false, error: 'Invalid URL' }
  }

  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    return { success: false, error: 'Malformed URL' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { success: false, error: 'Blocked unsafe protocol (only http and https allowed)' }
  }

  try {
    await shell.openExternal(parsed.toString())
    return { success: true, url: parsed.toString() }
  } catch (err) {
    console.error('[ClipboardManager] Failed to open external URL:', err)
    return { success: false, error: 'Failed to open URL in browser' }
  }
}

/**
 * Helper used strictly for automated testing / internal ingestion verification.
 */
export function ingestClipboardSnapshotForTest(snapshot) {
  if (!snapshot || !isMonitoring || isPaused) return false
  lastClipboardSignature = snapshot.signature
  return recordSnapshot(snapshot)
}

/**
 * Helper used strictly for automated testing of pollClipboardOnce() behavior (e.g., pause/resume).
 */
export function runClipboardPollOnceForTest() {
  pollClipboardOnce()
}
