import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import CompanionEyes, { isValidHex } from './components/CompanionEyes.jsx'
import NotchSilhouette from './components/NotchSilhouette.jsx'
import IslandNavBar, { MODULES } from './components/IslandNavBar.jsx'
import MusicModule from './components/modules/MusicModule.jsx'
import PomodoroModule from './components/modules/PomodoroModule.jsx'
import TodoModule from './components/modules/TodoModule.jsx'
import WaterModule from './components/modules/WaterModule.jsx'
import ShelfModule from './components/modules/ShelfModule.jsx'
import ClipboardModule from './components/modules/ClipboardModule.jsx'
import SystemModule from './components/modules/SystemModule.jsx'
import WeatherModule from './components/modules/WeatherModule.jsx'
import CalendarModule from './components/modules/CalendarModule.jsx'
import CompactAmbientGlow from './components/CompactAmbientGlow.jsx'
import CompactNowPlaying from './components/CompactNowPlaying.jsx'
import CompactClipboardToast from './components/CompactClipboardToast.jsx'
import CompactCalendarAlert from './components/CompactCalendarAlert.jsx'
import GreetingView from './components/GreetingView.jsx'
import CompactPomodoroCountdown from './components/CompactPomodoroCountdown.jsx'
import HardwareHudPill from './components/HardwareHudPill.jsx'
import { playCalendarChime } from './utils/calendarSound.js'
import { useStartupGreeting } from './hooks/useStartupGreeting.js'
import { useMediaSession } from './hooks/useMediaSession.js'
import { usePomodoroFinalCountdown } from './hooks/usePomodoro.js'
import { pomodoroService } from './services/pomodoroService.js'
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_EYE_COLOR,
  DEFAULT_ENABLED_MODULES,
  applyAccentCssVars
} from './config/modulesRegistry.js'

const PANEL_VARIANTS = {
  expanded: {
    opacity: 1,
    y: 0,
    scale: 1,
    visibility: 'visible',
    transition: {
      duration: 0.2,
      ease: [0.16, 1, 0.3, 1]
    }
  },
  collapsed: {
    opacity: 0,
    y: -8,
    scale: 0.98,
    transition: {
      duration: 0.18,
      ease: [0.16, 1, 0.3, 1]
    },
    transitionEnd: {
      visibility: 'hidden'
    }
  }
}

const MODULE_VARIANTS = {
  enter: (direction) => ({
    x: direction > 0 ? 20 : -20,
    opacity: 0
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: {
      duration: 0.18,
      ease: [0.16, 1, 0.3, 1]
    }
  },
  exit: (direction) => ({
    x: direction < 0 ? 20 : -20,
    opacity: 0,
    position: 'absolute',
    pointerEvents: 'none',
    transition: {
      duration: 0.12,
      ease: [0.16, 1, 0.3, 1]
    }
  })
}

/**
 * Appearance Glow Layer
 * Rides the bottom leading edge of the active visual surface.
 */
function NotchAppearanceGlow({ mode = 'subtle' }) {
  if (mode === 'gradient') {
    // Option B: Pure Black + Stronger Gradient
    return (
      <div className="absolute inset-0 pointer-events-none transition-opacity duration-300">
        <div className="absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(to_top,rgba(30,27,75,0.45),rgba(59,7,100,0.2)_50%,transparent)]" />
        <div className="absolute inset-x-3 bottom-0 h-[2px] blur-[0.5px] bg-[linear-gradient(to_right,transparent,rgba(103,232,249,0.85)_28%,rgba(96,165,250,0.9)_50%,rgba(192,132,252,0.85)_72%,transparent)]" />
        <div className="absolute inset-x-6 bottom-0 h-[10px] blur-md bg-[linear-gradient(to_right,transparent,rgba(34,211,238,0.35)_28%,rgba(99,102,241,0.45)_50%,rgba(168,85,247,0.4)_72%,transparent)]" />
      </div>
    )
  }

  // Option A (Default): Pure Black + Subtle Glow (harmonized with live accent colour)
  return (
    <div className="absolute inset-0 pointer-events-none transition-opacity duration-300">
      <div
        className="absolute inset-x-4 bottom-0 h-[1.5px] blur-[0.5px]"
        style={{
          background:
            'linear-gradient(to right, transparent, rgba(var(--milu-accent-rgb, 56, 189, 248), 0.42), rgba(59, 130, 246, 0.32), transparent)'
        }}
      />
      <div
        className="absolute inset-x-8 bottom-0 h-[5px] blur-sm"
        style={{
          background:
            'linear-gradient(to right, transparent, rgba(var(--milu-accent-rgb, 56, 189, 248), 0.16), rgba(139, 92, 246, 0.14), transparent)'
        }}
      />
    </div>
  )
}

function isExternalFileDrag(e) {
  const types = e?.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes('Files')
}

function parseEventTime(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i)
  if (!match) return null
  let h = parseInt(match[1], 10)
  const m = parseInt(match[2], 10)
  const ampm = match[3] ? match[3].toUpperCase() : null

  if (ampm === 'PM' && h < 12) h += 12
  if (ampm === 'AM' && h === 12) h = 0

  return { hour: h, minute: m }
}

function readInitialAppSettings() {
  try {
    const all = window.api?.settings?.getSync?.()
    if (all && typeof all === 'object') {
      return all
    }
  } catch {}
  return {}
}

