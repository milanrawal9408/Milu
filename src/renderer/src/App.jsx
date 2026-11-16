import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import CompanionEyes, { isValidHex } from './components/CompanionEyes.jsx'
import NotchSilhouette from './components/NotchSilhouette.jsx'
import IslandNavBar, { MODULES } from './components/IslandNavBar.jsx'
import MusicModule from './components/modules/MusicModule.jsx'
import PomodoroModule from './components/modules/PomodoroModule.jsx'
import TodoModule from './components/modules/TodoModule.jsx'
import WaterModule from './components/modules/WaterModule.jsx'
import ShelfModule from './components/modules/ShelfModule.jsx'
import SettingsView from './components/SettingsView.jsx'
import CompactAmbientGlow from './components/CompactAmbientGlow.jsx'
import CompactNowPlaying from './components/CompactNowPlaying.jsx'
import GreetingView from './components/GreetingView.jsx'
import CompactPomodoroCountdown from './components/CompactPomodoroCountdown.jsx'
import { useStartupGreeting } from './hooks/useStartupGreeting.js'
import { useMediaSession } from './hooks/useMediaSession.js'
import { usePomodoroFinalCountdown } from './hooks/usePomodoro.js'
import { pomodoroService } from './services/pomodoroService.js'

const DEFAULT_EYE_COLOR = '#38bdf8'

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
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-indigo-950/45 via-purple-950/20 to-transparent" />
        <div className="absolute inset-x-3 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-300/85 via-blue-400/90 via-purple-400/85 to-transparent blur-[0.5px]" />
        <div className="absolute inset-x-6 bottom-0 h-[10px] bg-gradient-to-r from-transparent via-cyan-400/35 via-indigo-500/45 via-purple-500/40 to-transparent blur-md" />
      </div>
    )
  }

  // Option A (Default): Pure Black + Subtle Glow
  return (
    <div className="absolute inset-0 pointer-events-none transition-opacity duration-300">
      <div className="absolute inset-x-4 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-cyan-400/40 via-blue-500/35 to-transparent blur-[0.5px]" />
      <div className="absolute inset-x-8 bottom-0 h-[5px] bg-gradient-to-r from-transparent via-indigo-500/15 via-purple-500/15 to-transparent blur-sm" />
    </div>
  )
}

