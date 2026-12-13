import os from 'os'
import fs from 'fs'
import { execFile } from 'child_process'
import * as electronModule from 'electron'

const powerMonitor =
  electronModule?.powerMonitor ||
  (electronModule?.default && typeof electronModule.default === 'object'
    ? electronModule.default.powerMonitor
    : null)

// CPU Telemetry State
let lastCpuTimes = null
let lastCoreTimes = null
const cpuHistory = []
const MAX_CPU_HISTORY = 24

// Multi-Disk Telemetry Cache (10-second cache)
let cachedDisks = null
let lastDisksCheck = 0
const DISKS_CACHE_TTL_MS = 10000

// Battery Telemetry Cache (15-second cache)
let cachedBattery = {
  hasBattery: false,
  percent: 100,
  isCharging: true,
  isAc: true,
  status: 'AC Power'
}
let lastBatteryCheck = 0
let isBatteryFetching = false
const BATTERY_CACHE_TTL_MS = 15000

// Network Telemetry State
let lastNetworkStats = null
let lastNetworkTimestamp = 0
let cachedNetwork = {
  rxBytesPerSec: 0,
  txBytesPerSec: 0,
  rxFormatted: '0 B/s',
  txFormatted: '0 B/s',
  adapterName: 'Network',
  ip: ''
}
let isNetworkFetching = false

// GPU Telemetry State (~3s refresh)
let cachedGpu = {
  name: 'GPU',
  usagePercent: 0,
  vramTotalGB: '',
  available: false
}
let isGpuInitialized = false
let isGpuFetching = false
let lastGpuCheck = 0

// Top Process Telemetry State (~3s refresh)
let cachedTopProcess = {
  name: 'System',
  memoryMB: 0,
  cpuPercent: 0
}
let isTopProcessFetching = false
let lastTopProcessCheck = 0

// On-Demand Monitoring State
let subscriberCount = 0
let pollTimer = null
let getMainWindow = null

/**
 * Format bytes per second into clean human-readable network speed.
 */
function formatNetworkSpeed(bytesPerSec) {
  if (!bytesPerSec || bytesPerSec <= 0) return '0 B/s'
  if (bytesPerSec < 1024) return `${bytesPerSec} B/s`
  if (bytesPerSec < 1048576) {
    const kb = bytesPerSec / 1024
    return kb >= 100 ? `${Math.round(kb)} KB/s` : `${kb.toFixed(1)} KB/s`
  }
  const mb = bytesPerSec / 1048576
  return mb >= 100 ? `${Math.round(mb)} MB/s` : `${mb.toFixed(1)} MB/s`
}

/**
 * Clean up marketing and frequency annotations from raw CPU model name.
 */
