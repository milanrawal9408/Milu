import React, { useState, useEffect, useRef, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  Cpu,
  Activity,
  HardDrive,
  Zap,
  Battery,
  SlidersHorizontal,
  Wifi,
  Layers,
  ChevronLeft,
  ChevronRight,
  Monitor
} from 'lucide-react'

const CONFIG_STORAGE_KEY = 'milu_system_monitor_config_v1'

const DEFAULT_SYSTEM_CONFIG = {
  cards: {
    cpu: true,
    ram: true,
    gpu: false,
    battery: true,
    disk: true,
    network: false,
    topProcess: false
  },
  header: {
    showHeaderNet: true,
    showHeaderUptime: true
  }
}

function loadSystemConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        cards: { ...DEFAULT_SYSTEM_CONFIG.cards, ...(parsed.cards || {}) },
        header: { ...DEFAULT_SYSTEM_CONFIG.header, ...(parsed.header || {}) }
      }
    }
  } catch {}
  return DEFAULT_SYSTEM_CONFIG
}

const CARD_DEFINITIONS = [
  { id: 'cpu', label: 'CPU', icon: Cpu },
  { id: 'ram', label: 'RAM', icon: Activity },
  { id: 'gpu', label: 'GPU', icon: Monitor },
  { id: 'battery', label: 'Battery', icon: Battery },
  { id: 'disk', label: 'Disks', icon: HardDrive },
  { id: 'network', label: 'Network', icon: Wifi },
  { id: 'topProcess', label: 'Top Process', icon: Layers }
]

const DEFAULT_METRICS = {
  cpu: {
    percent: 0,
    history: Array(24).fill(0),
    model: 'CPU',
    shortModel: 'CPU',
    cores: 1,
    speedGhz: '',
    perCoreUsage: []
  },
  memory: {
    usagePercent: 0,
    usedGb: '0.0',
    totalGb: '0.0',
    freeGb: '0.0'
  },
  disk: {
    mount: 'C:',
    drive: 'C:',
    usagePercent: 0,
    usedGb: '0',
    totalGb: '0',
    freeGb: '0'
  },
  disks: [],
  battery: {
    hasBattery: false,
    percent: 100,
    isCharging: true,
    isAc: true,
    status: 'AC Power'
  },
  network: {
    rxBytesPerSec: 0,
    txBytesPerSec: 0,
    rxFormatted: '0 B/s',
    txFormatted: '0 B/s',
    adapterName: 'Network',
    ip: ''
  },
  gpu: {
    name: 'GPU',
    usagePercent: 0,
    vramTotalGB: '',
    available: false
  },
  topProcess: {
    name: 'System',
    memoryMB: 0,
    cpuPercent: 0
  },
  uptime: {
    seconds: 0,
    formatted: 'UP 0m'
  },
  timestamp: Date.now()
}

/**
 * Returns dynamic color tokens based on resource utilization percentage.
 */
function getMetricTone(percent) {
  if (percent >= 88) {
    return {
      text: 'text-rose-400',
      stroke: '#fb7185',
      fill: 'rgba(251, 113, 133, 0.25)',
      bg: 'bg-rose-400'
    }
  }
  if (percent >= 70) {
    return {
      text: 'text-amber-400',
      stroke: '#fbbf24',
      fill: 'rgba(251, 191, 36, 0.25)',
      bg: 'bg-amber-400'
    }
  }
  return {
    text: 'text-cyan-400',
    stroke: '#22d3ee',
    fill: 'rgba(34, 211, 238, 0.25)',
    bg: 'bg-cyan-400'
  }
}

/**
 * Generates SVG line and filled area paths for CPU sparkline.
 */
