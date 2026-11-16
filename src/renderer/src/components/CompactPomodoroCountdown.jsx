import React from 'react'
import { motion } from 'framer-motion'
import CompanionEyes from './CompanionEyes.jsx'
import { MODES_CONFIG } from '../services/pomodoroService.js'
import { usePomodoro } from '../hooks/usePomodoro.js'

/**
 * Session-specific flame palettes:
 * - Focus: Warm amber and orange, yellow inner flame, subtle warm glow.
 * - Short Break: Electric blue, bright cyan inner flame, subtle blue glow.
 * - Long Break: Magenta, pink/violet inner flame, subtle magenta glow.
 */
const FLAME_PALETTES = {
  focus: {
    outer: ['#ea580c', '#f97316', '#fbbf24', '#fef08a'],
    mid: ['#f59e0b', '#fbbf24', '#fef08a'],
    core: ['#f59e0b', '#fef08a', '#ffffff'],
    spark: '#fef08a',
    glow: 'drop-shadow(0 0 3px rgba(249, 115, 22, 0.65)) drop-shadow(0 0 6px rgba(245, 158, 11, 0.3))'
  },
  shortBreak: {
    outer: ['#1d4ed8', '#2563eb', '#0ea5e9', '#38bdf8'],
    mid: ['#0284c7', '#38bdf8', '#67e8f9'],
    core: ['#0284c7', '#a5f3fc', '#ffffff'],
    spark: '#a5f3fc',
    glow: 'drop-shadow(0 0 3px rgba(14, 165, 233, 0.7)) drop-shadow(0 0 6px rgba(56, 189, 248, 0.35))'
  },
  longBreak: {
    outer: ['#9333ea', '#c026d3', '#e879f9', '#f0abfc'],
    mid: ['#a21caf', '#d946ef', '#f472b6'],
    core: ['#c026d3', '#fbcfe8', '#ffffff'],
    spark: '#fbcfe8',
    glow: 'drop-shadow(0 0 3px rgba(217, 70, 239, 0.7)) drop-shadow(0 0 6px rgba(232, 121, 249, 0.35))'
  }
}

/**
 * AnimatedFire
 * Small, attractive multi-layer animated flame occupying the thumbnail slot.
 *
 * Requirements fulfilled:
 * - Multiple distinct flame shapes and layers (base body, left tongue, right tongue, center tongue, mid body, glowing core, spark).
 * - Continuously moving and flickering flame tips with asynchronous timings.
 * - Organic upward movement and non-repeating silhouette variations over time.
 * - Session-specific palettes adapting to Focus (amber/orange), Short Break (electric blue/cyan), and Long Break (magenta/pink).
 * - Smooth color transitions between palettes when session type switches.
 * - Soft, restrained outer glow matching session color.
 * - Fits cleanly in the 28x28px slot matching Music Now Playing's album artwork position.
 */