function cleanCpuModel(rawModel) {
  if (!rawModel || typeof rawModel !== 'string') return 'CPU'
  return rawModel
    .replace(/\((R|TM)\)/gi, '')
    .replace(/\bCPU\b/gi, '')
    .replace(/\bProcessor\b/gi, '')
    .replace(/@.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Returns cleaned model, compact short label for headers, logical core count, and average clock speed.
 */
function getCpuModelInfo() {
  const cpus = os.cpus()
  if (!cpus || cpus.length === 0) {
    return { model: 'CPU', shortModel: 'CPU', cores: 1, speedGhz: '0.0 GHz' }
  }
  const raw = cpus[0].model || ''
  const cores = cpus.length
  const cleaned = cleanCpuModel(raw)

  // Average clock speed across logical cores (reported in MHz by Node os.cpus)
  const totalMhz = cpus.reduce((acc, c) => acc + (c.speed || 0), 0)
  const avgMhz = totalMhz / cores
  const speedGhz = avgMhz > 0 ? `${(avgMhz / 1000).toFixed(1)} GHz` : ''

  // Short header label (e.g. "Core i5-12450H · 12 threads" or "Ryzen 7 5800H · 16 threads")
  let short = cleaned
    .replace(/^(1[0-9]th Gen |[0-9]th Gen )/i, '')
    .replace(/^Intel\s+/i, '')
    .replace(/^AMD\s+/i, '')
    .trim()

  const shortModel = short ? `${short} · ${cores} threads` : `${cores} threads`

  return {
    model: cleaned,
    shortModel,
    cores,
    speedGhz
  }
}

/**
 * Sum idle and total CPU times across all logical cores.
 */
function getAggregateCpuTimes() {
  const cpus = os.cpus()
  let idle = 0
  let total = 0
  for (let i = 0; i < cpus.length; i++) {
    const times = cpus[i].times
    idle += times.idle
    total += times.user + times.nice + times.sys + times.irq + times.idle
  }
  return { idle, total }
}

/**
 * Extract per-core times array from os.cpus().
 */
function getPerCoreTimes() {
  const cpus = os.cpus()
  return cpus.map((cpu) => {
    const t = cpu.times
    return {
      idle: t.idle,
      total: t.user + t.nice + t.sys + t.irq + t.idle
    }
  })
}

/**
 * Compute delta CPU percentage (overall) and per-thread usage array.
 */
function sampleCpuPercentage() {
  const currentAggregate = getAggregateCpuTimes()
  const currentCores = getPerCoreTimes()

  // 1. Overall Aggregate Percentage
  let overallPercent = 0
  if (!lastCpuTimes) {
    lastCpuTimes = currentAggregate
    overallPercent = cpuHistory.length > 0 ? cpuHistory[cpuHistory.length - 1] : 0
  } else {
    const deltaIdle = currentAggregate.idle - lastCpuTimes.idle
    const deltaTotal = currentAggregate.total - lastCpuTimes.total
    lastCpuTimes = currentAggregate

    if (deltaTotal <= 0) {
      overallPercent = cpuHistory.length > 0 ? cpuHistory[cpuHistory.length - 1] : 0
    } else {
      const rawPercent = ((deltaTotal - deltaIdle) / deltaTotal) * 100
      overallPercent = Math.max(0, Math.min(100, Math.round(rawPercent)))
    }
  }

  // 2. Per-Thread Percentage
  let perCoreUsage = []
  if (lastCoreTimes && lastCoreTimes.length === currentCores.length) {
    perCoreUsage = currentCores.map((cur, i) => {
      const prev = lastCoreTimes[i]
      const dIdle = cur.idle - prev.idle
      const dTotal = cur.total - prev.total
      if (dTotal <= 0) return 0
      return Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 100)))
    })
  } else {
    perCoreUsage = currentCores.map(() => 0)
  }
  lastCoreTimes = currentCores

  return {
    overallPercent,
    perCoreUsage
  }
}

/**
 * Returns memory usage (total, used, free, percentage, and GB strings).
 */
function getMemoryMetrics() {
  const total = os.totalmem()
  const free = os.freemem()
  const used = Math.max(0, total - free)
  const percent = total > 0 ? Math.round((used / total) * 100) : 0

  return {
    totalBytes: total,
    usedBytes: used,
    freeBytes: free,
    usagePercent: percent,
    totalGb: (total / 1073741824).toFixed(1),
    usedGb: (used / 1073741824).toFixed(1),
    freeGb: (free / 1073741824).toFixed(1)
  }
}

/**
 * Returns all mounted drives on Windows (C:, D:, etc.), cached for 10 seconds.
 */
