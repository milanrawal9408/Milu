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
  FolderSearch,
  AlertTriangle,
  Copy,
  Check,
  Plus,
  X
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
const DOC_EXTS = new Set(['txt', 'md', 'doc', 'docx', 'rtf', 'odt', 'pages'])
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
    return { Icon: Folder, tileClass: 'bg-amber-500/15 text-amber-300', badge: 'DIR' }
  }
  const e = (ext || '').toLowerCase()
  if (IMAGE_EXTS.has(e)) {
    return { Icon: ImageIcon, tileClass: 'bg-sky-500/15 text-sky-300', badge: e.toUpperCase() }
  }
  if (PDF_EXTS.has(e)) {
    return { Icon: FileText, tileClass: 'bg-rose-500/15 text-rose-300', badge: 'PDF' }
  }
  if (DOC_EXTS.has(e)) {
    return { Icon: FileText, tileClass: 'bg-blue-500/15 text-blue-300', badge: e.toUpperCase() }
  }
  if (SHEET_EXTS.has(e)) {
    return { Icon: FileSpreadsheet, tileClass: 'bg-emerald-500/15 text-emerald-300', badge: e.toUpperCase() }
  }
  if (CODE_EXTS.has(e)) {
    return { Icon: FileCode, tileClass: 'bg-cyan-500/15 text-cyan-300', badge: e.toUpperCase() }
  }
  if (AUDIO_EXTS.has(e)) {
    return { Icon: FileAudio, tileClass: 'bg-violet-500/15 text-violet-300', badge: e.toUpperCase() }
  }
  if (VIDEO_EXTS.has(e)) {
    return { Icon: FileVideo, tileClass: 'bg-fuchsia-500/15 text-fuchsia-300', badge: e.toUpperCase() }
  }
  if (ARCHIVE_EXTS.has(e)) {
    return { Icon: Archive, tileClass: 'bg-amber-500/15 text-amber-300', badge: e.toUpperCase() }
  }
  return {
    Icon: File,
    tileClass: 'bg-white/[0.07] text-[#A1A1AA]',
    badge: e ? e.slice(0, 5).toUpperCase() : 'FILE'
  }
}

