import React, { useState, useEffect } from 'react'
import {
  FolderDown,
  FileText,
  FileCode,
  Image as ImageIcon,
  Archive,
  File,
  Copy,
  Check,
  X,
  Trash2
} from 'lucide-react'

const DEFAULT_FILES = [
  { id: '1', name: 'milu-spec-sheet.pdf', size: '240 KB', ext: 'pdf' },
  { id: '2', name: 'app-icon-preview.png', size: '1.2 MB', ext: 'png' }
]

function getFileIcon(ext) {
  const e = (ext || '').toLowerCase()
  if (['png', 'jpg', 'jpeg', 'svg', 'webp', 'gif'].includes(e)) return ImageIcon
  if (['js', 'jsx', 'ts', 'tsx', 'html', 'css', 'json', 'py', 'rs'].includes(e)) return FileCode
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(e)) return Archive
  if (['pdf', 'txt', 'md', 'doc', 'docx'].includes(e)) return FileText
  return File
}

export default function ShelfModule() {
  const [files, setFiles] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_shelf_files')
      return saved ? JSON.parse(saved) : DEFAULT_FILES
    } catch {
      return DEFAULT_FILES
    }
  })
  const [isDragOver, setIsDragOver] = useState(false)
  const [copiedId, setCopiedId] = useState(null)

  useEffect(() => {
    try {
      localStorage.setItem('milu_shelf_files', JSON.stringify(files))
    } catch (e) {
      console.error('Failed to save shelf files:', e)
    }
  }, [files])

  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedList = Array.from(e.dataTransfer.files).map((f) => {
        const parts = f.name.split('.')
        const ext = parts.length > 1 ? parts.pop() : ''
        const sizeKb = Math.round(f.size / 1024)
        const sizeStr = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`

        return {
          id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          name: f.name,
          path: f.path || f.name,
          size: sizeStr,
          ext: ext
        }
      })

      setFiles((prev) => [...droppedList, ...prev])
    }
  }

  const removeFile = (id, e) => {
    e.stopPropagation()
    setFiles((prev) => prev.filter((f) => f.id !== id))
  }

  const clearAll = (e) => {
    e.stopPropagation()
    setFiles([])
  }

  const copyFilePath = (file, e) => {
    e.stopPropagation()
    const textToCopy = file.path || file.name
    navigator.clipboard?.writeText(textToCopy)
    setCopiedId(file.id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`w-full h-full flex flex-col min-h-0 justify-between px-1 select-none rounded-xl transition-all pointer-events-auto ${
        isDragOver
          ? 'bg-cyan-500/10 border-2 border-dashed border-cyan-400'
          : 'bg-transparent'
      }`}
    >
      {/* Top Header & Actions */}
      <div className="flex items-center justify-between text-xs pb-1">
        <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
          <FolderDown className="w-3.5 h-3.5 text-cyan-400" />
          <span>Desktop File Shelf</span>
          <span className="text-[10px] text-slate-400 font-normal">
            ({files.length} items)
          </span>
        </div>

        {files.length > 0 && (
          <button
            type="button"
            onClick={clearAll}
            title="Clear all shelved files"
            className="text-[9px] text-slate-400 hover:text-rose-400 flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
          >
            <Trash2 className="w-2.5 h-2.5" />
            Clear
          </button>
        )}
      </div>

      {/* File List or Empty Dropzone */}
      <div className="flex-1 overflow-y-auto space-y-1 pr-1 custom-scrollbar max-h-[58px]">
        {files.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center py-1">
            <span className="text-[11px] font-medium text-slate-300">
              Drag & drop files here
            </span>
            <span className="text-[9px] text-slate-500">
              Drop any file from Windows Explorer to shelf it
            </span>
          </div>
        ) : (
          files.map((file) => {
            const Icon = getFileIcon(file.ext)
            const isCopied = copiedId === file.id

            return (
              <div
                key={file.id}
                className="flex items-center justify-between px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 group transition-colors pointer-events-auto"
              >
                <div className="flex items-center gap-2 truncate flex-1 mr-2">
                  <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-[11px] text-slate-200 truncate">
                    {file.name}
                  </span>
                  <span className="text-[9px] text-slate-500 font-mono shrink-0">
                    {file.size}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => copyFilePath(file, e)}
                    title="Copy filename or path"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
                  >
                    {isCopied ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => removeFile(file.id, e)}
                    title="Remove from shelf"
                    className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