export default function App() {
  // Navigation & Module State
  const [isNavigationOpen, setIsNavigationOpen] = useState(false)
  const [activeModule, setActiveModule] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_active_module')
      if (saved && MODULES.some((m) => m.id === saved)) return saved
    } catch { }
    return 'music'
  })
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [direction, setDirection] = useState(1) // 1 for next/right, -1 for prev/left

  useEffect(() => {
    try {
      localStorage.setItem('milu_active_module', activeModule)
      window.api?.settings?.set?.({ key: 'activeModule', value: activeModule })
    } catch { }
  }, [activeModule])

  const [isPinned, setIsPinned] = useState(true)
  const [appearanceMode, setAppearanceMode] = useState('subtle')
  const [isCompactHovered, setIsCompactHovered] = useState(false)
  const [appInfo, setAppInfo] = useState({ name: 'Milu', version: '0.1.0', platform: 'win32' })

  // Optional Compact Island Aurora Lighting preference (defaults to enabled)
  const [auroraEnabled, setAuroraEnabled] = useState(() => {
    try {
      const fromSettings = window.api?.settings?.getSync?.('auroraEnabled')
      if (typeof fromSettings === 'boolean') return fromSettings
      const saved = localStorage.getItem('milu_aurora_enabled')
      if (saved === 'false') return false
      if (saved === 'true') return true
      return true
    } catch {
      return true
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('milu_aurora_enabled', String(auroraEnabled))
      window.api?.settings?.set?.({ key: 'auroraEnabled', value: auroraEnabled })
    } catch (err) {
      console.error('Failed to save aurora preference to storage:', err)
    }
  }, [auroraEnabled])

  // Custom Companion Eye Color State with durable electron settings.json and fallback
  const [eyeColor, setEyeColor] = useState(() => {
    try {
      // 1. Authoritative durable settings storage via main process settings.json
      const fromSettings = window.api?.settings?.getSync?.('eyeColor')
      if (fromSettings && isValidHex(fromSettings)) {
        return fromSettings
      }
      // If no custom colour was set in settings.json, use the intended default cyan colour
      return DEFAULT_EYE_COLOR
    } catch {
      return DEFAULT_EYE_COLOR
    }
  })
  const [hexInput, setHexInput] = useState(eyeColor)

  useEffect(() => {
    setHexInput(eyeColor)
    try {
      localStorage.setItem('milu_companion_eye_color', eyeColor)
      window.api?.settings?.set?.({ key: 'eyeColor', value: eyeColor })
    } catch (err) {
      console.error('Failed to save eye color to storage:', err)
    }
  }, [eyeColor])

  // Interaction Coordinator State Machine: 'IDLE' | 'DWELLING' | 'EXPANDED' | 'LEAVING'
  const interactionStateRef = useRef('IDLE')
  const isNavigationOpenRef = useRef(false)
  const isPointerInsideRef = useRef(false)
  const isInitialMountRef = useRef(true)
  const isIgnoringMouseEventsRef = useRef(true)
  const openTimeoutRef = useRef(null)
  const leaveTimeoutRef = useRef(null)
  const lastPointerPosRef = useRef({ x: 0, y: 0 })

  // Timing constants (tuned for intentional dynamic island hover & comfortable leave response)
  const OPEN_DWELL_MS = 100 // 100ms intentional dwell required to expand from compact
  const LEAVE_DELAY_MS = 350 // Generous 350ms leave grace period before closing expanded panel

  // Authoritative hit-test state updater: synchronizes native OS click-through with active visual shapes
  const updateIgnoreMouseEvents = (ignore) => {
    if (isIgnoringMouseEventsRef.current === ignore) return
    isIgnoringMouseEventsRef.current = ignore
    window.__MILU_IS_IGNORING = ignore
    window.api?.island?.setIgnoreMouseEvents?.(ignore)
  }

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
    interactionStateRef.current = 'IDLE'
    isNavigationOpenRef.current = false
    setIsNavigationOpen(false)
    setIsSettingsOpen(false)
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

  // Compact Island Dimensions
  const COMPACT_WIDTH = 242
  const NOW_PLAYING_WIDTH = 266.2 // Exactly +10% width expansion for Now Playing
  const GREETING_WIDTH = 300 // Smooth horizontal widening to accommodate greeting text comfortably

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
    !isMuted

  const compactIslandWidth = isGreetingWider
    ? GREETING_WIDTH
    : showCompactPomodoro
      ? COMPACT_WIDTH
      : showCompactNowPlaying
        ? NOW_PLAYING_WIDTH
        : COMPACT_WIDTH

  // Test & Inspection Hooks
  useEffect(() => {
    window.__MILU_SET_OPEN = setIsNavigationOpen
    window.__MILU_IS_OPEN = isNavigationOpen
    window.__MILU_ACTIVE_MODULE = activeModule
    window.__MILU_SET_MODULE = setActiveModule
    window.__MILU_SET_SETTINGS = setIsSettingsOpen
    window.__MILU_IS_SETTINGS = isSettingsOpen
    window.__MILU_SET_AURORA = setAuroraEnabled
    window.__MILU_AURORA_ENABLED = auroraEnabled
    window.__MILU_SET_EYE_COLOR = setEyeColor
    window.__MILU_EYE_COLOR = eyeColor
    window.__MILU_HAS_MEDIA = hasMedia
    window.__MILU_IS_PLAYING = isPlaying
    window.__MILU_IS_MUTED = isMuted
    window.__MILU_SHOW_COMPACT_NOW_PLAYING = showCompactNowPlaying
    window.__MILU_SHOW_COMPACT_POMODORO = showCompactPomodoro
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
    isSettingsOpen,
    auroraEnabled,
    eyeColor,
    hasMedia,
    isPlaying,
    isMuted,
    showCompactNowPlaying,
    showCompactPomodoro,
    compactIslandWidth,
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

  // Initialize app info and pin status
  useEffect(() => {
    if (window.api?.isPinned) {
      window.api.isPinned().then(setIsPinned).catch(console.error)
    }
    if (window.api?.getInfo) {
      window.api.getInfo().then((info) => {
        if (info) setAppInfo(info)
      }).catch(console.error)
    }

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
    return cy >= 0 && cy <= 225 && dx <= 265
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

      // If idle, cursor entered compact notch: require intentional dwell
      if (interactionStateRef.current === 'IDLE' && insideCompact) {
        updateIgnoreMouseEvents(false)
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

  // Toggle navigation panel on direct click of the compact island
  const handleClickCompact = (e) => {
    e.stopPropagation()
    if (isGreetingActiveRef.current) return
    if (isNavigationOpenRef.current) {
      closeNavigation()
    } else {
      openNavigation()
    }
  }

  // Module Navigation Handlers
  const handleSelectModule = (modId) => {
    const currentIdx = MODULES.findIndex((m) => m.id === activeModule)
    const targetIdx = MODULES.findIndex((m) => m.id === modId)
    setDirection(targetIdx >= currentIdx ? 1 : -1)
    setActiveModule(modId)
    setIsSettingsOpen(false)
  }

  const handlePrevModule = () => {
    const currentIdx = MODULES.findIndex((m) => m.id === activeModule)
    const prevIdx = (currentIdx - 1 + MODULES.length) % MODULES.length
    setDirection(-1)
    setActiveModule(MODULES[prevIdx].id)
    setIsSettingsOpen(false)
  }

  const handleNextModule = () => {
    const currentIdx = MODULES.findIndex((m) => m.id === activeModule)
    const nextIdx = (currentIdx + 1) % MODULES.length
    setDirection(1)
    setActiveModule(MODULES[nextIdx].id)
    setIsSettingsOpen(false)
  }

  const handleToggleSettings = () => {
    setIsSettingsOpen((prev) => !prev)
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
  }, [activeModule])

  // HEX Input handler
  const handleHexInputChange = (e) => {
    const val = e.target.value
    setHexInput(val)
    if (isValidHex(val)) {
      const formatted = val.startsWith('#') ? val : `#${val}`
      setEyeColor(formatted)
    }
  }

  const handleResetEyeColor = () => {
    setEyeColor(DEFAULT_EYE_COLOR)
    setHexInput(DEFAULT_EYE_COLOR)
    try {
      localStorage.setItem('milu_companion_eye_color', DEFAULT_EYE_COLOR)
      window.api?.settings?.set?.({ key: 'eyeColor', value: DEFAULT_EYE_COLOR })
    } catch (err) {
      console.error('Failed to reset eye color in storage:', err)
    }
  }

  // Window control actions
  const handleTogglePin = async (e) => {
    e?.stopPropagation()
    if (window.api?.togglePin) {
      const pinned = await window.api.togglePin()
      setIsPinned(pinned)
    }
  }

  const handleMinimize = (e) => {
    e?.stopPropagation()
    window.api?.minimize?.()
  }

  const handleClose = (e) => {
    e?.stopPropagation()
    window.api?.close?.()
  }

  // Render current active module component
  const renderModuleContent = () => {
    if (isSettingsOpen) {
      return (
        <SettingsView
          eyeColor={eyeColor}
          setEyeColor={setEyeColor}
          hexInput={hexInput}
          handleHexInputChange={handleHexInputChange}
          handleResetEyeColor={handleResetEyeColor}
          appearanceMode={appearanceMode}
          setAppearanceMode={setAppearanceMode}
          auroraEnabled={auroraEnabled}
          setAuroraEnabled={setAuroraEnabled}
          isPinned={isPinned}
          handleTogglePin={handleTogglePin}
          handleMinimize={handleMinimize}
          handleClose={handleClose}
          onCloseSettings={() => setIsSettingsOpen(false)}
          appInfo={appInfo}
        />
      )
    }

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
        return <ShelfModule />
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

        {/* Ambient Aurora Lighting along bottom interior edge (active when greeting view is not displaying its own gradient) */}
        <CompactAmbientGlow
          isNavigationOpen={isNavigationOpen}
          enabled={auroraEnabled && !showGreetingText}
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
                className="w-full h-full flex items-center justify-center"
              >
                <CompanionEyes
                  isAwake={true}
                  color={eyeColor}
                  isHovered={isCompactHovered && !isNavigationOpen}
                  isPaused={isNavigationOpen && !isGreetingActive}
                  isWaving={isWaving}
                />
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
        style={{
          pointerEvents: isNavigationOpen ? 'auto' : 'none',
          visibility: isNavigationOpen ? 'visible' : undefined
        }}
        className={`absolute top-0 left-0 right-0 mx-auto w-[462px] h-[182px] cursor-default select-none ${isNavigationOpen ? 'z-30 pointer-events-auto' : 'z-20 pointer-events-none'
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Continuous Screen-Attached Notch Silhouette for Expanded 462px Panel */}
        <NotchSilhouette
          width={462}
          height={182}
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
                  key={isSettingsOpen ? 'settings' : activeModule}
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
                onSelectModule={handleSelectModule}
                onPrevModule={handlePrevModule}
                onNextModule={handleNextModule}
                isSettingsOpen={isSettingsOpen}
                onToggleSettings={handleToggleSettings}
              />
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