async function getDisksMetrics() {
  const now = Date.now()
  if (cachedDisks && now - lastDisksCheck < DISKS_CACHE_TTL_MS) {
    return cachedDisks
  }

  const sysDrive = (process.env.SystemDrive || 'C:').toUpperCase().replace('\\', '')
  const disks = []

  if (process.platform === 'win32') {
    // Fast non-blocking check across letters A: to Z:
    for (let i = 65; i <= 90; i++) {
      const letter = String.fromCharCode(i) + ':'
      const root = `${letter}\\`
      try {
        const stats = await fs.promises.statfs(root)
        if (stats && stats.blocks > 0 && stats.bsize > 0) {
          const totalBytes = stats.blocks * stats.bsize
          const freeBytes = stats.bfree * stats.bsize
          const usedBytes = Math.max(0, totalBytes - freeBytes)
          const usagePercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0

          disks.push({
            mount: letter,
            drive: letter,
            totalBytes,
            usedBytes,
            freeBytes,
            usagePercent,
            totalGb: (totalBytes / 1073741824).toFixed(0),
            usedGb: (usedBytes / 1073741824).toFixed(0),
            freeGb: (freeBytes / 1073741824).toFixed(0),
            isSystem: letter === sysDrive
          })
        }
      } catch {}
    }
  }

  // Fallback if scanning found nothing (e.g., virtual environment)
  if (disks.length === 0) {
    try {
      const root = process.env.SystemDrive ? `${process.env.SystemDrive}\\` : 'C:\\'
      const stats = await fs.promises.statfs(root)
      const totalBytes = stats.blocks * stats.bsize
      const freeBytes = stats.bfree * stats.bsize
      const usedBytes = Math.max(0, totalBytes - freeBytes)
      const usagePercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0

      disks.push({
        mount: 'C:',
        drive: 'C:',
        totalBytes,
        usedBytes,
        freeBytes,
        usagePercent,
        totalGb: (totalBytes / 1073741824).toFixed(0),
        usedGb: (usedBytes / 1073741824).toFixed(0),
        freeGb: (freeBytes / 1073741824).toFixed(0),
        isSystem: true
      })
    } catch {
      disks.push({
        mount: 'C:',
        drive: 'C:',
        totalBytes: 0,
        usedBytes: 0,
        freeBytes: 0,
        usagePercent: 0,
        totalGb: '0',
        usedGb: '0',
        freeGb: '0',
        isSystem: true
      })
    }
  }

  cachedDisks = disks
  lastDisksCheck = now
  return disks
}

/**
 * Non-blocking query for Windows power and battery status via PowerShell / Win32.
 * Cached for 15 seconds so there is zero per-tick process overhead.
 */
function refreshBatteryStatusAsync() {
  if (isBatteryFetching) return
  if (process.platform !== 'win32') {
    cachedBattery = {
      hasBattery: false,
      percent: 100,
      isCharging: true,
      isAc: true,
      status: 'AC Power'
    }
    lastBatteryCheck = Date.now()
    return
  }

  isBatteryFetching = true
  const psScript = `
  Add-Type -AssemblyName System.Windows.Forms
  $p = [System.Windows.Forms.SystemInformation]::PowerStatus
  Write-Output "$($p.BatteryLifePercent)|$($p.PowerLineStatus)|$($p.BatteryChargeStatus)"
  `

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    { timeout: 3500, windowsHide: true },
    (err, stdout) => {
      isBatteryFetching = false
      if (err) return
      try {
        const parts = stdout.trim().split('|')
        if (parts.length >= 3) {
          const percentRaw = parseFloat(parts[0])
          const percent =
            !isNaN(percentRaw) && percentRaw >= 0
              ? Math.min(100, Math.round(percentRaw * 100))
              : 100
          const isAc = parts[1] === 'Online'
          const chargeStatus = parts[2] || ''
          const hasBattery =
            !chargeStatus.includes('NoSystemBattery') &&
            !isNaN(percentRaw) &&
            percentRaw >= 0 &&
            percentRaw <= 1.0
          const isCharging = isAc || chargeStatus.includes('Charging')

          let status = 'AC Power'
          if (hasBattery) {
            if (isCharging) {
              status = percent >= 100 ? 'Fully Charged' : 'Charging'
            } else {
              status = 'On Battery'
            }
          }

          cachedBattery = {
            hasBattery,
            percent,
            isCharging,
            isAc,
            status
          }
          lastBatteryCheck = Date.now()
        }
      } catch {}
    }
  )
}

/**
 * Returns latest battery metrics, refreshing async in background if cache expired.
 */
function getBatteryMetrics() {
  const now = Date.now()
  if (now - lastBatteryCheck > BATTERY_CACHE_TTL_MS && !isBatteryFetching) {
    refreshBatteryStatusAsync()
  }
  return cachedBattery
}