const AnimatedFire = React.memo(function AnimatedFire({ mode = 'focus' }) {
  const palette = FLAME_PALETTES[mode] || FLAME_PALETTES.focus

  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      className="overflow-visible select-none shrink-0"
      style={{
        filter: palette.glow,
        transition: 'filter 0.4s ease'
      }}
      title={`${mode} Countdown Fire`}
    >
      <defs>
        <linearGradient id="pomodoroFlameOuter" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={palette.outer[0]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="45%" stopColor={palette.outer[1]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="85%" stopColor={palette.outer[2]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="100%" stopColor={palette.outer[3]} style={{ transition: 'stop-color 0.4s ease' }} />
        </linearGradient>
        <linearGradient id="pomodoroFlameMid" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={palette.mid[0]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="50%" stopColor={palette.mid[1]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="100%" stopColor={palette.mid[2]} style={{ transition: 'stop-color 0.4s ease' }} />
        </linearGradient>
        <linearGradient id="pomodoroFlameCore" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor={palette.core[0]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="50%" stopColor={palette.core[1]} style={{ transition: 'stop-color 0.4s ease' }} />
          <stop offset="100%" stopColor={palette.core[2]} style={{ transition: 'stop-color 0.4s ease' }} />
        </linearGradient>
      </defs>
      <style>{`
        stop {
          transition: stop-color 0.4s ease;
        }
        @keyframes miluFlameLeft {
          0% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
          25% { transform: translate(-0.8px, -1.2px) scale(0.95, 1.12) rotate(-3deg); }
          50% { transform: translate(0.4px, -0.6px) scale(1.05, 0.95) rotate(1deg); }
          75% { transform: translate(-0.4px, -1.8px) scale(0.92, 1.18) rotate(-4deg); }
          100% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
        }
        @keyframes miluFlameCenter {
          0% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
          20% { transform: translate(0.6px, -1.5px) scale(0.98, 1.15) rotate(2deg); }
          45% { transform: translate(-0.5px, -0.5px) scale(1.04, 0.92) rotate(-2deg); }
          70% { transform: translate(0.3px, -2.2px) scale(0.94, 1.22) rotate(1.5deg); }
          85% { transform: translate(-0.2px, -1.0px) scale(1.02, 1.05) rotate(-1deg); }
          100% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
        }
        @keyframes miluFlameRight {
          0% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
          30% { transform: translate(0.8px, -1.6px) scale(0.93, 1.14) rotate(4deg); }
          55% { transform: translate(-0.3px, -0.4px) scale(1.06, 0.94) rotate(-1.5deg); }
          80% { transform: translate(0.6px, -1.2px) scale(0.96, 1.10) rotate(3deg); }
          100% { transform: translate(0px, 0px) scale(1, 1) rotate(0deg); }
        }
        @keyframes miluFlameCore {
          0% { transform: translate(0px, 0px) scale(1, 1); opacity: 0.9; }
          25% { transform: translate(0.2px, -0.8px) scale(0.96, 1.12); opacity: 1; }
          50% { transform: translate(-0.2px, -0.3px) scale(1.04, 0.95); opacity: 0.85; }
          75% { transform: translate(0.1px, -1.0px) scale(0.95, 1.15); opacity: 1; }
          100% { transform: translate(0px, 0px) scale(1, 1); opacity: 0.9; }
        }
        @keyframes miluFlameSpark {
          0% { transform: translate(0px, 0px) scale(0); opacity: 0; }
          30% { transform: translate(0.5px, -2px) scale(1); opacity: 0.9; }
          70% { transform: translate(-0.5px, -5px) scale(0.7); opacity: 0.6; }
          100% { transform: translate(0.8px, -8px) scale(0); opacity: 0; }
        }
        .milu-tongue-left {
          transform-origin: 10px 22px;
          animation: miluFlameLeft 1.25s ease-in-out infinite;
        }
        .milu-tongue-center {
          transform-origin: 14px 22px;
          animation: miluFlameCenter 0.95s ease-in-out infinite;
        }
        .milu-tongue-mid {
          transform-origin: 14px 22px;
          animation: miluFlameCenter 1.15s ease-in-out infinite;
        }
        .milu-tongue-right {
          transform-origin: 18px 22px;
          animation: miluFlameRight 1.4s ease-in-out infinite;
        }
        .milu-tongue-core {
          transform-origin: 14px 20px;
          animation: miluFlameCore 0.85s ease-in-out infinite;
        }
        .milu-flame-spark {
          transform-origin: 14px 10px;
          animation: miluFlameSpark 1.6s cubic-bezier(0.2, 0.8, 0.4, 1) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .milu-tongue-left, .milu-tongue-center, .milu-tongue-mid, .milu-tongue-right, .milu-tongue-core, .milu-flame-spark {
            animation: none !important;
          }
        }
      `}</style>

      {/* 1. Base grounded flame body */}
      <path
        d="M7 21C6.5 19 7 17 8.5 15.5C9.5 14.5 10 13 10 11.5C10.5 13 12 14.5 12.5 16C13 17 14 18 15 18C16 18 17 17 17.5 16C18 14.5 19.5 13 20 11.5C20 13 20.5 14.5 21.5 15.5C23 17 23.5 19 23 21C22 23 19 24 15 24C11 24 8 23 7 21Z"
        fill="url(#pomodoroFlameOuter)"
        opacity="0.92"
      />

      {/* 2. Left flicking flame tongue */}
      <g className="milu-tongue-left">
        <path
          d="M8 21C7 19 7.5 16.5 9 14.5C10 13 10.5 11 10.2 9C10.8 10.5 12.5 12.5 12.2 15C12 17 10 19.5 10 21C10 22 9 22 8 21Z"
          fill="url(#pomodoroFlameOuter)"
        />
      </g>

      {/* 3. Right flicking flame tongue */}
      <g className="milu-tongue-right">
        <path
          d="M20 21C21 19 20.5 16.5 19 14.5C18 13 17.5 11 17.8 9C17.2 10.5 15.5 12.5 15.8 15C16 17 18 19.5 18 21C18 22 19 22 20 21Z"
          fill="url(#pomodoroFlameOuter)"
        />
      </g>

      {/* 4. Main Center rising flame tongue (tallest tip) */}
      <g className="milu-tongue-center">
        <path
          d="M11 22C10.5 19 11 16 12 13C12.8 10.5 13.5 7.5 14 4C14.5 7.5 15.2 10.5 16 13C17 16 17.5 19 17 22C16 23.5 12 23.5 11 22Z"
          fill="url(#pomodoroFlameOuter)"
        />
      </g>

      {/* 5. Mid Layer Flame Body */}
      <g className="milu-tongue-mid">
        <path
          d="M11.5 22C11 19.5 11.5 17 12.5 14.5C13.2 12.5 13.7 10 14 7C14.3 10 14.8 12.5 15.5 14.5C16.5 17 17 19.5 16.5 22C15.8 23 12.2 23 11.5 22Z"
          fill="url(#pomodoroFlameMid)"
        />
      </g>

      {/* 6. Hot Glowing Core (Brightest inner flame) */}
      <g className="milu-tongue-core">
        <path
          d="M12.2 22C11.8 20 12.2 18 13 16C13.5 14.5 13.8 13 14 11C14.2 13 14.5 14.5 15 16C15.8 18 16.2 20 15.8 22C15.2 22.8 12.8 22.8 12.2 22Z"
          fill="url(#pomodoroFlameCore)"
        />
      </g>

      {/* 7. Rising Spark / Ember Tip */}
      <circle
        className="milu-flame-spark"
        cx="14"
        cy="7"
        r="1.1"
        fill={palette.spark}
        style={{ transition: 'fill 0.4s ease' }}
      />
    </svg>
  )
})

/**
 * CompactPomodoroCountdown
 * Reuses the exact layout structure, spacing, and typography of CompactNowPlaying:
 *
 * Left to right:
 * 1. Living companion eyes at the far left (38x28px container).
 * 2. Animated fire visual in the position normally occupied by the album artwork thumbnail (28x28px, ml-2.5).
 * 3. Text section:
 *    - Title: Focus Session / Short Break / Long Break (11px font-medium white, drop-shadow-sm).
 *    - Subtitle: Ending in Xs... (9px slate-400, updating every second).
 * 4. Circular Pomodoro countdown on the far right (28x28px circular ring with centered seconds).
 */
export default function CompactPomodoroCountdown({
  eyeColor = '#38bdf8',
  isHovered = false,
  mode: propMode,
  remainingSeconds: propRemainingSeconds
}) {
  const pomo = usePomodoro()
  const mode = propMode || pomo.mode || 'focus'
  const remainingSeconds = typeof propRemainingSeconds === 'number' ? propRemainingSeconds : pomo.remainingSeconds
  const modeConfig = MODES_CONFIG[mode] || MODES_CONFIG.focus
  const safeSeconds = Math.max(1, Math.min(10, Math.ceil(remainingSeconds)))

  // Circular progress ring geometry (28x28 box, radius = 11.5, matching CompactNowPlaying's right element height)
  const RADIUS = 11.5
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS // ~72.257
  const progressRatio = Math.max(0, Math.min(1, safeSeconds / 10))
  const strokeDashoffset = Number((CIRCUMFERENCE * (1 - progressRatio)).toFixed(2))

  let sessionTitle = 'Focus Session'
  if (mode === 'shortBreak') {
    sessionTitle = 'Short Break'
  } else if (mode === 'longBreak') {
    sessionTitle = 'Long Break'
  }

  return (
    <div className="w-full h-full pl-3.5 pr-4 flex items-center justify-between select-none pointer-events-none">
      {/* 1. Living Companion Eyes — Far Left */}
      <div
        className="shrink-0 flex items-center justify-center w-[38px] h-[28px] relative"
        title="Milu Companion"
      >
        <CompanionEyes
          isAwake={true}
          color={eyeColor}
          isHovered={isHovered}
          isPaused={false}
          isWaving={false}
        />
      </div>

      {/* 2. Animated Fire Visual — Position normally occupied by the album artwork thumbnail */}
      <div className="w-[28px] h-[28px] flex items-center justify-center shrink-0 relative ml-2.5">
        <AnimatedFire mode={mode} />
      </div>

      {/* 3. Text Section — Title & Subtitle Matching Now Playing Typography */}
      <div className="flex-1 min-w-0 flex flex-col justify-center ml-2.5 mr-2 leading-tight">
        <span
          className="text-[11px] font-medium text-white truncate drop-shadow-sm leading-snug tracking-tight"
          title={sessionTitle}
        >
          {sessionTitle}
        </span>
        <span
          className="text-[9px] truncate leading-none mt-0.5 tracking-normal font-medium"
          style={{
            color: modeConfig.colorHex,
            transition: 'color 0.35s ease'
          }}
        >
          Ending in {safeSeconds}s...
        </span>
      </div>

      {/* 4. Circular Pomodoro Countdown — Far Right */}
      <div className="shrink-0 flex items-center justify-end relative w-[28px] h-[28px]">
        <svg
          width="28"
          height="28"
          viewBox="0 0 28 28"
          fill="none"
          className="overflow-visible select-none shrink-0"
          style={{
            filter: `drop-shadow(0 0 3px ${modeConfig.colorGlow})`,
            transition: 'filter 0.35s ease'
          }}
        >
          {/* Subtle background track */}
          <circle
            cx="14"
            cy="14"
            r={RADIUS}
            stroke="rgba(255, 255, 255, 0.12)"
            strokeWidth="2.2"
          />

          {/* Animated active progress stroke representing remaining time */}
          <motion.circle
            cx="14"
            cy="14"
            r={RADIUS}
            stroke={modeConfig.colorHex}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
            initial={{ strokeDashoffset }}
            animate={{ strokeDashoffset, stroke: modeConfig.colorHex }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            transform="rotate(-90 14 14)"
          />
        </svg>

        {/* Seconds Number Centered Inside Circle */}
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-bold text-white drop-shadow-sm">
          {safeSeconds}
        </span>
      </div>
    </div>
  )
}
