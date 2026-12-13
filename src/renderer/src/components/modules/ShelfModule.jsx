import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  FileText,
  FileCode,
  FileSpreadsheet,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Archive,
  Folder,
  File,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  AlertTriangle,
  Copy,
  Check,
  Minus,
  Trash2,
  Plus,
  X,
  ArrowLeftRight
} from 'lucide-react'
import {
  loadShelfFiles,
  saveShelfFiles,
  toShelfPathKey,
  formatFileSize,
  isLikelyAbsolutePath,
  MAX_SHELF_ITEMS
} from '../../utils/shelfStorage.js'

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'ico'])
const PDF_EXTS = new Set(['pdf'])
const DOCX_EXTS = new Set(['doc', 'docx', 'rtf', 'odt', 'pages'])
const PPTX_EXTS = new Set(['ppt', 'pptx'])
const MD_TXT_EXTS = new Set(['txt', 'md', 'markdown'])
const SHEET_EXTS = new Set(['csv', 'xls', 'xlsx', 'tsv', 'ods'])
const CODE_EXTS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'scss', 'json', 'py', 'rs',
  'go', 'java', 'c', 'cpp', 'h', 'cs', 'rb', 'php', 'sh', 'yml', 'yaml', 'xml', 'sql'
])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma'])
const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'avi', 'webm', 'wmv'])
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'])

function getFileVisualMeta(ext, isDirectory) {
  if (isDirectory || ext === 'folder') {
    return {
      Icon: Folder,
      tileClass: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
      pillClass: 'bg-amber-500/10 text-amber-300/90 border-amber-400/20',
      badge: 'DIR'
    }
  }
  const e = (ext || '').toLowerCase()
  if (PDF_EXTS.has(e)) {
    return {
      Icon: FileText,
      tileClass: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
      pillClass: 'bg-rose-500/10 text-rose-300/90 border-rose-400/20',
      badge: 'PDF'
    }
  }
  if (DOCX_EXTS.has(e)) {
    return {
      Icon: FileText,
      tileClass: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
      pillClass: 'bg-sky-500/10 text-sky-300/90 border-sky-400/20',
      badge: e.toUpperCase()
    }
  }
  if (PPTX_EXTS.has(e)) {
    return {
      Icon: FileText,
      tileClass: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
      pillClass: 'bg-amber-500/10 text-amber-300/90 border-amber-400/20',
      badge: e.toUpperCase()
    }
  }
  if (IMAGE_EXTS.has(e)) {
    return {
      Icon: ImageIcon,
      tileClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
      pillClass: 'bg-emerald-500/10 text-emerald-300/90 border-emerald-400/20',
      badge: e.toUpperCase()
    }
  }
  if (SHEET_EXTS.has(e)) {
    return {
      Icon: FileSpreadsheet,
      tileClass: 'bg-teal-500/15 text-teal-300 border-teal-400/25',
      pillClass: 'bg-teal-500/10 text-teal-300/90 border-teal-400/20',
      badge: e.toUpperCase()
    }
  }
  if (MD_TXT_EXTS.has(e)) {
    return {
      Icon: FileText,
      tileClass: 'bg-violet-500/15 text-violet-300 border-violet-400/25',
      pillClass: 'bg-violet-500/10 text-violet-300/90 border-violet-400/20',
      badge: e.toUpperCase()
    }
  }
  if (CODE_EXTS.has(e)) {
    return {
      Icon: FileCode,
      tileClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/25',
      pillClass: 'bg-cyan-500/10 text-cyan-300/90 border-cyan-400/20',
      badge: e.toUpperCase()
    }
  }
  if (AUDIO_EXTS.has(e)) {
    return {
      Icon: FileAudio,
      tileClass: 'bg-violet-500/15 text-violet-300 border-violet-400/25',
      pillClass: 'bg-violet-500/10 text-violet-300/90 border-violet-400/20',
      badge: e.toUpperCase()
    }
  }
  if (VIDEO_EXTS.has(e)) {
    return {
      Icon: FileVideo,
      tileClass: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/25',
      pillClass: 'bg-fuchsia-500/10 text-fuchsia-300/90 border-fuchsia-400/20',
      badge: e.toUpperCase()
    }
  }
  if (ARCHIVE_EXTS.has(e)) {
    return {
      Icon: Archive,
      tileClass: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
      pillClass: 'bg-amber-500/10 text-amber-300/90 border-amber-400/20',
      badge: e.toUpperCase()
    }
  }
  return {
    Icon: File,
    tileClass: 'bg-white/[0.07] text-[#A1A1AA] border-white/[0.10]',
    pillClass: 'bg-white/[0.05] text-white/55 border-white/[0.09]',
    badge: e ? e.slice(0, 5).toUpperCase() : 'FILE'
  }
}