/**
 * Returns active network adapter name and local IPv4 address.
 */
function getActiveNetworkInterface() {
  const ifaces = os.networkInterfaces()
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!Array.isArray(addrs)) continue
    const ipv4 = addrs.find((a) => a.family === 'IPv4' && !a.internal)
    if (ipv4) {
      return {
        adapterName: name,
        ip: ipv4.address
      }
    }
  }
  return {
    adapterName: 'Network',
    ip: ''
  }
}

/**
 * Query network interface bytes via built-in netstat.exe -e (Windows).
 * Executes asynchronously in ~30ms with zero overhead.
 */
function refreshNetworkStatsAsync() {
  if (isNetworkFetching) return
  if (process.platform !== 'win32') return

  isNetworkFetching = true
  execFile('netstat.exe', ['-e'], { timeout: 1500, windowsHide: true }, (err, stdout) => {
    isNetworkFetching = false
    if (err || !stdout) return

    try {
      const match = stdout.match(/Bytes\s+(\d+)\s+(\d+)/i)
      if (match) {
        const currentRx = Number(match[1])
        const currentTx = Number(match[2])
        const now = Date.now()
        const iface = getActiveNetworkInterface()

        if (lastNetworkStats && lastNetworkTimestamp > 0) {
          const deltaSec = Math.max(0.2, (now - lastNetworkTimestamp) / 1000)
          const rxDiff = Math.max(0, currentRx - lastNetworkStats.rx)
          const txDiff = Math.max(0, currentTx - lastNetworkStats.tx)

          const rxBytesPerSec = Math.round(rxDiff / deltaSec)
          const txBytesPerSec = Math.round(txDiff / deltaSec)

          cachedNetwork = {
            rxBytesPerSec,
            txBytesPerSec,
            rxFormatted: formatNetworkSpeed(rxBytesPerSec),
            txFormatted: formatNetworkSpeed(txBytesPerSec),
            adapterName: iface.adapterName,
            ip: iface.ip
          }
        } else {
          cachedNetwork.adapterName = iface.adapterName
          cachedNetwork.ip = iface.ip
        }

        lastNetworkStats = { rx: currentRx, tx: currentTx }
        lastNetworkTimestamp = now
      }
    } catch {}
  })
}

/**
 * Returns latest network throughput metrics.
 */
function getNetworkMetrics() {
  return cachedNetwork
}

/**
 * Query GPU model name and VRAM size once from Windows Registry.
 */
function initGpuInfoOnce() {
  if (isGpuInitialized) return
  isGpuInitialized = true

  if (process.platform === 'win32') {
    // 1. GPU Name query
    execFile(
      'reg.exe',
      [
        'query',
        'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
        '/s',
        '/v',
        'DriverDesc'
      ],
      { timeout: 2000, windowsHide: true },
      (err, stdout) => {
        if (!err && stdout) {
          const matches = [...stdout.matchAll(/DriverDesc\s+REG_SZ\s+([^\r\n]+)/gi)]
          if (matches.length > 0) {
            const names = matches
              .map((m) => m[1].trim())
              .filter((n) => !n.includes('Basic Display'))
            const rawName = names[0] || matches[0][1].trim()
            const cleanName = rawName
              .replace(/\((R|TM)\)/gi, '')
              .replace(/\bCorporation\b/gi, '')
              .replace(/\s+/g, ' ')
              .trim()
            cachedGpu.name = cleanName
            cachedGpu.available = true
          }
        }
      }
    )

    // 2. GPU VRAM size query
    execFile(
      'reg.exe',
      [
        'query',
        'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
        '/s',
        '/v',
        'HardwareInformation.MemorySize'
      ],
      { timeout: 2000, windowsHide: true },
      (err, stdout) => {
        if (!err && stdout) {
          const match = stdout.match(
            /HardwareInformation\.MemorySize\s+REG_BINARY\s+([0-9A-Fa-f]{8})/i
          )
          if (match) {
            try {
              const buf = Buffer.from(match[1], 'hex')
              const bytes = buf.readUInt32LE(0)
              if (bytes > 0) {
                cachedGpu.vramTotalGB = (bytes / 1073741824).toFixed(1)
              }
            } catch {}
          }
        }
      }
    )
  }
}