export default function App() {
  const initialSettingsRef = useRef(null)
  if (initialSettingsRef.current === null) {
    initialSettingsRef.current = readInitialAppSettings()
  }
  const bootSettings = initialSettingsRef.current

  // Module visibility (persisted in settings.json; guarantees at least 1 enabled module)
  const [enabledModules, setEnabledModules] = useState(() => {
    const raw = bootSettings.enabledModules
    const next = { ...DEFAULT_ENABLED_MODULES }
    if (raw && typeof raw === 'object') {
      for (const m of MODULES) {
        if (typeof raw[m.id] === 'boolean') next[m.id] = raw[m.id]
      }
    }
    if (!MODULES.some((m) => next[m.id])) {
      next.music = true
    }
    return next
  })

  const visibleModules = useMemo(() => {
    const filtered = MODULES.filter((m) => enabledModules[m.id] === true)
    return filtered.length > 0 ? filtered : [MODULES[0]]
  }, [enabledModules])

  // Navigation & Module State
  // Defaults to Music if enabled, otherwise the first enabled module
  const [isNavigationOpen, setIsNavigationOpen] = useState(false)
  const [activeModule, setActiveModule] = useState(() =>
    enabledModules.music !== false ? 'music' : visibleModules[0].id
  )
  const [isSettingsWindowOpen, setIsSettingsWindowOpen] = useState(false)
  const [direction, setDirection] = useState(1) // 1 for next/right, -1 for prev/left
  const [moduleResetVersion, setModuleResetVersion] = useState(0)

  const [appearanceMode, setAppearanceMode] = useState(() =>
    bootSettings.appearanceMode === 'gradient' ? 'gradient' : 'subtle'
  )
  const [accentColor, setAccentColor] = useState(() =>
    bootSettings.accentColor && isValidHex(bootSettings.accentColor)
      ? bootSettings.accentColor
      : DEFAULT_ACCENT_COLOR
  )
  const [hoverToExpand, setHoverToExpand] = useState(() =>
    typeof bootSettings.hoverToExpand === 'boolean' ? bootSettings.hoverToExpand : true
  )
  const [companionEnabled, setCompanionEnabled] = useState(() =>
    typeof bootSettings.companionEnabled === 'boolean' ? bootSettings.companionEnabled : true
  )
  const [companionAnimations, setCompanionAnimations] = useState(() =>
    typeof bootSettings.companionAnimations === 'boolean' ? bootSettings.companionAnimations : true
  )
  const [isCompactHovered, setIsCompactHovered] = useState(false)

  // Optional Compact Island Aurora Lighting preference (defaults to enabled)
  const [auroraEnabled, setAuroraEnabled] = useState(() => {
    if (typeof bootSettings.auroraEnabled === 'boolean') return bootSettings.auroraEnabled
    try {
      const saved = localStorage.getItem('milu_aurora_enabled')
      if (saved === 'false') return false
      if (saved === 'true') return true
    } catch {}
    return true
  })

  // Custom Companion Eye Color State with durable electron settings.json
  const [eyeColor, setEyeColor] = useState(() =>
    bootSettings.eyeColor && isValidHex(bootSettings.eyeColor)
      ? bootSettings.eyeColor
      : DEFAULT_EYE_COLOR
  )

  const hoverToExpandRef = useRef(hoverToExpand)
  hoverToExpandRef.current = hoverToExpand

  // Apply live accent CSS variables whenever accentColor changes
  useEffect(() => {
    applyAccentCssVars(accentColor)
  }, [accentColor])

  // Keep localStorage mirror of aurora & eyeColor synced for modules that read local fallback
  useEffect(() => {
    try {
      localStorage.setItem('milu_aurora_enabled', String(auroraEnabled))
    } catch {}
  }, [auroraEnabled])

  useEffect(() => {
    try {
      localStorage.setItem('milu_companion_eye_color', eyeColor)
    } catch {}
  }, [eyeColor])

  // If the currently active module becomes disabled in Settings, switch to nearest enabled module
  useEffect(() => {
    const isStillEnabled = visibleModules.some((m) => m.id === activeModule)
    if (!isStillEnabled) {
      const oldIndex = MODULES.findIndex((m) => m.id === activeModule)
      let nearest = visibleModules[0]
      let bestDist = Infinity
      for (const candidate of visibleModules) {
        const cIdx = MODULES.findIndex((m) => m.id === candidate.id)
        const dist = Math.abs(cIdx - (oldIndex >= 0 ? oldIndex : 0))
        if (dist < bestDist) {
          bestDist = dist
          nearest = candidate
        }
      }
      setActiveModule(nearest.id)
    }
  }, [visibleModules, activeModule])

  // Live cross-window sync from Settings window via main-process broadcasts
  useEffect(() => {
    const applyIncoming = (next) => {
      if (!next || typeof next !== 'object') return
      if (next.appearanceMode === 'subtle' || next.appearanceMode === 'gradient') {
        setAppearanceMode(next.appearanceMode)
      }
      if (next.accentColor && isValidHex(next.accentColor)) {
        setAccentColor(next.accentColor)
      }
      if (next.eyeColor && isValidHex(next.eyeColor)) {
        setEyeColor(next.eyeColor)
      }
      if (typeof next.auroraEnabled === 'boolean') {
        setAuroraEnabled(next.auroraEnabled)
      }
      if (typeof next.hoverToExpand === 'boolean') {
        setHoverToExpand(next.hoverToExpand)
      }
      if (typeof next.companionEnabled === 'boolean') {
        setCompanionEnabled(next.companionEnabled)
      }
      if (typeof next.companionAnimations === 'boolean') {
        setCompanionAnimations(next.companionAnimations)
      }
      if (next.enabledModules && typeof next.enabledModules === 'object') {
        setEnabledModules((prev) => ({ ...prev, ...next.enabledModules }))
      }
      // Sync Pomodoro notification/sound toggles in real time
      const pomoPatch = {}
      if (typeof next.pomodoroNotifications === 'boolean') {
        pomoPatch.notificationsEnabled = next.pomodoroNotifications
      }
      if (typeof next.pomodoroSound === 'boolean') {
        pomoPatch.soundEnabled = next.pomodoroSound
      }
      if (Object.keys(pomoPatch).length > 0) {
        try {
          const cur = pomodoroService.getSnapshot().settings
          if (
            (pomoPatch.notificationsEnabled !== undefined &&
              cur.notificationsEnabled !== pomoPatch.notificationsEnabled) ||
            (pomoPatch.soundEnabled !== undefined && cur.soundEnabled !== pomoPatch.soundEnabled)
          ) {
            pomodoroService.updateSettings(pomoPatch)
          }
        } catch {}
      }
    }

    const unsubChanged = window.api?.settings?.onChanged?.(applyIncoming)
    const unsubWinState = window.api?.settings?.onWindowStateChange?.((st) => {
      setIsSettingsWindowOpen(Boolean(st?.isOpen))
    })
    const unsubDataClear = window.api?.settings?.onModuleDataCleared?.(({ moduleId } = {}) => {
      try {
        if (moduleId === 'todo') {
          localStorage.removeItem('milu_todos')
        } else if (moduleId === 'water') {
          localStorage.removeItem('milu_water_state')
          localStorage.removeItem('milu_water_count')
        } else if (moduleId === 'shelf') {
          localStorage.removeItem('milu_shelf_files')
        } else if (moduleId === 'pomodoro') {
          localStorage.removeItem('milu_pomodoro_completed')
          localStorage.removeItem('milu_pomodoro_state')
          pomodoroService.reset()
        } else if (moduleId === 'weather') {
          localStorage.removeItem('milu_weather_config_v1')
        } else if (moduleId === 'calendar') {
          localStorage.removeItem('milu_calendar_events_v1')
        }
      } catch {}
      setModuleResetVersion((v) => v + 1)
    })

    window.api?.settings?.isWindowOpen?.().then((open) => {
      setIsSettingsWindowOpen(Boolean(open))
    }).catch(() => {})

    return () => {
      unsubChanged?.()
      unsubWinState?.()
      unsubDataClear?.()
    }
  }, [])

  // Interaction Coordinator State Machine: 'IDLE' | 'DWELLING' | 'EXPANDED' | 'LEAVING'
  const interactionStateRef = useRef('IDLE')
  const isNavigationOpenRef = useRef(false)
  const isPointerInsideRef = useRef(false)
  const isInitialMountRef = useRef(true)
  const lastSentIgnoreRef = useRef(null)
  const isIgnoringMouseEventsRef = useRef(true)
  const openTimeoutRef = useRef(null)
  const leaveTimeoutRef = useRef(null)
  const lastPointerPosRef = useRef({ x: 0, y: 0 })

  // Timing constants (tuned for intentional dynamic island hover & comfortable leave response)
  const OPEN_DWELL_MS = 100 // 100ms intentional dwell required to expand from compact
  const LEAVE_DELAY_MS = 350 // Generous 350ms leave grace period before closing expanded panel

  // Authoritative hit-test state updater: synchronizes native OS click-through with active visual shapes.
  // Guarded with lastSentIgnoreRef so React re-renders (clock ticks, volume/brightness updates, companion blinks)
  // never emit duplicate IPC messages.
  const updateIgnoreMouseEvents = useCallback((ignore) => {
    const nextIgnore = Boolean(ignore)
    if (lastSentIgnoreRef.current === nextIgnore) return
    lastSentIgnoreRef.current = nextIgnore
    isIgnoringMouseEventsRef.current = nextIgnore
    window.__MILU_IS_IGNORING = nextIgnore
    window.api?.island?.setIgnoreMouseEvents?.(nextIgnore)
  }, [])

  const CLIPBOARD_TOAST_DURATION_MS = 2500
  const [clipboardToast, setClipboardToast] = useState(null)
  const clipboardToastTimerRef = useRef(null)
  const clipboardToastSeqRef = useRef(0)
  const isClipboardEnabled = enabledModules.clipboard === true
  const isClipboardEnabledRef = useRef(isClipboardEnabled)
  isClipboardEnabledRef.current = isClipboardEnabled

  const isShelfEnabled = enabledModules.shelf === true
  const isShelfEnabledRef = useRef(isShelfEnabled)
  isShelfEnabledRef.current = isShelfEnabled
  const activeModuleRef = useRef(activeModule)
  activeModuleRef.current = activeModule
  const visibleModulesRef = useRef(visibleModules)
  visibleModulesRef.current = visibleModules

  const [isExternalFileDragOver, setIsExternalFileDragOver] = useState(false)
  const [pendingShelfDrop, setPendingShelfDrop] = useState(null)
  const pendingShelfDropSeqRef = useRef(0)

  const consumePendingShelfDrop = useCallback((dropId) => {
    setPendingShelfDrop((prev) => (prev && prev.id === dropId ? null : prev))
  }, [])

  const clearClipboardToast = () => {
    if (clipboardToastTimerRef.current) {
      clearTimeout(clipboardToastTimerRef.current)
      clipboardToastTimerRef.current = null
    }
    setClipboardToast(null)
  }

  const CALENDAR_ALERT_DURATION_MS = 20000
  const [calendarAlert, setCalendarAlert] = useState(null)
  const calendarAlertTimerRef = useRef(null)
  const triggeredCalendarEventsRef = useRef(new Set())
  const isCalendarEnabled = enabledModules.calendar === true
  const isCalendarEnabledRef = useRef(isCalendarEnabled)
  isCalendarEnabledRef.current = isCalendarEnabled

  const clearCalendarAlert = () => {
    if (calendarAlertTimerRef.current) {
      clearTimeout(calendarAlertTimerRef.current)
      calendarAlertTimerRef.current = null
    }
    setCalendarAlert(null)
  }

  const triggerCalendarAlert = (evt) => {
    if (calendarAlertTimerRef.current) {
      clearTimeout(calendarAlertTimerRef.current)
      calendarAlertTimerRef.current = null
    }
    setCalendarAlert(evt)
    if (bootSettings.notificationsEnabled !== false) {
      playCalendarChime()
    }
    calendarAlertTimerRef.current = setTimeout(() => {
      calendarAlertTimerRef.current = null
      setCalendarAlert(null)
    }, CALENDAR_ALERT_DURATION_MS)
  }

  const handleOpenCalendarFromAlert = () => {
    setActiveModule('calendar')
    setIsNavigationOpen(true)
    clearCalendarAlert()
  }

  // Hardware Awareness & Interactive Companion-Colored HUD Pill (locked to exact idle COMPACT_WIDTH)
  const HUD_PILL_WIDTH = 242
  const HUD_AUTO_DISMISS_MS = 2600
  const HUD_TOGGLE_DISMISS_MS = 2200
  const HUD_MAX_DISPLAY_CAP_MS = 5500
  const [hudConnectivity, setHudConnectivity] = useState({
    wifiEnabled: false,
    wifiConnected: true,
    wifiSsid: '',
    bluetoothEnabled: false
  })
  const [hudPill, setHudPill] = useState({
    active: false,
    mode: 'volume', // 'volume' | 'brightness' | 'bluetooth' | 'system-toggle'
    data: { level: 50, isMuted: false }
  })
  const hudPillRef = useRef(hudPill)
  hudPillRef.current = hudPill

  const hudDismissTimerRef = useRef(null)
  const hudMaxCapTimerRef = useRef(null)
  const isHudInteractingRef = useRef(false)

  // Priority event suppression refs
  const suppressVolumeUntilRef = useRef(0)

  const clearHudTimer = () => {
    if (hudDismissTimerRef.current) {
      clearTimeout(hudDismissTimerRef.current)
      hudDismissTimerRef.current = null
    }
  }

  const clearHudMaxCapTimer = () => {
    if (hudMaxCapTimerRef.current) {
      clearTimeout(hudMaxCapTimerRef.current)
      hudMaxCapTimerRef.current = null
    }
  }

  const startHudDismissTimer = (delay = HUD_AUTO_DISMISS_MS) => {
    clearHudTimer()
    if (isHudInteractingRef.current) return
    hudDismissTimerRef.current = setTimeout(() => {
      hudDismissTimerRef.current = null
      clearHudMaxCapTimer()
      setHudPill((prev) => ({ ...prev, active: false }))
    }, delay)
  }

  const triggerHudPill = (mode, data, customDismissMs = null) => {
    // Only show HUD pill when in compact/idle state (never while user is navigating an expanded module)
    if (isNavigationOpenRef.current) return

    // Priority 2: Bluetooth device connection/disconnection suppresses volume popups for 2500ms
    if (mode === 'bluetooth') {
      suppressVolumeUntilRef.current = Date.now() + 2500
    }

    // Check suppression filters for lower priority volume events
    if (mode === 'volume' && Date.now() < suppressVolumeUntilRef.current) {
      return
    }

    clearHudTimer()
    clearHudMaxCapTimer()
    setHudPill({
      active: true,
      mode,
      data
    })
    const delay =
      customDismissMs || (mode === 'system-toggle' ? HUD_TOGGLE_DISMISS_MS : HUD_AUTO_DISMISS_MS)
    startHudDismissTimer(delay)

    // Enforce hard maximum display cap (5500ms) on non-dragging HUD popups
    hudMaxCapTimerRef.current = setTimeout(() => {
      hudMaxCapTimerRef.current = null
      isHudInteractingRef.current = false
      setHudPill((prev) => ({ ...prev, active: false }))
    }, HUD_MAX_DISPLAY_CAP_MS)
  }

  const handleHudHoverChange = (isHovered) => {
    isHudInteractingRef.current = isHovered
    if (isHovered) {
      clearHudTimer()
    } else {
      startHudDismissTimer(HUD_AUTO_DISMISS_MS)
    }
  }

  const handleHudInteractionStart = () => {
    isHudInteractingRef.current = true
    clearHudTimer()
  }

  const handleHudInteractionEnd = () => {
    isHudInteractingRef.current = false
    startHudDismissTimer(HUD_AUTO_DISMISS_MS)
  }

  // Prevent stuck HUD pill on Windows Snipping Tool (Win + Shift + S), system overlay, or window blur
  useEffect(() => {
    const handleWindowBlur = () => {
      isHudInteractingRef.current = false
      if (hudPillRef.current.active) {
        clearHudTimer()
        hudDismissTimerRef.current = setTimeout(() => {
          hudDismissTimerRef.current = null
          clearHudMaxCapTimer()
          setHudPill((prev) => ({ ...prev, active: false }))
        }, 500)
      }
    }
    const handleVisibilityChange = () => {
      if (document.hidden) {
        isHudInteractingRef.current = false
        if (hudPillRef.current.active) {
          clearHudTimer()
          hudDismissTimerRef.current = setTimeout(() => {
            hudDismissTimerRef.current = null
            clearHudMaxCapTimer()
            setHudPill((prev) => ({ ...prev, active: false }))
          }, 400)
        }
      }
    }

    window.addEventListener('blur', handleWindowBlur)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('blur', handleWindowBlur)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const handleSetVolume = (newLevel) => {
    setHudPill((prev) => ({
      ...prev,
      data: { ...prev.data, level: newLevel, isMuted: false }
    }))
    window.api?.hud?.setVolume?.(newLevel)
  }

  const handleToggleMute = () => {
    setHudPill((prev) => ({
      ...prev,
      data: { ...prev.data, isMuted: !prev.data.isMuted }
    }))
    window.api?.hud?.toggleMute?.()
  }

  const handleSetBrightness = (newLevel) => {
    setHudPill((prev) => ({
      ...prev,
      data: { ...prev.data, level: newLevel }
    }))
    window.api?.hud?.setBrightness?.(newLevel)
  }

  // Subscribe to hardware HUD IPC events and fetch initial state
  useEffect(() => {
    window.api?.hud?.getState?.().then((state) => {
      if (!state) return
      if (state.connectivity) {
        setHudConnectivity(state.connectivity)
      }
      if (state.volume) {
        setHudPill((prev) => ({
          ...prev,
          data: { ...prev.data, ...state.volume }
        }))
      }
    }).catch(() => {})

    const unsubConn = window.api?.hud?.onConnectivityChanged?.((conn) => {
      if (conn && typeof conn === 'object') {
        setHudConnectivity(conn)
      }
    })

    const unsubVol = window.api?.hud?.onVolumeChanged?.((vol) => {
      if (!vol) return
      if (Date.now() < suppressVolumeUntilRef.current) return
      triggerHudPill('volume', vol)
    })

    const unsubBri = window.api?.hud?.onBrightnessChanged?.((bri) => {
      if (!bri) return
      triggerHudPill('brightness', bri)
    })

    const unsubBtDev = window.api?.hud?.onBluetoothDeviceConnected?.((dev) => {
      if (!dev) return
      suppressVolumeUntilRef.current = Date.now() + 2500
      triggerHudPill('bluetooth', dev)
    })

    const unsubBtBatt = window.api?.hud?.onBluetoothBatteryUpdated?.(({ mac, batteryPercent, containerId, name } = {}) => {
      setHudPill((prev) => {
        if (!prev.active || prev.mode !== 'bluetooth') return prev
        const macMatch = !prev.data?.mac || !mac || prev.data.mac.toLowerCase() === String(mac).toLowerCase()
        const cidMatch = containerId && prev.data?.containerId && prev.data.containerId.toLowerCase() === String(containerId).toLowerCase()
        const nameMatch = name && prev.data?.name && prev.data.name.toLowerCase() === String(name).toLowerCase()
        if (macMatch || cidMatch || nameMatch) {
          return {
            ...prev,
            data: { ...prev.data, batteryPercent }
          }
        }
        return prev
      })
    })

    const unsubToggle = window.api?.hud?.onSystemToggle?.((toggle) => {
      if (!toggle) return
      if (toggle.kind !== 'bluetooth' && toggle.kind !== 'wifi') return
      triggerHudPill('system-toggle', toggle, HUD_TOGGLE_DISMISS_MS)
    })

    return () => {
      unsubConn?.()
      unsubVol?.()
      unsubBri?.()
      unsubBtDev?.()
      unsubBtBatt?.()
      unsubToggle?.()
      clearHudTimer()
      clearHudMaxCapTimer()
    }
  }, [])

  // Unified navigation open & close actions with synchronous ref and native IPC synchronization
  const openNavigation = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current)
      openTimeoutRef.current = null
    }
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current)
      leaveTimeoutRef.current = null
    }
    clearClipboardToast()
    clearCalendarAlert()
    clearHudTimer()
    clearHudMaxCapTimer()
    setHudPill((prev) => ({ ...prev, active: false }))
    interactionStateRef.current = 'EXPANDED'
    isNavigationOpenRef.current = true
    setIsNavigationOpen(true)
    updateIgnoreMouseEvents(false)
    window.api?.island?.setExpanded?.(true)
  }

  const closeNavigation = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current)
      openTimeoutRef.current = null
    }
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current)
      leaveTimeoutRef.current = null
    }
    setIsExternalFileDragOver(false)
    interactionStateRef.current = 'IDLE'
    isNavigationOpenRef.current = false
    setIsNavigationOpen(false)
    updateIgnoreMouseEvents(true)
    window.api?.island?.setExpanded?.(false)
  }

  // Startup Greeting Sequence Orchestration (Compact Island Sequence)
  const {
    greetingPhase,
    greetingText,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    runSequence: triggerGreeting
  } = useStartupGreeting()

  const isGreetingActiveRef = useRef(false)
  useEffect(() => {
    isGreetingActiveRef.current = isGreetingActive
  }, [isGreetingActive])

  // Compact & Expanded Island Dimensions
  const COMPACT_WIDTH = 242
  const NOW_PLAYING_WIDTH = 266.2 // Exactly +10% width expansion for Now Playing
  const GREETING_WIDTH = 300 // Smooth horizontal widening to accommodate greeting text comfortably
  const EXPANDED_WIDTH = 462
  const EXPANDED_HEIGHT = 200 // +10% expanded height increase (182px * 1.10 = 200.2px -> 200px)

  // Windows GSMTC Media Session Integration
  const {
    hasMedia,
    isPlaying,
    isMuted,
    title,
    artist,
    artwork
  } = useMediaSession()

  // Active Pomodoro Final Countdown State (isolated boolean selector:
  // emits boolean so App.jsx NEVER re-renders every second while Pomodoro is running)
  const isPomodoroFinalCountdown = usePomodoroFinalCountdown()

  // Subscribe to dedicated main-process external copy notifications for compact island toast
  useEffect(() => {
    const unsubCopied = window.api?.clipboard?.onItemCopied?.((payload) => {
      if (!payload || !isClipboardEnabledRef.current) return
      // Only show when island is in compact/idle state (never linger if expanded)
      if (isNavigationOpenRef.current) return

      if (clipboardToastTimerRef.current) {
        clearTimeout(clipboardToastTimerRef.current)
        clipboardToastTimerRef.current = null
      }

      clipboardToastSeqRef.current += 1
      setClipboardToast({
        ...payload,
        seq: clipboardToastSeqRef.current
      })

      clipboardToastTimerRef.current = setTimeout(() => {
        clipboardToastTimerRef.current = null
        setClipboardToast(null)
      }, CLIPBOARD_TOAST_DURATION_MS)
    })

    return () => {
      unsubCopied?.()
      if (clipboardToastTimerRef.current) {
        clearTimeout(clipboardToastTimerRef.current)
        clipboardToastTimerRef.current = null
      }
    }
  }, [])

  // Dismiss any active compact clipboard toast when expanding the island or disabling Clipboard
  useEffect(() => {
    if (isNavigationOpen || !isClipboardEnabled) {
      clearClipboardToast()
    }
  }, [isNavigationOpen, isClipboardEnabled])

  // Dismiss active calendar alert when expanding island or disabling Calendar
  useEffect(() => {
    if (isNavigationOpen || !isCalendarEnabled) {
      clearCalendarAlert()
    }
  }, [isNavigationOpen, isCalendarEnabled])

  // Background interval check for scheduled calendar events (runs even when compact/idle or viewing other modules)
  useEffect(() => {
    if (!isCalendarEnabled) return

    const checkScheduledCalendarEvents = () => {
      try {
        const raw = localStorage.getItem('milu_calendar_events_v1')
        if (!raw) return
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return

        const now = new Date()
        const y = String(now.getFullYear())
        const m = String(now.getMonth() + 1).padStart(2, '0')
        const d = String(now.getDate()).padStart(2, '0')
        const todayKey = `${y}-${m}-${d}`

        const todayEvents = Array.isArray(parsed[todayKey]) ? parsed[todayKey] : []
        if (todayEvents.length === 0) return

        const currentHour = now.getHours()
        const currentMinute = now.getMinutes()

        for (const evt of todayEvents) {
          if (!evt || !evt.time || evt.isAllDay) continue
          if (triggeredCalendarEventsRef.current.has(evt.id)) continue

          const parsedTime = parseEventTime(evt.time)
          if (!parsedTime) continue

          if (parsedTime.hour === currentHour && parsedTime.minute === currentMinute) {
            triggeredCalendarEventsRef.current.add(evt.id)
            triggerCalendarAlert(evt)
            break
          }
        }
      } catch {}
    }

    const interval = setInterval(checkScheduledCalendarEvents, 2500)
    checkScheduledCalendarEvents()

    return () => clearInterval(interval)
  }, [isCalendarEnabled])

  // Compact Pomodoro final 10-second countdown triggers ONLY when:
  // - Island is not expanded (!isNavigationOpen)
  // - Startup greeting has finished (!isGreetingActive && hasGreetingCompleted)
  // - Final countdown is actively running (pomodoroStatus === 'running' && remaining <= 10)
  // Deliberate priority rule: Takes high-urgency focus for 10s, then immediately restores Now Playing or idle
  const showCompactPomodoro =
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    isPomodoroFinalCountdown

  // High-urgency scheduled Calendar event reminder (priority below Pomodoro 10s, above Clipboard toast & Music)
  const showCompactCalendarAlert =
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    isCalendarEnabled &&
    !showCompactPomodoro &&
    calendarAlert !== null

  // Transient compact Clipboard "Copied" toast (priority below Pomodoro & Calendar Alert)
  const showCompactClipboardToast =
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    isClipboardEnabled &&
    !showCompactPomodoro &&
    !showCompactCalendarAlert &&
    clipboardToast !== null

  // Now Playing in compact island shows ONLY when:
  // - A media session exists (hasMedia)
  // - Playback status is 'playing' (isPlaying)
  // - Audio is not muted (!isMuted)
  // - Island is not expanded (!isNavigationOpen)
  // - Startup greeting sequence has finished (!isGreetingActive && hasGreetingCompleted)
  const showCompactNowPlaying =
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    hasMedia &&
    isPlaying &&
    !isMuted &&
    !showCompactCalendarAlert &&
    !showCompactClipboardToast

  const compactIslandWidth = (isGreetingWider && showGreetingText && !isWaving)
    ? GREETING_WIDTH
    : hudPill.active
      ? COMPACT_WIDTH
      : showCompactPomodoro
        ? COMPACT_WIDTH
        : showCompactCalendarAlert
          ? NOW_PLAYING_WIDTH
          : showCompactNowPlaying
            ? NOW_PLAYING_WIDTH
            : COMPACT_WIDTH

  // Test & Inspection Hooks
  useEffect(() => {
    window.__MILU_SET_OPEN = setIsNavigationOpen
    window.__MILU_IS_OPEN = isNavigationOpen
    window.__MILU_ACTIVE_MODULE = activeModule
    window.__MILU_SET_MODULE = setActiveModule
    window.__MILU_IS_SETTINGS = isSettingsWindowOpen
    window.__MILU_VISIBLE_MODULES = visibleModules.map((m) => m.id)
    window.__MILU_APPEARANCE_MODE = appearanceMode
    window.__MILU_ACCENT_COLOR = accentColor
    window.__MILU_HOVER_TO_EXPAND = hoverToExpand
    window.__MILU_COMPANION_ENABLED = companionEnabled
    window.__MILU_SET_AURORA = setAuroraEnabled
    window.__MILU_AURORA_ENABLED = auroraEnabled
    window.__MILU_SET_EYE_COLOR = setEyeColor
    window.__MILU_EYE_COLOR = eyeColor
    window.__MILU_HAS_MEDIA = hasMedia
    window.__MILU_IS_PLAYING = isPlaying
    window.__MILU_IS_MUTED = isMuted
    window.__MILU_SHOW_COMPACT_NOW_PLAYING = showCompactNowPlaying
    window.__MILU_SHOW_COMPACT_POMODORO = showCompactPomodoro
    window.__MILU_SHOW_COMPACT_CLIPBOARD_TOAST = showCompactClipboardToast
    window.__MILU_CLIPBOARD_TOAST = clipboardToast
    window.__MILU_SHOW_COMPACT_CALENDAR_ALERT = showCompactCalendarAlert
    window.__MILU_CALENDAR_ALERT = calendarAlert
    window.__MILU_TRIGGER_CALENDAR_ALERT = triggerCalendarAlert
    window.__MILU_HUD_PILL = hudPill
    window.__MILU_TRIGGER_HUD = triggerHudPill
    window.__MILU_HUD_CONNECTIVITY = hudConnectivity
    window.__MILU_SET_HUD_CONNECTIVITY = setHudConnectivity
    window.__MILU_GET_POMODORO_SNAPSHOT = () => pomodoroService.getSnapshot()
    window.__MILU_POMODORO_REMAINING = pomodoroService.getSnapshot().remainingSeconds
    window.__MILU_POMODORO_STATUS = pomodoroService.getSnapshot().status
    window.__MILU_COMPACT_WIDTH = compactIslandWidth
    window.__MILU_IS_GREETING_WIDER = isGreetingWider
    window.__MILU_SHOW_GREETING_TEXT = showGreetingText
    window.__MILU_IS_GREETING_ACTIVE = isGreetingActive
    window.__MILU_GREETING_PHASE = greetingPhase
  }, [
    isNavigationOpen,
    activeModule,
    isSettingsWindowOpen,
    visibleModules,
    appearanceMode,
    accentColor,
    hoverToExpand,
    companionEnabled,
    auroraEnabled,
    eyeColor,
    hasMedia,
    isPlaying,
    isMuted,
    showCompactNowPlaying,
    showCompactPomodoro,
    showCompactCalendarAlert,
    calendarAlert,
    showCompactClipboardToast,
    clipboardToast,
    compactIslandWidth,
    hudPill,
    hudConnectivity,
    isGreetingWider,
    showGreetingText,
    isGreetingActive,
    greetingPhase
  ])

  // Listen for authoritative collapse requests from the native OS cursor reconciler
  useEffect(() => {
    const cleanup = window.api?.island?.onRequestCollapse?.(() => {
      // Never collapse during the programmatic startup greeting sequence
      if (isGreetingActiveRef.current) return
      isPointerInsideRef.current = false
      closeNavigation()
    })
    return () => cleanup?.()
  }, [])

  // Keep ref in sync with state for zero-latency event handlers & update click-through
  useEffect(() => {
    isNavigationOpenRef.current = isNavigationOpen
    if (isNavigationOpen) {
      updateIgnoreMouseEvents(false)
    } else {
      if (!isPointerInsideRef.current) {
        updateIgnoreMouseEvents(true)
      }
    }
  }, [isNavigationOpen])

  useEffect(() => {
    window.__MILU_OPEN_NAV = openNavigation
    window.__MILU_CLOSE_NAV = closeNavigation
  })

  // Ensure click-through is enabled immediately on initial mount
  useEffect(() => {
    window.__MILU_IS_IGNORING = true
    updateIgnoreMouseEvents(true)
    window.api?.island?.setExpanded?.(false)
  }, [])

  // Startup grace period (300ms) to ensure launching Milu never auto-expands
  useEffect(() => {
    const startupTimer = setTimeout(() => {
      isInitialMountRef.current = false
      window.__MILU_INITIAL_MOUNT_DONE = true
    }, 300)
    return () => clearTimeout(startupTimer)
  }, [])

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (openTimeoutRef.current) clearTimeout(openTimeoutRef.current)
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current)
    }
  }, [])

  /**
   * Authoritative Layer Hit-Testing (Experimental +10% Scale)
   * - Compact Island (Layer 1): 242px wide (half-width 121px + 13.2px ears = 134.2px), height y in [0, 48px].
   * - Navigation Panel (Layer 2): 462px wide (half-width 231px + 15.4px ears = 246.4px), height y in [0, 193px].
   * Both layers attach flush to physical top edge (y = 0).
   */
  const checkInsideCompact = (clientX, clientY) => {
    const cx = window.innerWidth / 2
    const cy = clientY
    const dx = Math.abs(clientX - cx)
    const compactHalfWidth = compactIslandWidth / 2 + 13.5
    return cy >= 0 && cy <= 48 && dx <= compactHalfWidth
  }

  const checkInsideExpanded = (clientX, clientY) => {
    const cx = window.innerWidth / 2
    const cy = clientY
    const dx = Math.abs(clientX - cx)
    return cy >= 0 && cy <= EXPANDED_HEIGHT + 43 && dx <= 265
  }

  const checkHitTest = (clientX, clientY) => {
    const insideCompact = checkInsideCompact(clientX, clientY)
    const insideExpanded = isNavigationOpenRef.current && checkInsideExpanded(clientX, clientY)
    return {
      insideCompact,
      insideExpanded,
      insideAny: insideCompact || insideExpanded
    }
  }

  // Pointer move handler: evaluates continuous hit-test and updates native OS click-through
  const handlePointerMove = (e) => {
    if (isInitialMountRef.current || isGreetingActiveRef.current) return

    lastPointerPosRef.current = { x: e.clientX, y: e.clientY }
    const { insideCompact, insideAny } = checkHitTest(e.clientX, e.clientY)

    if (insideAny) {
      isPointerInsideRef.current = true

      // Rapid re-entry during leave grace period: cancel collapse immediately & stay open
      if (interactionStateRef.current === 'LEAVING') {
        if (leaveTimeoutRef.current) {
          clearTimeout(leaveTimeoutRef.current)
          leaveTimeoutRef.current = null
        }
        interactionStateRef.current = 'EXPANDED'
        updateIgnoreMouseEvents(false)
        return
      }

      // If already expanded, maintain active input capture
      if (interactionStateRef.current === 'EXPANDED') {
        updateIgnoreMouseEvents(false)
        return
      }

      // If already dwelling, maintain active input capture
      if (interactionStateRef.current === 'DWELLING') {
        updateIgnoreMouseEvents(false)
        return
      }

      // If idle, cursor entered compact notch: enable click input, and auto-expand after dwell if hoverToExpand is enabled
      if (interactionStateRef.current === 'IDLE' && insideCompact) {
        updateIgnoreMouseEvents(false)
        if (!hoverToExpandRef.current || hudPillRef.current?.active) {
          return
        }
        interactionStateRef.current = 'DWELLING'
        if (openTimeoutRef.current) clearTimeout(openTimeoutRef.current)
        openTimeoutRef.current = setTimeout(() => {
          openTimeoutRef.current = null
          if (
            interactionStateRef.current === 'DWELLING' &&
            isPointerInsideRef.current &&
            checkInsideCompact(lastPointerPosRef.current.x, lastPointerPosRef.current.y)
          ) {
            openNavigation()
          } else {
            interactionStateRef.current = 'IDLE'
            updateIgnoreMouseEvents(true)
          }
        }, OPEN_DWELL_MS)
      }
    } else {
      isPointerInsideRef.current = false

      // If cursor left before dwell completed: abort expansion immediately
      if (interactionStateRef.current === 'DWELLING') {
        if (openTimeoutRef.current) {
          clearTimeout(openTimeoutRef.current)
          openTimeoutRef.current = null
        }
        interactionStateRef.current = 'IDLE'
        updateIgnoreMouseEvents(true)
        return
      }

      // If expanded, cursor left: schedule collapse with leave delay
      if (interactionStateRef.current === 'EXPANDED') {
        interactionStateRef.current = 'LEAVING'
        if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current)
        leaveTimeoutRef.current = setTimeout(() => {
          leaveTimeoutRef.current = null
          if (interactionStateRef.current === 'LEAVING') {
            closeNavigation()
          }
        }, LEAVE_DELAY_MS)
        return
      }

      if (interactionStateRef.current === 'LEAVING') {
        return
      }

      if (interactionStateRef.current === 'IDLE') {
        updateIgnoreMouseEvents(true)
      }
    }
  }

  const handlePointerMoveRef = useRef(handlePointerMove)
  useEffect(() => {
    handlePointerMoveRef.current = handlePointerMove
  })

  useEffect(() => {
    const handleWindowMouseMove = (e) => {
      handlePointerMoveRef.current?.(e)
    }
    window.addEventListener('mousemove', handleWindowMouseMove)
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove)
    }
  }, [])

  const handlePointerLeave = () => {
    isPointerInsideRef.current = false

    if (interactionStateRef.current === 'DWELLING') {
      if (openTimeoutRef.current) {
        clearTimeout(openTimeoutRef.current)
        openTimeoutRef.current = null
      }
      interactionStateRef.current = 'IDLE'
      updateIgnoreMouseEvents(true)
      return
    }

    if (interactionStateRef.current === 'EXPANDED') {
      interactionStateRef.current = 'LEAVING'
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current)
      leaveTimeoutRef.current = setTimeout(() => {
        leaveTimeoutRef.current = null
        if (interactionStateRef.current === 'LEAVING') {
          closeNavigation()
        }
      }, LEAVE_DELAY_MS)
      return
    }

    if (interactionStateRef.current === 'IDLE') {
      updateIgnoreMouseEvents(true)
    }
  }

  useEffect(() => {
    const handleDocumentMouseLeave = (e) => {
      if (!e.relatedTarget) {
        handlePointerLeave()
      }
    }

    document.addEventListener('mouseleave', handleDocumentMouseLeave)
    return () => {
      document.removeEventListener('mouseleave', handleDocumentMouseLeave)
    }
  }, [])

  // Global OS file-drag coordination: auto-expands Milu and switches to Quick File Shelf
  // on both dragenter and dragover (handles Windows click-through transitions reliably)
  // and funnels the drop through a single race-free path with zero double-adding.
  const handleExternalFileDragRef = useRef(null)
  handleExternalFileDragRef.current = {
    onDragEnterOrOver: (e) => {
      if (!isExternalFileDrag(e)) return
      if (!isShelfEnabledRef.current) return
      if (isInitialMountRef.current || isGreetingActiveRef.current) return

      const { insideAny } = checkHitTest(e.clientX, e.clientY)
      if (!insideAny) {
        setIsExternalFileDragOver(false)
        return
      }

      e.preventDefault()
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy'
      }

      isPointerInsideRef.current = true
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current)
        leaveTimeoutRef.current = null
      }

      setIsExternalFileDragOver(true)

      if (!isNavigationOpenRef.current) {
        openNavigation()
      }

      if (activeModuleRef.current !== 'shelf') {
        const mods = visibleModulesRef.current
        const curIdx = mods.findIndex((m) => m.id === activeModuleRef.current)
        const targetIdx = mods.findIndex((m) => m.id === 'shelf')
        if (targetIdx !== -1) {
          setDirection(targetIdx >= curIdx ? 1 : -1)
          activeModuleRef.current = 'shelf'
          setActiveModule('shelf')
        }
      }
    },
    onDragLeave: (e) => {
      if (!isExternalFileDrag(e)) return
      const leftWindow =
        !e.relatedTarget &&
        (e.clientX <= 0 ||
          e.clientY <= 0 ||
          e.clientX >= window.innerWidth ||
          e.clientY >= window.innerHeight)
      const outsideIsland = !checkHitTest(e.clientX, e.clientY).insideAny
      if (leftWindow || outsideIsland) {
        setIsExternalFileDragOver(false)
        if (leftWindow) {
          handlePointerLeave()
        }
      }
    },
    onDrop: (e) => {
      setIsExternalFileDragOver(false)
      if (!isExternalFileDrag(e)) return
      if (!isShelfEnabledRef.current) return
      if (isInitialMountRef.current || isGreetingActiveRef.current) return

      const { insideAny } = checkHitTest(e.clientX, e.clientY)
      if (!insideAny && !isNavigationOpenRef.current) return

      e.preventDefault()

      // Must read File paths synchronously before Chromium clears dataTransfer
      const droppedFiles = Array.from(e.dataTransfer?.files || [])
      if (droppedFiles.length === 0) return

      const getPath = window.api?.shelf?.getPathForFile
      const rawPaths = droppedFiles
        .map((f) => {
          const resolved = typeof getPath === 'function' ? getPath(f) : ''
          if (resolved) return resolved
          if (typeof f.path === 'string' && f.path) return f.path
          return ''
        })
        .filter(Boolean)

      if (!isNavigationOpenRef.current) {
        openNavigation()
      }
      if (activeModuleRef.current !== 'shelf') {
        activeModuleRef.current = 'shelf'
        setActiveModule('shelf')
      }

      pendingShelfDropSeqRef.current += 1
      setPendingShelfDrop({
        id: pendingShelfDropSeqRef.current,
        paths: rawPaths,
        fileCount: droppedFiles.length
      })
    },
    onDragEnd: () => {
      setIsExternalFileDragOver(false)
    }
  }

  useEffect(() => {
    const onDragEnter = (e) => handleExternalFileDragRef.current?.onDragEnterOrOver(e)
    const onDragOver = (e) => handleExternalFileDragRef.current?.onDragEnterOrOver(e)
    const onDragLeave = (e) => handleExternalFileDragRef.current?.onDragLeave(e)
    const onDrop = (e) => handleExternalFileDragRef.current?.onDrop(e)
    const onDragEnd = () => handleExternalFileDragRef.current?.onDragEnd()

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragend', onDragEnd)

    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragend', onDragEnd)
    }
  }, [])

  // Toggle navigation panel on direct click of the compact island
  const handleClickCompact = (e) => {
    e.stopPropagation()
    if (isGreetingActiveRef.current) return
    if (hudPillRef.current?.active) return
    if (calendarAlert) {
      handleOpenCalendarFromAlert()
      return
    }
    if (isNavigationOpenRef.current) {
      closeNavigation()
    } else {
      openNavigation()
    }
  }

  // Module Navigation Handlers (strictly scoped to enabled visibleModules)
  const handleSelectModule = (modId) => {
    const currentIdx = visibleModules.findIndex((m) => m.id === activeModule)
    const targetIdx = visibleModules.findIndex((m) => m.id === modId)
    if (targetIdx === -1) return
    setDirection(targetIdx >= currentIdx ? 1 : -1)
    setActiveModule(modId)
  }

  const handlePrevModule = () => {
    if (visibleModules.length <= 1) return
    const currentIdx = visibleModules.findIndex((m) => m.id === activeModule)
    const safeIdx = currentIdx >= 0 ? currentIdx : 0
    const prevIdx = (safeIdx - 1 + visibleModules.length) % visibleModules.length
    setDirection(-1)
    setActiveModule(visibleModules[prevIdx].id)
  }

  const handleNextModule = () => {
    if (visibleModules.length <= 1) return
    const currentIdx = visibleModules.findIndex((m) => m.id === activeModule)
    const safeIdx = currentIdx >= 0 ? currentIdx : 0
    const nextIdx = (safeIdx + 1) % visibleModules.length
    setDirection(1)
    setActiveModule(visibleModules[nextIdx].id)
  }

  const handleOpenSettingsWindow = () => {
    window.api?.settings?.openWindow?.()
  }

  // Keyboard navigation when expanded (Left/Right arrows to switch modules)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isNavigationOpenRef.current) return
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return

      if (e.key === 'ArrowLeft') {
        handlePrevModule()
      } else if (e.key === 'ArrowRight') {
        handleNextModule()
      } else if (e.key === 'Escape') {
        closeNavigation()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeModule, visibleModules])

  // Render current active module component
  const renderModuleContent = () => {
    switch (activeModule) {
      case 'music':
        return <MusicModule eyeColor={eyeColor} />
      case 'pomodoro':
        return <PomodoroModule />
      case 'todo':
        return <TodoModule />
      case 'water':
        return <WaterModule />
      case 'shelf':
        return (
          <ShelfModule
            externalDragOver={isExternalFileDragOver}
            pendingDrop={pendingShelfDrop}
            onConsumePendingDrop={consumePendingShelfDrop}
          />
        )
      case 'clipboard':
        return <ClipboardModule />
      case 'system':
        return <SystemModule />
      case 'weather':
        return <WeatherModule />
      case 'calendar':
        return <CalendarModule />
      default:
        return <MusicModule eyeColor={eyeColor} />
    }
  }

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-start overflow-hidden bg-transparent select-none pointer-events-none">
      {/* =========================================================================
          LAYER 1 — COMPACT ISLAND (Dynamic Island with living companion eyes)
          - Attached to screen top edge (y = 0).
          - Proportions: 220px width, 40px height.
          - Stacking: z-30 when collapsed (idle hit-target in front).
                      z-10 when expanded (so Layer 2 is on top and unobstructed).
          - 100% solid black silhouette, permanently visible throughout.
          - Living companion eyes fade smoothly when Layer 2 expands.
          ========================================================================= */}
      <motion.div
        onClick={handleClickCompact}
        onMouseEnter={() => setIsCompactHovered(true)}
        onMouseLeave={() => setIsCompactHovered(false)}
        initial={false}
        animate={{
          width: compactIslandWidth
        }}
        transition={{
          duration: 0.28,
          ease: [0.16, 1, 0.3, 1]
        }}
        style={{ height: 44 }}
        className={`absolute top-0 left-0 right-0 mx-auto flex items-center justify-center cursor-pointer select-none ${isNavigationOpen ? 'z-10 pointer-events-none' : 'z-30 pointer-events-auto'
          }`}
      >
        <NotchSilhouette
          width={compactIslandWidth}
          height={44}
          earRadius={13.2}
          bottomRadius={22}
          topBleed={2}
          animateWidth={true}
        />

        {/* Ambient Aurora Lighting along bottom interior edge */}
        <CompactAmbientGlow
          isNavigationOpen={isNavigationOpen}
          enabled={auroraEnabled}
        />

        {/* Compact Island Content: Greeting, Compact Now Playing, or Living Companion */}
        <motion.div
          initial={false}
          animate={{
            opacity: isNavigationOpen ? 0 : 1,
            scale: isNavigationOpen ? 0.9 : 1
          }}
          transition={{
            duration: 0.18,
            ease: [0.16, 1, 0.3, 1]
          }}
          className={`w-full h-full relative z-10 ${isNavigationOpen ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {showGreetingText ? (
              <motion.div
                key="compact-greeting"
                initial={{ opacity: 0 }}
                animate={{ opacity: isGreetingExiting ? 0 : 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: isGreetingExiting ? 0.22 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <GreetingView
                  text={greetingText}
                  isExiting={isGreetingExiting}
                />
              </motion.div>
            ) : hudPill.active ? (
              <motion.div
                key="compact-hud-pill"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <HardwareHudPill
                  mode={hudPill.mode}
                  data={hudPill.data}
                  eyeColor={eyeColor}
                  onVolumeChange={handleSetVolume}
                  onToggleMute={handleToggleMute}
                  onBrightnessChange={handleSetBrightness}
                  onInteractionStart={handleHudInteractionStart}
                  onInteractionEnd={handleHudInteractionEnd}
                  onHoverChange={handleHudHoverChange}
                />
              </motion.div>
            ) : showCompactPomodoro ? (
              <motion.div
                key="compact-pomodoro"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <CompactPomodoroCountdown
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                />
              </motion.div>
            ) : showCompactCalendarAlert ? (
              <motion.div
                key="compact-calendar-alert"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <CompactCalendarAlert
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  companionEnabled={companionEnabled}
                  isPaused={!companionAnimations}
                  item={calendarAlert}
                  onClick={handleOpenCalendarFromAlert}
                />
              </motion.div>
            ) : showCompactClipboardToast ? (
              <motion.div
                key="compact-clipboard-toast"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <CompactClipboardToast
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  companionEnabled={companionEnabled}
                  isPaused={!companionAnimations}
                  item={clipboardToast}
                />
              </motion.div>
            ) : showCompactNowPlaying ? (
              <motion.div
                key="compact-now-playing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center"
              >
                <CompactNowPlaying
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  artwork={artwork}
                  title={title}
                  artist={artist}
                />
              </motion.div>
            ) : (
              <motion.div
                key="compact-idle-companion"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center relative"
              >
                {companionEnabled ? (
                  <CompanionEyes
                    isAwake={true}
                    color={eyeColor}
                    isHovered={isCompactHovered && !isNavigationOpen}
                    isPaused={!companionAnimations || (isNavigationOpen && !isGreetingActive)}
                    isWaving={isWaving}
                  />
                ) : (
                  <div
                    data-testid="compact-minimal-idle"
                    className="w-7 h-[3px] rounded-full opacity-45"
                    style={{ backgroundColor: 'var(--milu-accent, #38bdf8)' }}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>

      {/* =========================================================================
          LAYER 2 — EXPANDED NAVIGATION PANEL (Reference-Inspired Dynamic Island)
          - Flush to screen top edge (top: 0).
          - Sleek, compact dimensions: 420px width, 165px height.
          - Continuous vector silhouette with 14px outward ears & 26px rounded bottom.
          - Stacking: z-30 when expanded (in front!), z-20 when collapsed.
          - Clean top clearance pt-3.5 clears physical display bezel and outward ears.
          - Strictly constrained flex-column content region prevents nav overlap.
          - Docked bottom navigation strip with active pill & prev/next chevrons.
          - TransitionEnd enforces visibility: hidden when collapsed.
          ========================================================================= */}
      <motion.div
        variants={PANEL_VARIANTS}
        initial="collapsed"
        animate={isNavigationOpen ? 'expanded' : 'collapsed'}
        data-testid="expanded-island-panel"
        style={{
          width: EXPANDED_WIDTH,
          height: EXPANDED_HEIGHT,
          pointerEvents: isNavigationOpen ? 'auto' : 'none',
          visibility: isNavigationOpen ? 'visible' : undefined
        }}
        className={`absolute top-0 left-0 right-0 mx-auto w-[462px] h-[200px] cursor-default select-none ${isNavigationOpen ? 'z-30 pointer-events-auto' : 'z-20 pointer-events-none'
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Continuous Screen-Attached Notch Silhouette for Expanded 462x200px Panel */}
        <NotchSilhouette
          width={EXPANDED_WIDTH}
          height={EXPANDED_HEIGHT}
          earRadius={15.4}
          bottomRadius={28.6}
          topBleed={2}
        />

        {/* Main Panel Content Surface */}
        <div className="w-full h-full overflow-hidden rounded-b-[29px] text-white relative pointer-events-auto">
          {/* Appearance Glow Layer (Rides bottom edge of navigation panel) */}
          <NotchAppearanceGlow mode={appearanceMode} />

          <div className="w-full h-full flex flex-col justify-between pt-4 pb-0 pointer-events-auto">
            {/* Module Content Area: flex-1 min-h-0 strictly bounds module content above the navigation dock */}
            <div className="flex-1 min-h-0 w-full px-3 relative z-10 flex flex-col overflow-hidden pointer-events-auto">
              <AnimatePresence initial={false} custom={direction}>
                <motion.div
                  key={`${activeModule}-${moduleResetVersion}`}
                  custom={direction}
                  variants={MODULE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  className="w-full h-full flex flex-col min-h-0 justify-center pointer-events-auto"
                >
                  {renderModuleContent()}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Bottom Module Navigation Strip: shrink-0 anchored at bottom */}
            <div className="shrink-0 w-full z-20 pointer-events-auto">
              <IslandNavBar
                activeModule={activeModule}
                visibleModules={visibleModules}
                onSelectModule={handleSelectModule}
                onPrevModule={handlePrevModule}
                onNextModule={handleNextModule}
                isSettingsOpen={isSettingsWindowOpen}
                onToggleSettings={handleOpenSettingsWindow}
              />
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
