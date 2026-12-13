import React, { useState } from 'react'
import { motion } from 'framer-motion'
import {
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Settings2
} from 'lucide-react'
import { usePomodoro } from '../../hooks/usePomodoro.js'
import { MODES_CONFIG } from '../../services/pomodoroService.js'
import PomodoroSettingsView from './PomodoroSettingsView.jsx'

const SESSION_CHOICES = [
  { id: 'focus', label: 'Focus' },
  { id: 'shortBreak', label: 'Short Break' },
  { id: 'longBreak', label: 'Long Break' }
]

/**
 * PomodoroModule
 * Refined layout:
 * - LEFT: Genuine circular countdown timer displaying ONLY the countdown and progress ring.
 * - RIGHT: Premium segmented session selector (Focus | Short Break | Long Break) and timer controls.
 */
export default function PomodoroModule() {
  const [showSettings, setShowSettings] = useState(false)

  const {
    mode,
    status,
    formattedTime,
    remainingSeconds,
    totalDurationSeconds,
    settings,
    toggleStartPause,
    reset,
    skip,
    switchMode,
    updateSettings,
    resetSettings
  } = usePomodoro()

  const currentModeConfig = MODES_CONFIG[mode] || MODES_CONFIG.focus
  const isRunning = status === 'running'
  const isPaused = status === 'paused'

  // Circular timer geometry (104x104px SVG, radius = 45)
  const RADIUS = 45
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS // ~282.743
  const safeTotal = typeof totalDurationSeconds === 'number' && totalDurationSeconds > 0 ? totalDurationSeconds : 1500
  const safeRemaining = typeof remainingSeconds === 'number' && !isNaN(remainingSeconds) ? Math.max(0, remainingSeconds) : safeTotal
  const safeRatio = Math.max(0, Math.min(1, safeRemaining / safeTotal))
  const strokeDashoffset = Number((CIRCUMFERENCE * (1 - safeRatio)).toFixed(2))

  if (showSettings) {
    return (
      <PomodoroSettingsView
        settings={settings}
        updateSettings={updateSettings}
        resetSettings={resetSettings}
        onClose={() => setShowSettings(false)}
      />
    )
  }

  return (
    <div className="w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-white pointer-events-auto">
      {/* Top Header matching Music module's NOW PLAYING typography and spacing */}
      <div className="w-full flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-semibold tracking-[0.18em] uppercase text-slate-400">
            Pomodoro
          </span>
        </div>
      </div>

      {/* Main Content Area: Left circular timer and Right session controls */}
      <div className="w-full flex-1 flex items-center justify-between my-auto">
        {/* =====================================================================
            LEFT: Circular Countdown Timer (Displays ONLY countdown & progress ring)
            ===================================================================== */}
        <div className="shrink-0 flex items-center justify-center relative w-[104px] h-[104px] ml-0.5">
        <svg
          width="104"
          height="104"
          viewBox="0 0 104 104"
          className="overflow-visible select-none -rotate-90"
          style={{
            filter: isRunning
              ? `drop-shadow(0 0 8px ${currentModeConfig.colorGlow})`
              : undefined
          }}
        >
          {/* Subtle background track */}
          <circle
            cx="52"
            cy="52"
            r={RADIUS}
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth="5"
            fill="none"
          />

          {/* Animated circular progress stroke representing remaining time */}
          <motion.circle
            cx="52"
            cy="52"
            r={RADIUS}
            stroke={currentModeConfig.colorHex}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            initial={{ strokeDashoffset }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            fill="none"
          />
        </svg>

        {/* Center Countdown Display: Only remaining countdown inside */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span
            className={`text-2xl font-bold font-mono tracking-tight drop-shadow-md transition-colors ${
              isRunning
                ? currentModeConfig.colorText
                : isPaused
                  ? 'text-amber-200'
                  : 'text-white'
            }`}
          >
            {formattedTime}
          </span>
        </div>
      </div>

      {/* =====================================================================
          RIGHT: Redesigned Segmented Session Selector & Timer Controls
          ===================================================================== */}
      <div className="flex-1 min-w-0 pl-6 pr-1 flex flex-col justify-center gap-3.5">
        {/* Row 1: Premium Segmented Session Selector & Settings Button */}
        <div className="flex items-center justify-between gap-2">
          {/* Segmented Navigation Container */}
          <div className="flex items-center bg-white/[0.04] p-0.5 rounded-xl border border-white/10 relative backdrop-blur-sm">
            {SESSION_CHOICES.map((choice) => {
              const isActive = mode === choice.id
              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    switchMode(choice.id)
                  }}
                  className={`px-3 py-1 rounded-lg text-[10px] font-medium tracking-tight relative transition-colors duration-200 z-10 pointer-events-auto cursor-pointer ${
                    isActive
                      ? choice.id === 'focus'
                        ? 'text-amber-300 font-semibold'
                        : choice.id === 'shortBreak'
                          ? 'text-sky-300 font-semibold'
                          : 'text-fuchsia-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {/* Sliding active indicator capsule */}
                  {isActive && (
                    <motion.div
                      layoutId="activePomodoroSegment"
                      className={`absolute inset-0 rounded-lg -z-10 border pointer-events-none ${
                        choice.id === 'focus'
                          ? 'bg-amber-500/20 border-amber-500/40 shadow-[0_0_10px_rgba(251,191,36,0.2)]'
                          : choice.id === 'shortBreak'
                            ? 'bg-sky-500/20 border-sky-500/40 shadow-[0_0_10px_rgba(56,189,248,0.2)]'
                            : 'bg-fuchsia-500/20 border-fuchsia-500/40 shadow-[0_0_10px_rgba(217,70,239,0.2)]'
                      }`}
                      transition={{ type: 'spring', bounce: 0.18, duration: 0.35 }}
                    />
                  )}
                  <span>{choice.label}</span>
                </button>
              )
            })}
          </div>

          {/* Settings Gear Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setShowSettings(true)
            }}
            title="Pomodoro Settings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Row 2: Timer Controls (Reset, Dynamic Start/Pause/Resume, Skip) */}
        <div className="flex items-center gap-2">
          {/* Reset Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              reset()
            }}
            title="Reset session timer"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all pointer-events-auto cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Dynamic Primary Action Button (Start / Pause / Resume) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              toggleStartPause()
            }}
            title={isRunning ? 'Pause' : isPaused ? 'Resume' : 'Start'}
            className={`px-4 py-1.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95 shadow-md pointer-events-auto cursor-pointer ${
              isRunning
                ? mode === 'focus'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 shadow-amber-500/10'
                  : mode === 'shortBreak'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 shadow-sky-500/10'
                    : 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40 hover:bg-fuchsia-500/30 shadow-fuchsia-500/10'
                : isPaused
                  ? mode === 'focus'
                    ? 'bg-amber-400 text-black hover:bg-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                    : mode === 'shortBreak'
                      ? 'bg-sky-400 text-black hover:bg-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.5)]'
                      : 'bg-fuchsia-400 text-black hover:bg-fuchsia-300 shadow-[0_0_12px_rgba(217,70,239,0.5)]'
                  : 'bg-white text-black hover:bg-slate-100 hover:scale-105 shadow-white/15'
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : isPaused ? (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start</span>
              </>
            )}
          </button>

          {/* Skip Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              skip()
            }}
            title="Skip session without counting"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all pointer-events-auto cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  </div>
)
}
