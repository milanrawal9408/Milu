import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  ArrowLeftRight,
  Upload,
  X,
  CheckCircle2,
  FolderOpen,
  ExternalLink,
  RotateCcw,
  AlertCircle,
  Loader2,
  FileText,
  Image as ImageIcon,
  FileSpreadsheet,
  Presentation,
  FileVideo,
  Minimize2
} from 'lucide-react'
import {
  IMAGE_EXTENSIONS,
  getValidTargetsForFiles,
  getDefaultTargetForFiles,
  renderPdfPages,
  extractPdfText,
  transcodeImageBytes,
  renderIcoFramesFromImageBytes
} from '../../utils/clientConverter.js'

const EMPTY_FORMAT_BADGES = [
  { label: 'PDF', cls: 'bg-rose-500/10 border-rose-400/20 text-rose-300/85' },
  { label: 'DOCX', cls: 'bg-sky-500/10 border-sky-400/20 text-sky-300/85' },
  { label: 'PPTX', cls: 'bg-amber-500/10 border-amber-400/20 text-amber-300/85' },
  { label: 'IMG', cls: 'bg-emerald-500/10 border-emerald-400/20 text-emerald-300/85' },
  { label: 'XLSX', cls: 'bg-teal-500/10 border-teal-400/20 text-teal-300/85' },
  { label: 'MP4', cls: 'bg-fuchsia-500/10 border-fuchsia-400/20 text-fuchsia-300/85' }
]

function formatSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getBadgeStyle(ext) {
  const e = String(ext || '').toLowerCase()
  if (e === 'pdf') return { bg: 'bg-rose-500/15 text-rose-300 border-rose-400/25', Icon: FileText }
  if (IMAGE_EXTENSIONS.has(e)) return { bg: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25', Icon: ImageIcon }
  if (['xlsx', 'xls', 'csv', 'json', 'tsv', 'ods'].includes(e)) {
    return { bg: 'bg-teal-500/15 text-teal-300 border-teal-400/25', Icon: FileSpreadsheet }
  }
  if (['pptx', 'ppt'].includes(e)) return { bg: 'bg-amber-500/15 text-amber-300 border-amber-400/25', Icon: Presentation }
  if (['mp4', 'mov', 'mkv', 'avi', 'webm'].includes(e)) {
    return { bg: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/25', Icon: FileVideo }
  }
  if (['md', 'markdown'].includes(e)) return { bg: 'bg-violet-500/15 text-violet-300 border-violet-400/25', Icon: FileText }
  return { bg: 'bg-sky-500/15 text-sky-300 border-sky-400/25', Icon: FileText }
}

function parseStepProgress(text) {
  const m = String(text || '').match(/(\d+)\s*\/\s*(\d+)/)
  if (!m) return null
  const cur = Number(m[1])
  const tot = Number(m[2])
  if (!Number.isFinite(cur) || !Number.isFinite(tot) || tot <= 0) return null
  return Math.max(8, Math.min(100, Math.round((cur / tot) * 100)))
}

export default function ConverterModule({
  pendingFiles = null,
  onConsumePendingFiles = null
} = {}) {
  const [files, setFiles] = useState([])
  const [targetFormat, setTargetFormat] = useState('')
  const [outputMode, setOutputMode] = useState(() => {
    try {
      return localStorage.getItem('milu_converter_out_mode') === 'downloads'
        ? 'downloads'
        : 'same-folder'
    } catch {
      return 'same-folder'
    }
  })
  const [hasOfficeEngine, setHasOfficeEngine] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const [isConverting, setIsConverting] = useState(false)
  const [activeRunFormat, setActiveRunFormat] = useState('')
  const [convertElapsedMs, setConvertElapsedMs] = useState(0)
  const [progressText, setProgressText] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [result, setResult] = useState(null)
  const dragDepthRef = useRef(0)
  const lastConsumedPendingIdRef = useRef(null)

  useEffect(() => {
    if (!isConverting) {
      setConvertElapsedMs(0)
      return undefined
    }
    const startedAt = Date.now()
    setConvertElapsedMs(0)
    const timer = setInterval(() => {
      setConvertElapsedMs(Date.now() - startedAt)
    }, 100)
    return () => clearInterval(timer)
  }, [isConverting])

  useEffect(() => {
    try {
      localStorage.setItem('milu_converter_out_mode', outputMode)
    } catch {}
  }, [outputMode])

  useEffect(() => {
    let active = true
    window.api?.converter?.getCapabilities?.()
      .then((caps) => {
        if (!active || !caps) return
        if (caps.word || caps.powerpoint || caps.excel || caps.libreOffice) {
          setHasOfficeEngine(true)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const validTargets = useMemo(() => getValidTargetsForFiles(files), [files])

  useEffect(() => {
    if (files.length === 0) {
      setTargetFormat('')
      return
    }
    if (!validTargets.some((t) => t.id === targetFormat)) {
      setTargetFormat(getDefaultTargetForFiles(files))
    }
  }, [files, validTargets, targetFormat])

  const loadFilesList = (inspectedList) => {
    const valid = Array.isArray(inspectedList) ? inspectedList.filter(Boolean) : []
    if (valid.length === 0) {
      setErrorMsg('No supported files found.')
      return
    }
    setFiles(valid)
    setTargetFormat(getDefaultTargetForFiles(valid))
    setResult(null)
    setErrorMsg('')
    setProgressText('')
  }

  // Consume external drops or Shelf transfers routed to Converter
  useEffect(() => {
    if (!pendingFiles || pendingFiles.id === lastConsumedPendingIdRef.current) return
    lastConsumedPendingIdRef.current = pendingFiles.id
    onConsumePendingFiles?.(pendingFiles.id)

    const items = Array.isArray(pendingFiles.files) ? pendingFiles.files : []
    const rawPaths = Array.isArray(pendingFiles.paths) ? pendingFiles.paths : []

    if (items.length > 0 && items.every((item) => item && typeof item.ext === 'string' && !item.isDirectory)) {
      loadFilesList(items)
      return
    }

    const pathsToInspect =
      rawPaths.length > 0
        ? rawPaths
        : items.filter((item) => item && !item.isDirectory && item.path).map((item) => item.path)

    if (pathsToInspect.length > 0) {
      window.api?.converter?.inspectFiles?.(pathsToInspect).then((res) => {
        if (res?.ok && Array.isArray(res.files) && res.files.length > 0) {
          loadFilesList(res.files)
        } else {
          setErrorMsg('Folders are not supported by File Converter.')
        }
      }).catch(() => {
        setErrorMsg('Failed to inspect dropped files.')
      })
    }
  }, [pendingFiles, onConsumePendingFiles])

  const handleBrowse = async (e) => {
    e?.stopPropagation?.()
    setErrorMsg('')
    try {
      const res = await window.api?.converter?.pickFiles?.()
      if (res && !res.canceled && Array.isArray(res.files) && res.files.length > 0) {
        loadFilesList(res.files)
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to browse files.')
    }
  }

  const handleDragEnter = (e) => {
    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files')
    if (!hasFiles) return
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current += 1
    setIsDragOver(true)
  }

  const handleDragOver = (e) => {
    const hasFiles = Array.from(e.dataTransfer?.types || []).includes('Files')
    if (!hasFiles) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    if (!isDragOver) setIsDragOver(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragOver(false)
    }
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setIsDragOver(false)
    setErrorMsg('')

    const dropped = Array.from(e.dataTransfer?.files || [])
    if (dropped.length === 0) return

    const getPath = window.api?.converter?.getPathForFile || window.api?.shelf?.getPathForFile
    const paths = dropped
      .map((f) => {
        const resolved = typeof getPath === 'function' ? getPath(f) : ''
        return resolved || f.path || ''
      })
      .filter(Boolean)

    if (paths.length === 0) {
      setErrorMsg('Could not resolve file path from drop.')
      return
    }

    try {
      const res = await window.api?.converter?.inspectFiles?.(paths)
      if (res?.ok && Array.isArray(res.files)) {
        loadFilesList(res.files)
      } else {
        setErrorMsg('Could not read dropped files.')
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to inspect dropped files.')
    }
  }

  const handleReset = (e) => {
    e?.stopPropagation?.()
    setFiles([])
    setTargetFormat('')
    setResult(null)
    setErrorMsg('')
    setProgressText('')
  }

  const handleConvert = async (e) => {
    e?.stopPropagation?.()
    if (isConverting || files.length === 0 || !targetFormat) return

    setIsConverting(true)
    setActiveRunFormat(targetFormat)
    setErrorMsg('')
    setProgressText('Preparing...')

    try {
      const primary = files[0]
      const primaryExt = String(primary.ext || '').toLowerCase()
      const payload = {
        files: files.map((f) => f.path),
        targetFormat,
        outputMode
      }

      // Client-side PDF rendering / text extraction via Chromium Canvas + pdfjs-dist
      if (files.length === 1 && primaryExt === 'pdf' && ['png', 'jpg', 'pptx', 'txt', 'docx'].includes(targetFormat)) {
        let skipClientPdfExtract = false
        if (targetFormat === 'docx') {
          try {
            const caps = await window.api?.converter?.getCapabilities?.()
            if (caps?.word) skipClientPdfExtract = true
          } catch {}
        }

        if (!skipClientPdfExtract) {
          setProgressText('Reading PDF...')
          const bytesRes = await window.api?.converter?.readFileBytes?.(primary.path)
          if (!bytesRes?.ok || !bytesRes.data) {
            throw new Error(bytesRes?.error || 'Failed to read PDF file.')
          }

          if (targetFormat === 'png' || targetFormat === 'jpg' || targetFormat === 'pptx') {
            const renderFmt = targetFormat === 'pptx' ? 'png' : targetFormat
            payload.renderedPages = await renderPdfPages(
              bytesRes.data,
              renderFmt,
              1.6,
              (cur, tot) => setProgressText(`Converting page ${cur}/${tot}...`)
            )
          } else {
            const extracted = await extractPdfText(
              bytesRes.data,
              (cur, tot) => setProgressText(`Reading page ${cur}/${tot}...`)
            )
            payload.extractedText = extracted.text
          }
        } else {
          setProgressText('Converting via Word...')
        }
      }

      // Client-side Image transcoding (supports single or multi-image -> PDF, or ICO/PNG/JPG/WEBP/BMP)
      if (files.every((f) => IMAGE_EXTENSIONS.has(String(f.ext || '').toLowerCase()))) {
        if (targetFormat === 'ico') {
          setProgressText('Generating icon...')
          const bytesRes = await window.api?.converter?.readFileBytes?.(primary.path)
          if (!bytesRes?.ok || !bytesRes.data) {
            throw new Error(bytesRes?.error || 'Failed to read image file.')
          }
          payload.icoFrames = await renderIcoFramesFromImageBytes(bytesRes.data, primaryExt)
        } else {
          const imagePayloads = new Array(files.length)
          const canvasTarget =
            targetFormat === 'pdf'
              ? (primaryExt === 'jpg' || primaryExt === 'jpeg' ? 'jpg' : 'png')
              : targetFormat

          let nextIdx = 0
          let completedImgs = 0
          const imgWorkers = Math.min(4, Math.max(1, files.length))

          const runImageWorker = async () => {
            while (nextIdx < files.length) {
              const i = nextIdx++
              const f = files[i]
              const bytesRes = await window.api?.converter?.readFileBytes?.(f.path)
              if (!bytesRes?.ok || !bytesRes.data) {
                throw new Error(bytesRes?.error || `Failed to read ${f.name}`)
              }
              const fExt = String(f.ext || '').toLowerCase()
              const perFileTarget =
                targetFormat === 'pdf' ? (fExt === 'jpg' || fExt === 'jpeg' ? 'jpg' : 'png') : canvasTarget
              imagePayloads[i] = await transcodeImageBytes(bytesRes.data, fExt, perFileTarget)
              completedImgs += 1
              setProgressText(
                files.length > 1
                  ? `Converting image ${completedImgs}/${files.length}...`
                  : 'Encoding image...'
              )
              await new Promise((r) => setTimeout(r, 0))
            }
          }

          setProgressText(
            files.length > 1 ? `Converting image 1/${files.length}...` : 'Encoding image...'
          )
          await Promise.all(Array.from({ length: imgWorkers }, runImageWorker))
          payload.imagePayloads = imagePayloads
        }
      }

      setProgressText('Saving output...')
      const convRes = await window.api?.converter?.convert?.(payload)
      if (!convRes?.ok) {
        throw new Error(convRes?.error || 'Conversion failed.')
      }
      setResult(convRes)
      setProgressText('')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('milu:companion-react', { detail: { type: 'excited' } }))
      }
    } catch (err) {
      const msg = String(err?.message || 'Conversion failed.')
      if (/password/i.test(msg)) {
        setErrorMsg('File is password-protected or encrypted.')
      } else {
        setErrorMsg(msg)
      }
      setProgressText('')
    } finally {
      setIsConverting(false)
      setActiveRunFormat('')
    }
  }

  const handleCompress = async (e) => {
    e?.stopPropagation?.()
    if (isConverting || files.length === 0) return

    setIsConverting(true)
    setActiveRunFormat('zip')
    setErrorMsg('')
    setProgressText('Compressing into ZIP...')

    try {
      await new Promise((r) => setTimeout(r, 0))
      const convRes = await window.api?.converter?.convert?.({
        files: files.map((f) => f.path),
        targetFormat: 'zip',
        outputMode
      })
      if (!convRes?.ok) {
        throw new Error(convRes?.error || 'Compression failed.')
      }
      setResult(convRes)
      setProgressText('')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('milu:companion-react', { detail: { type: 'excited' } }))
      }
    } catch (err) {
      setErrorMsg(String(err?.message || 'Compression failed.'))
      setProgressText('')
    } finally {
      setIsConverting(false)
      setActiveRunFormat('')
    }
  }

  const renderHeaderBar = ({ done = false } = {}) => (
    <div className="w-full h-[20px] flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-white/45 leading-none shrink-0">
          File Converter
        </span>

        <span
          className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-full border text-[9px] font-medium leading-none shrink-0 ${
            done
              ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300/90'
              : 'bg-white/[0.04] border-white/[0.08] text-white/60'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              done
                ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]'
                : 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.75)]'
            }`}
          />
          <span>{done ? (result?.engineUsed || 'Done') : (hasOfficeEngine ? 'Office' : 'Local')}</span>
        </span>
      </div>

      <div className="inline-flex items-center rounded-lg bg-white/[0.04] border border-white/[0.08] p-[2px] shrink-0">
        {[
          { id: 'same-folder', label: 'Same folder' },
          { id: 'downloads', label: 'Downloads' }
        ].map((opt) => {
          const active = outputMode === opt.id
          return (
            <button
              key={opt.id}
              type="button"
              disabled={isConverting}
              onClick={(e) => {
                e.stopPropagation()
                setOutputMode(opt.id)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className={`px-2 py-[2px] rounded-[5px] text-[9.5px] font-medium leading-tight transition-all cursor-pointer pointer-events-auto disabled:opacity-50 ${
                active
                  ? 'bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'text-white/45 hover:text-white/80'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )

  // ===========================================================================
  // COMPLETED STATE
  // ===========================================================================
  if (result?.ok) {
    return (
      <div
        data-testid="converter-module-done"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-[#E5E7EB] pointer-events-auto"
      >
        {renderHeaderBar({ done: true })}

        <div className="relative flex-1 min-h-0 flex flex-col justify-between pt-1.5 pb-0.5 gap-1.5">
          <div
            className={`relative rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 overflow-hidden transition-all ${
              isDragOver
                ? 'bg-cyan-500/[0.12] border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                : 'bg-gradient-to-r from-emerald-500/[0.10] via-teal-500/[0.06] to-cyan-500/[0.04] border-emerald-400/25 shadow-[0_0_18px_rgba(16,185,129,0.08)]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold text-white/95 truncate leading-tight">
                  {result.outputName}
                </div>
                <div className="text-[10px] text-emerald-200/75 flex items-center gap-1.5 mt-0.5 truncate leading-tight">
                  <span>Ready</span>
                  {typeof result.pageCount === 'number' && result.pageCount > 0 && (
                    <>
                      <span>·</span>
                      <span>
                        {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-400/10 border border-emerald-400/25 text-[9.5px] font-medium text-emerald-200">
              {result.engineUsed || 'Local'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  window.api?.converter?.openFile?.(result.outputPath)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gradient-to-r from-cyan-500/25 via-sky-500/25 to-violet-500/20 hover:from-cyan-500/35 hover:to-violet-500/30 border border-cyan-400/35 text-[11px] font-medium text-white shadow-[0_0_12px_rgba(34,211,238,0.12)] transition-all cursor-pointer pointer-events-auto"
              >
                <ExternalLink className="w-3 h-3 text-cyan-200" />
                Open
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  window.api?.converter?.showInFolder?.(result.outputPath)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-white/85 transition-colors cursor-pointer pointer-events-auto"
              >
                <FolderOpen className="w-3 h-3 text-white/70" />
                Folder
              </button>
            </div>

            <button
              type="button"
              onClick={handleReset}
              onMouseDown={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-[11px] font-medium text-white/65 hover:text-white transition-colors cursor-pointer pointer-events-auto"
            >
              <RotateCcw className="w-3 h-3" />
              New
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ===========================================================================
  // EMPTY STATE
  // ===========================================================================
  if (files.length === 0) {
    return (
      <div
        data-testid="converter-module-empty"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="w-full h-full py-0.5 px-1.5 flex flex-col justify-between select-none text-[#E5E7EB] pointer-events-auto"
      >
        {renderHeaderBar()}

        <div className="flex-1 min-h-0 pt-1.5 pb-0.5 flex flex-col">
          <div
            onClick={handleBrowse}
            className={`relative w-full h-full rounded-2xl border px-3.5 py-2.5 flex flex-col justify-between overflow-hidden transition-all duration-200 cursor-pointer pointer-events-auto ${
              isDragOver
                ? 'bg-gradient-to-b from-cyan-500/[0.10] to-violet-500/[0.05] border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                : 'bg-gradient-to-b from-white/[0.04] to-white/[0.015] hover:from-white/[0.055] hover:to-white/[0.02] border-white/[0.09] hover:border-white/[0.16]'
            }`}
          >
            {/* Subtle Radial Aurora Ambient Glow Behind Drop Icon */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -top-6 -left-4 w-40 h-28 rounded-full blur-2xl transition-opacity duration-200 ${
                isDragOver
                  ? 'opacity-90 bg-gradient-to-br from-cyan-500/20 to-violet-500/20'
                  : 'opacity-70 bg-gradient-to-br from-cyan-500/10 to-violet-500/10'
              }`}
            />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border transition-all duration-200 ${
                    isDragOver
                      ? 'bg-gradient-to-br from-cyan-500/25 to-violet-500/25 border-cyan-400/45 text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.22)] scale-105'
                      : 'bg-gradient-to-br from-cyan-500/15 to-violet-500/15 border-cyan-400/20 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.12)]'
                  }`}
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </div>

                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-white/95 truncate leading-tight">
                    {isDragOver ? 'Drop files to convert' : 'Drop files to convert'}
                  </div>
                  {errorMsg ? (
                    <div className="text-[10.5px] text-rose-300 flex items-center gap-1 mt-0.5 truncate leading-tight">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span className="truncate">{errorMsg}</span>
                    </div>
                  ) : (
                    <div className="text-[10.5px] text-white/50 truncate mt-0.5 leading-tight">
                      {isDragOver ? 'Release anywhere to load into converter' : 'Instant, offline & unlimited'}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-testid="converter-browse-btn"
                onClick={handleBrowse}
                onMouseDown={(e) => e.stopPropagation()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] hover:border-cyan-400/30 text-[11.5px] font-medium text-white transition-all cursor-pointer pointer-events-auto"
              >
                <Upload className="w-3 h-3 text-cyan-200/90" />
                Browse
              </button>
            </div>

            <div className="relative z-10 grid grid-cols-6 gap-1.5 pt-1.5 border-t border-white/[0.06]">
              {EMPTY_FORMAT_BADGES.map((b) => (
                <span
                  key={b.label}
                  className={`text-[9.5px] font-semibold tracking-wide px-1.5 py-[2px] rounded-md border text-center leading-tight ${b.cls}`}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ===========================================================================
  // LOADED & CONVERTING STATES
  // ===========================================================================
  const primary = files[0]
  const badgeMeta = getBadgeStyle(primary.ext)
  const BadgeIcon = badgeMeta.Icon
  const steppedPercent = parseStepProgress(progressText)
  const activeConvStage = /saving|writing/i.test(progressText)
    ? 2
    : /converting|encoding|generating|compressing/i.test(progressText)
      ? 1
      : 0
  const elapsedLabel = `${(convertElapsedMs / 1000).toFixed(1)}s`

  return (
    <div
      data-testid="converter-module-loaded"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-[#E5E7EB] pointer-events-auto"
    >
      {isConverting && (
        <style>{`@keyframes miluConvShimmer { 0% { transform: translateX(-110%); } 100% { transform: translateX(260%); } }`}</style>
      )}

      {renderHeaderBar()}

      <div className="flex-1 min-h-0 flex flex-col justify-between pt-1.5 pb-0.5 gap-1.5">
        {/* Source File Obsidian-Glass Pill Card */}
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-colors ${
            isDragOver
              ? 'bg-cyan-500/10 border-cyan-400/45'
              : 'bg-white/[0.04] border-white/[0.08]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-semibold uppercase tracking-wide shrink-0 ${badgeMeta.bg}`}
            >
              <BadgeIcon className="w-3 h-3" />
              {primary.ext || 'FILE'}
            </span>
            <span className="text-[11.5px] font-medium text-white/95 truncate">
              {files.length > 1 ? `${files.length} files ready` : primary.name}
            </span>
            {files.length === 1 && primary.sizeBytes !== null && (
              <span className="text-[10px] text-white/45 shrink-0 tabular-nums">
                {formatSize(primary.sizeBytes)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleReset}
            onMouseDown={(e) => e.stopPropagation()}
            disabled={isConverting}
            title="Clear selection"
            aria-label="Clear selection"
            className="w-5 h-5 rounded-md flex items-center justify-center text-white/45 hover:text-rose-300 hover:bg-rose-500/15 disabled:opacity-35 transition-colors cursor-pointer pointer-events-auto shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Middle Row: Engaging Live Progress Card OR Target Format Pills */}
        {isConverting ? (
          <div
            data-testid="converter-progress-card"
            className="relative rounded-xl bg-gradient-to-br from-cyan-500/[0.08] via-white/[0.03] to-violet-500/[0.07] border border-cyan-400/25 px-3 py-1.5 flex flex-col gap-1 overflow-hidden shadow-[0_0_18px_rgba(34,211,238,0.08)]"
          >
            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-300" />
                </span>
                <span className="font-medium text-cyan-100 truncate">
                  {progressText || 'Converting...'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-[1px] rounded bg-white/[0.07] border border-white/[0.10] text-[9px] font-semibold uppercase tracking-wide text-white/80">
                  {(primary.ext || 'FILE').toUpperCase()} → {String(activeRunFormat || targetFormat || '').replace('merge-', '').toUpperCase()}
                </span>
                {steppedPercent !== null && (
                  <span className="text-cyan-200 font-semibold tabular-nums text-[10px]">
                    {steppedPercent}%
                  </span>
                )}
              </div>
            </div>

            <div className="relative w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              {steppedPercent !== null ? (
                <div
                  style={{ width: `${steppedPercent}%` }}
                  className="relative h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-violet-400 transition-all duration-200 overflow-hidden"
                >
                  <div
                    style={{ animation: 'miluConvShimmer 1.15s ease-in-out infinite' }}
                    className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  />
                </div>
              ) : (
                <div
                  style={{ animation: 'miluConvShimmer 1.25s ease-in-out infinite' }}
                  className="h-full w-2/5 rounded-full bg-gradient-to-r from-cyan-400/80 via-sky-400 to-violet-400/85"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[9px] font-medium text-white/45">
              <div className="flex items-center gap-2">
                {['Read', 'Process', 'Save'].map((stepLabel, idx) => {
                  const isDoneStep = idx < activeConvStage
                  const isCurStep = idx === activeConvStage
                  return (
                    <span
                      key={stepLabel}
                      className={`inline-flex items-center gap-1 transition-colors ${
                        isCurStep
                          ? 'text-cyan-200'
                          : isDoneStep
                            ? 'text-emerald-300/80'
                            : 'text-white/35'
                      }`}
                    >
                      <span
                        className={`w-1 h-1 rounded-full ${
                          isCurStep
                            ? 'bg-cyan-300'
                            : isDoneStep
                              ? 'bg-emerald-400'
                              : 'bg-white/25'
                        }`}
                      />
                      {stepLabel}
                    </span>
                  )
                })}
              </div>

              <span className="tabular-nums text-white/55">{elapsedLabel}</span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap min-h-[26px]">
            {validTargets.length > 0 ? (
              <>
                <span className="text-[10px] font-medium uppercase tracking-wider text-white/40 mr-0.5 shrink-0">
                  To
                </span>
                {validTargets.map((fmt) => {
                  const active = targetFormat === fmt.id
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={isConverting}
                      onClick={(e) => {
                        e.stopPropagation()
                        setTargetFormat(fmt.id)
                        setErrorMsg('')
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      className={`px-2.5 py-0.5 rounded-lg text-[10.5px] font-semibold border transition-all cursor-pointer pointer-events-auto ${
                        active
                          ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                          : 'bg-white/[0.04] hover:bg-white/[0.09] hover:-translate-y-[0.5px] border-white/[0.09] text-white/75 hover:text-white'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  )
                })}
              </>
            ) : (
              <div className="text-[10.5px] text-amber-300/90 flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {files.length > 1
                    ? 'Compress to ZIP available below.'
                    : `Use Compress below to archive .${primary.ext || 'file'} into ZIP.`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Bottom Footer: Error/Hint + Primary Convert Button */}
        {isConverting ? (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] text-white/45 truncate">
              {outputMode === 'downloads' ? 'Destination: Downloads' : 'Destination: Same folder'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-cyan-200/85 shrink-0">
              <Loader2 className="w-3 h-3 animate-spin text-cyan-300" />
              {hasOfficeEngine && ['pdf', 'docx', 'pptx', 'doc', 'rtf', 'xlsx', 'xls'].includes(String(primary.ext || '').toLowerCase())
                ? 'Local / Office Engine'
                : 'Local Offline Engine'}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex-1">
              {errorMsg ? (
                <div className="text-[10px] text-rose-300 flex items-center gap-1 truncate leading-tight">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  <span className="truncate">{errorMsg}</span>
                </div>
              ) : (
                <span className="text-[10px] text-white/40 truncate block leading-tight">
                  {isDragOver
                    ? 'Release to replace selection'
                    : outputMode === 'downloads'
                      ? 'Saves copy to Downloads'
                      : 'Saves beside source file'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="converter-compress-btn"
                disabled={isConverting || files.length === 0}
                onClick={handleCompress}
                onMouseDown={(e) => e.stopPropagation()}
                title="Compress into a .zip archive"
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer pointer-events-auto bg-white/[0.06] hover:bg-emerald-500/15 border-white/[0.12] hover:border-emerald-400/35 text-white/90 hover:text-emerald-200"
              >
                <Minimize2 className="w-3.5 h-3.5 text-emerald-300/90" />
                <span>Compress</span>
              </button>

              <button
                type="button"
                data-testid="converter-convert-btn"
                disabled={isConverting || !targetFormat || validTargets.length === 0}
                onClick={handleConvert}
                onMouseDown={(e) => e.stopPropagation()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer pointer-events-auto bg-gradient-to-r from-cyan-500/25 via-sky-500/25 to-violet-500/25 hover:from-cyan-500/35 hover:to-violet-500/35 border-cyan-400/35 text-white shadow-[0_0_16px_rgba(34,211,238,0.15)]"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-200" />
                <span>Convert</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
