import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// Safe non-destructive fallback for ES2025 Uint8Array.prototype.toHex on Electron/Chromium < 140
if (typeof Uint8Array.prototype.toHex !== 'function') {
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    value: function toHex() {
      let out = ''
      for (let i = 0; i < this.length; i++) {
        out += this[i].toString(16).padStart(2, '0')
      }
      return out
    },
    configurable: true,
    writable: true
  })
}

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0))

export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg', 'gif', 'ico'])

export function getValidTargetsForFiles(files = []) {
  if (!Array.isArray(files) || files.length === 0) return []

  const exts = files.map((f) => String(f.ext || '').toLowerCase())

  if (files.length > 1) {
    if (exts.every((e) => e === 'pdf')) {
      return [
        { id: 'merge-pdf', label: 'Merge PDF' },
        { id: 'zip', label: 'ZIP' }
      ]
    }
    if (exts.every((e) => IMAGE_EXTENSIONS.has(e))) {
      return [
        { id: 'pdf', label: 'PDF' },
        { id: 'zip', label: 'ZIP' }
      ]
    }
    return [{ id: 'zip', label: 'ZIP' }]
  }

  const ext = exts[0]
  if (ext === 'mp4') {
    return [{ id: 'zip', label: 'ZIP' }]
  }
  if (ext === 'pdf') {
    return [
      { id: 'docx', label: 'DOCX' },
      { id: 'txt', label: 'TXT' },
      { id: 'png', label: 'PNG' },
      { id: 'jpg', label: 'JPG' },
      { id: 'pptx', label: 'PPTX' }
    ]
  }

  if (IMAGE_EXTENSIONS.has(ext)) {
    const normalized = ext === 'jpeg' ? 'jpg' : ext
    const all = [
      { id: 'pdf', label: 'PDF' },
      { id: 'png', label: 'PNG' },
      { id: 'jpg', label: 'JPG' },
      { id: 'webp', label: 'WEBP' },
      { id: 'bmp', label: 'BMP' },
      { id: 'ico', label: 'ICO' }
    ]
    return all.filter((item) => item.id !== normalized)
  }

  if (ext === 'docx') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'html', label: 'HTML' },
      { id: 'txt', label: 'TXT' },
      { id: 'md', label: 'MD' }
    ]
  }
  if (ext === 'doc' || ext === 'rtf') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'docx', label: 'DOCX' },
      { id: 'txt', label: 'TXT' }
    ]
  }
  if (ext === 'md') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'html', label: 'HTML' },
      { id: 'docx', label: 'DOCX' },
      { id: 'txt', label: 'TXT' }
    ]
  }
  if (ext === 'html' || ext === 'htm') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'txt', label: 'TXT' },
      { id: 'md', label: 'MD' }
    ]
  }
  if (ext === 'txt') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'docx', label: 'DOCX' },
      { id: 'html', label: 'HTML' },
      { id: 'md', label: 'MD' }
    ]
  }
  if (ext === 'pptx' || ext === 'ppt') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'jpg', label: 'JPG' },
      { id: 'png', label: 'PNG' },
      { id: 'txt', label: 'TXT' }
    ]
  }
  if (ext === 'xlsx' || ext === 'xls') {
    return [
      { id: 'pdf', label: 'PDF' },
      { id: 'csv', label: 'CSV' },
      { id: 'json', label: 'JSON' },
      { id: 'html', label: 'HTML' },
      { id: 'txt', label: 'TXT' }
    ]
  }
  if (ext === 'csv') {
    return [
      { id: 'xlsx', label: 'XLSX' },
      { id: 'json', label: 'JSON' },
      { id: 'html', label: 'HTML' },
      { id: 'pdf', label: 'PDF' },
      { id: 'txt', label: 'TXT' }
    ]
  }
  if (ext === 'json') {
    return [
      { id: 'csv', label: 'CSV' },
      { id: 'xlsx', label: 'XLSX' },
      { id: 'txt', label: 'TXT' },
      { id: 'html', label: 'HTML' }
    ]
  }

  return []
}