function buildSparklinePaths(history, width = 124, height = 34) {
  const points = Array.isArray(history) && history.length > 0 ? history : [0]
  const n = points.length
  const stepX = n > 1 ? width / (n - 1) : width

  const coords = points.map((val, i) => {
    const clamped = Math.max(0, Math.min(100, typeof val === 'number' ? val : 0))
    const x = Number((i * stepX).toFixed(1))
    const y = Number((height - 2 - (clamped / 100) * (height - 6)).toFixed(1))
    return { x, y }
  })

  const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ')
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`

  return { linePath, areaPath }
}

export default function SystemModule() {
  const [metrics, setMetrics] = useState(DEFAULT_METRICS)
  const [config, setConfig] = useState(() => loadSystemConfig())
  const [isConfiguring, setIsConfiguring] = useState(false)

  // Persist selected drive in localStorage (defaults to 'C:')
  const [selectedDrive, setSelectedDrive] = useState(() => {
    try {
      return localStorage.getItem('milu_selected_disk') || 'C:'
    } catch {
      return 'C:'
    }
  })

  // Persist CPU view mode ('sparkline' vs 'threads') in localStorage
  const [cpuViewMode, setCpuViewMode] = useState(() => {
    try {
      return localStorage.getItem('milu_cpu_view_mode') || 'sparkline'
    } catch {
      return 'sparkline'
    }
  })

  const handleToggleCpuView = () => {
    const nextMode = cpuViewMode === 'sparkline' ? 'threads' : 'sparkline'
    setCpuViewMode(nextMode)
    try {
      localStorage.setItem('milu_cpu_view_mode', nextMode)
    } catch {}
  }

  const handleToggleCard = (cardId) => {
    setConfig((prev) => {
      const isCurrentlyOn = prev.cards[cardId]
      const activeCount = Object.values(prev.cards).filter(Boolean).length
      // Enforce at least 1 card stays enabled
      if (isCurrentlyOn && activeCount <= 1) {
        return prev
      }
      const updated = {
        ...prev,
        cards: {
          ...prev.cards,
          [cardId]: !isCurrentlyOn
        }
      }
      try {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(updated))
      } catch {}
      return updated
    })
  }

  const handleToggleHeaderPill = (pillKey) => {
    setConfig((prev) => {
      const updated = {
        ...prev,
        header: {
          ...prev.header,
          [pillKey]: !prev.header[pillKey]
        }
      }
      try {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(updated))
      } catch {}
      return updated
    })
  }

  const handleResetConfig = () => {
    setConfig(DEFAULT_SYSTEM_CONFIG)
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(DEFAULT_SYSTEM_CONFIG))
    } catch {}
  }

  useEffect(() => {
    let isMounted = true
    let unsubscribe = null

    // 1. Fetch immediate snapshot for zero-flicker instant mount
    window.api?.system?.getSnapshot?.().then((snapshot) => {
      if (isMounted && snapshot) {
        setMetrics(snapshot)
      }
    })

    // 2. Start on-demand live polling (1500ms)
    window.api?.system?.startMonitoring?.()

    // 3. Listen to live metric broadcasts
    unsubscribe = window.api?.system?.onMetricsUpdated?.((updated) => {
      if (isMounted && updated) {
        setMetrics(updated)
      }
    })

    // 4. Cleanup: stop polling immediately on unmount or module switch
    return () => {
      isMounted = false
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
      window.api?.system?.stopMonitoring?.()
    }
  }, [])

  // Resolve active disk from available drives array
  const availableDisks =
    Array.isArray(metrics.disks) && metrics.disks.length > 0
      ? metrics.disks
      : [metrics.disk]
  const currentDisk =
    availableDisks.find((d) => (d.mount || d.drive) === selectedDrive) ||
    availableDisks[0] ||
    metrics.disk

  const cpuTone = getMetricTone(metrics.cpu.percent)
  const memoryTone = getMetricTone(metrics.memory.usagePercent)
  const diskTone = getMetricTone(currentDisk.usagePercent)
  const gpuTone = getMetricTone(metrics.gpu?.usagePercent || 0)

  const isBatteryLow =
    metrics.battery.hasBattery && !metrics.battery.isCharging && metrics.battery.percent <= 20
  const batteryTone = isBatteryLow
    ? { text: 'text-rose-400', bg: 'bg-rose-400' }
    : { text: 'text-cyan-400', bg: 'bg-cyan-400' }

  const sparkline = buildSparklinePaths(metrics.cpu.history, 124, 34)

  // Column Packing Algorithm: Full cards take 1 column; half cards auto-pair in split columns
  const fullColumns = []
  if (config.cards.cpu) fullColumns.push({ type: 'full', id: 'cpu' })
  if (config.cards.ram) fullColumns.push({ type: 'full', id: 'ram' })
  if (config.cards.gpu) fullColumns.push({ type: 'full', id: 'gpu' })
  if (config.cards.network) fullColumns.push({ type: 'full', id: 'network' })

  const halfCards = []
  if (config.cards.battery) halfCards.push('battery')
  if (config.cards.disk) halfCards.push('disk')
  if (config.cards.topProcess) halfCards.push('topProcess')

  const pairedColumns = []
  for (let i = 0; i < halfCards.length; i += 2) {
    pairedColumns.push({
      type: 'paired',
      top: halfCards[i],
      bottom: halfCards[i + 1] || null
    })
  }

  const activeColumns = [...fullColumns, ...pairedColumns]
  const isScrollable = activeColumns.length > 3

  // Horizontal deck scroll handling
  const deckRef = useRef(null)
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })

  const updateScrollEdges = useCallback(() => {
    const el = deckRef.current
    if (!el) return
    const { scrollLeft, scrollWidth, clientWidth } = el
    const hasOverflow = scrollWidth > clientWidth + 2
    setScrollEdges({
      left: hasOverflow && scrollLeft > 4,
      right: hasOverflow && scrollLeft < scrollWidth - clientWidth - 4
    })
  }, [])

  useEffect(() => {
    const el = deckRef.current
    if (!el) return
    updateScrollEdges()
    el.addEventListener('scroll', updateScrollEdges, { passive: true })
    window.addEventListener('resize', updateScrollEdges)
    return () => {
      el.removeEventListener('scroll', updateScrollEdges)
      window.removeEventListener('resize', updateScrollEdges)
    }
  }, [activeColumns.length, updateScrollEdges])

  const handleWheel = (e) => {
    if (deckRef.current && isScrollable) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        deckRef.current.scrollLeft += e.deltaY
      }
    }
  }

  const handleScroll = (delta) => {
    if (deckRef.current) {
      deckRef.current.scrollBy({ left: delta, behavior: 'smooth' })
    }
  }

  // ---------------------------------------------------------------------------
  // CARD RENDERERS
  // ---------------------------------------------------------------------------

  const renderCpuCard = () => (
    <div
      key="cpu"
      data-testid="system-card-cpu"
      role="button"
      tabIndex={0}
      aria-label={`CPU Load: ${metrics.cpu.percent}%. Click to toggle ${cpuViewMode === 'sparkline' ? 'thread bars' : 'sparkline'} view.`}
      onClick={handleToggleCpuView}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          handleToggleCpuView()
        }
      }}
      className="bg-white/[0.04] border border-white/15 hover:border-white/25 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative cursor-pointer transition-colors group w-full h-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <Cpu size={13} strokeWidth={2} className="shrink-0 text-white/60 group-hover:text-cyan-400 transition-colors" />
          <span className="text-[10px] font-bold tracking-wider uppercase">CPU</span>
        </div>
        <span
          data-testid="cpu-clock-badge"
          className="text-[9px] font-mono font-medium text-white/50 bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/5 whitespace-nowrap shrink-0"
        >
          {metrics.cpu.speedGhz || `${metrics.cpu.cores}T`}
        </span>
      </div>

      <div className="flex items-baseline gap-1 my-0.5">
        <span className={`text-[21px] font-bold tracking-tight font-mono leading-none ${cpuTone.text}`}>
          {metrics.cpu.percent}
        </span>
        <span className="text-[11px] font-semibold text-white/40">%</span>
      </div>

      {cpuViewMode === 'sparkline' ? (
        <div data-testid="cpu-sparkline-view" className="w-full h-[34px] relative overflow-hidden rounded">
          <svg
            viewBox="0 0 124 34"
            className="w-full h-full overflow-visible"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="cpu-spark-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={cpuTone.stroke} stopOpacity="0.35" />
                <stop offset="100%" stopColor={cpuTone.stroke} stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <path d={sparkline.areaPath} fill="url(#cpu-spark-grad)" />
            <path
              d={sparkline.linePath}
              fill="none"
              stroke={cpuTone.stroke}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      ) : (
        <div
          data-testid="cpu-threads-view"
          className="w-full h-[34px] flex items-end justify-between gap-[2px] px-0.5 pt-1 overflow-hidden"
          title="Per-thread CPU load (click to switch to history)"
        >
          {Array.from({ length: metrics.cpu.cores || 12 }).map((_, i) => {
            const coreVal = metrics.cpu.perCoreUsage?.[i] ?? 0
            const tone = getMetricTone(coreVal)
            return (
              <div
                key={i}
                className="flex-1 h-full bg-white/10 rounded-sm overflow-hidden flex flex-col justify-end"
                title={`Thread ${i + 1}: ${coreVal}%`}
              >
                <div
                  className={`w-full rounded-sm transition-all duration-300 ${tone.bg}`}
                  style={{ height: `${Math.max(6, coreVal)}%` }}
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  const renderRamCard = () => (
    <div
      key="ram"
      data-testid="system-card-ram"
      className="bg-white/[0.04] border border-white/15 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative w-full h-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <Activity size={13} strokeWidth={2} className="shrink-0 text-white/60" />
          <span className="text-[10px] font-bold tracking-wider uppercase">RAM</span>
        </div>
        <span className="text-[9px] font-mono text-white/40">
          {metrics.memory.freeGb} GB free
        </span>
      </div>

      <div className="my-0.5">
        <div className="flex items-baseline gap-1">
          <span className={`text-[21px] font-bold tracking-tight font-mono leading-none ${memoryTone.text}`}>
            {metrics.memory.usagePercent}
          </span>
          <span className="text-[11px] font-semibold text-white/40">%</span>
        </div>
        <div className="text-[10px] text-white/50 font-mono mt-1">
          {metrics.memory.usedGb} / {metrics.memory.totalGb} GB
        </div>
      </div>

      <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
        <motion.div
          className={`h-full rounded-full ${memoryTone.bg}`}
          initial={false}
          animate={{ width: `${metrics.memory.usagePercent}%` }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        />
      </div>
    </div>
  )

  const renderGpuCard = () => (
    <div
      key="gpu"
      data-testid="system-card-gpu"
      className="bg-white/[0.04] border border-white/15 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative w-full h-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <Monitor size={13} strokeWidth={2} className="shrink-0 text-white/60" />
          <span className="text-[10px] font-bold tracking-wider uppercase">GPU</span>
        </div>
        <span className="text-[9px] font-mono text-white/40 truncate max-w-[62px]" title={metrics.gpu?.name}>
          {metrics.gpu?.vramTotalGB ? `${metrics.gpu.vramTotalGB}GB` : 'IGPU'}
        </span>
      </div>

      <div className="my-0.5">
        <div className="flex items-baseline gap-1">
          <span className={`text-[21px] font-bold tracking-tight font-mono leading-none ${gpuTone.text}`}>
            {metrics.gpu?.usagePercent || 0}
          </span>
          <span className="text-[11px] font-semibold text-white/40">%</span>
        </div>
        <div className="text-[10px] text-white/50 font-mono mt-1 truncate" title={metrics.gpu?.name}>
          {metrics.gpu?.name || 'Graphics'}
        </div>
      </div>

      <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${gpuTone.bg}`}
          style={{ width: `${metrics.gpu?.usagePercent || 0}%` }}
        />
      </div>
    </div>
  )

  const renderNetworkCard = () => (
    <div
      key="network"
      data-testid="system-card-network"
      className="bg-white/[0.04] border border-white/15 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative w-full h-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <Wifi size={13} strokeWidth={2} className="shrink-0 text-white/60" />
          <span className="text-[10px] font-bold tracking-wider uppercase">NET</span>
        </div>
        <span className="text-[9px] font-mono text-white/40 truncate max-w-[65px]" title={metrics.network?.ip}>
          {metrics.network?.adapterName || 'Wi-Fi'}
        </span>
      </div>

      <div className="my-0.5 space-y-0.5">
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-cyan-400 font-mono font-bold">↓</span>
          <span className="text-[12px] font-bold font-mono text-white/90">
            {metrics.network?.rxFormatted || '0 B/s'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-emerald-400 font-mono font-bold">↑</span>
          <span className="text-[11.5px] font-bold font-mono text-white/80">
            {metrics.network?.txFormatted || '0 B/s'}
          </span>
        </div>
      </div>

      <div className="text-[9px] text-white/40 font-mono truncate" title={metrics.network?.ip}>
        {metrics.network?.ip ? `IP: ${metrics.network.ip}` : 'Connected'}
      </div>
    </div>
  )

  const renderBatteryHalfCard = () => (
    <div
      key="battery"
      data-testid="system-card-power"
      className="flex-1 bg-white/[0.04] border border-white/15 rounded-xl px-2.5 py-1.5 flex flex-col justify-between overflow-hidden w-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          {metrics.battery.hasBattery ? (
            metrics.battery.isCharging ? (
              <Zap size={12} strokeWidth={2} className="text-cyan-400 shrink-0" />
            ) : (
              <Battery size={12} strokeWidth={2} className="text-white/60 shrink-0" />
            )
          ) : (
            <Zap size={12} strokeWidth={2} className="text-cyan-400 shrink-0" />
          )}
          <span className="text-[9.5px] font-bold tracking-wider uppercase">
            {metrics.battery.hasBattery ? 'BATTERY' : 'POWER'}
          </span>
        </div>
        <span className="text-[9px] text-white/40 truncate max-w-[62px]">
          {metrics.battery.hasBattery
            ? metrics.battery.isCharging
              ? 'Plugged in'
              : 'On battery'
            : 'Continuous'}
        </span>
      </div>

      <div className="flex items-center justify-between my-0.5">
        <span className={`text-[12.5px] font-bold font-mono ${batteryTone.text}`}>
          {metrics.battery.hasBattery ? `${metrics.battery.percent}%` : 'AC Power'}
        </span>
        {metrics.battery.hasBattery && (
          <span className="text-[9px] text-white/40 font-mono">
            {metrics.battery.status}
          </span>
        )}
      </div>

      <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${batteryTone.bg}`}
          style={{ width: metrics.battery.hasBattery ? `${metrics.battery.percent}%` : '100%' }}
        />
      </div>
    </div>
  )

  const renderDiskHalfCard = () => (
    <div
      key="disk"
      data-testid="system-card-disk"
      className="flex-1 bg-white/[0.04] border border-white/15 rounded-xl px-2.5 py-1.5 flex flex-col justify-between overflow-hidden w-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <HardDrive size={12} strokeWidth={2} className="text-white/60 shrink-0" />
          <span className="text-[9.5px] font-bold tracking-wider uppercase">DISK</span>

          {availableDisks.length > 1 ? (
            <div className="flex items-center gap-1 ml-0.5" role="tablist" aria-label="Mounted Drives">
              {availableDisks.map((d) => {
                const mount = d.mount || d.drive
                const isSelected = mount === (currentDisk.mount || currentDisk.drive)
                return (
                  <button
                    key={mount}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`disk-pill-${mount.replace(':', '')}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedDrive(mount)
                      try {
                        localStorage.setItem('milu_selected_disk', mount)
                      } catch {}
                    }}
                    className={`text-[8.5px] font-mono px-1.5 py-0.2 rounded transition-colors ${
                      isSelected
                        ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-400/30'
                        : 'text-white/40 hover:text-white/80 hover:bg-white/10'
                    }`}
                  >
                    {mount}
                  </button>
                )
              })}
            </div>
          ) : (
            <span className="text-[9px] font-mono font-bold text-white/60 ml-0.5">
              {currentDisk.mount || currentDisk.drive}
            </span>
          )}
        </div>

        <span className={`text-[11px] font-bold font-mono ${diskTone.text}`}>
          {currentDisk.usagePercent}%
        </span>
      </div>

      <div className="text-[9px] text-white/50 font-mono my-0.5">
        {currentDisk.usedGb} / {currentDisk.totalGb} GB
      </div>

      <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${diskTone.bg}`}
          style={{ width: `${currentDisk.usagePercent}%` }}
        />
      </div>
    </div>
  )

  const renderTopProcessHalfCard = () => (
    <div
      key="topProcess"
      data-testid="system-card-process"
      className="flex-1 bg-white/[0.04] border border-white/15 rounded-xl px-2.5 py-1.5 flex flex-col justify-between overflow-hidden w-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-white/70">
          <Layers size={12} strokeWidth={2} className="text-white/60 shrink-0" />
          <span className="text-[9.5px] font-bold tracking-wider uppercase">TOP APP</span>
        </div>
        <span className="text-[9px] text-white/40 font-mono">
          {metrics.topProcess?.cpuPercent ? `${metrics.topProcess.cpuPercent}%` : ''}
        </span>
      </div>

      <div className="my-0.5 flex items-baseline justify-between">
        <span className="text-[12px] font-bold text-white/90 truncate max-w-[85px]" title={metrics.topProcess?.name}>
          {metrics.topProcess?.name || 'System'}
        </span>
        <span className="text-[9px] text-white/50 font-mono">
          {metrics.topProcess?.memoryMB ? `${metrics.topProcess.memoryMB} MB` : ''}
        </span>
      </div>

      <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full bg-cyan-400"
          style={{ width: `${Math.min(100, (metrics.topProcess?.cpuPercent || 1) * 3)}%` }}
        />
      </div>
    </div>
  )

  const renderHalfCard = (cardId) => {
    switch (cardId) {
      case 'battery':
        return renderBatteryHalfCard()
      case 'disk':
        return renderDiskHalfCard()
      case 'topProcess':
        return renderTopProcessHalfCard()
      default:
        return null
    }
  }

  const renderColumn = (col, idx) => {
    if (col.type === 'full') {
      let content = null
      if (col.id === 'cpu') content = renderCpuCard()
      else if (col.id === 'ram') content = renderRamCard()
      else if (col.id === 'gpu') content = renderGpuCard()
      else if (col.id === 'network') content = renderNetworkCard()

      return (
        <div
          key={`full-${col.id}`}
          className={`h-full min-h-0 ${isScrollable ? 'w-[136px] shrink-0' : 'w-full'}`}
        >
          {content}
        </div>
      )
    }

    if (col.type === 'paired') {
      return (
        <div
          key={`paired-${idx}`}
          className={`flex flex-col gap-1.5 h-full min-h-0 ${isScrollable ? 'w-[136px] shrink-0' : 'w-full'}`}
        >
          {renderHalfCard(col.top)}
          {col.bottom && renderHalfCard(col.bottom)}
        </div>
      )
    }

    return null
  }

  return (
    <div
      data-testid="system-module"
      className="relative w-full h-full flex flex-col justify-between py-0.5 px-0.5 select-none text-[#E5E7EB] pointer-events-auto"
    >
      {/* 1. Header Row (Glowing dot removed; Typography matched to CLIPBOARD) */}
      <div className="flex items-center justify-between px-1 h-5 mb-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] font-bold tracking-widest uppercase text-white/90">
            SYSTEM
          </span>
          {/* Inline Configure Button */}
          <button
            type="button"
            data-testid="system-configure-btn"
            aria-label="Configure System Monitor cards and header pills"
            onClick={() => setIsConfiguring((prev) => !prev)}
            className={`p-1 rounded transition-colors ${
              isConfiguring
                ? 'text-cyan-400 bg-white/10'
                : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal size={13} strokeWidth={2} />
          </button>
          {!isConfiguring && (
            <span className="text-[10.5px] text-white/40 font-normal truncate max-w-[135px] ml-1">
              {metrics.cpu.shortModel || metrics.cpu.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Live Network Throughput Pill (Toggleable) */}
          {config.header.showHeaderNet && (
            <div
              data-testid="system-network-pill"
              className="flex items-center gap-1.5 text-[9px] font-mono font-medium text-white/70 bg-white/[0.05] border border-white/10 px-2 py-0.5 rounded-full whitespace-nowrap"
              title={`Download: ${metrics.network?.rxFormatted || '0 B/s'} | Upload: ${metrics.network?.txFormatted || '0 B/s'}`}
            >
              <span className="flex items-center gap-0.5 text-cyan-400">
                <span className="text-[10px] leading-none">↓</span>
                <span className="text-white/80">{metrics.network?.rxFormatted || '0 B/s'}</span>
              </span>
              <span className="text-white/20">/</span>
              <span className="flex items-center gap-0.5 text-emerald-400">
                <span className="text-[10px] leading-none">↑</span>
                <span className="text-white/80">{metrics.network?.txFormatted || '0 B/s'}</span>
              </span>
            </div>
          )}

          {/* Compact Uptime Pill (Toggleable) */}
          {config.header.showHeaderUptime && (
            <span
              data-testid="system-uptime-pill"
              className="text-[9px] font-mono font-medium text-white/60 bg-white/[0.05] border border-white/10 px-2 py-0.5 rounded-full whitespace-nowrap"
            >
              {metrics.uptime.formatted}
            </span>
          )}
        </div>
      </div>

      {/* 2. Body: Inline Configure View vs Adaptive Bento Deck */}
      {isConfiguring ? (
        /* =========================================================================
            INLINE CONFIGURE VIEW (Zero vertical overflow, compact chip selector)
            ========================================================================= */
        <div
          data-testid="system-configure-panel"
          className="w-full flex-1 min-h-0 flex flex-col justify-between py-1.5 px-2 bg-white/[0.03] border border-white/15 rounded-xl overflow-hidden"
        >
          <div className="flex items-center justify-between pb-1 border-b border-white/10">
            <div className="flex items-center gap-1.5 text-white/80">
              <SlidersHorizontal size={12} strokeWidth={2} className="text-cyan-400" />
              <span className="text-[9.5px] font-bold tracking-wider uppercase">
                Configure Cards & Header
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="system-config-reset-btn"
                onClick={handleResetConfig}
                className="text-[9px] font-medium text-white/40 hover:text-white/80 transition-colors"
              >
                Reset
              </button>
              <button
                type="button"
                data-testid="system-config-done-btn"
                onClick={() => setIsConfiguring(false)}
                className="text-[9.5px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30 px-2.5 py-0.5 rounded-full transition-colors"
              >
                Done
              </button>
            </div>
          </div>

          {/* Card Selector Chips */}
          <div className="flex-1 flex flex-col justify-around py-1">
            <div className="space-y-1">
              <div className="text-[8.5px] font-bold tracking-wider text-white/40 uppercase">
                Cards (min 1 active)
              </div>
              <div className="flex flex-wrap gap-1">
                {CARD_DEFINITIONS.map((c) => {
                  const isOn = config.cards[c.id]
                  const Icon = c.icon
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`system-toggle-card-${c.id}`}
                      onClick={() => handleToggleCard(c.id)}
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors ${
                        isOn
                          ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                          : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                      }`}
                    >
                      <Icon size={10} strokeWidth={2} />
                      <span>{c.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Header Indicator Chips */}
            <div className="space-y-1">
              <div className="text-[8.5px] font-bold tracking-wider text-white/40 uppercase">
                Header Indicators
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  data-testid="system-toggle-pill-net"
                  onClick={() => handleToggleHeaderPill('showHeaderNet')}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors ${
                    config.header.showHeaderNet
                      ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                      : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                  }`}
                >
                  <Wifi size={10} strokeWidth={2} />
                  <span>Speeds (↓/↑)</span>
                </button>
                <button
                  type="button"
                  data-testid="system-toggle-pill-uptime"
                  onClick={() => handleToggleHeaderPill('showHeaderUptime')}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors ${
                    config.header.showHeaderUptime
                      ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                      : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                  }`}
                >
                  <Activity size={10} strokeWidth={2} />
                  <span>Uptime</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* =========================================================================
            DASHBOARD VIEW (Adaptive Bento <=3 cols, or Horizontal Deck >3 cols)
            ========================================================================= */
        <div className="relative w-full flex-1 min-h-0 flex items-center">
          {/* Horizontal Scroll Deck / Grid Container */}
          <div
            ref={deckRef}
            onWheel={handleWheel}
            data-testid="system-deck"
            className={`w-full h-full min-h-0 ${
              isScrollable
                ? 'flex gap-2 overflow-x-auto overflow-y-hidden milu-system-deck-scroll scroll-smooth px-1'
                : `grid gap-2 ${
                    activeColumns.length === 1
                      ? 'grid-cols-1'
                      : activeColumns.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                  }`
            }`}
          >
            {activeColumns.map((col, idx) => renderColumn(col, idx))}
          </div>

          {/* Left / Right Scroll Arrow Buttons (when > 3 columns active) */}
          {isScrollable && (
            <>
              <button
                type="button"
                data-testid="system-scroll-left"
                disabled={!scrollEdges.left}
                aria-label="Scroll system deck left"
                onClick={(e) => {
                  e.stopPropagation()
                  if (scrollEdges.left) handleScroll(-144)
                }}
                className={`absolute left-0.5 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full border flex items-center justify-center transition-colors duration-150 pointer-events-auto ${
                  scrollEdges.left
                    ? 'bg-[#0b0b0e]/95 border-white/20 text-white/85 hover:text-white hover:border-cyan-400/50 hover:bg-[#0b0b0e] cursor-pointer shadow-lg'
                    : 'bg-[#0b0b0e]/60 border-white/5 text-white/20 cursor-not-allowed shadow-none'
                }`}
              >
                <ChevronLeft size={14} strokeWidth={2} className="pointer-events-none" />
              </button>

              <button
                type="button"
                data-testid="system-scroll-right"
                disabled={!scrollEdges.right}
                aria-label="Scroll system deck right"
                onClick={(e) => {
                  e.stopPropagation()
                  if (scrollEdges.right) handleScroll(144)
                }}
                className={`absolute right-0.5 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full border flex items-center justify-center transition-colors duration-150 pointer-events-auto ${
                  scrollEdges.right
                    ? 'bg-[#0b0b0e]/95 border-white/20 text-white/85 hover:text-white hover:border-cyan-400/50 hover:bg-[#0b0b0e] cursor-pointer shadow-lg'
                    : 'bg-[#0b0b0e]/60 border-white/5 text-white/20 cursor-not-allowed shadow-none'
                }`}
              >
                <ChevronRight size={14} strokeWidth={2} className="pointer-events-none" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