function ShelfEmptyIllustration({ isDragOver }) {
  return (
    <div
      className={`relative w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
        isDragOver
          ? 'bg-sky-500/15 border border-sky-400/40 scale-105'
          : 'bg-white/[0.04] border border-white/[0.08]'
      }`}
    >
      <svg
        width="28"
        height="28"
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
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="1.1"
        />
        {/* Front crisp file card */}
        <rect
          x="10.5"
          y="4"
          width="12"
          height="15"
          rx="2.4"
          fill="#111620"
          stroke={isDragOver ? '#38BDF8' : 'rgba(229,231,235,0.45)'}
          strokeWidth="1.2"
        />
        {/* Subtle document lines */}
        <line
          x1="13.5"
          y1="8.5"
          x2="19.5"
          y2="8.5"
          stroke={isDragOver ? '#7DD3FC' : 'rgba(161,161,170,0.65)'}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1="13.5"
          y1="11.8"
          x2="18"
          y2="11.8"
          stroke="rgba(161,161,170,0.4)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <line
          x1="13.5"
          y1="15.1"
          x2="16.5"
          y2="15.1"
          stroke="rgba(56,189,248,0.75)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Shelf ledge */}
        <path
          d="M 4 22.5 L 24 22.5"
          stroke={isDragOver ? '#38BDF8' : 'rgba(56,189,248,0.55)'}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

export default function ShelfModule({
  externalDragOver = false,
  pendingDrop = null,
  onConsumePendingDrop = null
} = {}) {
  const [files, setFiles] = useState(() => loadShelfFiles())
  const [isDragOver, setIsDragOver] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [statusBanner, setStatusBanner] = useState(null) // { text: string, tone: 'info' | 'warn' }
  const [copiedId, setCopiedId] = useState(null)

  const dragDepthRef = useRef(0)
  const statusTimerRef = useRef(null)
  const copiedTimerRef = useRef(null)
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
    }
  }, [])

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

  const handleRemoveFile = (id, e) => {
    e.stopPropagation()
    updateFiles((prev) => prev.filter((f) => f.id !== id))
  }

  const handleClearShelf = (e) => {
    e.stopPropagation()
    if (files.length === 0) return
    updateFiles([])
    showStatus('Shelf cleared · originals kept', 'info')
  }

  const missingCount = files.filter((f) => !f.exists).length
  const effectiveDragOver = isDragOver || Boolean(externalDragOver)

  return (
    <div
      data-testid="shelf-module"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-[#E5E7EB] pointer-events-auto"
    >
      {/* Top Header Strip */}
      <div className="w-full h-[18px] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[#A1A1AA] leading-none shrink-0">
            File Shelf
          </span>

          {files.length > 0 && !statusBanner && (
            <span
              data-testid="shelf-count"
              className="text-[10px] font-medium text-[#9CA3AF] tabular-nums leading-none shrink-0"
            >
              {files.length} {files.length === 1 ? 'file' : 'files'}
              {missingCount > 0 ? ` · ${missingCount} missing` : ''}
            </span>
          )}

          {statusBanner && (
            <span
              data-testid="shelf-status-banner"
              className={`text-[9.5px] font-medium px-1.5 py-0.5 rounded-full leading-none truncate ${
                statusBanner.tone === 'warn'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-400/25'
                  : 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
              }`}
            >
              {statusBanner.text}
            </span>
          )}
        </div>

        {files.length > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="shelf-add-btn"
              onClick={handleBrowseFiles}
              onMouseDown={(e) => e.stopPropagation()}
              disabled={isBusy}
              title="Browse files to add to shelf"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer pointer-events-auto"
            >
              <Plus className="w-2.5 h-2.5 pointer-events-none" />
              <span>Add</span>
            </button>

            <button
              type="button"
              data-testid="shelf-clear-btn"
              onClick={handleClearShelf}
              onMouseDown={(e) => e.stopPropagation()}
              title="Clear shelf list (original files stay on your PC)"
              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/[0.08] transition-colors cursor-pointer pointer-events-auto"
            >
              Clear shelf
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area: Compact Empty Drop Zone OR Scrollable File Collection */}
      <div className="relative flex-1 min-h-0 pt-1.5 flex flex-col">
        {files.length === 0 ? (
          <div className="w-full h-full flex items-center">
            <div
              data-testid="shelf-empty-state"
              className={`w-full h-[94px] rounded-2xl border border-dashed px-4 flex items-center justify-between gap-3.5 transition-all duration-200 ${
                effectiveDragOver
                  ? 'bg-sky-500/[0.09] border-sky-400/65 shadow-[inset_0_0_24px_rgba(56,189,248,0.12)]'
                  : 'bg-white/[0.025] border-white/[0.12] hover:border-white/[0.18]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <ShelfEmptyIllustration isDragOver={effectiveDragOver} />

                <div className="min-w-0">
                  <div
                    className={`text-[12px] font-semibold leading-snug truncate transition-colors ${
                      effectiveDragOver ? 'text-sky-300' : 'text-[#E5E7EB]'
                    }`}
                  >
                    {effectiveDragOver ? 'Drop to stage files' : 'Your temporary file shelf'}
                  </div>
                  <div className="text-[10.5px] text-[#9CA3AF] leading-snug mt-0.5 truncate">
                    {effectiveDragOver
                      ? 'Original files remain untouched on disk.'
                      : 'Drop files from Explorer to keep them within reach.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="shelf-browse-btn"
                onClick={handleBrowseFiles}
                onMouseDown={(e) => e.stopPropagation()}
                disabled={isBusy}
                title="Browse files from your computer"
                className="h-[30px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] hover:border-sky-400/40 text-[#E5E7EB] text-[11px] font-medium flex items-center gap-1.5 shrink-0 transition-all active:scale-95 disabled:opacity-45 cursor-pointer pointer-events-auto"
              >
                <FolderOpen className="w-3.5 h-3.5 text-sky-300 pointer-events-none" />
                <span>Browse</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            data-testid="shelf-file-list"
            className="w-full h-full overflow-y-auto milu-shelf-scroll space-y-[4px] pr-0.5"
          >
            {files.map((file) => {
              const { Icon, tileClass, badge } = getFileVisualMeta(file.ext, file.isDirectory)
              const formattedSize = formatFileSize(file.sizeBytes)
              const isMissing = !file.exists

              return (
                <div
                  key={file.id}
                  data-testid="shelf-file-item"
                  data-file-path={file.path}
                  data-missing={isMissing ? 'true' : 'false'}
                  onClick={(e) => handleOpenFile(file, e)}
                  title={
                    isMissing
                      ? `File not found on disk: ${file.path}`
                      : file.isExecutable
                        ? `Click to reveal ${file.name} in Explorer`
                        : `Click to open ${file.name}`
                  }
                  className={`group h-[32px] px-2 rounded-xl border flex items-center justify-between gap-2 transition-colors pointer-events-auto ${
                    isMissing
                      ? 'bg-white/[0.02] hover:bg-white/[0.045] border-amber-400/20 cursor-default'
                      : 'bg-white/[0.035] hover:bg-white/[0.075] border-white/[0.05] hover:border-white/[0.11] cursor-pointer'
                  }`}
                >
                  {/* Left: Thumbnail or File-Type Icon + Filename */}
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div
                      className={`w-[22px] h-[22px] rounded-md shrink-0 flex items-center justify-center overflow-hidden ${
                        isMissing
                          ? 'bg-amber-500/15 text-amber-300'
                          : file.thumbnail
                            ? 'bg-black/40 ring-1 ring-inset ring-white/15'
                            : tileClass
                      }`}
                    >
                      {isMissing ? (
                        <AlertTriangle className="w-3 h-3 pointer-events-none" />
                      ) : file.thumbnail ? (
                        <img
                          src={file.thumbnail}
                          alt=""
                          data-testid="shelf-file-thumbnail"
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      ) : (
                        <Icon className="w-3 h-3 pointer-events-none" />
                      )}
                    </div>

                    <span
                      data-testid="shelf-file-name"
                      className={`text-[11.5px] font-medium truncate leading-[1.35] ${
                        isMissing
                          ? 'text-[#9CA3AF] line-through decoration-[#737373]'
                          : 'text-[#E5E7EB]'
                      }`}
                    >
                      {file.name}
                    </span>
                  </div>

                  {/* Right: Compact Metadata + Subtle Hover Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isMissing ? (
                      <span
                        data-testid="shelf-missing-badge"
                        className="text-[9px] font-medium px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/20 leading-none"
                      >
                        Missing
                      </span>
                    ) : (
                      <>
                        {formattedSize && (
                          <span
                            data-testid="shelf-file-size"
                            className="text-[10px] font-medium text-[#9CA3AF] tabular-nums leading-none"
                          >
                            {formattedSize}
                          </span>
                        )}
                        <span
                          data-testid="shelf-file-ext"
                          className="text-[8.5px] font-semibold tracking-wider uppercase text-[#A1A1AA] bg-white/[0.06] px-1.5 py-0.5 rounded leading-none"
                        >
                          {badge}
                        </span>
                      </>
                    )}

                    <div
                      className={`flex items-center gap-0.5 overflow-hidden transition-all duration-150 ${
                        isMissing
                          ? 'max-w-[24px] opacity-80 group-hover:opacity-100 ml-0.5'
                          : copiedId === file.id
                            ? 'max-w-[68px] opacity-100 ml-1'
                            : 'max-w-0 opacity-0 group-hover:max-w-[68px] group-hover:opacity-100 group-hover:ml-1 focus-within:max-w-[68px] focus-within:opacity-100 focus-within:ml-1'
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
                              : 'text-[#9CA3AF] hover:text-sky-300 hover:bg-white/[0.10]'
                          }`}
                        >
                          {copiedId === file.id ? (
                            <Check className="w-3 h-3 pointer-events-none" />
                          ) : (
                            <Copy className="w-3 h-3 pointer-events-none" />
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
                          className="w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-[#9CA3AF] hover:text-sky-300 hover:bg-white/[0.10] transition-colors cursor-pointer pointer-events-auto"
                        >
                          <FolderSearch className="w-3 h-3 pointer-events-none" />
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid="shelf-remove-btn"
                        onClick={(e) => handleRemoveFile(file.id, e)}
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Remove from shelf (keeps original file)"
                        className="w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-[#9CA3AF] hover:text-rose-300 hover:bg-white/[0.10] transition-colors cursor-pointer pointer-events-auto"
                      >
                        <X className="w-3 h-3 pointer-events-none" />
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
            className="absolute inset-x-0 top-1.5 bottom-0.5 z-20 rounded-xl bg-[#0B121B]/95 border border-dashed border-sky-400/70 flex flex-col items-center justify-center gap-0.5 pointer-events-none"
          >
            <span className="text-[12px] font-semibold text-sky-300">
              Drop files to add to shelf
            </span>
            <span className="text-[10px] text-[#A1A1AA]">
              Duplicates are skipped automatically
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
