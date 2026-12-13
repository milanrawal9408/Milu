import React, { useState, useRef } from 'react'
import { FolderDown, ArrowLeftRight, Upload, X, File } from 'lucide-react'

function getFileName(filePath) {
  const parts = String(filePath || '').split(/[\\/]/)
  return parts[parts.length - 1] || filePath
}

function extractDroppedPaths(e) {
  const dropped = Array.from(e.dataTransfer?.files || [])
  if (dropped.length === 0) return []
  const getPath = window.api?.shelf?.getPathForFile || window.api?.converter?.getPathForFile
  return dropped
    .map((f) => {
      const resolved = typeof getPath === 'function' ? getPath(f) : ''
      return resolved || f.path || ''
    })
    .filter(Boolean)
}

export default function InlineDropChooser({
  mode = 'dragging',
  pendingFiles = [],
  onChoose,
  onCancel
}) {
  const [hoveredCard, setHoveredCard] = useState(null) // null | 'shelf' | 'converter'
  const shelfDepthRef = useRef(0)
  const convDepthRef = useRef(0)

  const isPending = mode === 'pending'
  const fileCount = Array.isArray(pendingFiles) ? pendingFiles.length : 0
  const headerTitle = isPending
    ? fileCount === 1
      ? getFileName(pendingFiles[0])
      : `${fileCount} files ready`
    : 'Drop to choose destination'

  const handleCardDragEnter = (card, depthRef) => (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault()
    depthRef.current += 1
    setHoveredCard(card)
  }

  const handleCardDragOver = (card) => (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    if (hoveredCard !== card) setHoveredCard(card)
  }

  const handleCardDragLeave = (card, depthRef) => (e) => {
    e.preventDefault()
    depthRef.current = Math.max(0, depthRef.current - 1)
    if (depthRef.current === 0) {
      setHoveredCard((prev) => (prev === card ? null : prev))
    }
  }

  const handleCardDrop = (card) => (e) => {
    e.preventDefault()
    e.stopPropagation()
    shelfDepthRef.current = 0
    convDepthRef.current = 0
    setHoveredCard(null)

    const paths = extractDroppedPaths(e)
    if (paths.length > 0) {
      onChoose?.(card, paths)
    } else if (isPending && fileCount > 0) {
      onChoose?.(card, pendingFiles)
    } else {
      onCancel?.()
    }
  }

  const handleCardClick = (card) => (e) => {
    e.stopPropagation()
    if (isPending && fileCount > 0) {
      onChoose?.(card, pendingFiles)
    }
  }

  return (
    <div
      data-testid="inline-drop-chooser"
      className="w-full h-full flex flex-col justify-between pb-3 pt-0.5 px-0.5 text-[#F3F4F6] select-none"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 px-1 min-w-0 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-5 h-5 rounded-md bg-white/[0.06] border border-white/[0.10] flex items-center justify-center text-sky-300 shrink-0">
            {isPending ? <File className="w-3 h-3" /> : <Upload className="w-3 h-3" />}
          </div>
          <span className="text-[12px] font-medium text-[#E5E7EB] truncate">
            {headerTitle}
          </span>
          {isPending && (
            <span className="text-[10.5px] text-[#8E939E] shrink-0">
              · Choose destination
            </span>
          )}
        </div>

        {isPending && (
          <button
            type="button"
            aria-label="Cancel"
            data-testid="inline-drop-cancel"
            onClick={(e) => {
              e.stopPropagation()
              onCancel?.()
            }}
            className="w-5 h-5 rounded-md flex items-center justify-center text-[#8E939E] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Full-Height Side-by-Side Destination Cards */}
      <div className="grid grid-cols-2 gap-2.5 flex-1 min-h-0 pt-2">
        {/* Card 1: Temporary Shelf */}
        <div
          role="button"
          tabIndex={0}
          data-testid="inline-drop-shelf"
          onDragEnter={handleCardDragEnter('shelf', shelfDepthRef)}
          onDragOver={handleCardDragOver('shelf')}
          onDragLeave={handleCardDragLeave('shelf', shelfDepthRef)}
          onDrop={handleCardDrop('shelf')}
          onClick={handleCardClick('shelf')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleCardClick('shelf')(e)
          }}
          className={`rounded-2xl border p-3 flex flex-col justify-between transition-all ${
            hoveredCard === 'shelf'
              ? 'bg-sky-500/[0.18] border-sky-400/65 shadow-[0_0_20px_rgba(56,189,248,0.22)] scale-[1.01]'
              : 'bg-white/[0.04] hover:bg-sky-500/[0.12] border-white/[0.10] hover:border-sky-400/45'
          } ${isPending ? 'cursor-pointer' : ''}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <FolderDown className="w-4 h-4" />
            </div>
            <span className="text-[12.5px] font-semibold text-[#F3F4F6] leading-tight">
              Temporary Shelf
            </span>
          </div>
          <span className="text-[11px] text-[#9CA3AF] leading-snug">
            Hold for quick drag-out
          </span>
        </div>

        {/* Card 2: File Converter */}
        <div
          role="button"
          tabIndex={0}
          data-testid="inline-drop-converter"
          onDragEnter={handleCardDragEnter('converter', convDepthRef)}
          onDragOver={handleCardDragOver('converter')}
          onDragLeave={handleCardDragLeave('converter', convDepthRef)}
          onDrop={handleCardDrop('converter')}
          onClick={handleCardClick('converter')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleCardClick('converter')(e)
          }}
          className={`rounded-2xl border p-3 flex flex-col justify-between transition-all ${
            hoveredCard === 'converter'
              ? 'bg-violet-500/[0.18] border-violet-400/65 shadow-[0_0_20px_rgba(167,139,250,0.22)] scale-[1.01]'
              : 'bg-white/[0.04] hover:bg-violet-500/[0.12] border-white/[0.10] hover:border-violet-400/45'
          } ${isPending ? 'cursor-pointer' : ''}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <span className="text-[12.5px] font-semibold text-[#F3F4F6] leading-tight">
              File Converter
            </span>
          </div>
          <span className="text-[11px] text-[#9CA3AF] leading-snug">
            Convert to PDF, DOCX, JPG…
          </span>
        </div>
      </div>
    </div>
  )
}