/**
 * Query live GPU utilization on a gentle ~3s interval.
 */
function updateGpuUtilizationAsync() {
  if (isGpuFetching) return
  if (process.platform !== 'win32') return

  isGpuFetching = true
  // Try nvidia-smi first if dedicated NVIDIA GPU is present
  execFile(
    'nvidia-smi',
    ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'],
    { timeout: 1500, windowsHide: true },
    (err, stdout) => {
      if (!err && stdout) {
        isGpuFetching = false
        const val = parseInt(stdout.trim(), 10)
        if (!isNaN(val)) {
          cachedGpu.usagePercent = Math.max(0, Math.min(100, val))
          cachedGpu.available = true
          lastGpuCheck = Date.now()
          return
        }
      }

      // Fallback: PowerShell GPUEngine counter
      const psScript = `
      try {
        $c = Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction SilentlyContinue
        if ($c) {
          $sum = ($c.CounterSamples | Measure-Object -Property CookedValue -Sum).Sum
          Write-Output ([math]::Round($sum))
        } else { Write-Output "none" }
      } catch { Write-Output "none" }
      `
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeout: 2000, windowsHide: true },
        (psErr, psStdout) => {
          isGpuFetching = false
          lastGpuCheck = Date.now()
          if (!psErr && psStdout) {
            const val = parseInt(psStdout.trim(), 10)
            if (!isNaN(val)) {
              cachedGpu.usagePercent = Math.max(0, Math.min(100, val))
              cachedGpu.available = true
            }
          }
        }
      )
    }
  )
}

/**
 * Returns latest GPU metrics.
 */
function getGpuMetrics() {
  return cachedGpu
}

/**
 * Query top non-idle process by memory/CPU on a gentle ~3s interval.
 */
function updateTopProcessAsync() {
  if (isTopProcessFetching) return
  if (process.platform !== 'win32') return

  isTopProcessFetching = true
  const psScript = `
  $p = Get-Process | Where-Object { $_.Name -notin @('Idle', 'System') } | Sort-Object WorkingSet64 -Descending | Select-Object -First 1 Name, @{N='MemoryMB';E={[math]::Round($_.WorkingSet64 / 1MB)}}, @{N='CPU';E={[math]::Round($_.CPU, 1)}}
  if ($p) { Write-Output "$($p.Name)|$($p.MemoryMB)|$($p.CPU)" }
  `
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    { timeout: 2500, windowsHide: true },
    (err, stdout) => {
      isTopProcessFetching = false
      lastTopProcessCheck = Date.now()
      if (!err && stdout) {
        const parts = stdout.trim().split('|')
        if (parts.length >= 3) {
          cachedTopProcess = {
            name: parts[0] || 'System',
            memoryMB: parseInt(parts[1], 10) || 0,
            cpuPercent: parseFloat(parts[2]) || 0
          }
        }
      }
    }
  )
}

/**
 * Returns latest Top Process metrics.
 */
function getTopProcessMetrics() {
  return cachedTopProcess
}

/**
 * Returns system uptime formatted as compact string (e.g. "UP 4h 32m").
 */
function getUptimeMetrics() {
  const seconds = Math.floor(os.uptime())
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  let formatted = ''
  if (days > 0) {
    formatted = `UP ${days}d ${hours}h`
  } else if (hours > 0) {
    formatted = `UP ${hours}h ${minutes}m`
  } else {
    formatted = `UP ${minutes}m`
  }

  return {
    seconds,
    formatted
  }
}

/**
 * Assemble a full metrics snapshot.
 */
