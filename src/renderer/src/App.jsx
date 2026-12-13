import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import CompanionEyes, { isValidHex } from './components/CompanionEyes.jsx'
import NotchSilhouette from './components/NotchSilhouette.jsx'
import IslandNavBar, { MODULES } from './components/IslandNavBar.jsx'

// Lazy-loaded expanded dock modules (keeps idle startup bundle ultra-compact)
const MusicModule = React.lazy(() => import('./components/modules/MusicModule.jsx'))
const PomodoroModule = React.lazy(() => import('./components/modules/PomodoroModule.jsx'))
const TodoModule = React.lazy(() => import('./components/modules/TodoModule.jsx'))
const WaterModule = React.lazy(() => import('./components/modules/WaterModule.jsx'))
const ShelfModule = React.lazy(() => import('./components/modules/ShelfModule.jsx'))
const ConverterModule = React.lazy(() => import('./components/modules/ConverterModule.jsx'))
const ClipboardModule = React.lazy(() => import('./components/modules/ClipboardModule.jsx'))
const SystemModule = React.lazy(() => import('./components/modules/SystemModule.jsx'))
const WeatherModule = React.lazy(() => import('./components/modules/WeatherModule.jsx'))
const CalendarModule = React.lazy(() => import('./components/modules/CalendarModule.jsx'))
const NotificationsModule = React.lazy(() => import('./components/modules/NotificationsModule.jsx'))

import {
  getStoredNotifications,
  saveStoredNotifications
} from './utils/notificationsStorage.js'
import CompactAmbientGlow from './components/CompactAmbientGlow.jsx'
import NotificationPeekAurora from './components/NotificationPeekAurora.jsx'
import CompactNowPlaying from './components/CompactNowPlaying.jsx'
import CompactLyricsPill from './components/CompactLyricsPill.jsx'
import CompactClipboardToast from './components/CompactClipboardToast.jsx'
import CompactCalendarAlert from './components/CompactCalendarAlert.jsx'
import GreetingView from './components/GreetingView.jsx'
import CompactPomodoroCountdown from './components/CompactPomodoroCountdown.jsx'
import PomodoroAmbientRing from './components/PomodoroAmbientRing.jsx'
import HardwareHudPill from './components/HardwareHudPill.jsx'

