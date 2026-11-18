export const SHELF_STORAGE_KEY = 'milu_shelf_files'
export const MAX_SHELF_ITEMS = 60

export function isLikelyAbsolutePath(filePath) {
  if (typeof filePath !== 'string') return false
  const trimmed = filePath.trim()
  if (!trimmed || trimmed.includes('\0')) return false
  // Windows drive path (C:\ or C:/), UNC path (\\server\share), or POSIX absolute path (/)
  return /^[a-zA-Z]:[\\/]/.test(trimmed) || /^\\\\[^\\]/.test(trimmed) || trimmed.startsWith('/')
}

export function toShelfPathKey(filePath) {
  if (typeof filePath !== 'string') return ''
  return filePath.trim().replace(/\//g, '\\').toLowerCase()
}

export function extractFileName(filePath) {
  if (typeof filePath !== 'string') return ''
  const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean)
  return parts[parts.length - 1] || filePath
}

export function extractExtension(name) {
  if (typeof name !== 'string') return ''
  const idx = name.lastIndexOf('.')
  if (idx <= 0 || idx === name.length - 1) return ''
  return name.slice(idx + 1).toLowerCase()
}

export function formatFileSize(sizeBytes) {
  if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return null
  }
  if (sizeBytes < 1024) return `${sizeBytes} B`
  const kb = sizeBytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(1)} GB`
}

export function loadShelfFiles() {
  try {
    const raw = localStorage.getItem(SHELF_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const seen = new Set()
    const valid = []

    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const filePath = typeof item.path === 'string' ? item.path.trim() : ''
      // Gracefully drop legacy mock/placeholder items without a real filesystem path
      if (!isLikelyAbsolutePath(filePath)) continue

      const key = toShelfPathKey(filePath)
      if (seen.has(key)) continue
      seen.add(key)

      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : extractFileName(filePath)
      const isDirectory = Boolean(item.isDirectory)
      const ext = isDirectory
        ? 'folder'
        : typeof item.ext === 'string'
          ? item.ext.toLowerCase()
          : extractExtension(name)

      valid.push({
        id: typeof item.id === 'string' && item.id ? item.id : `shelf-${key}`,
        path: filePath,
        name,
        ext,
        sizeBytes: typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) ? item.sizeBytes : null,
        isDirectory,
        isExecutable: Boolean(item.isExecutable),
        exists: item.exists !== false,
        addedAt: typeof item.addedAt === 'number' ? item.addedAt : Date.now(),
        thumbnail: null
      })

      if (valid.length >= MAX_SHELF_ITEMS) break
    }

    return valid
  } catch (err) {
    console.error('Failed to load shelf files:', err)
    return []
  }
}

export function saveShelfFiles(files) {
  try {
    // Store lightweight file references only (never persist thumbnail data URLs or file copies)
    const compact = (Array.isArray(files) ? files : []).slice(0, MAX_SHELF_ITEMS).map((f) => ({
      id: f.id,
      path: f.path,
      name: f.name,
      ext: f.ext || '',
      sizeBytes: typeof f.sizeBytes === 'number' ? f.sizeBytes : null,
      isDirectory: Boolean(f.isDirectory),
      isExecutable: Boolean(f.isExecutable),
      exists: f.exists !== false,
      addedAt: f.addedAt || Date.now()
    }))
    localStorage.setItem(SHELF_STORAGE_KEY, JSON.stringify(compact))
  } catch (err) {
    console.error('Failed to save shelf files:', err)
  }
}
