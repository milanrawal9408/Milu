import React from 'react'
import { usePomodoro } from '../hooks/usePomodoro.js'

/**
 * Crisp 2px bottom-edge progress hairline rendered along the closed/compact notch
 * whenever a Pomodoro session is actively running.
 * Isolated subscriber so App.jsx never re-renders on every timer tick.
 */
export default function PomodoroAmbientRing({
  visible = true,
  bottomRadius = 22
}) {
  const { status, mode, remainingSeconds, settings } = usePomodoro()

  if (!visible || status !== 'running' || remainingSeconds <= 0) {
    return null
  }

  const totalMinutes =
    mode === 'shortBreak'
      ? settings?.shortBreakDuration || 5
      : mode === 'longBreak'
        ? settings?.longBreakDuration || 15
        : settings?.focusDuration || 25
  const totalSeconds = Math.max(1, totalMinutes * 60)
  const ratio = Math.max(0, Math.min(1, remainingSeconds / totalSeconds))
  const isBreak = mode === 'shortBreak' || mode === 'longBreak'

  const gradient = isBreak
    ? 'linear-gradient(90deg, rgba(52, 211, 153, 0.92) 0%, rgba(16, 185, 129, 0.96) 100%)'
    : 'linear-gradient(90deg, rgba(34, 211, 238, 0.94) 0%, rgba(99, 102, 241, 0.96) 55%, rgba(168, 85, 247, 0.95) 100%)'

  const glow = isBreak
    ? '0 0 8px rgba(52, 211, 153, 0.55)'
    : '0 0 8px rgba(56, 189, 248, 0.55)'

  return (
    <div
      aria-hidden="true"
      data-testid="pomodoro-ambient-ring"
      data-pomodoro-mode={mode}
      className="absolute inset-0 pointer-events-none overflow-hidden"
      style={{
        zIndex: 18,
        borderBottomLeftRadius: `${bottomRadius}px`,
        borderBottomRightRadius: `${bottomRadius}px`
      }}
    >
      <div
        className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.08]"
        style={{ overflow: 'hidden' }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            background: gradient,
            boxShadow: glow,
            transform: `scaleX(${ratio})`,
            transformOrigin: 'left center',
            transition: 'transform 450ms linear',
            willChange: 'transform'
          }}
        />
      </div>
    </div>
  )
}