const InlineDropChooser = React.lazy(() => import('./components/InlineDropChooser.jsx'))
import { playCalendarChime } from './utils/calendarSound.js'
import { useStartupGreeting } from './hooks/useStartupGreeting.js'
import { useMediaSession } from './hooks/useMediaSession.js'
import { useSyncedLyrics } from './hooks/useSyncedLyrics.js'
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
    y: -6,
    scale: 0.98,
    transition: {
      duration: 0.09,
      ease: 'easeOut'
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
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0)
  const [notifications, setNotifications] = useState(() => getStoredNotifications())
  const notificationsRef = useRef(notifications)
  notificationsRef.current = notifications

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
  const [companionExpressive, setCompanionExpressive] = useState(() =>
    typeof bootSettings.companionExpressive === 'boolean' ? bootSettings.companionExpressive : true
  )
  const [companionMediaAnimations, setCompanionMediaAnimations] = useState(() => ({
    groove: bootSettings?.companionMediaAnimations?.groove ?? true,
    headphones: bootSettings?.companionMediaAnimations?.headphones ?? true
  }))
  const [companionReaction, setCompanionReaction] = useState(null)
  const companionReactionSeqRef = useRef(0)
  const triggerCompanionReaction = useCallback((type = 'excited') => {
    companionReactionSeqRef.current += 1
    setCompanionReaction({ type, id: companionReactionSeqRef.current })
  }, [])
  const [isCompanionSleeping, setIsCompanionSleeping] = useState(false)
  const [wakeFromSleepSeq, setWakeFromSleepSeq] = useState(0)
  const wakeFromSleepSeqRef = useRef(0)
  const [isCompactHovered, setIsCompactHovered] = useState(false)
  const [cursorProximity, setCursorProximity] = useState({ active: false, x: 0, y: 0 })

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

  const [ignoreSnippingTool, setIgnoreSnippingTool] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_ignore_snipping_tool')
      if (stored !== null) return stored === 'true'
    } catch {}
    return bootSettings.ignoreSnippingTool !== false
  })
  const ignoreSnippingToolRef = useRef(ignoreSnippingTool)
  useEffect(() => {
    ignoreSnippingToolRef.current = ignoreSnippingTool
  }, [ignoreSnippingTool])

  const [showIdleLyrics, setShowIdleLyrics] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_show_idle_lyrics')
      if (stored !== null) return stored === 'true'
      if (typeof bootSettings.showIdleLyrics === 'boolean') return bootSettings.showIdleLyrics
    } catch {}
    return true
  })

  const [romanizeLyrics, setRomanizeLyrics] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_romanize_lyrics')
      if (stored !== null) return stored === 'true'
      if (typeof bootSettings.romanizeLyrics === 'boolean') return bootSettings.romanizeLyrics
    } catch {}
    return true
  })

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'milu_show_idle_lyrics' && e.newValue !== null) {
        setShowIdleLyrics(e.newValue === 'true')
      }
      if (e.key === 'milu_romanize_lyrics' && e.newValue !== null) {
        setRomanizeLyrics(e.newValue === 'true')
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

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
      if (typeof next.companionExpressive === 'boolean') {
        setCompanionExpressive(next.companionExpressive)
      }
      if (next.companionMediaAnimations && typeof next.companionMediaAnimations === 'object') {
        setCompanionMediaAnimations({
          groove: next.companionMediaAnimations.groove ?? true,
          headphones: next.companionMediaAnimations.headphones ?? true
        })
      }
      if (next.enabledModules && typeof next.enabledModules === 'object') {
        setEnabledModules((prev) => ({ ...prev, ...next.enabledModules }))
      }
      if (typeof next.ignoreSnippingTool === 'boolean') {
        setIgnoreSnippingTool(next.ignoreSnippingTool)
        try {
          localStorage.setItem('milu_ignore_snipping_tool', String(next.ignoreSnippingTool))
        } catch {}
      }
      if (typeof next.showIdleLyrics === 'boolean') {
        setShowIdleLyrics(next.showIdleLyrics)
        try {
          localStorage.setItem('milu_show_idle_lyrics', String(next.showIdleLyrics))
        } catch {}
      }
      if (typeof next.romanizeLyrics === 'boolean') {
        setRomanizeLyrics(next.romanizeLyrics)
        try {
          localStorage.setItem('milu_romanize_lyrics', String(next.romanizeLyrics))
        } catch {}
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
        } else if (moduleId === 'notifications') {
          localStorage.removeItem('milu_notifications_v1')
          setNotifications([])
          setUnreadNotificationsCount(0)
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
  const hotkeyOpenedUntilRef = useRef(0)
  const isHotkeyPinnedOpenRef = useRef(false)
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
  const isConverterEnabled = enabledModules.converter === true
  const isConverterEnabledRef = useRef(isConverterEnabled)
  isConverterEnabledRef.current = isConverterEnabled
  const activeModuleRef = useRef(activeModule)
  activeModuleRef.current = activeModule
  const visibleModulesRef = useRef(visibleModules)
  visibleModulesRef.current = visibleModules

  const [isExternalFileDragOver, setIsExternalFileDragOver] = useState(false)
  const isExternalFileDragOverRef = useRef(false)
  isExternalFileDragOverRef.current = isExternalFileDragOver
  const [pendingShelfDrop, setPendingShelfDrop] = useState(null)
  const pendingShelfDropSeqRef = useRef(0)
  const [pendingConverterFiles, setPendingConverterFiles] = useState(null)
  const pendingConverterSeqRef = useRef(0)
  const [inlineDropChooser, setInlineDropChooser] = useState(null)
  const inlineDropChooserRef = useRef(null)
  inlineDropChooserRef.current = inlineDropChooser
  const chooserDragDepthRef = useRef(0)
  const chooserLeaveTimerRef = useRef(null)

  const consumePendingShelfDrop = useCallback((dropId) => {
    setPendingShelfDrop((prev) => (prev && prev.id === dropId ? null : prev))
  }, [])

  const consumePendingConverterFiles = useCallback((dropId) => {
    setPendingConverterFiles((prev) => (prev && prev.id === dropId ? null : prev))
  }, [])

  const handleSendShelfToConverter = useCallback((filePaths) => {
    const validPaths = (Array.isArray(filePaths) ? filePaths : []).filter(
      (p) => typeof p === 'string' && p.trim().length > 0
    )
    if (validPaths.length === 0) return

    const mods = visibleModulesRef.current
    const curIdx = mods.findIndex((m) => m.id === activeModuleRef.current)
    const nextIdx = mods.findIndex((m) => m.id === 'converter')
    if (curIdx !== -1 && nextIdx !== -1) {
      setDirection(nextIdx >= curIdx ? 1 : -1)
    }

    activeModuleRef.current = 'converter'
    setActiveModule('converter')
    openNavigationRef.current?.()
    pendingConverterSeqRef.current += 1
    setPendingConverterFiles({
      id: pendingConverterSeqRef.current,
      paths: validPaths
    })
  }, [])

  const clearChooserTimers = useCallback(() => {
    if (chooserLeaveTimerRef.current) {
      clearTimeout(chooserLeaveTimerRef.current)
      chooserLeaveTimerRef.current = null
    }
    chooserDragDepthRef.current = 0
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
    mode: 'volume', // 'volume' | 'brightness' | 'bluetooth' | 'system-toggle' | 'notification'
    data: { level: 50, isMuted: false }
  })
  const hudPillRef = useRef(hudPill)
  hudPillRef.current = hudPill

  const [isNotificationPeekHovered, setIsNotificationPeekHovered] = useState(false)
  const isNotificationPeekHoveredRef = useRef(false)
  useEffect(() => {
    isNotificationPeekHoveredRef.current = isNotificationPeekHovered
  }, [isNotificationPeekHovered])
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
      setIsNotificationPeekHovered(false)
      setHudPill((prev) => ({ ...prev, active: false }))
    }, delay)
  }

  const triggerHudPill = (mode, data, customDismissMs = null) => {
    // Only show HUD pill when in compact/idle state (never while user is navigating an expanded module)
    if (isNavigationOpenRef.current) return
    setIsNotificationPeekHovered(false)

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
      if (isHudInteractingRef.current) return
      hudMaxCapTimerRef.current = null
      isHudInteractingRef.current = false
      setIsNotificationPeekHovered(false)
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
      setIsNotificationPeekHovered(false)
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
        setIsNotificationPeekHovered(false)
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

  // Subscribe to Windows 11 Toast Notifications
  useEffect(() => {
    const unsubNotif = window.api?.notifications?.onNotification?.((notif) => {
      if (!notif) return

      // Check Snipping Tool and Milu self-notification suppression rule
      const primaryId = String(notif.primaryId || '').toLowerCase()
      const appName = String(notif.appName || '').toLowerCase()
      const title = String(notif.title || '').toLowerCase()
      const body = String(notif.body || '').toLowerCase()

      if (primaryId.includes('com.milu.productivityisland') || appName.includes('milu')) {
        return
      }

      if (ignoreSnippingToolRef.current) {
        const isSnippingApp =
          primaryId.includes('screensketch') ||
          primaryId.includes('snipping tool') ||
          primaryId.includes('snippingtool') ||
          primaryId.includes('screensnip') ||
          primaryId.includes('screen snipping') ||
          appName.includes('screensketch') ||
          appName.includes('snipping tool') ||
          appName.includes('snippingtool') ||
          appName.includes('screensnip') ||
          appName.includes('screen snipping')

        const isSnippingContent =
          title.includes('screenshot copied to clipboard') ||
          title.includes('snip saved to clipboard') ||
          title.includes('markup and share') ||
          body.includes('screenshot copied to clipboard') ||
          body.includes('snip saved to clipboard') ||
          body.includes('markup and share')

        if (isSnippingApp || isSnippingContent) {
          return
        }
      }

      // Normalize safe notification payload with guaranteed unique ID and timestamp
      const safeNotif = {
        ...notif,
        id: notif.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: typeof notif.timestamp === 'number' ? notif.timestamp : Date.now()
      }

      // Synchronously update in-memory React state (single source of truth) & persist to localStorage
      setNotifications((prev) => {
        const filtered = prev.filter((item) => item.id !== safeNotif.id)
        const updated = [safeNotif, ...filtered].slice(0, 50)
        saveStoredNotifications(updated)
        return updated
      })

      // Increment unread count if notifications module is not currently active or island is not open
      if (!isNavigationOpenRef.current || activeModuleRef.current !== 'notifications') {
        setUnreadNotificationsCount((c) => c + 1)
      }

      // Priority Rule: Active Volume, Brightness, and Bluetooth alerts strictly take priority
      // If hudPill is active and mode is not 'notification', do not interrupt! Store silently.
      if (isNavigationOpenRef.current) return
      if (hudPillRef.current?.active && hudPillRef.current?.mode !== 'notification') {
        return
      }

      // Trigger compact Style A notification pill with 4200ms auto-dismiss
      triggerHudPill('notification', safeNotif, 4200)
    })

    return () => unsubNotif?.()
  }, [])

  const handleDismissNotification = useCallback((idOrItem) => {
    if (!idOrItem) return
    const id = typeof idOrItem === 'object' ? idOrItem.id : idOrItem
    const notifItem = typeof idOrItem === 'object' ? idOrItem : (notificationsRef.current || []).find((n) => n.id === id)

    // Call native dismiss on Windows Notification Center
    if (notifItem && window.api?.notifications?.dismiss) {
      window.api.notifications.dismiss(notifItem)
    }

    setNotifications((prev) => {
      const next = prev.filter((item) => item.id !== id)
      saveStoredNotifications(next)
      return next
    })

    // If active HUD pill belongs to this notification, close HUD pill
    setHudPill((prev) => {
      if (prev.active && prev.data?.id === id) {
        return { ...prev, active: false }
      }
      return prev
    })
  }, [])

  const handleClearAllNotifications = useCallback(() => {
    const currentList = notificationsRef.current || []
    const primaryIds = Array.from(new Set(currentList.map((n) => n.primaryId).filter(Boolean)))

    // Native clear all from Windows Action Center
    if (window.api?.notifications?.clearAll) {
      window.api.notifications.clearAll(primaryIds)
    }

    setNotifications([])
    saveStoredNotifications([])
    setUnreadNotificationsCount(0)

    // Also close active HUD pill if it's showing a notification
    setHudPill((prev) => {
      if (prev.active && prev.mode === 'notification') {
        return { ...prev, active: false }
      }
      return prev
    })
  }, [])

  const handleCopyOtp = useCallback(async (id, code) => {
    if (!code) return
    try {
      if (window.api?.notifications?.copyOtp) {
        await window.api.notifications.copyOtp(code)
      } else if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
      }
    } catch {}
  }, [])

  // Clear unread notification badge whenever notifications tab is actively viewed in navigation
  useEffect(() => {
    if (isNavigationOpen && activeModule === 'notifications') {
      setUnreadNotificationsCount(0)
    }
  }, [isNavigationOpen, activeModule])

  // Startup & Wake / Transition Greeting Sequence Orchestration (Compact Island Sequence)
  const {
    greetingPhase,
    greetingText,
    greetingPeriod,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    runSequence: triggerGreeting
  } = useStartupGreeting({ isNavigationOpenRef })

  const isGreetingActiveRef = useRef(false)
  isGreetingActiveRef.current = isGreetingActive
  useEffect(() => {
    isGreetingActiveRef.current = isGreetingActive
  }, [isGreetingActive])

  // Subscribe to lightweight in-renderer companion reaction & OS idle-state events
  useEffect(() => {
    const onReact = (e) => {
      const type = e?.detail?.type
      if (type) triggerCompanionReaction(type)
    }
    window.addEventListener('milu:companion-react', onReact)
    const unsubIdleState = window.api?.companion?.onIdleState?.((payload) => {
      if (!payload || typeof payload !== 'object') return
      setIsCompanionSleeping(Boolean(payload.sleeping))
      if (payload.wokeFromSleep && !isNavigationOpenRef.current && !isGreetingActiveRef.current) {
        wakeFromSleepSeqRef.current += 1
        setWakeFromSleepSeq(wakeFromSleepSeqRef.current)
      }
    })
    return () => {
      window.removeEventListener('milu:companion-react', onReact)
      unsubIdleState?.()
    }
  }, [triggerCompanionReaction])

  const [isLyricsOpen, setIsLyricsOpen] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_lyrics_open_v1')
      if (stored !== null) return stored === 'true'
    } catch {}
    return false
  })

  // Persist isLyricsOpen in localStorage
  useEffect(() => {
    try {
      localStorage.setItem('milu_lyrics_open_v1', String(isLyricsOpen))
    } catch {}
  }, [isLyricsOpen])

  // Compact & Expanded Island Dimensions
  const COMPACT_WIDTH = 242
  const NOW_PLAYING_WIDTH = 266.2 // Exactly +10% width expansion for Now Playing
  const GREETING_WIDTH = 300 // Smooth horizontal widening to accommodate greeting text comfortably
  const IDLE_LYRICS_WIDTH = 420 // Fixed permanent width for live idle lyrics
  const IDLE_LYRICS_HEIGHT = 48 // Slightly taller fixed height for 2-line wrapped idle lyrics pill
  const EXPANDED_WIDTH = 462
  const EXPANDED_LYRICS_WIDTH = 680 // Fitted 40% vinyl + 60% lyrics card
  const EXPANDED_HEIGHT = 200 // +10% expanded height increase (182px * 1.10 = 200.2px -> 200px)
  const NOTIFICATION_PEEK_WIDTH = 462 // Matches Milu Bento expanded island exactly
  const NOTIFICATION_PEEK_HEIGHT = 148 // Sleek Bento height without OTP
  const NOTIFICATION_PEEK_HEIGHT_OTP = 184 // Sleek Bento height with integrated OTP strip

  // Windows GSMTC Media Session Integration
  const {
    mediaState,
    hasMedia,
    status: mediaStatus,
    isPlaying,
    isMuted,
    title,
    artist,
    album,
    duration,
    currentPosition,
    playbackRate,
    lastUpdatedTimeMs,
    artwork
  } = useMediaSession()

  // Canonical media-presence check (matches MusicModule empty-state detection)
  const hasActiveMedia = Boolean((hasMedia || (title && title.trim().length > 0)) && title && title.trim().length > 0)

  // LRCLIB Synchronized Lyrics Integration
  const syncedLyrics = useSyncedLyrics({
    title,
    artist,
    album,
    duration,
    isPlaying,
    currentPosition,
    playbackRate,
    lastUpdatedTimeMs,
    romanizeLyrics
  })
  const {
    status: lyricsStatus,
    activeLine: activeLyricLine,
    syncedLines = [],
    isInstrumentalGap,
    activeIndex
  } = syncedLyrics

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
    setIsNotificationPeekHovered(false)
    isNotificationPeekHoveredRef.current = false
    setHudPill((prev) => ({ ...prev, active: false }))
    interactionStateRef.current = 'EXPANDED'
    isNavigationOpenRef.current = true
    setIsNavigationOpen(true)
    updateIgnoreMouseEvents(false)
    const willShowExpandedLyrics = Boolean(activeModule === 'music' && isLyricsOpen && hasActiveMedia)
    window.api?.island?.setBounds?.({
      mode: 'expanded',
      width: willShowExpandedLyrics ? EXPANDED_LYRICS_WIDTH : EXPANDED_WIDTH,
      height: EXPANDED_HEIGHT
    })
    window.api?.island?.setExpanded?.(true)
  }

  const handleOpenNotificationsFromPeek = useCallback(() => {
    setIsNotificationPeekHovered(false)
    isNotificationPeekHoveredRef.current = false
    clearHudTimer()
    clearHudMaxCapTimer()
    isHudInteractingRef.current = false
    setHudPill((prev) => ({ ...prev, active: false }))
    setActiveModule('notifications')
    activeModuleRef.current = 'notifications'

    window.api?.island?.setBounds?.({
      mode: 'expanded',
      width: EXPANDED_WIDTH,
      height: EXPANDED_HEIGHT
    })

    openNavigation()
  }, [])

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
      triggerCompanionReaction('excited')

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

  // Actively playing media with valid media session or non-empty track title (case-insensitive status fallback)
  const isNormalizedPlaying = Boolean(
    isPlaying ||
      mediaState?.isPlaying ||
      String(mediaStatus || mediaState?.playbackStatus || '').toLowerCase() === 'playing'
  )
  const isMediaActivelyPlaying = Boolean(
    (hasMedia || (title && title.trim().length > 0)) && isNormalizedPlaying && !isMuted
  )

  // Live Synced Lyrics in compact island shows ONLY when:
  // 1. User setting isLyricsOpen is true (Music module's Lyrics toggle is actively ON)
  // 2. User setting showIdleLyrics is true (Settings toggle is enabled)
  // 3. Media is actively playing (isPlaying === true, hasMedia, !isMuted)
  // 4. Synced lyrics are loaded (lyricsStatus === 'synced' && syncedLines.length > 0)
  //    (stays locked through song intros & instrumental breaks with breathing dots, never bouncing back to now-playing)
  // 5. NO higher-priority state is active (greeting, hudPill, calendarAlert, clipboardToast, pomodoro)
  const showCompactLyrics =
    isLyricsOpen &&
    showIdleLyrics &&
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    isMediaActivelyPlaying &&
    !hudPill.active &&
    !showCompactCalendarAlert &&
    !showCompactClipboardToast &&
    !showCompactPomodoro &&
    lyricsStatus === 'synced' &&
    syncedLines.length > 0

  // Now Playing in compact island shows ONLY when:
  // - A media session exists (hasMedia or title)
  // - Playback status is 'playing' (isPlaying)
  // - Audio is not muted (!isMuted)
  // - Island is not expanded (!isNavigationOpen)
  // - Startup greeting sequence has finished (!isGreetingActive && hasGreetingCompleted)
  // - Not showing compact lyrics (e.g. isLyricsOpen is false OR lyrics not found/unsynced/loading)
  // - NO higher-priority state is active (greeting, hudPill, calendarAlert, clipboardToast, pomodoro)
  const showCompactNowPlaying =
    !isNavigationOpen &&
    !isGreetingActive &&
    hasGreetingCompleted &&
    isMediaActivelyPlaying &&
    !hudPill.active &&
    !showCompactCalendarAlert &&
    !showCompactClipboardToast &&
    !showCompactPomodoro &&
    !showCompactLyrics

  const compactIslandWidth = (isGreetingWider && showGreetingText && !isWaving)
    ? GREETING_WIDTH
    : hudPill.active
      ? (hudPill.mode === 'notification' && hudPill.data?.otpCode ? NOW_PLAYING_WIDTH : COMPACT_WIDTH)
      : showCompactPomodoro
        ? COMPACT_WIDTH
        : showCompactCalendarAlert
          ? NOW_PLAYING_WIDTH
          : showCompactLyrics
            ? IDLE_LYRICS_WIDTH
            : showCompactNowPlaying
              ? NOW_PLAYING_WIDTH
              : COMPACT_WIDTH

  const isNotificationMode = hudPill.active && hudPill.mode === 'notification'
  const isNotificationPeekExpanded = isNotificationMode && isNotificationPeekHovered
  const currentIslandWidth = isNotificationPeekExpanded ? NOTIFICATION_PEEK_WIDTH : compactIslandWidth
  const currentIslandHeight = isNotificationPeekExpanded
    ? (hudPill.data?.otpCode ? NOTIFICATION_PEEK_HEIGHT_OTP : NOTIFICATION_PEEK_HEIGHT)
    : showCompactLyrics
      ? IDLE_LYRICS_HEIGHT
      : 44
  const currentEarRadius = isNotificationPeekExpanded ? 15.4 : (showCompactLyrics ? 14.5 : 13.2)
  const currentBottomRadius = isNotificationPeekExpanded ? 28.6 : (showCompactLyrics ? 26 : 22)

  const isChooserOpen = inlineDropChooser !== null
  const isLayer2Visible = isNavigationOpen || isChooserOpen

  const currentIslandMode = isLayer2Visible
    ? 'expanded'
    : isNotificationPeekExpanded
      ? 'peek'
      : hudPill.active
        ? 'hud'
        : 'idle'

  const showExpandedLyrics = Boolean(
    isNavigationOpen && !isChooserOpen && activeModule === 'music' && isLyricsOpen && hasActiveMedia
  )
  const currentExpandedWidth = showExpandedLyrics ? EXPANDED_LYRICS_WIDTH : EXPANDED_WIDTH

  const activeBoundsWidth = isLayer2Visible ? currentExpandedWidth : currentIslandWidth
  const activeBoundsHeight = isLayer2Visible ? EXPANDED_HEIGHT : currentIslandHeight

  // Continuously synchronize authoritative island bounds with main-process window.js cursor poller
  useEffect(() => {
    window.api?.island?.setBounds?.({
      mode: currentIslandMode,
      width: activeBoundsWidth,
      height: activeBoundsHeight
    })
  }, [currentIslandMode, activeBoundsWidth, activeBoundsHeight])

  const currentIslandWidthRef = useRef(currentIslandWidth)
  currentIslandWidthRef.current = currentIslandWidth
  const currentIslandHeightRef = useRef(currentIslandHeight)
  currentIslandHeightRef.current = currentIslandHeight

  const closeNavigation = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current)
      openTimeoutRef.current = null
    }
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current)
      leaveTimeoutRef.current = null
    }
    isExternalFileDragOverRef.current = false
    setIsExternalFileDragOver(false)
    hotkeyOpenedUntilRef.current = 0
    isHotkeyPinnedOpenRef.current = false
    interactionStateRef.current = 'IDLE'
    isNavigationOpenRef.current = false
    setIsNavigationOpen(false)
    updateIgnoreMouseEvents(true)
    window.api?.island?.setBounds?.({
      mode: 'idle',
      width: currentIslandWidthRef.current || currentIslandWidth,
      height: currentIslandHeightRef.current || currentIslandHeight
    })
    window.api?.island?.setExpanded?.(false)
  }

  const handleActivateNotification = useCallback((notif) => {
    if (!notif) return
    window.api?.notifications?.activate?.(notif)

    // Clear and dismiss active compact/peek notification pill
    clearHudTimer()
    clearHudMaxCapTimer()
    isHudInteractingRef.current = false
    setIsNotificationPeekHovered(false)
    isNotificationPeekHoveredRef.current = false
    setHudPill((prev) => ({ ...prev, active: false }))

    // If island is open/expanded in navigation or notifications history, cleanly collapse to idle
    if (isNavigationOpenRef.current) {
      closeNavigation()
    } else {
      updateIgnoreMouseEvents(true)
      window.api?.island?.setBounds?.({
        mode: 'idle',
        width: currentIslandWidthRef.current || currentIslandWidth,
        height: currentIslandHeightRef.current || currentIslandHeight
      })
      window.api?.island?.setExpanded?.(false)
    }
  }, [currentIslandWidth, currentIslandHeight])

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
    window.__MILU_HAS_ACTIVE_MEDIA = hasActiveMedia
    window.__MILU_IS_PLAYING = isPlaying
    window.__MILU_IS_MUTED = isMuted
    window.__MILU_SHOW_EXPANDED_LYRICS = showExpandedLyrics
    window.__MILU_IS_LYRICS_OPEN = isLyricsOpen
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
    window.__MILU_CURRENT_ISLAND_WIDTH = currentIslandWidth
    window.__MILU_CURRENT_ISLAND_HEIGHT = currentIslandHeight
    window.__MILU_IS_NOTIFICATION_PEEK_EXPANDED = isNotificationPeekExpanded
    window.__MILU_UNREAD_NOTIFICATIONS = unreadNotificationsCount
    window.__MILU_SET_UNREAD_NOTIFICATIONS = setUnreadNotificationsCount
    window.__MILU_IS_GREETING_WIDER = isGreetingWider
    window.__MILU_SHOW_GREETING_TEXT = showGreetingText
    window.__MILU_IS_GREETING_ACTIVE = isGreetingActive
    window.__MILU_GREETING_PHASE = greetingPhase
  }, [
    isNavigationOpen,
    activeModule,
    unreadNotificationsCount,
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

  // Listen for authoritative collapse & entry events from native window.js 50ms poller
  useEffect(() => {
    const cleanupCollapse = window.api?.island?.onCursorOutsideCollapse?.(() => {
      // Never collapse during startup greeting sequence, inline drop chooser, external file drag, or hotkey grace hold
      if (isGreetingActiveRef.current) return
      if (Date.now() < hotkeyOpenedUntilRef.current || isHotkeyPinnedOpenRef.current) return
      if (inlineDropChooserRef.current !== null) return
      if (isExternalFileDragOverRef.current) return
      const activeEl = document.activeElement
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return
      }
      isPointerInsideRef.current = false
      if (isNotificationPeekHoveredRef.current) {
        setIsNotificationPeekHovered(false)
      }
      if (isNavigationOpenRef.current) {
        closeNavigation()
      }
    })

    const cleanupRequestCollapse = window.api?.island?.onRequestCollapse?.(() => {
      if (isGreetingActiveRef.current) return
      if (inlineDropChooserRef.current !== null) {
        clearChooserTimers()
        inlineDropChooserRef.current = null
        setInlineDropChooser(null)
      }
      if (isExternalFileDragOverRef.current) return
      const activeEl = document.activeElement
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return
      }
      isPointerInsideRef.current = false
      if (isNotificationPeekHoveredRef.current) {
        setIsNotificationPeekHovered(false)
      }
      if (isNavigationOpenRef.current) {
        closeNavigation()
      }
    })

    const cleanupEntered = window.api?.island?.onCursorEnteredBounds?.(() => {
      if (isGreetingActiveRef.current || isNavigationOpenRef.current) return
      isPointerInsideRef.current = true
      updateIgnoreMouseEvents(false)
      if (
        !isInitialMountRef.current &&
        hoverToExpandRef.current &&
        !hudPillRef.current?.active &&
        interactionStateRef.current === 'IDLE' &&
        inlineDropChooserRef.current === null
      ) {
        interactionStateRef.current = 'DWELLING'
        if (openTimeoutRef.current) clearTimeout(openTimeoutRef.current)
        openTimeoutRef.current = setTimeout(async () => {
          openTimeoutRef.current = null
          if (interactionStateRef.current !== 'DWELLING' || !isPointerInsideRef.current) {
            return
          }
          try {
            const status = await window.api?.island?.getCursorStatus?.()
            if (status && !status.isInsideCompact && !status.isInsideWindow) {
              interactionStateRef.current = 'IDLE'
              isPointerInsideRef.current = false
              updateIgnoreMouseEvents(true)
              return
            }
          } catch {}
          if (interactionStateRef.current === 'DWELLING' && isPointerInsideRef.current) {
            openNavigation()
          }
        }, OPEN_DWELL_MS)
      }
    })

    return () => {
      cleanupCollapse?.()
      cleanupRequestCollapse?.()
      cleanupEntered?.()
    }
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

  // Silent Post-Paint Pre-Warming: quietly prefetches expanded module chunks during idle time
  // so startup paints fast AND the user's first hover-open feels instantaneous with zero flicker
  useEffect(() => {
    const prewarmModules = () => {
      // Primary expanded module (Music)
      import('./components/modules/MusicModule.jsx')
      // Stagger remaining common modules lightly
      const timer = setTimeout(() => {
        import('./components/modules/PomodoroModule.jsx')
        import('./components/modules/ShelfModule.jsx')
        import('./components/modules/NotificationsModule.jsx')
      }, 500)
      return () => clearTimeout(timer)
    }

    const idleTimer = setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(prewarmModules, { timeout: 3000 })
      } else {
        prewarmModules()
      }
    }, 1500)

    return () => clearTimeout(idleTimer)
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
    if (hudPillRef.current?.active && hudPillRef.current?.mode === 'notification') {
      // Accommodate expanded peek card bounding box (462px wide + ears, up to 188px tall) or compact pill
      const maxH = hudPillRef.current?.data?.otpCode ? 192 : 156
      return cy >= 0 && cy <= maxH && dx <= 248
    }
    const compactHalfWidth = compactIslandWidth / 2 + 2
    return cy >= 0 && cy <= (currentIslandHeight + 2) && dx <= compactHalfWidth
  }

  const checkInsideExpanded = (clientX, clientY) => {
    const cx = window.innerWidth / 2
    const cy = clientY
    const dx = Math.abs(clientX - cx)
    const expandedHalfWidth = (currentExpandedWidth / 2) + 32
    return cy >= 0 && cy <= EXPANDED_HEIGHT + 43 && dx <= expandedHalfWidth
  }

  const checkHitTest = (clientX, clientY) => {
    const insideCompact = checkInsideCompact(clientX, clientY)
    const insideExpanded =
      (isNavigationOpenRef.current || inlineDropChooserRef.current !== null) &&
      checkInsideExpanded(clientX, clientY)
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

    // While Inline Drop Chooser is active, pause hover-dwell & auto-collapse timers cleanly
    if (inlineDropChooserRef.current !== null) {
      updateIgnoreMouseEvents(!insideAny)
      return
    }

    if (insideAny) {
      isPointerInsideRef.current = true
      if (isHotkeyPinnedOpenRef.current && Date.now() >= hotkeyOpenedUntilRef.current) {
        isHotkeyPinnedOpenRef.current = false
      }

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

      // If expanded, cursor left: schedule collapse with leave delay (respecting hotkey grace hold)
      if (interactionStateRef.current === 'EXPANDED') {
        if (Date.now() < hotkeyOpenedUntilRef.current || isHotkeyPinnedOpenRef.current) {
          return
        }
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
    if (inlineDropChooserRef.current !== null) return
    if (Date.now() < hotkeyOpenedUntilRef.current || isHotkeyPinnedOpenRef.current) return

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

  const openNavigationRef = useRef(null)
  const closeNavigationRef = useRef(null)

  const cancelInlineDropChooser = useCallback(() => {
    clearChooserTimers()
    inlineDropChooserRef.current = null
    setInlineDropChooser(null)
    isExternalFileDragOverRef.current = false
    setIsExternalFileDragOver(false)
    if (!isNavigationOpenRef.current) {
      updateIgnoreMouseEvents(true)
    }
  }, [clearChooserTimers, updateIgnoreMouseEvents])

  const handleChooseDropDestination = useCallback(
    (target, paths = []) => {
      clearChooserTimers()
      inlineDropChooserRef.current = null
      setInlineDropChooser(null)
      isExternalFileDragOverRef.current = false
      setIsExternalFileDragOver(false)

      const validPaths = (Array.isArray(paths) ? paths : []).filter(Boolean)
      if (validPaths.length === 0) {
        if (!isNavigationOpenRef.current) updateIgnoreMouseEvents(true)
        return
      }

      if (target === 'shelf') {
        activeModuleRef.current = 'shelf'
        setActiveModule('shelf')
        openNavigationRef.current?.()
        pendingShelfDropSeqRef.current += 1
        setPendingShelfDrop({
          id: pendingShelfDropSeqRef.current,
          paths: validPaths,
          fileCount: validPaths.length
        })
      } else if (target === 'converter') {
        activeModuleRef.current = 'converter'
        setActiveModule('converter')
        openNavigationRef.current?.()
        pendingConverterSeqRef.current += 1
        setPendingConverterFiles({
          id: pendingConverterSeqRef.current,
          paths: validPaths
        })
      }
    },
    [clearChooserTimers, updateIgnoreMouseEvents]
  )

  // Close pending inline drop chooser cleanly on Escape or clicking outside (window blur)
  useEffect(() => {
    if (!inlineDropChooser) return
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        cancelInlineDropChooser()
      }
    }
    const handleBlur = () => {
      if (inlineDropChooserRef.current?.mode === 'pending') {
        cancelInlineDropChooser()
      }
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('blur', handleBlur)
    }
  }, [Boolean(inlineDropChooser), cancelInlineDropChooser])

  // Global OS file-drag coordination & smart inline routing:
  // - Case 1: Expanded on Converter -> ConverterModule handles drop directly.
  // - Case 2: Expanded on Shelf -> Shelf handles drop directly without chooser.
  // - Case 3: Both Shelf & Converter enabled -> expands Milu inline inside NotchSilhouette to choose.
  // - Case 4: Only Shelf enabled -> expands straight to Shelf.
  // - Case 5: Only Converter enabled -> expands straight to Converter and pre-loads dropped files.
  const handleExternalFileDragRef = useRef(null)
  handleExternalFileDragRef.current = {
    onDragEnterOrOver: (e) => {
      if (!isExternalFileDrag(e)) return
      if (isNavigationOpenRef.current && activeModuleRef.current === 'converter') return
      const shelfOn = isShelfEnabledRef.current
      const convOn = isConverterEnabledRef.current
      if (!shelfOn && !convOn) return
      if (isInitialMountRef.current || isGreetingActiveRef.current) return

      const { insideAny } = checkHitTest(e.clientX, e.clientY)
      if (!insideAny && inlineDropChooserRef.current === null) {
        isExternalFileDragOverRef.current = false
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
      if (chooserLeaveTimerRef.current) {
        clearTimeout(chooserLeaveTimerRef.current)
        chooserLeaveTimerRef.current = null
      }

      isExternalFileDragOverRef.current = true
      setIsExternalFileDragOver(true)

      if (isNavigationOpenRef.current && activeModuleRef.current === 'shelf') {
        return
      }

      if (shelfOn && convOn) {
        if (e.type === 'dragenter') {
          chooserDragDepthRef.current += 1
        }
        updateIgnoreMouseEvents(false)
        if (inlineDropChooserRef.current?.mode !== 'dragging') {
          const next = { mode: 'dragging' }
          inlineDropChooserRef.current = next
          setInlineDropChooser(next)
        }
        return
      }

      if (shelfOn && !convOn) {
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
      } else if (convOn && !shelfOn) {
        if (!isNavigationOpenRef.current) {
          openNavigation()
        }
        if (activeModuleRef.current !== 'converter') {
          const mods = visibleModulesRef.current
          const curIdx = mods.findIndex((m) => m.id === activeModuleRef.current)
          const targetIdx = mods.findIndex((m) => m.id === 'converter')
          if (targetIdx !== -1) {
            setDirection(targetIdx >= curIdx ? 1 : -1)
            activeModuleRef.current = 'converter'
            setActiveModule('converter')
          }
        }
      }
    },
    onDragLeave: (e) => {
      if (!isExternalFileDrag(e)) return
      if (isNavigationOpenRef.current && activeModuleRef.current === 'converter') return

      if (inlineDropChooserRef.current?.mode === 'dragging') {
        chooserDragDepthRef.current = Math.max(0, chooserDragDepthRef.current - 1)
        const leftWindow =
          !e.relatedTarget &&
          (e.clientX <= 0 ||
            e.clientY <= 0 ||
            e.clientX >= window.innerWidth ||
            e.clientY >= window.innerHeight)
        const outsideIsland = !checkHitTest(e.clientX, e.clientY).insideAny
        if (chooserDragDepthRef.current === 0 || leftWindow || outsideIsland) {
          if (chooserLeaveTimerRef.current) clearTimeout(chooserLeaveTimerRef.current)
          chooserLeaveTimerRef.current = setTimeout(() => {
            chooserLeaveTimerRef.current = null
            if (inlineDropChooserRef.current?.mode === 'dragging') {
              cancelInlineDropChooser()
            }
          }, 220)
        }
        return
      }

      const leftWindow =
        !e.relatedTarget &&
        (e.clientX <= 0 ||
          e.clientY <= 0 ||
          e.clientX >= window.innerWidth ||
          e.clientY >= window.innerHeight)
      const outsideIsland = !checkHitTest(e.clientX, e.clientY).insideAny
      if (leftWindow || outsideIsland) {
        isExternalFileDragOverRef.current = false
        setIsExternalFileDragOver(false)
        if (leftWindow) {
          handlePointerLeave()
        }
      }
    },
    onDrop: (e) => {
      if (isNavigationOpenRef.current && activeModuleRef.current === 'converter') return
      isExternalFileDragOverRef.current = false
      setIsExternalFileDragOver(false)
      if (!isExternalFileDrag(e)) return
      const shelfOn = isShelfEnabledRef.current
      const convOn = isConverterEnabledRef.current
      if (!shelfOn && !convOn) return
      if (isInitialMountRef.current || isGreetingActiveRef.current) return

      const { insideAny } = checkHitTest(e.clientX, e.clientY)
      if (!insideAny && !isNavigationOpenRef.current && inlineDropChooserRef.current === null) return

      e.preventDefault()

      // Must read File paths synchronously before Chromium clears dataTransfer
      const droppedFiles = Array.from(e.dataTransfer?.files || [])
      if (droppedFiles.length === 0) {
        if (inlineDropChooserRef.current?.mode === 'dragging') {
          cancelInlineDropChooser()
        }
        return
      }

      const getPath = window.api?.shelf?.getPathForFile || window.api?.converter?.getPathForFile
      const rawPaths = droppedFiles
        .map((f) => {
          const resolved = typeof getPath === 'function' ? getPath(f) : ''
          if (resolved) return resolved
          if (typeof f.path === 'string' && f.path) return f.path
          return ''
        })
        .filter(Boolean)

      if (rawPaths.length === 0) {
        if (inlineDropChooserRef.current?.mode === 'dragging') {
          cancelInlineDropChooser()
        }
        return
      }

      // Case 2: Dropping directly inside open Shelf goes straight to Shelf without chooser
      if (isNavigationOpenRef.current && activeModuleRef.current === 'shelf') {
        pendingShelfDropSeqRef.current += 1
        setPendingShelfDrop({
          id: pendingShelfDropSeqRef.current,
          paths: rawPaths,
          fileCount: droppedFiles.length
        })
        return
      }

      // Case 3: Both Shelf & Converter enabled (neutral drop outside cards) -> keep chooser open in 'pending' click-to-choose state
      if (shelfOn && convOn) {
        clearChooserTimers()
        const next = { mode: 'pending', files: rawPaths }
        inlineDropChooserRef.current = next
        setInlineDropChooser(next)
        updateIgnoreMouseEvents(false)
        try {
          window.focus()
        } catch {}
        return
      }

      // Case 5: Only Converter enabled -> expand directly to Converter with files loaded
      if (convOn && !shelfOn) {
        activeModuleRef.current = 'converter'
        setActiveModule('converter')
        if (!isNavigationOpenRef.current) {
          openNavigation()
        }
        pendingConverterSeqRef.current += 1
        setPendingConverterFiles({
          id: pendingConverterSeqRef.current,
          paths: rawPaths
        })
        return
      }

      // Case 4: Only Shelf enabled -> direct Shelf flow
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
      isExternalFileDragOverRef.current = false
      setIsExternalFileDragOver(false)
      if (inlineDropChooserRef.current?.mode === 'dragging') {
        cancelInlineDropChooser()
      }
    }
  }

  openNavigationRef.current = openNavigation
  closeNavigationRef.current = closeNavigation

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

  // Subscribe to Global Toggle Hotkey (Alt+M / custom) & Cursor Proximity Glance (~95px halo)
  useEffect(() => {
    const unsubHotkey = window.api?.island?.onToggleHotkey?.(() => {
      if (isGreetingActiveRef.current) return
      if (inlineDropChooserRef.current !== null) {
        cancelInlineDropChooser()
        return
      }
      if (isNavigationOpenRef.current) {
        closeNavigationRef.current?.()
      } else {
        hotkeyOpenedUntilRef.current = Date.now() + 850
        isHotkeyPinnedOpenRef.current = true
        openNavigationRef.current?.()
      }
    })

    const unsubProximity = window.api?.island?.onCursorProximity?.((payload) => {
      if (!payload || typeof payload !== 'object' || isNavigationOpenRef.current || isGreetingActiveRef.current) {
        setCursorProximity((prev) => (prev.active ? { active: false, x: 0, y: 0 } : prev))
        return
      }
      const nextActive = Boolean(payload.active)
      const nextX = nextActive ? Number(payload.x) || 0 : 0
      const nextY = nextActive ? Number(payload.y) || 0 : 0
      setCursorProximity((prev) =>
        prev.active === nextActive && prev.x === nextX && prev.y === nextY
          ? prev
          : { active: nextActive, x: nextX, y: nextY }
      )
    })

    return () => {
      unsubHotkey?.()
      unsubProximity?.()
    }
  }, [cancelInlineDropChooser])

  useEffect(() => {
    if (isNavigationOpen) {
      setCursorProximity((prev) => (prev.active ? { active: false, x: 0, y: 0 } : prev))
    }
  }, [isNavigationOpen])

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
    try {
      window.api?.settings?.openWindow?.()
    } catch (err) {
      console.error('[App] Failed to open settings window:', err)
    }
  }

  // Keyboard navigation when expanded (Left/Right arrows to switch modules) or Escape collapse
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
          e.target.blur()
          return
        }
        if (isNotificationPeekHoveredRef.current) {
          setIsNotificationPeekHovered(false)
        }
        if (isNavigationOpenRef.current) {
          closeNavigation()
        }
        return
      }

      if (!isNavigationOpenRef.current) return
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return

      if (e.key === 'ArrowLeft') {
        handlePrevModule()
      } else if (e.key === 'ArrowRight') {
        handleNextModule()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeModule, visibleModules])

  // Render current active module component
  const renderModuleContent = () => {
    let content
    switch (activeModule) {
      case 'music':
        content = (
          <MusicModule
            eyeColor={eyeColor}
            syncedLyrics={syncedLyrics}
            isLyricsOpen={showExpandedLyrics}
            onToggleLyrics={() => setIsLyricsOpen((v) => !v)}
          />
        )
        break
      case 'pomodoro':
        content = <PomodoroModule />
        break
      case 'todo':
        content = <TodoModule />
        break
      case 'water':
        content = <WaterModule />
        break
      case 'shelf':
        content = (
          <ShelfModule
            externalDragOver={isExternalFileDragOver}
            pendingDrop={pendingShelfDrop}
            onConsumePendingDrop={consumePendingShelfDrop}
            onSendToConverter={enabledModules.converter !== false ? handleSendShelfToConverter : null}
          />
        )
        break
      case 'converter':
        content = (
          <ConverterModule
            pendingFiles={pendingConverterFiles}
            onConsumePendingFiles={consumePendingConverterFiles}
          />
        )
        break
      case 'clipboard':
        content = <ClipboardModule />
        break
      case 'system':
        content = <SystemModule />
        break
      case 'weather':
        content = <WeatherModule />
        break
      case 'calendar':
        content = <CalendarModule />
        break
      case 'notifications':
        content = (
          <NotificationsModule
            notifications={notifications}
            onDismissNotification={handleDismissNotification}
            onClearAllNotifications={handleClearAllNotifications}
            onCopyOtp={handleCopyOtp}
            onActivateNotification={handleActivateNotification}
            eyeColor={eyeColor}
            onClearUnread={() => setUnreadNotificationsCount(0)}
          />
        )
        break
      default:
        content = (
          <MusicModule
            eyeColor={eyeColor}
            syncedLyrics={syncedLyrics}
            isLyricsOpen={showExpandedLyrics}
            onToggleLyrics={() => setIsLyricsOpen((v) => !v)}
          />
        )
        break
    }
    return (
      <React.Suspense fallback={<div className="w-full h-full" />}>
        {content}
      </React.Suspense>
    )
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
        onMouseLeave={() => {
          setIsCompactHovered(false)
          setIsNotificationPeekHovered(false)
        }}
        initial={false}
        animate={{
          width: currentIslandWidth,
          height: currentIslandHeight,
          opacity: isLayer2Visible ? 0 : 1
        }}
        transition={{
          duration: 0.28,
          ease: [0.16, 1, 0.3, 1]
        }}
        style={{ height: currentIslandHeight }}
        className={`absolute top-0 left-0 right-0 mx-auto flex items-center justify-center cursor-pointer select-none ${isLayer2Visible ? 'z-10 pointer-events-none' : 'z-30 pointer-events-auto'
          }`}
      >
        <NotchSilhouette
          width={currentIslandWidth}
          height={currentIslandHeight}
          earRadius={currentEarRadius}
          bottomRadius={currentBottomRadius}
          topBleed={2}
          animateWidth={true}
        />

        {/* Ambient Aurora Lighting along bottom interior edge (Smooth transition between compact and expanded peek) */}
        <AnimatePresence initial={false}>
          {isNotificationPeekExpanded ? (
            <motion.div
              key="peek-aurora"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 pointer-events-none overflow-hidden rounded-b-[28.6px]"
              style={{ zIndex: 5 }}
            >
              <NotificationPeekAurora
                enabled={auroraEnabled}
                appearanceMode={appearanceMode}
              />
            </motion.div>
          ) : (
            <motion.div
              key="compact-aurora"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 pointer-events-none"
              style={{ zIndex: 5 }}
            >
              <CompactAmbientGlow
                isNavigationOpen={isNavigationOpen}
                enabled={auroraEnabled}
                bottomRadius={currentBottomRadius}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Crisp 2px Focus / Pomodoro Ambient Progress Hairline along bottom edge when collapsed */}
        <PomodoroAmbientRing
          visible={!isLayer2Visible && !isGreetingActive}
          bottomRadius={currentBottomRadius}
        />

        {/* Compact Island Content: Greeting, Compact Now Playing, or Living Companion */}
        <motion.div
          initial={false}
          animate={{
            opacity: isLayer2Visible ? 0 : 1,
            scale: isLayer2Visible ? 0.9 : 1
          }}
          transition={{
            duration: 0.18,
            ease: [0.16, 1, 0.3, 1]
          }}
          className={`w-full h-full relative z-10 ${isLayer2Visible ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
        >
          <AnimatePresence initial={false}>
            {showGreetingText ? (
              <motion.div
                key="compact-greeting"
                initial={{ opacity: 0 }}
                animate={{ opacity: isGreetingExiting ? 0 : 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: isGreetingExiting ? 0.22 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                <GreetingView
                  text={greetingText}
                  period={greetingPeriod}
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
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                <HardwareHudPill
                  mode={hudPill.mode}
                  data={hudPill.data}
                  eyeColor={eyeColor}
                  isExpanded={isNotificationPeekExpanded}
                  onVolumeChange={handleSetVolume}
                  onToggleMute={handleToggleMute}
                  onBrightnessChange={handleSetBrightness}
                  onInteractionStart={handleHudInteractionStart}
                  onInteractionEnd={handleHudInteractionEnd}
                  onHoverChange={(hovered) => {
                    handleHudHoverChange(hovered)
                    if (hudPill.mode === 'notification') {
                      setIsNotificationPeekHovered(hovered)
                    }
                  }}
                  onDismiss={() => {
                    setIsNotificationPeekHovered(false)
                    clearHudTimer()
                    clearHudMaxCapTimer()
                    isHudInteractingRef.current = false
                    if (hudPill.data) {
                      handleDismissNotification(hudPill.data)
                    }
                    setHudPill((prev) => ({ ...prev, active: false }))
                  }}
                  onOpenHistory={handleOpenNotificationsFromPeek}
                  onActivate={handleActivateNotification}
                />
              </motion.div>
            ) : showCompactPomodoro ? (
              <motion.div
                key="compact-pomodoro"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center absolute inset-0"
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
                className="w-full h-full flex items-center justify-center absolute inset-0"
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
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                <CompactClipboardToast
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  companionEnabled={companionEnabled}
                  isPaused={!companionAnimations}
                  item={clipboardToast}
                />
              </motion.div>
            ) : showCompactLyrics ? (
              <motion.div
                key="compact-lyrics"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                <CompactLyricsPill
                  text={activeLyricLine?.text}
                  activeIndex={activeIndex}
                  artwork={artwork}
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  isInstrumental={isInstrumentalGap}
                  isPlayingMusic={isMediaActivelyPlaying}
                  companionPaused={!companionAnimations}
                  enableExpressiveAnimations={companionExpressive}
                  enabledMediaAnimations={companionMediaAnimations}
                />
              </motion.div>
            ) : showCompactNowPlaying ? (
              <motion.div
                key="compact-now-playing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                <CompactNowPlaying
                  eyeColor={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  isPlayingMusic={isMediaActivelyPlaying}
                  companionPaused={!companionAnimations}
                  enableExpressiveAnimations={companionExpressive}
                  enabledMediaAnimations={companionMediaAnimations}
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
                className="w-full h-full flex items-center justify-center absolute inset-0"
              >
                {companionEnabled ? (
                  <CompanionEyes
                    isAwake={true}
                    color={eyeColor}
                    isHovered={isCompactHovered && !isNavigationOpen}
                    isPaused={!companionAnimations || (isNavigationOpen && !isGreetingActive)}
                    isWaving={isWaving && greetingPeriod !== 'night'}
                    isSleeping={isCompanionSleeping}
                    wakeSignal={wakeFromSleepSeq}
                    proximityGaze={cursorProximity}
                    enableExpressiveAnimations={companionExpressive}
                    isPlayingMusic={isMediaActivelyPlaying}
                    enabledMediaAnimations={companionMediaAnimations}
                    moodOverride={
                      isGreetingActive && greetingPeriod === 'night'
                        ? 'sleepy'
                        : null
                    }
                    reactionTrigger={companionReaction}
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
        animate={isLayer2Visible ? 'expanded' : 'collapsed'}
        data-testid="expanded-island-panel"
        style={{
          width: currentExpandedWidth,
          height: EXPANDED_HEIGHT,
          pointerEvents: isLayer2Visible ? 'auto' : 'none',
          visibility: isLayer2Visible ? 'visible' : undefined,
          transition: 'width 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        className={`absolute top-0 left-0 right-0 mx-auto h-[200px] cursor-default select-none ${isLayer2Visible ? 'z-30 pointer-events-auto' : 'z-20 pointer-events-none'
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Continuous Screen-Attached Notch Silhouette for Expanded Panel */}
        <NotchSilhouette
          width={currentExpandedWidth}
          height={EXPANDED_HEIGHT}
          earRadius={15.4}
          bottomRadius={28.6}
          topBleed={2}
          animateWidth={true}
        />

        {/* Main Panel Content Surface */}
        <div className="w-full h-full overflow-hidden rounded-b-[29px] text-white relative pointer-events-auto">
          {/* Appearance Glow Layer (Rides bottom edge of navigation panel) */}
          <NotchAppearanceGlow mode={appearanceMode} />

          <div className="w-full h-full flex flex-col justify-between pt-4 pb-0 pointer-events-auto">
            {/* Module Content Area OR Inline Drop Chooser */}
            <div className="flex-1 min-h-0 w-full px-3 relative z-10 flex flex-col overflow-hidden pointer-events-auto">
              {isChooserOpen ? (
                <React.Suspense fallback={<div className="w-full h-full" />}>
                  <InlineDropChooser
                    mode={inlineDropChooser.mode}
                    pendingFiles={inlineDropChooser.files || []}
                    onChoose={handleChooseDropDestination}
                    onCancel={cancelInlineDropChooser}
                  />
                </React.Suspense>
              ) : (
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
              )}
            </div>

            {/* Bottom Module Navigation Strip: shrink-0 anchored at bottom (hidden cleanly during Inline Drop Chooser) */}
            {!isChooserOpen && (
              <div className="shrink-0 w-full z-20 pointer-events-auto">
                <IslandNavBar
                  activeModule={activeModule}
                  visibleModules={visibleModules}
                  onSelectModule={handleSelectModule}
                  onPrevModule={handlePrevModule}
                  onNextModule={handleNextModule}
                  isSettingsOpen={isSettingsWindowOpen}
                  onToggleSettings={handleOpenSettingsWindow}
                  unreadNotificationsCount={unreadNotificationsCount}
                  eyeColor={eyeColor}
                />
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}