function ShelfEmptyIllustration({ isDragOver }) {
  return (
    <div
      className={`relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all duration-200 ${
        isDragOver
          ? 'bg-gradient-to-br from-cyan-500/25 to-violet-500/25 border-cyan-400/45 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.22)] scale-105'
          : 'bg-gradient-to-br from-cyan-500/15 to-violet-500/15 border-cyan-400/20 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.12)]'
      }`}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 28 28"
        fill="none"
        className="pointer-events-none"
        aria-hidden="true"
      >
        {/* Back tilted file card */}
        <rect
          x="5"
          y="4.5"
          width="11"
          height="14"
          rx="2.2"
          transform="rotate(-8 5 4.5)"
          fill="rgba(255,255,255,0.06)"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
        />
        {/* Front crisp file card */}
        <rect
          x="10.5"
          y="4"
          width="12"
          height="15"
          rx="2.4"
          fill="#0E1520"
          stroke={isDragOver ? '#67E8F9' : 'rgba(165,243,252,0.75)'}
          strokeWidth="1.25"
        />
        {/* Subtle document lines */}
        <line
          x1="13.5"
          y1="8.5"
          x2="19.5"
          y2="8.5"
          stroke={isDragOver ? '#A5F3FC' : 'rgba(165,243,252,0.75)'}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1="13.5"
          y1="11.8"
          x2="18"
          y2="11.8"
          stroke="rgba(196,181,253,0.65)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1="13.5"
          y1="15.1"
          x2="16.5"
          y2="15.1"
          stroke="rgba(34,211,238,0.85)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Shelf ledge */}
        <path
          d="M 4 22.5 L 24 22.5"
          stroke={isDragOver ? '#22D3EE' : 'rgba(34,211,238,0.65)'}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

export default function ShelfModule({
  externalDragOver = false,
  pendingDrop = null,
  onConsumePendingDrop = null,
  onSendToConverter = null
} = {}) {
  const [files, setFiles] = useState(() => loadShelfFiles())
  const [isDragOver, setIsDragOver] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [statusBanner, setStatusBanner] = useState(null) // { text: string, tone: 'info' | 'warn' }
  const [copiedId, setCopiedId] = useState(null)
  const [selectedPaths, setSelectedPaths] = useState(() => new Set())
  const [batchCopiedState, setBatchCopiedState] = useState(null) // { kind: 'all' | 'selected', count: number }

  const dragDepthRef = useRef(0)
  const statusTimerRef = useRef(null)
  const copiedTimerRef = useRef(null)
  const batchCopiedTimerRef = useRef(null)
  const lastConsumedDropIdRef = useRef(null)
  const filesRef = useRef(files)
  filesRef.current = files

  const showStatus = useCallback((text, tone = 'info', durationMs = 2600) => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current)
    }
    setStatusBanner({ text, tone })
    statusTimerRef.current = setTimeout(() => {
      setStatusBanner(null)
      statusTimerRef.current = null
    }, durationMs)
  }, [])

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current)
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      if (batchCopiedTimerRef.current) clearTimeout(batchCopiedTimerRef.current)
    }
  }, [])

  // Prune any selected path that is no longer present on the shelf
  useEffect(() => {
    setSelectedPaths((prev) => {
      if (prev.size === 0) return prev
      const validKeys = new Set(files.map((f) => toShelfPathKey(f.path)))
      let changed = false
      const next = new Set()
      for (const key of prev) {
        if (validKeys.has(key)) next.add(key)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [files])

  // Escape clears active multi-selection without collapsing Milu's island
  useEffect(() => {
    if (selectedPaths.size === 0) return
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setSelectedPaths(new Set())
      }
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [selectedPaths.size])

  // Centralized synchronous state update + localStorage persistence
  const updateFiles = useCallback((updater) => {
    setFiles((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      saveShelfFiles(next)
      return next
    })
  }, [])

  // Refresh live file existence, size, and secure downscaled thumbnails from main process
  const hydrateFiles = useCallback(async (targetList) => {
    const list = targetList || filesRef.current
    if (!Array.isArray(list) || list.length === 0) return
    const inspectApi = window.api?.shelf?.inspectFiles
    if (typeof inspectApi !== 'function') return

    try {
      const paths = list.map((f) => f.path).filter(isLikelyAbsolutePath)
      if (paths.length === 0) return

      const res = await inspectApi(paths)
      if (!res?.success || !Array.isArray(res.files)) return

      const byKey = new Map()
      for (const info of res.files) {
        if (info?.path) {
          byKey.set(toShelfPathKey(info.path), info)
        }
      }

      setFiles((prev) => {
        const merged = prev.map((item) => {
          const fresh = byKey.get(toShelfPathKey(item.path))
          if (!fresh) return item
          return {
            ...item,
            path: fresh.path,
            name: fresh.name || item.name,
            ext: fresh.ext ?? item.ext,
            sizeBytes: fresh.sizeBytes,
            isDirectory: Boolean(fresh.isDirectory),
            isExecutable: Boolean(fresh.isExecutable),
            exists: Boolean(fresh.exists),
            thumbnail: fresh.thumbnail || null
          }
        })
        saveShelfFiles(merged)
        return merged
      })
    } catch (err) {
      console.error('Failed to hydrate shelf files:', err)
    }
  }, [])

  // Hydrate on mount and whenever window regains focus (catches external moves/deletes promptly)
  useEffect(() => {
    hydrateFiles()
    const handleFocus = () => hydrateFiles()
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [hydrateFiles])

  // Merge newly inspected files with duplicate prevention
  const mergeInspectedFiles = useCallback(
    (inspectedList) => {
      if (!Array.isArray(inspectedList) || inspectedList.length === 0) {
        showStatus('Could not read dropped file', 'warn')
        return
      }

      const existingKeys = new Set(filesRef.current.map((f) => toShelfPathKey(f.path)))
      const toAdd = []
      let duplicateCount = 0

      for (const info of inspectedList) {
        if (!info || !isLikelyAbsolutePath(info.path)) continue
        const key = toShelfPathKey(info.path)
        if (existingKeys.has(key)) {
          duplicateCount++
          continue
        }
        existingKeys.add(key)
        toAdd.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          path: info.path,
          name: info.name,
          ext: info.ext || '',
          sizeBytes: typeof info.sizeBytes === 'number' ? info.sizeBytes : null,
          isDirectory: Boolean(info.isDirectory),
          isExecutable: Boolean(info.isExecutable),
          exists: Boolean(info.exists),
          thumbnail: info.thumbnail || null,
          addedAt: Date.now()
        })
      }

      if (toAdd.length > 0) {
        updateFiles((prev) => [...toAdd, ...prev].slice(0, MAX_SHELF_ITEMS))
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('milu:companion-react', { detail: { type: 'excited' } }))
        }
        if (duplicateCount > 0) {
          showStatus(
            `Added ${toAdd.length} · ${duplicateCount} already on shelf`,
            'info'
          )
        } else {
          showStatus(
            toAdd.length === 1 ? 'Added to shelf' : `Added ${toAdd.length} files`,
            'info'
          )
        }
      } else if (duplicateCount > 0) {
        showStatus(
          duplicateCount === 1 ? 'Already on shelf' : 'Files already on shelf',
          'info'
        )
      }
    },
    [showStatus, updateFiles]
  )

  const ingestDroppedPaths = useCallback(
    async (rawPaths) => {
      const validPaths = (Array.isArray(rawPaths) ? rawPaths : []).filter(isLikelyAbsolutePath)

      if (validPaths.length === 0) {
        showStatus('Unsupported drop item', 'warn')
        return
      }

      const inspectApi = window.api?.shelf?.inspectFiles
      if (typeof inspectApi !== 'function') {
        showStatus('File bridge unavailable', 'warn')
        return
      }

      setIsBusy(true)
      try {
        const res = await inspectApi(validPaths)
        if (res?.success && Array.isArray(res.files)) {
          const validExisting = res.files.filter((item) => item.exists)
          if (validExisting.length === 0) {
            showStatus('File unavailable', 'warn')
          } else {
            mergeInspectedFiles(validExisting)
          }
        } else {
          showStatus('Could not inspect dropped files', 'warn')
        }
      } catch (err) {
        console.error('Drop handling failed:', err)
        showStatus('Could not add files', 'warn')
      } finally {
        setIsBusy(false)
      }
    },
    [mergeInspectedFiles, showStatus]
  )

  // Consume coordinated external drops handed off by App.jsx (handles mid-transition drops with zero double-adding)
  useEffect(() => {
    if (!pendingDrop || pendingDrop.id === lastConsumedDropIdRef.current) return
    lastConsumedDropIdRef.current = pendingDrop.id
    dragDepthRef.current = 0
    setIsDragOver(false)
    onConsumePendingDrop?.(pendingDrop.id)
    if (pendingDrop.fileCount > 0) {
      ingestDroppedPaths(pendingDrop.paths)
    }
  }, [pendingDrop, onConsumePendingDrop, ingestDroppedPaths])

  const handleDragEnter = (e) => {
    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files')
    if (!hasFiles) return
    e.preventDefault()
    if (!onConsumePendingDrop) e.stopPropagation()
    dragDepthRef.current += 1
    setIsDragOver(true)
  }

  const handleDragOver = (e) => {
    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files')
    if (!hasFiles) return
    e.preventDefault()
    if (!onConsumePendingDrop) e.stopPropagation()
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy'
    }
    if (!isDragOver) setIsDragOver(true)
  }

  const handleDragLeave = (e) => {
    if (!onConsumePendingDrop) {
      e.preventDefault()
      e.stopPropagation()
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragOver(false)
    }
  }

  const handleDrop = async (e) => {
    dragDepthRef.current = 0
    setIsDragOver(false)

    // When hosted inside App.jsx, let App's single authoritative window drop handler process it (avoids double-adding)
    if (onConsumePendingDrop) {
      e.preventDefault()
      return
    }

    e.preventDefault()
    e.stopPropagation()

    const droppedFiles = Array.from(e.dataTransfer?.files || [])
    if (droppedFiles.length === 0) return

    const getPath = window.api?.shelf?.getPathForFile
    const rawPaths = droppedFiles
      .map((f) => {
        const resolved = typeof getPath === 'function' ? getPath(f) : ''
        if (resolved && isLikelyAbsolutePath(resolved)) return resolved
        if (typeof f.path === 'string' && isLikelyAbsolutePath(f.path)) return f.path
        return ''
      })
      .filter(Boolean)

    await ingestDroppedPaths(rawPaths)
  }

  const handleBrowseFiles = async (e) => {
    e.stopPropagation()
    const pickApi = window.api?.shelf?.pickFiles
    if (typeof pickApi !== 'function' || isBusy) return

    setIsBusy(true)
    try {
      const res = await pickApi()
      if (!res?.canceled && Array.isArray(res?.files) && res.files.length > 0) {
        mergeInspectedFiles(res.files)
      }
    } catch (err) {
      console.error('Browse files failed:', err)
      showStatus('Could not open file picker', 'warn')
    } finally {
      setIsBusy(false)
    }
  }

  const handleBrowseFolders = async (e) => {
    e.stopPropagation()
    const pickApi = window.api?.shelf?.pickFolders
    if (typeof pickApi !== 'function' || isBusy) return

    setIsBusy(true)
    try {
      const res = await pickApi()
      if (!res?.canceled && Array.isArray(res?.files) && res.files.length > 0) {
        mergeInspectedFiles(res.files)
      }
    } catch (err) {
      console.error('Browse folders failed:', err)
      showStatus('Could not open folder picker', 'warn')
    } finally {
      setIsBusy(false)
    }
  }

  const handleOpenFile = async (file, e) => {
    if (e) e.stopPropagation()
    if (!file || !file.exists) {
      showStatus('File moved or deleted', 'warn')
      return
    }

    const openApi = window.api?.shelf?.openFile
    if (typeof openApi !== 'function') return

    try {
      let res = await openApi(file.path)
      // Handle rare case where user clicked before initial mount hydration registered the path
      if (!res?.success && res?.code === 'UNREGISTERED') {
        await hydrateFiles([file])
        res = await openApi(file.path)
      }

      if (res?.success) {
        if (res.action === 'revealed') {
          showStatus(res.message || 'Shown in Explorer', 'info')
        } else {
          showStatus('Opened', 'info', 1600)
        }
      } else if (res?.code === 'NOT_FOUND') {
        updateFiles((prev) =>
          prev.map((item) =>
            item.id === file.id ? { ...item, exists: false, thumbnail: null } : item
          )
        )
        showStatus('File moved or deleted', 'warn')
      } else {
        showStatus('Unable to open file', 'warn')
      }
    } catch (err) {
      console.error('Failed to open shelved file:', err)
      showStatus('Unable to open file', 'warn')
    }
  }

  const handleRevealFile = async (file, e) => {
    e.stopPropagation()
    if (!file || !file.exists) return
    const revealApi = window.api?.shelf?.revealFile
    if (typeof revealApi !== 'function') return

    try {
      let res = await revealApi(file.path)
      if (!res?.success && res?.code === 'UNREGISTERED') {
        await hydrateFiles([file])
        res = await revealApi(file.path)
      }
      if (res?.success) {
        showStatus('Shown in Explorer', 'info', 1800)
      } else if (res?.code === 'NOT_FOUND') {
        updateFiles((prev) =>
          prev.map((item) =>
            item.id === file.id ? { ...item, exists: false, thumbnail: null } : item
          )
        )
        showStatus('File moved or deleted', 'warn')
      }
    } catch (err) {
      console.error('Failed to reveal file:', err)
    }
  }

  const handleCopyFile = async (file, e) => {
    e.stopPropagation()
    if (!file || !file.exists) {
      showStatus('File moved or deleted', 'warn')
      return
    }

    const copyApi = window.api?.shelf?.copyFiles
    if (typeof copyApi !== 'function') {
      showStatus('Copy unavailable', 'warn')
      return
    }

    try {
      let res = await copyApi([file.path])
      if (!res?.success && res?.code === 'UNREGISTERED') {
        await hydrateFiles([file])
        res = await copyApi([file.path])
      }

      if (res?.success) {
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
        setCopiedId(file.id)
        copiedTimerRef.current = setTimeout(() => {
          setCopiedId(null)
          copiedTimerRef.current = null
        }, 1600)
        showStatus('Copied to clipboard', 'info', 2200)
      } else if (res?.code === 'NOT_FOUND') {
        updateFiles((prev) =>
          prev.map((item) =>
            item.id === file.id ? { ...item, exists: false, thumbnail: null } : item
          )
        )
        showStatus('File moved or deleted', 'warn')
      } else if (res?.code === 'INACCESSIBLE') {
        showStatus('File is inaccessible', 'warn')
      } else {
        showStatus('Could not copy to clipboard', 'warn')
      }
    } catch (err) {
      console.error('Failed to copy file to clipboard:', err)
      showStatus('Could not copy to clipboard', 'warn')
    }
  }

  const markMissingPaths = useCallback(
    (missingPaths) => {
      if (!Array.isArray(missingPaths) || missingPaths.length === 0) return
      const missingKeys = new Set(missingPaths.map((p) => toShelfPathKey(p)))
      updateFiles((prev) =>
        prev.map((item) =>
          missingKeys.has(toShelfPathKey(item.path))
            ? { ...item, exists: false, thumbnail: null }
            : item
        )
      )
    },
    [updateFiles]
  )

  const handleToggleSelect = (filePath, e) => {
    e.stopPropagation()
    const key = toShelfPathKey(filePath)
    if (!key) return
    setSelectedPaths((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleToggleSelectAll = (e) => {
    e.stopPropagation()
    if (files.length === 0) return
    setSelectedPaths((prev) => {
      if (prev.size >= files.length) {
        return new Set()
      }
      return new Set(files.map((f) => toShelfPathKey(f.path)))
    })
  }

  const handleClearSelection = (e) => {
    e.stopPropagation()
    setSelectedPaths(new Set())
  }

  const handleCopyBatch = async (targetFiles, kind, e) => {
    e.stopPropagation()
    const validTargets = targetFiles.filter((f) => f && f.exists)
    if (validTargets.length === 0) {
      showStatus('No available files to copy', 'warn')
      return
    }

    const copyApi = window.api?.shelf?.copyFiles
    if (typeof copyApi !== 'function') {
      showStatus('Copy unavailable', 'warn')
      return
    }

    try {
      const targetPaths = validTargets.map((f) => f.path)
      let res = await copyApi(targetPaths)
      if (!res?.success && res?.code === 'UNREGISTERED') {
        await hydrateFiles(validTargets)
        res = await copyApi(targetPaths)
      }

      if (Array.isArray(res?.missingPaths) && res.missingPaths.length > 0) {
        markMissingPaths(res.missingPaths)
      }

      if (res?.success) {
        const copiedCount = res.count || validTargets.length
        const missingSkipped = Array.isArray(res?.missingPaths) ? res.missingPaths.length : 0
        if (batchCopiedTimerRef.current) clearTimeout(batchCopiedTimerRef.current)
        setBatchCopiedState({ kind, count: copiedCount })
        batchCopiedTimerRef.current = setTimeout(() => {
          setBatchCopiedState(null)
          batchCopiedTimerRef.current = null
        }, 1600)

        if (missingSkipped > 0) {
          showStatus(`✓ Copied ${copiedCount} · ${missingSkipped} missing`, 'info', 2400)
        } else if (kind === 'all') {
          showStatus('✓ Copied all', 'info', 2000)
        } else {
          showStatus(`✓ Copied ${copiedCount}`, 'info', 2000)
        }
      } else if (res?.code === 'NOT_FOUND') {
        if (!res?.missingPaths?.length) {
          markMissingPaths(targetPaths)
        }
        showStatus('Selected files were moved or deleted', 'warn')
      } else if (res?.code === 'INACCESSIBLE') {
        showStatus('Files are inaccessible', 'warn')
      } else {
        showStatus('Could not copy to clipboard', 'warn')
      }
    } catch (err) {
      console.error('Failed to batch copy files to clipboard:', err)
      showStatus('Could not copy to clipboard', 'warn')
    }
  }

  const handleRemoveSelected = (e) => {
    e.stopPropagation()
    if (selectedPaths.size === 0) return
    const toRemove = new Set(selectedPaths)
    const count = toRemove.size
    updateFiles((prev) => prev.filter((f) => !toRemove.has(toShelfPathKey(f.path))))
    setSelectedPaths(new Set())
    showStatus(`Removed ${count} · originals kept`, 'info')
  }

  const handleRemoveFile = (id, e) => {
    e.stopPropagation()
    updateFiles((prev) => prev.filter((f) => f.id !== id))
  }

  const handleClearShelf = (e) => {
    e.stopPropagation()
    if (files.length === 0) return
    setSelectedPaths(new Set())
    updateFiles([])
    showStatus('Shelf cleared · originals kept', 'info')
  }

  const missingCount = files.filter((f) => !f.exists).length
  const validFiles = files.filter((f) => f.exists)
  const convertibleFiles = files.filter((f) => f.exists && !f.isDirectory && f.ext !== 'folder')
  const selectedFiles = files.filter((f) => selectedPaths.has(toShelfPathKey(f.path)))
  const validSelectedFiles = selectedFiles.filter((f) => f.exists)
  const selectedCount = selectedFiles.length
  const hasSelection = selectedCount > 0
  const allSelected = files.length > 0 && selectedCount === files.length
  const effectiveDragOver = isDragOver || Boolean(externalDragOver)

  const emptyMicroBadges = [
    { label: 'DRAG OUT', cls: 'bg-sky-500/10 border-sky-400/20 text-sky-300/85' },
    { label: 'FILES', cls: 'bg-cyan-500/10 border-cyan-400/20 text-cyan-300/85' },
    { label: 'FOLDERS', cls: 'bg-amber-500/10 border-amber-400/20 text-amber-300/85' },
    { label: 'COPY ALL', cls: 'bg-emerald-500/10 border-emerald-400/20 text-emerald-300/85' },
    typeof onSendToConverter === 'function'
      ? { label: 'CONVERT', cls: 'bg-violet-500/10 border-violet-400/20 text-violet-300/85' }
      : { label: 'SAFE KEEP', cls: 'bg-violet-500/10 border-violet-400/20 text-violet-300/85' }
  ]

  return (
    <div
      data-testid="shelf-module"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-[#E5E7EB] pointer-events-auto"
    >
      {/* Top Header Strip (1:1 visual rhythm with ConverterModule) */}
      <div className="w-full h-[20px] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-white/45 leading-none shrink-0">
            File Shelf
          </span>

          {hasSelection ? (
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                data-testid="shelf-select-all-btn"
                onClick={handleToggleSelectAll}
                onMouseDown={(e) => e.stopPropagation()}
                title={allSelected ? 'Deselect all' : 'Select all items'}
                className="inline-flex items-center gap-1 px-1.5 h-[18px] rounded-full bg-cyan-500/15 border border-cyan-400/35 text-[9px] font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer pointer-events-auto shrink-0"
              >
                {allSelected ? (
                  <Check size={10} strokeWidth={2.5} className="pointer-events-none" />
                ) : (
                  <Minus size={10} strokeWidth={2.5} className="pointer-events-none" />
                )}
                <span className="tabular-nums">{selectedCount} selected</span>
              </button>

              <button
                type="button"
                data-testid="shelf-deselect-btn"
                onClick={handleClearSelection}
                onMouseDown={(e) => e.stopPropagation()}
                title="Clear selection (Esc)"
                aria-label="Clear selection"
                className="w-[18px] h-[18px] rounded-md flex items-center justify-center text-white/45 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer pointer-events-auto shrink-0"
              >
                <X size={11} strokeWidth={2} className="pointer-events-none" />
              </button>
            </div>
          ) : (
            <>
              {files.length > 0 && !statusBanner && (
                <span
                  data-testid="shelf-count"
                  className="inline-flex items-center gap-1 px-1.5 py-[2px] rounded-full border bg-white/[0.04] border-white/[0.08] text-[9px] font-medium text-white/60 leading-none shrink-0 tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.75)] shrink-0" />
                  <span>
                    {files.length} {files.length === 1 ? 'item' : 'items'}
                    {missingCount > 0 ? ` · ${missingCount} missing` : ''}
                  </span>
                </span>
              )}

              {statusBanner && (
                <span
                  data-testid="shelf-status-banner"
                  className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-full border text-[9px] font-medium leading-none truncate ${
                    statusBanner.tone === 'warn'
                      ? 'bg-amber-500/10 border-amber-400/25 text-amber-200/90'
                      : 'bg-cyan-500/10 border-cyan-400/25 text-cyan-200/90'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      statusBanner.tone === 'warn'
                        ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                        : 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.75)]'
                    }`}
                  />
                  <span className="truncate">{statusBanner.text}</span>
                </span>
              )}
            </>
          )}
        </div>

        {files.length > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            {hasSelection ? (
              <>
                <button
                  type="button"
                  data-testid="shelf-copy-selected-btn"
                  disabled={validSelectedFiles.length === 0}
                  onClick={(e) => handleCopyBatch(selectedFiles, 'selected', e)}
                  onMouseDown={(e) => e.stopPropagation()}
                  title={
                    validSelectedFiles.length > 0
                      ? `Copy ${validSelectedFiles.length} selected item(s) to clipboard (paste with Ctrl+V)`
                      : 'Selected items are missing on disk'
                  }
                  className={`inline-flex items-center gap-1 px-2 h-[20px] rounded-lg text-[9.5px] font-medium border transition-all cursor-pointer pointer-events-auto disabled:opacity-35 disabled:cursor-not-allowed ${
                    batchCopiedState?.kind === 'selected'
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                      : 'bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 border-cyan-400/30'
                  }`}
                >
                  {batchCopiedState?.kind === 'selected' ? (
                    <>
                      <Check size={11} strokeWidth={2.5} className="pointer-events-none" />
                      <span>Copied {batchCopiedState.count}</span>
                    </>
                  ) : (
                    <>
                      <Copy size={11} strokeWidth={2} className="pointer-events-none" />
                      <span>Copy ({validSelectedFiles.length})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="shelf-remove-selected-btn"
                  onClick={handleRemoveSelected}
                  onMouseDown={(e) => e.stopPropagation()}
                  title="Remove selected items from shelf (keeps original files on disk)"
                  className="inline-flex items-center gap-1 px-2 h-[20px] rounded-lg text-[9.5px] font-medium text-white/75 hover:text-rose-200 bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-400/30 transition-all cursor-pointer pointer-events-auto"
                >
                  <Trash2 size={11} strokeWidth={2} className="pointer-events-none" />
                  <span>Remove ({selectedCount})</span>
                </button>
              </>
            ) : (
              <>
                {validFiles.length > 0 && (
                  <button
                    type="button"
                    data-testid="shelf-copy-all-btn"
                    onClick={(e) => handleCopyBatch(files, 'all', e)}
                    onMouseDown={(e) => e.stopPropagation()}
                    title="Copy all valid shelf files and folders to clipboard (paste with Ctrl+V)"
                    className={`inline-flex items-center gap-1 px-2 h-[20px] rounded-lg border text-[9.5px] font-medium transition-all cursor-pointer pointer-events-auto ${
                      batchCopiedState?.kind === 'all'
                        ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                        : 'text-white/70 hover:text-cyan-200 bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] hover:border-cyan-400/25'
                    }`}
                  >
                    {batchCopiedState?.kind === 'all' ? (
                      <>
                        <Check size={11} strokeWidth={2.5} className="pointer-events-none" />
                        <span>Copied all</span>
                      </>
                    ) : (
                      <>
                        <Copy size={11} strokeWidth={2} className="pointer-events-none" />
                        <span>Copy all</span>
                      </>
                    )}
                  </button>
                )}

                {typeof onSendToConverter === 'function' && convertibleFiles.length >= 2 && (
                  <button
                    type="button"
                    data-testid="shelf-convert-all-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSendToConverter(convertibleFiles.map((f) => f.path))
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    title="Convert all files"
                    aria-label="Convert all files"
                    className="w-6 h-[20px] rounded-lg bg-white/[0.04] hover:bg-cyan-500/15 border border-white/[0.08] hover:border-cyan-400/30 flex items-center justify-center text-white/65 hover:text-cyan-200 transition-all cursor-pointer pointer-events-auto"
                  >
                    <ArrowLeftRight size={12} strokeWidth={2} className="pointer-events-none" />
                  </button>
                )}

                <button
                  type="button"
                  data-testid="shelf-add-btn"
                  onClick={handleBrowseFiles}
                  onMouseDown={(e) => e.stopPropagation()}
                  disabled={isBusy}
                  title="Browse files to add to shelf"
                  className="inline-flex items-center gap-1 px-1.5 h-[20px] rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[9.5px] font-medium text-white/70 hover:text-white disabled:opacity-40 transition-all cursor-pointer pointer-events-auto"
                >
                  <Plus size={12} strokeWidth={2} className="pointer-events-none" />
                  <span>Add</span>
                </button>

                <button
                  type="button"
                  data-testid="shelf-add-folder-btn"
                  onClick={handleBrowseFolders}
                  onMouseDown={(e) => e.stopPropagation()}
                  disabled={isBusy}
                  title="Browse folders to add to shelf"
                  aria-label="Add folder to shelf"
                  className="w-6 h-[20px] rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center justify-center text-white/65 hover:text-white disabled:opacity-40 transition-all cursor-pointer pointer-events-auto"
                >
                  <FolderPlus size={12} strokeWidth={2} className="pointer-events-none" />
                </button>

                <button
                  type="button"
                  data-testid="shelf-clear-btn"
                  onClick={handleClearShelf}
                  onMouseDown={(e) => e.stopPropagation()}
                  title="Clear shelf list (original files stay on your PC)"
                  className="inline-flex items-center px-1.5 h-[20px] rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-400/25 text-[9.5px] font-medium text-white/65 hover:text-rose-200 transition-all cursor-pointer pointer-events-auto"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Main Content Area: Exact Visual Twin Empty Drop Zone OR Scrollable File Collection */}
      <div className="relative flex-1 min-h-0 pt-1.5 pb-0.5 flex flex-col">
        {files.length === 0 ? (
          <div
            data-testid="shelf-empty-state"
            onClick={handleBrowseFiles}
            className={`relative w-full h-full rounded-2xl border px-3.5 py-2.5 flex flex-col justify-between overflow-hidden transition-all duration-200 cursor-pointer pointer-events-auto ${
              effectiveDragOver
                ? 'bg-gradient-to-b from-cyan-500/[0.10] to-violet-500/[0.05] border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                : 'bg-gradient-to-b from-white/[0.04] to-white/[0.015] hover:from-white/[0.055] hover:to-white/[0.02] border-white/[0.09] hover:border-white/[0.16]'
            }`}
          >
            {/* Subtle Radial Aurora Ambient Glow Behind Drop Icon */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -top-6 -left-4 w-40 h-28 rounded-full blur-2xl transition-opacity duration-200 ${
                effectiveDragOver
                  ? 'opacity-90 bg-gradient-to-br from-cyan-500/20 to-violet-500/20'
                  : 'opacity-70 bg-gradient-to-br from-cyan-500/10 to-violet-500/10'
              }`}
            />

            <div className="relative z-10 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShelfEmptyIllustration isDragOver={effectiveDragOver} />

                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-white/95 leading-tight truncate">
                    {effectiveDragOver ? 'Drop to stage files' : 'Drop files to stage'}
                  </div>
                  <div className="text-[10.5px] text-white/50 leading-tight mt-0.5 whitespace-nowrap">
                    {effectiveDragOver
                      ? 'Originals stay untouched on disk'
                      : 'Hold files & folders for quick drag-out'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="shelf-browse-btn"
                  onClick={handleBrowseFiles}
                  onMouseDown={(e) => e.stopPropagation()}
                  disabled={isBusy}
                  title="Browse files from your computer"
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] hover:border-cyan-400/30 text-[11.5px] font-medium text-white transition-all disabled:opacity-45 cursor-pointer pointer-events-auto"
                >
                  <FolderOpen size={13} strokeWidth={2} className="text-cyan-200/90 pointer-events-none" />
                  <span>Browse</span>
                </button>

                <button
                  type="button"
                  data-testid="shelf-browse-folders-btn"
                  onClick={handleBrowseFolders}
                  onMouseDown={(e) => e.stopPropagation()}
                  disabled={isBusy}
                  title="Browse folders from your computer"
                  aria-label="Browse folders"
                  className="w-[31px] h-[31px] rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] hover:border-cyan-400/30 text-white/65 hover:text-cyan-200 flex items-center justify-center shrink-0 transition-all disabled:opacity-45 cursor-pointer pointer-events-auto"
                >
                  <FolderPlus size={13} strokeWidth={2} className="pointer-events-none" />
                </button>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-5 gap-1.5 pt-1.5 border-t border-white/[0.06]">
              {emptyMicroBadges.map((b) => (
                <span
                  key={b.label}
                  className={`text-[9.5px] font-semibold tracking-wide px-1.5 py-[2px] rounded-md border text-center leading-tight ${b.cls}`}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div
            data-testid="shelf-file-list"
            className="w-full h-full overflow-y-auto milu-shelf-scroll space-y-[4px] pr-0.5"
          >
            {files.map((file) => {
              const { Icon, tileClass, pillClass, badge } = getFileVisualMeta(file.ext, file.isDirectory)
              const formattedSize = formatFileSize(file.sizeBytes)
              const isMissing = !file.exists
              const isSelected = selectedPaths.has(toShelfPathKey(file.path))

              return (
                <div
                  key={file.id}
                  data-testid="shelf-file-item"
                  data-file-path={file.path}
                  data-missing={isMissing ? 'true' : 'false'}
                  data-selected={isSelected ? 'true' : 'false'}
                  onClick={(e) => handleOpenFile(file, e)}
                  title={
                    isMissing
                      ? `File not found on disk: ${file.path}`
                      : file.isExecutable
                        ? `Click to reveal ${file.name} in Explorer`
                        : `Click to open ${file.name}`
                  }
                  className={`group h-[32px] px-2 rounded-xl border flex items-center justify-between gap-2 transition-all pointer-events-auto ${
                    isSelected
                      ? 'bg-gradient-to-r from-cyan-500/[0.12] to-violet-500/[0.06] hover:from-cyan-500/[0.16] hover:to-violet-500/[0.09] border-cyan-400/40 cursor-pointer'
                      : isMissing
                        ? 'bg-white/[0.02] hover:bg-white/[0.04] border-amber-400/25 cursor-default'
                        : 'bg-gradient-to-r from-white/[0.035] to-white/[0.02] hover:from-white/[0.065] hover:to-white/[0.035] border-white/[0.07] hover:border-cyan-400/25 cursor-pointer'
                  }`}
                >
                  {/* Left: Hover/Selection Checkbox + Thumbnail or Color-Coded File-Type Icon + Filename */}
                  <div className="flex items-center min-w-0 flex-1">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      aria-label={isSelected ? `Deselect ${file.name}` : `Select ${file.name}`}
                      data-testid="shelf-row-checkbox"
                      onClick={(e) => handleToggleSelect(file.path, e)}
                      onMouseDown={(e) => e.stopPropagation()}
                      className={`shrink-0 h-4 rounded-[5px] border flex items-center justify-center transition-all duration-150 cursor-pointer pointer-events-auto ${
                        hasSelection || isSelected
                          ? 'w-4 mr-1.5 opacity-100'
                          : 'w-0 mr-0 opacity-0 border-transparent overflow-hidden group-hover:w-4 group-hover:mr-1.5 group-hover:opacity-100 group-hover:border-white/25 focus:w-4 focus:mr-1.5 focus:opacity-100 focus:border-white/25'
                      } ${
                        isSelected
                          ? 'bg-cyan-400/25 border-cyan-400/75 text-cyan-200'
                          : 'bg-white/[0.04] border-white/25 hover:border-cyan-400/60 text-transparent'
                      }`}
                    >
                      {isSelected && (
                        <Check size={11} strokeWidth={2.5} className="pointer-events-none" />
                      )}
                    </button>

                    <div
                      className={`w-[22px] h-[22px] rounded-md border shrink-0 mr-2 flex items-center justify-center overflow-hidden ${
                        isMissing
                          ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                          : file.thumbnail
                            ? 'bg-black/40 border-white/15'
                            : tileClass
                      }`}
                    >
                      {isMissing ? (
                        <AlertTriangle size={13} strokeWidth={2} className="pointer-events-none" />
                      ) : file.thumbnail ? (
                        <img
                          src={file.thumbnail}
                          alt=""
                          data-testid="shelf-file-thumbnail"
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      ) : (
                        <Icon size={13} strokeWidth={2} className="pointer-events-none" />
                      )}
                    </div>

                    <span
                      data-testid="shelf-file-name"
                      className={`text-[11.5px] font-medium truncate leading-[1.35] ${
                        isMissing
                          ? 'text-white/45 line-through decoration-white/30'
                          : 'text-white/95'
                      }`}
                    >
                      {file.name}
                    </span>
                  </div>

                  {/* Right: Compact Metadata + Converter Action + Subtle Hover Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isMissing ? (
                      <span
                        data-testid="shelf-missing-badge"
                        className="text-[9px] font-medium px-1.5 py-[2px] rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/20 leading-none"
                      >
                        Missing
                      </span>
                    ) : (
                      <>
                        {formattedSize && (
                          <span
                            data-testid="shelf-file-size"
                            className="text-[10px] font-medium text-white/45 tabular-nums leading-none"
                          >
                            {formattedSize}
                          </span>
                        )}
                        <span
                          data-testid="shelf-file-ext"
                          className={`text-[8.5px] font-semibold tracking-wider uppercase px-1.5 py-[2px] rounded-md border leading-none ${pillClass}`}
                        >
                          {badge}
                        </span>
                      </>
                    )}

                    {!isMissing && !file.isDirectory && file.ext !== 'folder' && typeof onSendToConverter === 'function' && (
                      <button
                        type="button"
                        data-testid="shelf-send-converter-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          onSendToConverter([file.path])
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Send to Converter"
                        aria-label="Send to Converter"
                        className="text-white/45 hover:text-cyan-300 hover:bg-cyan-500/15 border border-transparent hover:border-cyan-400/25 rounded-lg p-1 transition-all cursor-pointer pointer-events-auto shrink-0 flex items-center justify-center"
                      >
                        <ArrowLeftRight size={12} strokeWidth={2} className="pointer-events-none" />
                      </button>
                    )}

                    <div
                      className={`flex items-center gap-0.5 overflow-hidden transition-all duration-150 ${
                        isMissing
                          ? 'max-w-[24px] opacity-80 group-hover:opacity-100 ml-0.5'
                          : copiedId === file.id
                            ? 'max-w-[74px] opacity-100 ml-1'
                            : 'max-w-0 opacity-0 group-hover:max-w-[74px] group-hover:opacity-100 group-hover:ml-1 focus-within:max-w-[74px] focus-within:opacity-100 focus-within:ml-1'
                      }`}
                    >
                      {!isMissing && (
                        <button
                          type="button"
                          data-testid="shelf-copy-btn"
                          onClick={(e) => handleCopyFile(file, e)}
                          onMouseDown={(e) => e.stopPropagation()}
                          title={
                            file.isDirectory
                              ? 'Copy folder to clipboard (paste with Ctrl+V)'
                              : 'Copy file to clipboard (paste with Ctrl+V)'
                          }
                          className={`w-5 h-5 shrink-0 rounded-md flex items-center justify-center transition-colors cursor-pointer pointer-events-auto ${
                            copiedId === file.id
                              ? 'text-emerald-300 bg-emerald-500/15'
                              : 'text-white/55 hover:text-cyan-200 hover:bg-white/[0.10]'
                          }`}
                        >
                          {copiedId === file.id ? (
                            <Check size={13} strokeWidth={2} className="pointer-events-none" />
                          ) : (
                            <Copy size={13} strokeWidth={2} className="pointer-events-none" />
                          )}
                        </button>
                      )}

                      {!isMissing && (
                        <button
                          type="button"
                          data-testid="shelf-reveal-btn"
                          onClick={(e) => handleRevealFile(file, e)}
                          onMouseDown={(e) => e.stopPropagation()}
                          title="Show in Explorer"
                          className="w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-white/55 hover:text-cyan-200 hover:bg-white/[0.10] transition-colors cursor-pointer pointer-events-auto"
                        >
                          <FolderSearch size={13} strokeWidth={2} className="pointer-events-none" />
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid="shelf-remove-btn"
                        onClick={(e) => handleRemoveFile(file.id, e)}
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Remove from shelf (keeps original file)"
                        className="w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-white/55 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer pointer-events-auto"
                      >
                        <X size={13} strokeWidth={2} className="pointer-events-none" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Drag-Over Overlay When Shelf Is Already Populated */}
        {effectiveDragOver && files.length > 0 && (
          <div
            data-testid="shelf-drag-overlay"
            className="absolute inset-x-0 top-1.5 bottom-0.5 z-20 rounded-2xl bg-[#090D16]/90 backdrop-blur-md border border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.18)] flex flex-col items-center justify-center gap-0.5 pointer-events-none"
          >
            <span className="text-[12px] font-semibold text-cyan-200">
              Drop to stage files
            </span>
            <span className="text-[10px] text-white/50">
              Duplicates are skipped automatically
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
