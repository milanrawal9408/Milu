import { useSyncExternalStore } from 'react'
import { pomodoroService } from '../services/pomodoroService.js'

function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

function formatTotalFocus(totalSeconds) {
  const safeMins = Math.floor(Math.max(0, totalSeconds) / 60)
  if (safeMins < 60) {
    return `${safeMins}m`
  }
  const hours = Math.floor(safeMins / 60)
  const mins = safeMins % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

export function usePomodoroFinalCountdown() {
  return useSyncExternalStore(
    pomodoroService.subscribe,
    () => {
      const snap = pomodoroService.getSnapshot()
      return (
        snap.status === 'running' &&
        snap.remainingSeconds > 0 &&
        snap.remainingSeconds <= 10
      )
    },
    () => false
  )
}

export function usePomodoroStatus() {
  return useSyncExternalStore(
    pomodoroService.subscribe,
    () => pomodoroService.getSnapshot().status,
    () => 'idle'
  )
}

export function usePomodoro() {
  const snapshot = useSyncExternalStore(
    pomodoroService.subscribe,
    pomodoroService.getSnapshot,
    pomodoroService.getSnapshot
  )

  const formattedTime = formatSeconds(snapshot.remainingSeconds)
  const formattedTotalFocus = formatTotalFocus(snapshot.totalFocusSeconds)

  return {
    ...snapshot,
    formattedTime,
    formattedTotalFocus,
    start: () => pomodoroService.start(),
    pause: () => pomodoroService.pause(),
    resume: () => pomodoroService.resume(),
    toggleStartPause: () => pomodoroService.toggleStartPause(),
    reset: () => pomodoroService.reset(),
    skip: () => pomodoroService.skip(),
    switchMode: (mode) => pomodoroService.switchMode(mode),
    updateSettings: (partial) => pomodoroService.updateSettings(partial),
    resetSettings: () => pomodoroService.resetSettings()
  }
}