async function collectMetricsSnapshot() {
  const { overallPercent, perCoreUsage } = sampleCpuPercentage()
  cpuHistory.push(overallPercent)
  if (cpuHistory.length > MAX_CPU_HISTORY) {
    cpuHistory.shift()
  }
  // Prefill up to 24 samples so sparkline is always complete
  while (cpuHistory.length < MAX_CPU_HISTORY) {
    cpuHistory.unshift(overallPercent)
  }

  const cpuInfo = getCpuModelInfo()
  const memory = getMemoryMetrics()
  const disks = await getDisksMetrics()
  const primaryDisk = disks.find((d) => d.isSystem) || disks[0]
  const battery = getBatteryMetrics()
  const network = getNetworkMetrics()
  const gpu = getGpuMetrics()
  const topProcess = getTopProcessMetrics()
  const uptime = getUptimeMetrics()

  // Trigger non-blocking async queries for the next tick
  refreshNetworkStatsAsync()

  const now = Date.now()
  if (now - lastGpuCheck > 3000) {
    updateGpuUtilizationAsync()
  }
  if (now - lastTopProcessCheck > 3000) {
    updateTopProcessAsync()
  }

  return {
    cpu: {
      percent: overallPercent,
      history: [...cpuHistory],
      model: cpuInfo.model,
      shortModel: cpuInfo.shortModel,
      cores: cpuInfo.cores,
      speedGhz: cpuInfo.speedGhz,
      perCoreUsage
    },
    memory,
    disk: primaryDisk,
    disks,
    battery,
    network,
    gpu,
    topProcess,
    uptime,
    timestamp: Date.now()
  }
}

/**
 * Initialize system monitor and wire up powerMonitor lifecycle events.
 */
export function initSystemMonitor(winGetter) {
  getMainWindow = winGetter
  lastCpuTimes = getAggregateCpuTimes()
  lastCoreTimes = getPerCoreTimes()

  // Warm up initial caches non-blockingly
  initGpuInfoOnce()
  getDisksMetrics().catch(() => {})
  refreshBatteryStatusAsync()
  refreshNetworkStatsAsync()

  // Listen to live power line change events to instantly reflect AC / Battery transitions
  try {
    if (powerMonitor) {
      powerMonitor.on('on-ac', () => {
        cachedBattery.isAc = true
        cachedBattery.isCharging = true
        cachedBattery.status = cachedBattery.percent >= 100 ? 'Fully Charged' : 'Charging'
        lastBatteryCheck = 0 // Invalidate cache to trigger background re-check
        refreshBatteryStatusAsync()
      })
      powerMonitor.on('on-battery', () => {
        cachedBattery.isAc = false
        cachedBattery.isCharging = false
        cachedBattery.status = 'On Battery'
        lastBatteryCheck = 0
        refreshBatteryStatusAsync()
      })
    }
  } catch (err) {
    console.warn('[SystemMonitor] powerMonitor listener registration failed:', err)
  }
}

/**
 * Returns an instant snapshot of system metrics.
 */
export async function getSystemSnapshot() {
  return await collectMetricsSnapshot()
}

/**
 * Start 1500ms live polling (reference-counted for active subscribers).
 */
export function startSystemMonitoring() {
  subscriberCount = Math.max(0, subscriberCount) + 1
  if (!pollTimer) {
    // Initial triggers
    initGpuInfoOnce()
    refreshNetworkStatsAsync()
    updateGpuUtilizationAsync()
    updateTopProcessAsync()

    pollTimer = setInterval(async () => {
      try {
        const metrics = await collectMetricsSnapshot()
        const win = typeof getMainWindow === 'function' ? getMainWindow() : null
        if (win && !win.isDestroyed()) {
          win.webContents.send('system:metrics-updated', metrics)
        }
      } catch (err) {
        console.error('[SystemMonitor] Error during telemetry poll:', err)
      }
    }, 1500)
  }
  return { active: true, subscriberCount }
}

/**
 * Stop live polling (reference-counted or forced).
 */
export function stopSystemMonitoring(force = false) {
  if (force) {
    subscriberCount = 0
  } else {
    subscriberCount = Math.max(0, subscriberCount - 1)
  }

  if (subscriberCount === 0 && pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  return { active: Boolean(pollTimer), subscriberCount }
}

/**
 * Check if live monitoring is currently running.
 */
export function isSystemMonitoringActive() {
  return Boolean(pollTimer)
}
