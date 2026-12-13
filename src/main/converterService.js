import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { app, BrowserWindow, dialog, session, shell } from 'electron'
import { isShelfPathRegistered } from './shelfManager'

const COM_TIMEOUT_MS = 60000
const MAX_READ_BYTES = 150 * 1024 * 1024 // 150 MB safety cap
const MAX_PATH_LENGTH = 1024
const MAX_CONVERTER_PATHS = 200
const OFFLINE_RENDERER_PARTITION = 'milu-converter-offline'
const EXECUTABLE_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.jse', '.msi', '.msix',
  '.scr', '.com', '.pif', '.wsf', '.wsh', '.hta', '.cpl', '.msc', '.jar',
  '.reg', '.lnk', '.inf', '.url'
])
const ALLOWED_TARGETS = new Set([
  'merge-pdf', 'zip', 'pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'ico',
  'pptx', 'txt', 'docx', 'html', 'md', 'xlsx', 'csv', 'json'
])
const authorizedInputPaths = new Set()
const authorizedOutputPaths = new Set()
let offlineSessionConfigured = false

function toPathKey(filePath) {
  return process.platform === 'win32' ? filePath.toLowerCase() : filePath
}

function normalizeLocalFilePath(rawPath) {
  if (typeof rawPath !== 'string') return null
  const trimmed = rawPath.trim()
  if (!trimmed || trimmed.length > MAX_PATH_LENGTH || trimmed.includes('\0')) return null
  if (/^[a-zA-Z][a-zA-Z0-9+.-]+:\/\//.test(trimmed)) return null
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//')) return null
  const normalized = path.normalize(trimmed)
  if (!path.isAbsolute(normalized) || normalized.startsWith('\\\\')) return null
  return normalized
}

function isAuthorizedInputPath(normalized) {
  return authorizedInputPaths.has(toPathKey(normalized)) || isShelfPathRegistered(normalized)
}

function authorizeInputPaths(pathsList = []) {
  for (const p of pathsList) {
    if (p) authorizedInputPaths.add(toPathKey(p))
  }
}

function authorizeOutputResult(res) {
  if (!res || !res.ok) return res
  if (typeof res.outputPath === 'string' && res.outputPath) {
    authorizedOutputPaths.add(toPathKey(path.normalize(res.outputPath)))
  }
  if (Array.isArray(res.outputPaths)) {
    for (const p of res.outputPaths) {
      if (typeof p === 'string' && p) {
        authorizedOutputPaths.add(toPathKey(path.normalize(p)))
      }
    }
  }
  return res
}

function sanitizeOutputTag(rawTag) {
  if (typeof rawTag !== 'string') return 'converted'
  const cleaned = rawTag
    .replace(/[^a-zA-Z0-9 _.-]/g, '')
    .replace(/\.\.+/g, '')
    .trim()
    .slice(0, 32)
  return cleaned || 'converted'
}

function getOfflineRendererSession() {
  const ses = session.fromPartition(OFFLINE_RENDERER_PARTITION, { cache: false })
  if (!offlineSessionConfigured) {
    offlineSessionConfigured = true
    ses.webRequest.onBeforeRequest((details, callback) => {
      const u = String(details?.url || '')
      const allow = u.startsWith('data:text/html') || u === 'about:blank'
      callback({ cancel: !allow })
    })
  }
  return ses
}

export const SUPPORTED_EXTENSIONS = [
  'pdf',
  'mp4',
  'png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg', 'gif', 'ico',
  'docx', 'doc', 'rtf', 'md', 'html', 'htm', 'txt',
  'pptx', 'ppt',
  'xlsx', 'xls', 'csv', 'json'
]

let cachedCapabilities = null
let capabilitiesPromise = null

const yieldToEventLoop = () => new Promise((resolve) => setImmediate(resolve))

function getExt(filePath) {
  return path.extname(String(filePath || '')).toLowerCase().replace(/^\./, '')
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
}

function htmlToPlainText(html) {
  const cleaned = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<td[^>]*>/gi, '\t')
    .replace(/<th[^>]*>/gi, '\t')
    .replace(/<[^>]+>/g, '')
  return decodeHtmlEntities(cleaned)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function htmlToMarkdown(html) {
  let md = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
  md = md
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n\n')
    .replace(/<h[4-6][^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n#### $1\n\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n---\n\n')
    .replace(/<\/(p|div|blockquote|pre)>/gi, '\n\n')
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<[^>]+>/g, '')

  return decodeHtmlEntities(md)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function markdownToHtmlBody(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n')
  const out = []
  let inCode = false
  let inList = false

  const closeList = () => {
    if (inList) {
      out.push('</ul>')
      inList = false
    }
  }

  const formatInline = (text) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>')

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      closeList()
      if (!inCode) {
        inCode = true
        out.push('<pre><code>')
      } else {
        inCode = false
        out.push('</code></pre>')
      }
      continue
    }
    if (inCode) {
      out.push(escapeHtml(rawLine) + '\n')
      continue
    }

    const line = rawLine.trim()
    if (!line) {
      closeList()
      continue
    }
    if (/^---+$/.test(line) || /^\*\*\*+$/.test(line)) {
      closeList()
      out.push('<hr/>')
      continue
    }
    const hMatch = line.match(/^(#{1,6})\s+(.+)$/)
    if (hMatch) {
      closeList()
      const lvl = hMatch[1].length
      out.push(`<h${lvl}>${formatInline(hMatch[2])}</h${lvl}>`)
      continue
    }
    if (line.startsWith('> ')) {
      closeList()
      out.push(`<blockquote>${formatInline(line.slice(2))}</blockquote>`)
      continue
    }
    const ulMatch = line.match(/^[-*+]\s+(.+)$/)
    if (ulMatch) {
      if (!inList) {
        inList = true
        out.push('<ul>')
      }
      out.push(`<li>${formatInline(ulMatch[1])}</li>`)
      continue
    }
    closeList()
    out.push(`<p>${formatInline(line)}</p>`)
  }

  closeList()
  if (inCode) out.push('</code></pre>')
  return out.join('\n')
}

function wrapStyledHtmlDocument(bodyHtml, title = 'Milu Document') {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { margin: 16mm; size: A4; }
  body {
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
    font-size: 11pt;
    line-height: 1.55;
    color: #18181b;
    background: #ffffff;
    max-width: 100%;
    margin: 0;
    padding: 0;
    word-wrap: break-word;
  }
  h1, h2, h3, h4 { color: #09090b; margin: 1.1em 0 0.45em; line-height: 1.25; }
  h1 { font-size: 20pt; border-bottom: 1px solid #e4e4e7; padding-bottom: 6px; }
  h2 { font-size: 15pt; }
  h3 { font-size: 12.5pt; }
  p { margin: 0 0 0.7em; }
  ul, ol { margin: 0.4em 0 0.8em; padding-left: 1.5em; }
  li { margin: 0.2em 0; }
  pre, code {
    font-family: Consolas, 'Cascadia Code', monospace;
    background: #f4f4f5;
    border-radius: 4px;
  }
  code { padding: 1px 4px; font-size: 9.5pt; }
  pre { padding: 10px 12px; overflow-x: auto; font-size: 9.2pt; white-space: pre-wrap; }
  blockquote { border-left: 3px solid #38bdf8; margin: 0.7em 0; padding: 2px 12px; color: #3f3f46; }
  table { border-collapse: collapse; width: 100%; margin: 0.8em 0; font-size: 9.5pt; }
  th, td { border: 1px solid #d4d4d8; padding: 6px 8px; text-align: left; }
  th { background: #f4f4f5; font-weight: 600; }
  hr { border: none; border-top: 1px solid #e4e4e7; margin: 1em 0; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`
}

function stripRtfBasic(rtfText) {
  return String(rtfText || '')
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'[0-9a-fA-F]{2}/g, '')
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Generates a unique non-overwriting output file path.
 */
export function resolveUniqueOutputPath(sourceFilePath, targetExt, outputMode = 'same-folder', suffix = 'converted') {
  const cleanExt = String(targetExt || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
  const safeSuffix = sanitizeOutputTag(suffix)
  const outputDir =
    outputMode === 'downloads' ? app.getPath('downloads') : path.dirname(sourceFilePath)

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  const baseStem = path.basename(sourceFilePath, path.extname(sourceFilePath)) || 'output'
  let candidate = path.join(outputDir, `${baseStem} (${safeSuffix}).${cleanExt}`)
  let counter = 2
  while (fs.existsSync(candidate)) {
    candidate = path.join(outputDir, `${baseStem} (${safeSuffix} ${counter}).${cleanExt}`)
    counter += 1
  }
  return candidate
}

/**
 * Generates a unique `<filename>.zip` output path in Same folder or Downloads.
 */
export function resolveUniqueZipOutputPath(sourceFilePath, outputMode = 'same-folder') {
  const outputDir =
    outputMode === 'downloads' ? app.getPath('downloads') : path.dirname(sourceFilePath)

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }

  const baseStem = path.basename(sourceFilePath, path.extname(sourceFilePath)) || 'archive'
  let candidate = path.join(outputDir, `${baseStem}.zip`)
  let counter = 2
  while (fs.existsSync(candidate)) {
    candidate = path.join(outputDir, `${baseStem} (${counter}).zip`)
    counter += 1
  }
  return candidate
}

/**
 * Renders an HTML string to an A4 PDF buffer using an isolated hidden Electron BrowserWindow.
 */
export async function renderHtmlToPdfBuffer(htmlString) {
  let win = null
  try {
    win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      focusable: false,
      minimizable: false,
      maximizable: false,
      width: 794,
      height: 1123,
      webPreferences: {
        offscreen: true,
        session: getOfflineRendererSession(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        javascript: false
      }
    })
    try { win.setSkipTaskbar(true) } catch {}
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event, url) => {
      if (!String(url || '').startsWith('data:text/html')) {
        event.preventDefault()
      }
    })
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(htmlString)}`
    await win.loadURL(dataUrl)
    const pdfBuf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4'
    })
    return Buffer.from(pdfBuf)
  } finally {
    if (win && !win.isDestroyed()) {
      win.destroy()
    }
  }
}

/**
 * Lazily detects Windows MS Office COM automation availability (cached).
 * Uses Type.GetTypeFromProgID so no Office app is spawned during detection.
 */
export async function getConverterCapabilities() {
  if (cachedCapabilities) return cachedCapabilities
  if (process.platform !== 'win32') {
    cachedCapabilities = { word: false, powerpoint: false, excel: false }
    return cachedCapabilities
  }
  if (capabilitiesPromise) return capabilitiesPromise

  capabilitiesPromise = new Promise((resolve) => {
    const psScript = [
      "$w = $null -ne ([Type]::GetTypeFromProgID('Word.Application'))",
      "$p = $null -ne ([Type]::GetTypeFromProgID('PowerPoint.Application'))",
      "$e = $null -ne ([Type]::GetTypeFromProgID('Excel.Application'))",
      'Write-Output "$w|$p|$e"'
    ].join('; ')

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 8000, windowsHide: true, encoding: 'utf8' },
      (err, stdout) => {
        if (err || !stdout) {
          cachedCapabilities = { word: false, powerpoint: false, excel: false }
        } else {
          const parts = stdout.trim().split('|')
          cachedCapabilities = {
            word: parts[0] === 'True',
            powerpoint: parts[1] === 'True',
            excel: parts[2] === 'True'
          }
        }
        capabilitiesPromise = null
        resolve(cachedCapabilities)
      }
    )
  })

  return capabilitiesPromise
}

function runPowerShellCom(psScript, envVars = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      {
        timeout: COM_TIMEOUT_MS,
        windowsHide: true,
        encoding: 'utf8',
        env: { ...process.env, ...envVars }
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || err.message || 'Office automation failed').trim()))
        } else {
          resolve((stdout || '').trim())
        }
      }
    )
  })
}

async function convertWithWordCom(inputPath, outputPath, wdFormat) {
  const script = `
$ErrorActionPreference = 'Stop'
$word = $null
$doc = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.ScreenUpdating = $false
  $word.DisplayAlerts = 0
  try { $word.WindowState = 2 } catch {}
  $doc = $word.Documents.Open($env:MILU_COM_IN, $false, $true, $false, '', '', $true)
  $doc.SaveAs2($env:MILU_COM_OUT, ${wdFormat})
} finally {
  if ($doc -ne $null) {
    try { $doc.Close($false) } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) } catch {}
  }
  if ($word -ne $null) {
    try { $word.Quit($false) } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch {}
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`
  await runPowerShellCom(script, {
    MILU_COM_IN: path.resolve(inputPath),
    MILU_COM_OUT: path.resolve(outputPath)
  })
}

async function convertWithExcelCom(inputPath, outputPath) {
  const script = `
$ErrorActionPreference = 'Stop'
$excel = $null
$wb = $null
try {
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.ScreenUpdating = $false
  $excel.DisplayAlerts = $false
  $wb = $excel.Workbooks.Open($env:MILU_COM_IN, 0, $true)
  $wb.ExportAsFixedFormat(0, $env:MILU_COM_OUT)
} finally {
  if ($wb -ne $null) {
    try { $wb.Close($false) } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) } catch {}
  }
  if ($excel -ne $null) {
    try { $excel.Quit() } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) } catch {}
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`
  await runPowerShellCom(script, {
    MILU_COM_IN: path.resolve(inputPath),
    MILU_COM_OUT: path.resolve(outputPath)
  })
}

async function convertWithPowerPointCom(inputPath, outputPath, targetFormat) {
  // targetFormat: 'pdf' | 'png' | 'jpg'
  if (targetFormat === 'pdf') {
    const script = `
$ErrorActionPreference = 'Stop'
$ppt = $null
$pres = $null
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  $ppt.DisplayAlerts = 0
  $pres = $ppt.Presentations.Open($env:MILU_COM_IN, $true, $false, $false)
  $pres.SaveAs($env:MILU_COM_OUT, 32)
} finally {
  if ($pres -ne $null) {
    try { $pres.Close() } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) } catch {}
  }
  if ($ppt -ne $null) {
    try { $ppt.Quit() } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) } catch {}
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`
    await runPowerShellCom(script, {
      MILU_COM_IN: path.resolve(inputPath),
      MILU_COM_OUT: path.resolve(outputPath)
    })
    return { pageCount: null }
  }

  // Export slides as images into a clean temp dir
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'milu-ppt-'))
  try {
    const ppSaveType = targetFormat === 'png' ? 18 : 17 // ppSaveAsPNG = 18, ppSaveAsJPG = 17
    const script = `
$ErrorActionPreference = 'Stop'
$ppt = $null
$pres = $null
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  $ppt.DisplayAlerts = 0
  $pres = $ppt.Presentations.Open($env:MILU_COM_IN, $true, $false, $false)
  $pres.SaveAs($env:MILU_COM_OUT, ${ppSaveType})
} finally {
  if ($pres -ne $null) {
    try { $pres.Close() } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) } catch {}
  }
  if ($ppt -ne $null) {
    try { $ppt.Quit() } catch {}
    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) } catch {}
  }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`
    await runPowerShellCom(script, {
      MILU_COM_IN: path.resolve(inputPath),
      MILU_COM_OUT: tempDir
    })

    const slideFiles = fs
      .readdirSync(tempDir)
      .filter((n) => /\.(png|jpe?g)$/i.test(n))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

    if (slideFiles.length === 0) {
      throw new Error('PowerPoint exported no slide images')
    }

    return {
      tempDir,
      slideFiles: slideFiles.map((n) => path.join(tempDir, n)),
      pageCount: slideFiles.length
    }
  } catch (err) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true })
    } catch {}
    throw err
  }
}

/**
 * Pure-JS valid Windows multi-resolution ICO binary writer.
 * Encodes frames < 256px as standard uncompressed 32-bit DIB bitmaps (with 1-bit AND masks)
 * and 256px frames as PNG streams.
 * @param {Array<{ size: number, rgba?: Uint8Array | Buffer, pngBuffer?: Buffer }>} frames
 */
export function buildIcoBufferFromFrames(frames) {
  const sorted = [...frames].sort((a, b) => a.size - b.size)
  const encodedFrames = sorted.map((frame) => {
    const s = frame.size
    if (s >= 256 && frame.pngBuffer) {
      return { size: 256, data: Buffer.from(frame.pngBuffer) }
    }
    if (!frame.rgba) {
      return { size: s, data: Buffer.from(frame.pngBuffer) }
    }

    const rgba = frame.rgba
    const xorSize = s * s * 4
    const andRowBytes = Math.ceil(s / 32) * 4
    const andSize = andRowBytes * s
    const biSize = 40
    const buf = Buffer.alloc(biSize + xorSize + andSize)

    // BITMAPINFOHEADER
    buf.writeUInt32LE(40, 0) // biSize
    buf.writeInt32LE(s, 4) // biWidth
    buf.writeInt32LE(s * 2, 8) // biHeight (XOR + AND)
    buf.writeUInt16LE(1, 12) // biPlanes
    buf.writeUInt16LE(32, 14) // biBitCount
    buf.writeUInt32LE(0, 16) // biCompression (BI_RGB)
    buf.writeUInt32LE(xorSize + andSize, 20) // biSizeImage

    let xorOffset = biSize
    for (let y = s - 1; y >= 0; y--) {
      for (let x = 0; x < s; x++) {
        const srcIdx = (y * s + x) * 4
        buf[xorOffset++] = rgba[srcIdx + 2] // B
        buf[xorOffset++] = rgba[srcIdx + 1] // G
        buf[xorOffset++] = rgba[srcIdx] // R
        buf[xorOffset++] = rgba[srcIdx + 3] // A
      }
    }

    // 1-bit AND mask (top-to-bottom in file is bottom-to-top rows)
    const andStart = biSize + xorSize
    for (let rowIdx = 0; rowIdx < s; rowIdx++) {
      const y = s - 1 - rowIdx
      for (let x = 0; x < s; x++) {
        const alpha = rgba[(y * s + x) * 4 + 3]
        if (alpha === 0) {
          const bytePos = andStart + rowIdx * andRowBytes + (x >> 3)
          buf[bytePos] |= 1 << (7 - (x & 7))
        }
      }
    }

    return { size: s, data: buf }
  })

  const headerSize = 6 + encodedFrames.length * 16
  const totalBytes =
    headerSize + encodedFrames.reduce((acc, f) => acc + f.data.length, 0)
  const ico = Buffer.alloc(totalBytes)

  ico.writeUInt16LE(0, 0) // Reserved
  ico.writeUInt16LE(1, 2) // Type: ICON
  ico.writeUInt16LE(encodedFrames.length, 4)

  let dataOffset = headerSize
  encodedFrames.forEach((f, idx) => {
    const dirPos = 6 + idx * 16
    ico[dirPos] = f.size >= 256 ? 0 : f.size
    ico[dirPos + 1] = f.size >= 256 ? 0 : f.size
    ico[dirPos + 2] = 0
    ico[dirPos + 3] = 0
    ico.writeUInt16LE(1, dirPos + 4) // wPlanes
    ico.writeUInt16LE(32, dirPos + 6) // wBitCount
    ico.writeUInt32LE(f.data.length, dirPos + 8)
    ico.writeUInt32LE(dataOffset, dirPos + 12)
    f.data.copy(ico, dataOffset)
    dataOffset += f.data.length
  })

  return ico
}

/**
 * Pure-JS fallback for extracting plain text from PDF if renderer didn't supply extractedText.
 */
async function extractPdfTextMainFallback(pdfBuffer) {
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = () => {
      let resolve, reject
      const promise = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }
  }
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true
  }).promise

  const pageTexts = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    const line = content.items.map((item) => item.str || '').join(' ').replace(/\s+/g, ' ').trim()
    if (line) pageTexts.push(line)
  }
  await doc.destroy()
  return { text: pageTexts.join('\n\n'), pageCount: doc.numPages }
}

/**
 * Builds a clean .docx buffer from plain text or markdown paragraphs using pure-JS `docx`.
 */
export async function buildDocxBufferFromText(text, isMarkdown = false) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx')
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const children = []

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      children.push(new Paragraph({ text: '' }))
      continue
    }

    if (isMarkdown) {
      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
      if (hMatch) {
        const level =
          hMatch[1].length === 1
            ? HeadingLevel.HEADING_1
            : hMatch[1].length === 2
              ? HeadingLevel.HEADING_2
              : HeadingLevel.HEADING_3
        children.push(new Paragraph({ text: hMatch[2], heading: level }))
        continue
      }
      if (/^[-*+]\s+/.test(trimmed)) {
        children.push(
          new Paragraph({
            text: trimmed.replace(/^[-*+]\s+/, ''),
            bullet: { level: 0 }
          })
        )
        continue
      }
    }

    children.push(
      new Paragraph({
        children: [new TextRun(rawLine)]
      })
    )
  }

  if (children.length === 0) {
    children.push(new Paragraph({ text: '' }))
  }

  const doc = new Document({
    sections: [{ properties: {}, children }]
  })
  return await Packer.toBuffer(doc)
}

/**
 * Extracts readable text from a PPTX archive cleanly via pure-JS JSZip + XML parsing.
 */
async function extractPptxText(filePath) {
  const JSZip = (await import('jszip')).default
  const buf = await fs.promises.readFile(filePath)
  const zip = await JSZip.loadAsync(buf)
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  const xmlStrings = await Promise.all(slideEntries.map((entry) => zip.files[entry].async('string')))
  const slidesOut = xmlStrings.map((xml, i) => {
    const matches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
    const texts = matches
      .map((m) => decodeHtmlEntities(m[1]).trim())
      .filter(Boolean)
    return `--- Slide ${i + 1} ---\n${texts.join('\n')}`
  })
  return { text: slidesOut.join('\n\n'), slideCount: slideEntries.length }
}

/**
 * Main conversion orchestrator.
 */
async function convertFilesInner({
  files = [],
  targetFormat,
  outputMode = 'same-folder',
  outputTag = 'converted',
  renderedPages = null,
  extractedText = null,
  imagePayloads = null,
  icoFrames = null
} = {}) {
  try {
    if (!Array.isArray(files) || files.length === 0) {
      return { ok: false, error: 'No input files provided.' }
    }

    outputMode = outputMode === 'downloads' ? 'downloads' : 'same-folder'
    outputTag = sanitizeOutputTag(outputTag)

    const validFiles = []
    for (const rawFile of files.slice(0, MAX_CONVERTER_PATHS)) {
      const normalized = normalizeLocalFilePath(rawFile)
      if (!normalized || !isAuthorizedInputPath(normalized)) {
        return { ok: false, error: 'Unauthorized or invalid file path.' }
      }
      if (!fs.existsSync(normalized) || !fs.statSync(normalized).isFile()) {
        return { ok: false, error: `File not found: ${path.basename(normalized)}` }
      }
      validFiles.push(normalized)
    }

    const target = String(targetFormat || '').toLowerCase().trim()
    if (!target || !ALLOWED_TARGETS.has(target)) {
      return { ok: false, error: 'Unsupported or missing target format.' }
    }

    const primaryPath = validFiles[0]
    const primaryExt = getExt(primaryPath)
    const caps = await getConverterCapabilities()

    // =========================================================================
    // 1. MERGE PDFs (pdf-lib)
    // =========================================================================
    if (target === 'merge-pdf') {
      const { PDFDocument } = await import('pdf-lib')
      const [merged, srcDocs] = await Promise.all([
        PDFDocument.create(),
        Promise.all(
          validFiles.map(async (pdfPath) => {
            const bytes = await fs.promises.readFile(pdfPath)
            return PDFDocument.load(bytes)
          })
        )
      ])
      let totalPages = 0
      for (const srcDoc of srcDocs) {
        const pages = await merged.copyPages(srcDoc, srcDoc.getPageIndices())
        pages.forEach((p) => merged.addPage(p))
        totalPages += pages.length
        await yieldToEventLoop()
      }
      const outBytes = await merged.save()
      const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode, 'merged')
      await fs.promises.writeFile(outPath, Buffer.from(outBytes))
      return {
        ok: true,
        outputPath: outPath,
        outputName: path.basename(outPath),
        engineUsed: 'Local PDF',
        pageCount: totalPages
      }
    }

    // =========================================================================
    // 1b. UNIVERSAL STREAMING ZIP COMPRESSION (ALL FILE TYPES INCLUDING MP4)
    // =========================================================================
    if (target === 'zip') {
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const usedEntryNames = new Set()

      const getUniqueArchiveEntryName = (filePath) => {
        const ext = path.extname(filePath)
        const stem = path.basename(filePath, ext) || 'file'
        let candidate = `${stem}${ext}`
        let idx = 2
        while (usedEntryNames.has(candidate.toLowerCase())) {
          candidate = `${stem} (${idx})${ext}`
          idx += 1
        }
        usedEntryNames.add(candidate.toLowerCase())
        return candidate
      }

      const preCompressedExts = new Set([
        'mp4', 'mov', 'mkv', 'avi', 'webm', 'mp3', 'aac', 'm4a',
        'png', 'jpg', 'jpeg', 'webp', 'gif', 'zip', 'rar', '7z', 'gz',
        'docx', 'pptx', 'xlsx'
      ])
      const allPreCompressed = validFiles.every((f) => preCompressedExts.has(getExt(f)))
      const deflateLevel = allPreCompressed ? 3 : 6

      for (const filePath of validFiles) {
        const entryName = getUniqueArchiveEntryName(filePath)
        zip.file(entryName, fs.createReadStream(filePath))
        await yieldToEventLoop()
      }

      const outPath = resolveUniqueZipOutputPath(primaryPath, outputMode)
      await yieldToEventLoop()

      await new Promise((resolve, reject) => {
        const writeStream = fs.createWriteStream(outPath)
        let settled = false
        const fail = (err) => {
          if (settled) return
          settled = true
          try { writeStream.destroy() } catch {}
          try {
            if (fs.existsSync(outPath)) fs.unlinkSync(outPath)
          } catch {}
          reject(err)
        }
        writeStream.on('finish', () => {
          if (settled) return
          settled = true
          resolve()
        })
        writeStream.on('error', fail)

        zip
          .generateNodeStream({
            type: 'nodebuffer',
            streamFiles: true,
            compression: 'DEFLATE',
            compressionOptions: { level: deflateLevel }
          })
          .on('error', fail)
          .pipe(writeStream)
      })

      return {
        ok: true,
        outputPath: outPath,
        outputName: path.basename(outPath),
        engineUsed: 'Local ZIP'
      }
    }

    // =========================================================================
    // 2. PDF -> PNG / JPG / PPTX / TXT / DOCX
    // =========================================================================
    if (primaryExt === 'pdf') {
      if (target === 'png' || target === 'jpg' || target === 'jpeg') {
        const extOut = target === 'jpeg' ? 'jpg' : target
        if (!Array.isArray(renderedPages) || renderedPages.length === 0) {
          return { ok: false, error: 'Rendered PDF page buffers were not supplied.' }
        }
        if (renderedPages.length === 1) {
          const outPath = resolveUniqueOutputPath(primaryPath, extOut, outputMode)
          fs.writeFileSync(outPath, Buffer.from(renderedPages[0].data))
          return {
            ok: true,
            outputPath: outPath,
            outputName: path.basename(outPath),
            engineUsed: 'Local PDF',
            pageCount: 1
          }
        }
        const JSZip = (await import('jszip')).default
        const zip = new JSZip()
        renderedPages.forEach((pg, idx) => {
          const num = String(idx + 1).padStart(3, '0')
          zip.file(`page-${num}.${extOut}`, Buffer.from(pg.data))
        })
        // PNG/JPG buffers are already compressed; STORE avoids redundant deflate CPU overhead
        const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' })
        const outPath = resolveUniqueOutputPath(primaryPath, 'zip', outputMode)
        await fs.promises.writeFile(outPath, zipBuf)
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local PDF (ZIP)',
          pageCount: renderedPages.length
        }
      }

      if (target === 'pptx') {
        if (!Array.isArray(renderedPages) || renderedPages.length === 0) {
          return { ok: false, error: 'Rendered PDF pages are required to build slides.' }
        }
        const pptxMod = await import('pptxgenjs')
        const PptxGenJS = pptxMod.default?.default || pptxMod.default || pptxMod
        const pptx = new PptxGenJS()

        const firstRatio =
          renderedPages[0].width && renderedPages[0].height
            ? renderedPages[0].width / renderedPages[0].height
            : 16 / 9
        const slideW = 10
        const slideH = Number((slideW / firstRatio).toFixed(3))
        pptx.defineLayout({ name: 'MILU_CUSTOM', width: slideW, height: slideH })
        pptx.layout = 'MILU_CUSTOM'

        for (let i = 0; i < renderedPages.length; i++) {
          const pg = renderedPages[i]
          const slide = pptx.addSlide()
          const b64 = Buffer.from(pg.data).toString('base64')
          slide.addImage({
            data: `data:image/png;base64,${b64}`,
            x: 0,
            y: 0,
            w: slideW,
            h: slideH
          })
          if ((i + 1) % 2 === 0) {
            await yieldToEventLoop()
          }
        }
        await yieldToEventLoop()
        const pptxBuf = await pptx.write({ outputType: 'nodebuffer' })
        const outPath = resolveUniqueOutputPath(primaryPath, 'pptx', outputMode)
        await fs.promises.writeFile(outPath, Buffer.from(pptxBuf))
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Slides',
          pageCount: renderedPages.length
        }
      }

      if (target === 'txt') {
        let text = typeof extractedText === 'string' ? extractedText : ''
        let pageCount = null
        if (!text) {
          const fallback = await extractPdfTextMainFallback(fs.readFileSync(primaryPath))
          text = fallback.text
          pageCount = fallback.pageCount
        }
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, text, 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Text',
          pageCount
        }
      }

      if (target === 'docx') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'docx', outputMode)
        if (caps.word) {
          try {
            await convertWithWordCom(primaryPath, outPath, 16) // wdFormatDocumentDefault
            return {
              ok: true,
              outputPath: outPath,
              outputName: path.basename(outPath),
              engineUsed: 'Office Word'
            }
          } catch {
            // Fall back smoothly to pure-JS extraction if Word COM rejects a protected PDF
          }
        }
        let text = typeof extractedText === 'string' ? extractedText : ''
        let pageCount = null
        if (!text) {
          const fallback = await extractPdfTextMainFallback(fs.readFileSync(primaryPath))
          text = fallback.text
          pageCount = fallback.pageCount
        }
        const docxBuf = await buildDocxBufferFromText(text, false)
        await fs.promises.writeFile(outPath, docxBuf)
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local DOCX',
          pageCount
        }
      }
    }

    // =========================================================================
    // 3. IMAGES -> PDF / ICO / PNG / JPG / WEBP / BMP
    // =========================================================================
    const IMAGE_SET = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg', 'gif', 'ico'])
    if (IMAGE_SET.has(primaryExt)) {
      if (target === 'pdf') {
        if (!Array.isArray(imagePayloads) || imagePayloads.length === 0) {
          return { ok: false, error: 'Decoded image buffers were not supplied.' }
        }
        const { PDFDocument } = await import('pdf-lib')
        const pdfDoc = await PDFDocument.create()
        const embeddedList = await Promise.all(
          imagePayloads.map((imgItem) => {
            const buf = Buffer.from(imgItem.data)
            return imgItem.mime === 'image/jpeg'
              ? pdfDoc.embedJpg(buf)
              : pdfDoc.embedPng(buf)
          })
        )
        for (const embedded of embeddedList) {
          const page = pdfDoc.addPage([embedded.width, embedded.height])
          page.drawImage(embedded, {
            x: 0,
            y: 0,
            width: embedded.width,
            height: embedded.height
          })
        }
        const pdfBytes = await pdfDoc.save()
        const outPath = resolveUniqueOutputPath(
          primaryPath,
          'pdf',
          outputMode,
          validFiles.length > 1 ? 'combined' : 'converted'
        )
        await fs.promises.writeFile(outPath, Buffer.from(pdfBytes))
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local PDF',
          pageCount: imagePayloads.length
        }
      }

      if (target === 'ico') {
        if (!Array.isArray(icoFrames) || icoFrames.length === 0) {
          return { ok: false, error: 'ICO pixel frames were not supplied.' }
        }
        const icoBuf = buildIcoBufferFromFrames(
          icoFrames.map((f) => ({
            size: f.size,
            rgba: f.rgba ? Buffer.from(f.rgba) : undefined,
            pngBuffer: f.pngBuffer ? Buffer.from(f.pngBuffer) : undefined
          }))
        )
        const outPath = resolveUniqueOutputPath(primaryPath, 'ico', outputMode)
        fs.writeFileSync(outPath, icoBuf)
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local ICO'
        }
      }

      if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(target)) {
        if (!Array.isArray(imagePayloads) || imagePayloads.length === 0) {
          return { ok: false, error: 'Transcoded image buffer was not supplied.' }
        }
        const extOut = target === 'jpeg' ? 'jpg' : target
        const safeTag = typeof outputTag === 'string' && outputTag.trim() ? outputTag.trim() : 'converted'
        const outPath = resolveUniqueOutputPath(primaryPath, extOut, outputMode, safeTag)
        fs.writeFileSync(outPath, Buffer.from(imagePayloads[0].data))
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Image'
        }
      }
    }

    // =========================================================================
    // 4. DOCUMENTS (DOCX / DOC / RTF / MD / HTML / TXT)
    // =========================================================================
    if (primaryExt === 'docx') {
      const mammoth = (await import('mammoth')).default || (await import('mammoth'))
      if (target === 'pdf') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        if (caps.word) {
          try {
            await convertWithWordCom(primaryPath, outPath, 17) // wdFormatPDF
            return {
              ok: true,
              outputPath: outPath,
              outputName: path.basename(outPath),
              engineUsed: 'Office Word'
            }
          } catch {}
        }
        const { value: bodyHtml } = await mammoth.convertToHtml({ path: primaryPath })
        const pdfBuf = await renderHtmlToPdfBuffer(
          wrapStyledHtmlDocument(bodyHtml, path.basename(primaryPath))
        )
        fs.writeFileSync(outPath, pdfBuf)
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local PDF'
        }
      }
      if (target === 'html') {
        const { value: bodyHtml } = await mammoth.convertToHtml({ path: primaryPath })
        const outPath = resolveUniqueOutputPath(primaryPath, 'html', outputMode)
        fs.writeFileSync(outPath, wrapStyledHtmlDocument(bodyHtml, path.basename(primaryPath)), 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local HTML'
        }
      }
      if (target === 'txt') {
        const { value: rawText } = await mammoth.extractRawText({ path: primaryPath })
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, rawText || '', 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Text'
        }
      }
      if (target === 'md') {
        const { value: mdText } = await mammoth.convertToMarkdown({ path: primaryPath })
        const outPath = resolveUniqueOutputPath(primaryPath, 'md', outputMode)
        fs.writeFileSync(outPath, mdText || '', 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Markdown'
        }
      }
    }

    if (primaryExt === 'doc' || primaryExt === 'rtf') {
      if (caps.word) {
        const wdMap = { pdf: 17, docx: 16, txt: 7 } // wdFormatPDF=17, wdFormatDocumentDefault=16, wdFormatUnicodeText=7
        const wdCode = wdMap[target]
        if (wdCode !== undefined) {
          const outPath = resolveUniqueOutputPath(primaryPath, target, outputMode)
          await convertWithWordCom(primaryPath, outPath, wdCode)
          return {
            ok: true,
            outputPath: outPath,
            outputName: path.basename(outPath),
            engineUsed: 'Office Word'
          }
        }
      }
      if (primaryExt === 'rtf' && target === 'txt') {
        const raw = fs.readFileSync(primaryPath, 'utf8')
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, stripRtfBasic(raw), 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Text'
        }
      }
      return {
        ok: false,
        error: `Microsoft Word is required on this PC to convert legacy .${primaryExt} files to ${target.toUpperCase()}.`
      }
    }

    if (primaryExt === 'md') {
      const mdContent = fs.readFileSync(primaryPath, 'utf8')
      if (target === 'html') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'html', outputMode)
        fs.writeFileSync(
          outPath,
          wrapStyledHtmlDocument(markdownToHtmlBody(mdContent), path.basename(primaryPath)),
          'utf8'
        )
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local HTML' }
      }
      if (target === 'pdf') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        const pdfBuf = await renderHtmlToPdfBuffer(
          wrapStyledHtmlDocument(markdownToHtmlBody(mdContent), path.basename(primaryPath))
        )
        fs.writeFileSync(outPath, pdfBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local PDF' }
      }
      if (target === 'docx') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'docx', outputMode)
        const docxBuf = await buildDocxBufferFromText(mdContent, true)
        fs.writeFileSync(outPath, docxBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local DOCX' }
      }
      if (target === 'txt') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, htmlToPlainText(markdownToHtmlBody(mdContent)), 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Text' }
      }
    }

    if (primaryExt === 'html' || primaryExt === 'htm') {
      const htmlContent = fs.readFileSync(primaryPath, 'utf8')
      if (target === 'pdf') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        const fullHtml = /<html[\s>]/i.test(htmlContent)
          ? htmlContent
          : wrapStyledHtmlDocument(htmlContent, path.basename(primaryPath))
        const pdfBuf = await renderHtmlToPdfBuffer(fullHtml)
        fs.writeFileSync(outPath, pdfBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local PDF' }
      }
      if (target === 'txt') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, htmlToPlainText(htmlContent), 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Text' }
      }
      if (target === 'md') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'md', outputMode)
        fs.writeFileSync(outPath, htmlToMarkdown(htmlContent), 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Markdown' }
      }
    }

    if (primaryExt === 'txt') {
      const txtContent = fs.readFileSync(primaryPath, 'utf8')
      if (target === 'pdf') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        const html = wrapStyledHtmlDocument(
          `<pre style="background:transparent;padding:0;font-family:'Segoe UI',sans-serif;font-size:11pt;white-space:pre-wrap;">${escapeHtml(txtContent)}</pre>`,
          path.basename(primaryPath)
        )
        const pdfBuf = await renderHtmlToPdfBuffer(html)
        fs.writeFileSync(outPath, pdfBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local PDF' }
      }
      if (target === 'docx') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'docx', outputMode)
        const docxBuf = await buildDocxBufferFromText(txtContent, false)
        fs.writeFileSync(outPath, docxBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local DOCX' }
      }
      if (target === 'html') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'html', outputMode)
        const body = txtContent
          .replace(/\r\n/g, '\n')
          .split(/\n{2,}/)
          .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
          .join('\n')
        fs.writeFileSync(outPath, wrapStyledHtmlDocument(body, path.basename(primaryPath)), 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local HTML' }
      }
      if (target === 'md') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'md', outputMode)
        fs.writeFileSync(outPath, txtContent, 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Markdown' }
      }
    }

    // =========================================================================
    // 5. PRESENTATIONS (PPTX / PPT)
    // =========================================================================
    if (primaryExt === 'pptx' || primaryExt === 'ppt') {
      if (target === 'txt') {
        if (primaryExt === 'ppt') {
          return {
            ok: false,
            error: 'Text extraction is supported directly for .pptx files.'
          }
        }
        const { text, slideCount } = await extractPptxText(primaryPath)
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, text, 'utf8')
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local Slides',
          pageCount: slideCount
        }
      }

      if (caps.powerpoint && ['pdf', 'png', 'jpg', 'jpeg'].includes(target)) {
        const fmt = target === 'jpeg' ? 'jpg' : target
        if (fmt === 'pdf') {
          const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
          await convertWithPowerPointCom(primaryPath, outPath, 'pdf')
          return {
            ok: true,
            outputPath: outPath,
            outputName: path.basename(outPath),
            engineUsed: 'Office PowerPoint'
          }
        }
        const res = await convertWithPowerPointCom(primaryPath, '', fmt)
        try {
          if (res.slideFiles.length === 1) {
            const outPath = resolveUniqueOutputPath(primaryPath, fmt, outputMode)
            fs.copyFileSync(res.slideFiles[0], outPath)
            return {
              ok: true,
              outputPath: outPath,
              outputName: path.basename(outPath),
              engineUsed: 'Office PowerPoint',
              pageCount: 1
            }
          }
          const JSZip = (await import('jszip')).default
          const zip = new JSZip()
          const slideBuffers = await Promise.all(
            res.slideFiles.map((sf) => fs.promises.readFile(sf))
          )
          slideBuffers.forEach((slideBuf, idx) => {
            const num = String(idx + 1).padStart(3, '0')
            zip.file(`slide-${num}.${fmt}`, slideBuf)
          })
          const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' })
          const outPath = resolveUniqueOutputPath(primaryPath, 'zip', outputMode)
          await fs.promises.writeFile(outPath, zipBuf)
          return {
            ok: true,
            outputPath: outPath,
            outputName: path.basename(outPath),
            engineUsed: 'Office PowerPoint (ZIP)',
            pageCount: res.pageCount
          }
        } finally {
          if (res.tempDir) {
            try {
              fs.rmSync(res.tempDir, { recursive: true, force: true })
            } catch {}
          }
        }
      }

      // Pure-JS PPTX -> PDF fallback when PowerPoint COM is unavailable
      if (primaryExt === 'pptx' && target === 'pdf') {
        const { text, slideCount } = await extractPptxText(primaryPath)
        const html = wrapStyledHtmlDocument(
          `<pre style="background:transparent;padding:0;font-family:'Segoe UI',sans-serif;font-size:11pt;white-space:pre-wrap;">${escapeHtml(text)}</pre>`,
          path.basename(primaryPath)
        )
        const pdfBuf = await renderHtmlToPdfBuffer(html)
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        fs.writeFileSync(outPath, pdfBuf)
        return {
          ok: true,
          outputPath: outPath,
          outputName: path.basename(outPath),
          engineUsed: 'Local PDF (Text)',
          pageCount: slideCount
        }
      }

      return {
        ok: false,
        error: `Microsoft PowerPoint is required on this PC to convert .${primaryExt} to ${target.toUpperCase()}.`
      }
    }

    // =========================================================================
    // 6. SPREADSHEETS & DATA (XLSX / XLS / CSV / JSON)
    // =========================================================================
    if (['xlsx', 'xls', 'csv', 'json'].includes(primaryExt)) {
      const xlsxMod = await import('xlsx')
      const XLSX = xlsxMod.default?.read ? xlsxMod.default : xlsxMod

      let workbook
      await yieldToEventLoop()
      if (primaryExt === 'json') {
        const rawJson = JSON.parse(await fs.promises.readFile(primaryPath, 'utf8'))
        const rows = Array.isArray(rawJson) ? rawJson : [rawJson]
        const ws = XLSX.utils.json_to_sheet(rows)
        workbook = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(workbook, ws, 'Data')
      } else {
        const buf = await fs.promises.readFile(primaryPath)
        workbook = XLSX.read(buf, { type: 'buffer' })
      }
      await yieldToEventLoop()

      const firstSheetName = workbook.SheetNames[0]
      const firstSheet = workbook.Sheets[firstSheetName]

      if (target === 'xlsx') {
        const outPath = resolveUniqueOutputPath(primaryPath, 'xlsx', outputMode)
        XLSX.writeFile(workbook, outPath)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Sheet' }
      }
      if (target === 'csv') {
        const csvStr = XLSX.utils.sheet_to_csv(firstSheet)
        const outPath = resolveUniqueOutputPath(primaryPath, 'csv', outputMode)
        fs.writeFileSync(outPath, csvStr, 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local CSV' }
      }
      if (target === 'json') {
        const jsonData = XLSX.utils.sheet_to_json(firstSheet, { defval: '' })
        const outPath = resolveUniqueOutputPath(primaryPath, 'json', outputMode)
        fs.writeFileSync(outPath, JSON.stringify(jsonData, null, 2), 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local JSON' }
      }
      if (target === 'txt') {
        const txtStr = XLSX.utils.sheet_to_txt(firstSheet)
        const outPath = resolveUniqueOutputPath(primaryPath, 'txt', outputMode)
        fs.writeFileSync(outPath, txtStr, 'utf8')
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local Text' }
      }
      if (target === 'html' || target === 'pdf') {
        if (target === 'pdf' && (primaryExt === 'xlsx' || primaryExt === 'xls') && caps.excel) {
          const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
          try {
            await convertWithExcelCom(primaryPath, outPath)
            return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Office Excel' }
          } catch {}
        }
        const tableHtml = XLSX.utils.sheet_to_html(firstSheet)
        const styled = wrapStyledHtmlDocument(tableHtml, path.basename(primaryPath))
        if (target === 'html') {
          const outPath = resolveUniqueOutputPath(primaryPath, 'html', outputMode)
          fs.writeFileSync(outPath, styled, 'utf8')
          return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local HTML' }
        }
        const pdfBuf = await renderHtmlToPdfBuffer(styled)
        const outPath = resolveUniqueOutputPath(primaryPath, 'pdf', outputMode)
        fs.writeFileSync(outPath, pdfBuf)
        return { ok: true, outputPath: outPath, outputName: path.basename(outPath), engineUsed: 'Local PDF' }
      }
    }

    return {
      ok: false,
      error: `Unsupported conversion: .${primaryExt.toUpperCase()} → ${target.toUpperCase()}`
    }
  } catch (err) {
    console.error('[ConverterService] Conversion error:', err)
    const msg = String(err?.message || 'Conversion failed.')
    if (/password|encrypted/i.test(msg)) {
      return { ok: false, error: 'Cannot convert a password-protected or encrypted file.' }
    }
    return { ok: false, error: msg }
  }
}

export async function convertFiles(options = {}) {
  const res = await convertFilesInner(options)
  return authorizeOutputResult(res)
}

export function inspectConverterPaths(rawPaths = []) {
  if (!Array.isArray(rawPaths)) return []
  return rawPaths
    .slice(0, MAX_CONVERTER_PATHS)
    .map((raw) => {
      try {
        const normalized = normalizeLocalFilePath(raw)
        if (!normalized || !fs.existsSync(normalized)) return null
        const stat = fs.statSync(normalized)
        if (!stat.isFile()) return null
        authorizeInputPaths([normalized])
        const name = path.basename(normalized)
        const ext = getExt(normalized)
        return {
          path: normalized,
          name,
          ext,
          sizeBytes: stat.size
        }
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

export async function pickConverterFiles(win) {
  // Intentionally omit Milu's skipTaskbar: true overlay HWND as owner so Windows does not create a taskbar button
  const result = await dialog.showOpenDialog({
    title: 'Select files to convert',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'All Supported Files', extensions: SUPPORTED_EXTENSIONS },
      { name: 'Video Clips', extensions: ['mp4'] },
      { name: 'PDF & Documents', extensions: ['pdf', 'docx', 'doc', 'rtf', 'md', 'html', 'htm', 'txt'] },
      { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg', 'gif', 'ico'] },
      { name: 'Presentations & Spreadsheets', extensions: ['pptx', 'ppt', 'xlsx', 'xls', 'csv', 'json'] }
    ]
  })
  if (win && !win.isDestroyed()) {
    try { win.setSkipTaskbar(true) } catch {}
  }

  if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
    return { canceled: true, files: [] }
  }
  return {
    canceled: false,
    files: inspectConverterPaths(result.filePaths)
  }
}

export function readFileBufferSafely(rawPath) {
  const normalized = normalizeLocalFilePath(rawPath)
  if (!normalized || !isAuthorizedInputPath(normalized) || !fs.existsSync(normalized)) {
    throw new Error('File does not exist or is not authorized.')
  }
  const stat = fs.statSync(normalized)
  if (!stat.isFile()) {
    throw new Error('Selected path is not a regular file.')
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new Error('File exceeds the 150 MB local processing limit.')
  }
  return fs.readFileSync(normalized)
}

export async function readFileBufferSafelyAsync(rawPath) {
  const normalized = normalizeLocalFilePath(rawPath)
  if (!normalized || !isAuthorizedInputPath(normalized)) {
    throw new Error('File does not exist or is not authorized.')
  }
  let stat
  try {
    stat = await fs.promises.stat(normalized)
  } catch {
    throw new Error('File does not exist.')
  }
  if (!stat.isFile()) {
    throw new Error('Selected path is not a regular file.')
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new Error('File exceeds the 150 MB local processing limit.')
  }
  return await fs.promises.readFile(normalized)
}

export async function openConvertedFile(rawPath) {
  const normalized = normalizeLocalFilePath(rawPath)
  if (
    !normalized ||
    !authorizedOutputPaths.has(toPathKey(normalized)) ||
    !fs.existsSync(normalized) ||
    !fs.statSync(normalized).isFile()
  ) {
    return { ok: false, error: 'Output file no longer exists or is not authorized.' }
  }
  if (EXECUTABLE_EXTENSIONS.has(path.extname(normalized).toLowerCase())) {
    shell.showItemInFolder(normalized)
    return { ok: true, revealedOnly: true }
  }
  const errMsg = await shell.openPath(normalized)
  return errMsg ? { ok: false, error: errMsg } : { ok: true }
}

export function showConvertedFileInFolder(rawPath) {
  const normalized = normalizeLocalFilePath(rawPath)
  if (
    !normalized ||
    (!authorizedOutputPaths.has(toPathKey(normalized)) && !isAuthorizedInputPath(normalized)) ||
    !fs.existsSync(normalized)
  ) {
    return { ok: false, error: 'Output file no longer exists or is not authorized.' }
  }
  shell.showItemInFolder(normalized)
  return { ok: true }
}