export function getDefaultTargetForFiles(files = []) {
  const targets = getValidTargetsForFiles(files)
  if (targets.length === 0) return ''
  const ext = String(files[0]?.ext || '').toLowerCase()
  if (files.length === 1 && ext === 'ico') {
    return targets.find((t) => t.id === 'png')?.id || targets[0].id
  }
  return targets[0].id
}

async function canvasToUint8Array(canvas, mime, quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error(`Failed to encode image as ${mime}`))
          return
        }
        try {
          const buf = await blob.arrayBuffer()
          resolve(new Uint8Array(buf))
        } catch (err) {
          reject(err)
        }
      },
      mime,
      quality
    )
  })
}

function encodeBmpFromImageData(imageData) {
  const { width, height, data } = imageData
  const rowBytes = width * 4
  const pixelArraySize = rowBytes * height
  const headerSize = 54
  const buf = new Uint8Array(headerSize + pixelArraySize)
  const view = new DataView(buf.buffer)

  // BITMAPFILEHEADER (14 bytes)
  buf[0] = 0x42 // 'B'
  buf[1] = 0x4d // 'M'
  view.setUint32(2, headerSize + pixelArraySize, true)
  view.setUint32(10, headerSize, true)

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 32, true)
  view.setUint32(30, 0, true)
  view.setUint32(34, pixelArraySize, true)

  let offset = headerSize
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      buf[offset++] = data[i + 2] // B
      buf[offset++] = data[i + 1] // G
      buf[offset++] = data[i] // R
      buf[offset++] = data[i + 3] // A
    }
  }
  return buf
}

async function decodeImageElement(bytes, ext) {
  const cleanExt = String(ext || 'png').toLowerCase()
  const mimeMap = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    gif: 'image/gif',
    ico: 'image/x-icon'
  }
  const mime = mimeMap[cleanExt] || 'image/png'
  const blob = new Blob([bytes], { type: mime })
  const url = URL.createObjectURL(blob)

  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error(`Unable to decode .${cleanExt} image`))
      el.src = url
    })
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Renders every page of a PDF into PNG/JPG buffers using offscreen Chromium canvas.
 * Overlaps off-thread canvas.toBlob encoding with subsequent page draws for higher throughput.
 */
export async function renderPdfPages(arrayBuffer, format = 'png', scale = 1.6, onProgress = null) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) })
  const pdfDoc = await loadingTask.promise

  try {
    const total = pdfDoc.numPages
    const isJpeg = format === 'jpg' || format === 'jpeg'
    const mime = isJpeg ? 'image/jpeg' : 'image/png'
    const results = new Array(total)
    const encodeJobs = []

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(pageNum, total)
      const page = await pdfDoc.getPage(pageNum)
      const viewport = page.getViewport({ scale })

      const canvas = document.createElement('canvas')
      const width = Math.max(1, Math.round(viewport.width))
      const height = Math.max(1, Math.round(viewport.height))
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)

      await page.render({ canvasContext: ctx, viewport }).promise
      try {
        page.cleanup?.()
      } catch {}

      const idx = pageNum - 1
      encodeJobs.push(
        canvasToUint8Array(canvas, mime, 0.90).then((data) => {
          results[idx] = { data, width, height }
          canvas.width = 0
          canvas.height = 0
        })
      )
      await yieldToUi()
    }

    await Promise.all(encodeJobs)
    return results
  } finally {
    try {
      await pdfDoc.destroy()
    } catch {}
  }
}

/**
 * Extracts ordered plain text across all pages of a PDF using bounded parallel workers.
 */
export async function extractPdfText(arrayBuffer, onProgress = null) {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) })
  const pdfDoc = await loadingTask.promise

  try {
    const total = pdfDoc.numPages
    const pageTexts = new Array(total)
    let nextPage = 1
    let completed = 0
    const workerCount = Math.min(4, Math.max(1, total))

    const runWorker = async () => {
      while (nextPage <= total) {
        const pageNum = nextPage++
        const page = await pdfDoc.getPage(pageNum)
        const textContent = await page.getTextContent()
        try {
          page.cleanup?.()
        } catch {}

        const lines = []
        let currentLine = []
        let lastY = null

        for (const item of textContent.items) {
          const str = item.str || ''
          const y = Array.isArray(item.transform) ? item.transform[5] : null
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            if (currentLine.length > 0) {
              lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim())
              currentLine = []
            }
          }
          if (str.trim()) {
            currentLine.push(str)
          }
          if (item.hasEOL && currentLine.length > 0) {
            lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim())
            currentLine = []
          }
          if (y !== null) lastY = y
        }
        if (currentLine.length > 0) {
          lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim())
        }
        pageTexts[pageNum - 1] = lines.filter(Boolean).join('\n')
        completed += 1
        onProgress?.(completed, total)
        await yieldToUi()
      }
    }

    await Promise.all(Array.from({ length: workerCount }, runWorker))
    return {
      text: pageTexts.filter(Boolean).join('\n\n'),
      pageCount: total
    }
  } finally {
    try {
      await pdfDoc.destroy()
    } catch {}
  }
}

/**
 * Transcodes an image byte buffer using Chromium Canvas to PNG / JPG / WEBP / BMP / PDF-ready PNG+JPG.
 */
export async function transcodeImageBytes(bytes, sourceExt, targetFormat, quality = 0.92) {
  const cleanExt = String(sourceExt || 'png').toLowerCase()
  const mimeMap = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    gif: 'image/gif',
    ico: 'image/x-icon'
  }
  const canUseBitmap =
    typeof createImageBitmap === 'function' && cleanExt !== 'svg' && cleanExt !== 'ico'

  let bitmap = null
  let fallbackImg = null
  try {
    if (canUseBitmap) {
      try {
        bitmap = await createImageBitmap(new Blob([bytes], { type: mimeMap[cleanExt] || 'image/png' }))
      } catch {
        bitmap = null
      }
    }
    const source = bitmap || (fallbackImg = await decodeImageElement(bytes, cleanExt))
    const w = Math.max(1, source.naturalWidth || source.width || 512)
    const h = Math.max(1, source.naturalHeight || source.height || 512)

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')

    const fmt = String(targetFormat || 'png').toLowerCase()
    const needsWhiteBg = fmt === 'jpg' || fmt === 'jpeg'
    if (needsWhiteBg) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
    }
    ctx.drawImage(source, 0, 0, w, h)

    if (fmt === 'bmp') {
      const imgData = ctx.getImageData(0, 0, w, h)
      return {
        data: encodeBmpFromImageData(imgData),
        mime: 'image/bmp',
        width: w,
        height: h
      }
    }

    const mime =
      fmt === 'jpg' || fmt === 'jpeg'
        ? 'image/jpeg'
        : fmt === 'webp'
          ? 'image/webp'
          : 'image/png'

    const data = await canvasToUint8Array(canvas, mime, quality)
    return { data, mime, width: w, height: h }
  } finally {
    try {
      bitmap?.close?.()
    } catch {}
    fallbackImg = null
  }
}

/**
 * Generates centered multi-resolution frames [32, 64, 128, 256] for pure-JS ICO construction.
 */
export async function renderIcoFramesFromImageBytes(bytes, sourceExt) {
  const img = await decodeImageElement(bytes, sourceExt)
  const natW = Math.max(1, img.naturalWidth || img.width || 256)
  const natH = Math.max(1, img.naturalHeight || img.height || 256)
  const sizes = [32, 64, 128, 256]
  const frames = []

  for (const size of sizes) {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    const scale = Math.min(size / natW, size / natH)
    const drawW = Math.round(natW * scale)
    const drawH = Math.round(natH * scale)
    const dx = Math.floor((size - drawW) / 2)
    const dy = Math.floor((size - drawH) / 2)

    ctx.clearRect(0, 0, size, size)
    ctx.drawImage(img, dx, dy, drawW, drawH)

    if (size === 256) {
      const pngBuffer = await canvasToUint8Array(canvas, 'image/png', 1)
      frames.push({ size, pngBuffer })
    } else {
      const imgData = ctx.getImageData(0, 0, size, size)
      frames.push({ size, rgba: new Uint8Array(imgData.data) })
    }
    await yieldToUi()
  }

  return frames
}
