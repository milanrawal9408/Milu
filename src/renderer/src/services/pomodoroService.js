import { playCompletionSound } from '../utils/pomodoroSound.js'
import { showPomodoroNotification } from '../utils/pomodoroNotification.js'

export const DEFAULT_POMODORO_SETTINGS = {
  focusDuration: 25, // minutes (1 - 90)
  shortBreakDuration: 5, // minutes (1 - 30)
  longBreakDuration: 15, // minutes (1 - 60)
  autoStartBreaks: false,
  autoStartFocus: false,
  notificationsEnabled: true,
  soundEnabled: true
}

export const MODES_CONFIG = {
  focus: {
    id: 'focus',
    label: 'Focus',
    colorText: 'text-amber-400',
    colorBg: 'bg-amber-500/10',
    colorBorder: 'border-amber-500/30',
    colorGlow: 'rgba(251, 191, 36, 0.4)',
    colorHex: '#fbbf24',
    accentClass: 'bg-amber-400 text-black'
  },
  shortBreak: {
    id: 'shortBreak',
    label: 'Short Break',
    colorText: 'text-sky-400',
    colorBg: 'bg-sky-500/10',
    colorBorder: 'border-sky-500/30',
    colorGlow: 'rgba(56, 189, 248, 0.4)',
    colorHex: '#38bdf8',
    accentClass: 'bg-sky-400 text-black'
  },
  longBreak: {
    id: 'longBreak',
    label: 'Long Break',
    colorText: 'text-fuchsia-400',
    colorBg: 'bg-fuchsia-500/10',
    colorBorder: 'border-fuchsia-500/30',
    colorGlow: 'rgba(217, 70, 239, 0.4)',
    colorHex: '#d946ef',
    accentClass: 'bg-fuchsia-400 text-black'
  }
}

const STORAGE_KEYS = {
  SETTINGS: 'milu_pomodoro_settings',
  STATE: 'milu_pomodoro_state',
  COMPLETED: 'milu_pomodoro_completed'
}

/**
 * Compute cycle details based on completed focus sessions and current mode.
 * 4 focus sessions per cycle.
 */
export function computeCycleInfo(completedSessions, mode) {
  const safeCompleted = Math.max(0, parseInt(completedSessions, 10) || 0)

  // When 4, 8, 12... sessions completed and user is in or moving to Long Break,
  // this is the culmination of that completed cycle.
  if (mode === 'longBreak' && safeCompleted > 0 && safeCompleted % 4 === 0) {
    return {
      cycleNumber: Math.max(1, Math.floor(safeCompleted / 4)),
      completedInCycle: 4,
      isCycleComplete: true
    }
  }

  const cycleNumber = Math.floor(safeCompleted / 4) + 1
  const completedInCycle = safeCompleted % 4

  return {
    cycleNumber,
    completedInCycle,
    isCycleComplete: false
  }
}

class PomodoroService {
  constructor() {
    this.listeners = new Set()
    this.timerInterval = null

    // 1. Load settings
    this.settings = this.loadSettings()

    // 2. Load and reconcile state
    this.state = this.loadState()

    // 3. Reconcile timer if it was running across launch or app restart
    this.reconcileOnBoot()

    // 4. Initialize cached snapshot for React useSyncExternalStore
    this.currentSnapshot = null
    this.updateSnapshot()
  }

  // =========================================================================
  // Persistence Handlers
  // =========================================================================
  loadSettings() {
    try {
      if (typeof window !== 'undefined') {
        const local = localStorage.getItem(STORAGE_KEYS.SETTINGS)
        if (local) {
          const parsed = JSON.parse(local)
          return this.sanitizeSettings(parsed)
        }
      }
    } catch (e) {
      console.warn('[PomodoroService] Failed to parse local settings:', e)
    }

    try {
      if (typeof window !== 'undefined' && window.api?.settings?.getSync) {
        const diskSettings = window.api.settings.getSync(STORAGE_KEYS.SETTINGS)
        if (diskSettings) {
          return this.sanitizeSettings(diskSettings)
        }
      }
    } catch (e) {
      console.warn('[PomodoroService] Failed to read disk settings:', e)
    }

    return { ...DEFAULT_POMODORO_SETTINGS }
  }

  sanitizeSettings(raw) {
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_POMODORO_SETTINGS }
    return {
      focusDuration: Math.min(90, Math.max(1, parseInt(raw.focusDuration, 10) || 25)),
      shortBreakDuration: Math.min(30, Math.max(1, parseInt(raw.shortBreakDuration, 10) || 5)),
      longBreakDuration: Math.min(60, Math.max(1, parseInt(raw.longBreakDuration, 10) || 15)),
      autoStartBreaks: Boolean(raw.autoStartBreaks),
      autoStartFocus: Boolean(raw.autoStartFocus),
      notificationsEnabled: raw.notificationsEnabled !== undefined ? Boolean(raw.notificationsEnabled) : true,
      soundEnabled: raw.soundEnabled !== undefined ? Boolean(raw.soundEnabled) : true
    }
  }

  persistSettings() {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(this.settings))
      }
      if (typeof window !== 'undefined' && window.api?.settings?.set) {
        window.api.settings.set({ key: STORAGE_KEYS.SETTINGS, value: this.settings }).catch(() => {})
      }
    } catch (e) {
      console.warn('[PomodoroService] Settings save error:', e)
    }
  }

  loadState() {
    let saved = null
    try {
      if (typeof window !== 'undefined') {
        const local = localStorage.getItem(STORAGE_KEYS.STATE)
        if (local) saved = JSON.parse(local)
      }
    } catch (e) {
      console.warn('[PomodoroService] Failed to read local state:', e)
    }

    // Check legacy completed sessions if state is fresh
    let legacyCompleted = 0
    try {
      if (typeof window !== 'undefined') {
        const legacy = localStorage.getItem(STORAGE_KEYS.COMPLETED)
        if (legacy) legacyCompleted = parseInt(legacy, 10) || 0
      }
    } catch {}

    const completedSessions =
      typeof saved?.completedSessions === 'number'
        ? Math.max(0, saved.completedSessions)
        : Math.max(0, legacyCompleted)

    const totalFocusSeconds =
      typeof saved?.totalFocusSeconds === 'number'
        ? Math.max(0, saved.totalFocusSeconds)
        : completedSessions * (this.settings.focusDuration * 60)

    const now = Date.now()
    const rawStatus = saved?.status

    // Check if an active running session can legitimately be restored:
    const hasActiveRunningSession =
      rawStatus === 'running' &&
      typeof saved?.targetEndTime === 'number' &&
      saved.targetEndTime > now

    // Check if an explicitly paused session can legitimately be restored:
    const hasPausedSession =
      rawStatus === 'paused' &&
      typeof saved?.remainingSeconds === 'number' &&
      saved.remainingSeconds > 0

    if (hasActiveRunningSession) {
      const mode = saved.mode && MODES_CONFIG[saved.mode] ? saved.mode : 'focus'
      const remainingSeconds = Math.max(1, Math.ceil((saved.targetEndTime - now) / 1000))
      return {
        mode,
        status: 'running',
        remainingSeconds,
        targetEndTime: saved.targetEndTime,
        completedSessions,
        totalFocusSeconds
      }
    }

    if (hasPausedSession) {
      const mode = saved.mode && MODES_CONFIG[saved.mode] ? saved.mode : 'focus'
      return {
        mode,
        status: 'paused',
        remainingSeconds: saved.remainingSeconds,
        targetEndTime: null,
        completedSessions,
        totalFocusSeconds
      }
    }

    // Rule 1: A genuinely new Pomodoro session must start with Focus selected.
    // Rule 2: Opening the Pomodoro module for the first time must show Focus.
    // Rule 5: An unfinished session must never be automatically converted into a Break.
    // When there is no active running or paused session on boot, default to fresh Focus session!
    const mode = 'focus'
    const remainingSeconds = this.getDurationSeconds('focus')

    return {
      mode,
      status: 'idle',
      remainingSeconds,
      targetEndTime: null,
      completedSessions,
      totalFocusSeconds
    }
  }

  persistState() {
    try {
      const payload = {
        mode: this.state.mode,
        status: this.state.status,
        remainingSeconds: this.state.remainingSeconds,
        targetEndTime: this.state.targetEndTime,
        completedSessions: this.state.completedSessions,
        totalFocusSeconds: this.state.totalFocusSeconds,
        lastSaved: Date.now()
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(payload))
        localStorage.setItem(STORAGE_KEYS.COMPLETED, this.state.completedSessions.toString())
      }
      if (typeof window !== 'undefined' && window.api?.settings?.set) {
        window.api.settings.set({ key: STORAGE_KEYS.STATE, value: payload }).catch(() => {})
      }
    } catch (e) {
      console.warn('[PomodoroService] State save error:', e)
    }
  }

  // =========================================================================
  // Boot & Reconnection Reconciliation
  // =========================================================================
  reconcileOnBoot() {
    if (this.state.status === 'running' && this.state.targetEndTime) {
      const now = Date.now()
      if (now < this.state.targetEndTime) {
        // App reloaded or reopened while countdown was still in progress: accurately restore active session
        const remaining = Math.max(1, Math.ceil((this.state.targetEndTime - now) / 1000))
        this.state.remainingSeconds = remaining
        this.startInterval()
      } else {
        // App reopened after targetEndTime elapsed while closed (interrupted / unfinished session).
        // Rule 5: An unfinished session must never be automatically converted into a Break.
        // Reset to clean Focus session with configured duration.
        this.state.mode = 'focus'
        this.state.status = 'idle'
        this.state.targetEndTime = null
        this.state.remainingSeconds = this.getDurationSeconds('focus')
        this.persistState()
      }
    } else if (this.state.status === 'idle') {
      // Rule 1: A genuinely new Pomodoro session must start with Focus selected.
      // Rule 2: Opening the Pomodoro module for the first time must show Focus.
      if (this.state.mode !== 'focus') {
        this.state.mode = 'focus'
        this.state.remainingSeconds = this.getDurationSeconds('focus')
        this.persistState()
      } else {
        // Ensure remainingSeconds matches configured duration in case settings changed
        this.state.remainingSeconds = this.getDurationSeconds('focus')
      }
    } else if (this.state.status === 'paused') {
      // Paused session mode and remaining seconds are preserved accurately
      if (this.state.remainingSeconds <= 0) {
        this.state.status = 'idle'
        this.state.mode = 'focus'
        this.state.remainingSeconds = this.getDurationSeconds('focus')
        this.persistState()
      }
    }
    this.updateSnapshot()
  }

  reloadFromStorage() {
    this.stopInterval()
    this.settings = this.loadSettings()
    this.state = this.loadState()
    this.reconcileOnBoot()
    this.notify()
  }

  // =========================================================================
  // Timer Interval & Drift-Free Engine
  // =========================================================================
  startInterval() {
    this.stopInterval()
    this.timerInterval = setInterval(() => {
      this.tick()
    }, 250)
  }

  stopInterval() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval)
      this.timerInterval = null
    }
  }

  tick() {
    if (this.state.status !== 'running' || !this.state.targetEndTime) {
      this.stopInterval()
      return
    }

    const now = Date.now()
    const diffMs = this.state.targetEndTime - now
    const remaining = Math.max(0, Math.ceil(diffMs / 1000))

    if (diffMs <= 0 || remaining === 0) {
      this.stopInterval()
      this.handleSessionCompletion()
    } else if (remaining !== this.state.remainingSeconds) {
      this.state.remainingSeconds = remaining
      this.notify()
    }
  }

  handleSessionCompletion() {
    const completedMode = this.state.mode
    let newCompletedSessions = this.state.completedSessions
    let newTotalFocusSeconds = this.state.totalFocusSeconds

    if (completedMode === 'focus') {
      newCompletedSessions += 1
      newTotalFocusSeconds += this.getDurationSeconds('focus')
    }

    // Determine next mode according to 4-session cycle rules:
    // Focus 1 -> Short Break
    // Focus 2 -> Short Break
    // Focus 3 -> Short Break
    // Focus 4 -> Long Break
    // Long Break -> Focus (Cycle N+1)
    const nextMode = this.determineNextMode(completedMode, newCompletedSessions)

    this.state.completedSessions = newCompletedSessions
    this.state.totalFocusSeconds = newTotalFocusSeconds
    this.state.mode = nextMode

    // Play completion chime if enabled
    if (this.settings.soundEnabled) {
      playCompletionSound(completedMode)
    }

    // Dispatch system desktop notification if enabled
    if (this.settings.notificationsEnabled) {
      this.dispatchNotification(completedMode, nextMode)
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('milu:companion-react', { detail: { type: 'excited' } }))
    }

    // Evaluate auto-start behaviour
    const nextDuration = this.getDurationSeconds(nextMode)
    const shouldAutoStart =
      (nextMode === 'focus' && this.settings.autoStartFocus) ||
      ((nextMode === 'shortBreak' || nextMode === 'longBreak') && this.settings.autoStartBreaks)

    if (shouldAutoStart) {
      this.state.status = 'running'
      this.state.remainingSeconds = nextDuration
      this.state.targetEndTime = Date.now() + nextDuration * 1000
      this.startInterval()
    } else {
      this.state.status = 'idle'
      this.state.remainingSeconds = nextDuration
      this.state.targetEndTime = null
    }

    this.persistState()
    this.notify()
  }

  determineNextMode(completedMode, completedCount) {
    if (completedMode === 'focus') {
      // Check if 4th session was just completed
      return completedCount > 0 && completedCount % 4 === 0 ? 'longBreak' : 'shortBreak'
    }
    // After either short break or long break, the next session is always focus
    return 'focus'
  }

  dispatchNotification(completedMode, nextMode) {
    let title = 'Milu Pomodoro'
    let body = ''

    if (completedMode === 'focus') {
      if (nextMode === 'longBreak') {
        body = 'Focus cycle complete! 4 sessions done. Enjoy a well-deserved 15m Long Break.'
      } else {
        body = 'Focus session complete! Great work. Time for a short break.'
      }
    } else if (completedMode === 'shortBreak') {
      body = 'Short break finished! Ready to get back into focus?'
    } else if (completedMode === 'longBreak') {
      body = 'Long break finished! Ready to start a fresh cycle?'
    }

    showPomodoroNotification({ title, body, silent: true })
  }

  getDurationSeconds(mode) {
    switch (mode) {
      case 'shortBreak':
        return this.settings.shortBreakDuration * 60
      case 'longBreak':
        return this.settings.longBreakDuration * 60
      case 'focus':
      default:
        return this.settings.focusDuration * 60
    }
  }

  // =========================================================================
  // Public Controls (Start, Pause, Resume, Reset, Skip, SwitchMode)
  // =========================================================================
  start() {
    if (this.state.status === 'running') return

    const duration =
      this.state.remainingSeconds > 0 ? this.state.remainingSeconds : this.getDurationSeconds(this.state.mode)

    this.state.remainingSeconds = duration
    this.state.targetEndTime = Date.now() + duration * 1000
    this.state.status = 'running'

    this.startInterval()
    this.persistState()
    this.notify()
  }

  pause() {
    if (this.state.status !== 'running') return

    this.stopInterval()
    const now = Date.now()
    if (this.state.targetEndTime) {
      this.state.remainingSeconds = Math.max(0, Math.ceil((this.state.targetEndTime - now) / 1000))
    }
    this.state.targetEndTime = null
    this.state.status = 'paused'

    this.persistState()
    this.notify()
  }

  resume() {
    if (this.state.status === 'running') return
    this.start()
  }

  toggleStartPause() {
    if (this.state.status === 'running') {
      this.pause()
    } else {
      this.start()
    }
  }

  reset() {
    this.stopInterval()
    this.state.status = 'idle'
    this.state.targetEndTime = null
    this.state.remainingSeconds = this.getDurationSeconds(this.state.mode)

    this.persistState()
    this.notify()
  }

  skip() {
    // Skip ends the current session without incrementing completed sessions or total focus time
    this.stopInterval()

    let nextMode
    if (this.state.mode === 'focus') {
      // Determine if skipping towards a short break or long break
      const isNextLongBreak = (this.state.completedSessions + 1) % 4 === 0
      nextMode = isNextLongBreak ? 'longBreak' : 'shortBreak'
    } else {
      // Skipping a break always advances to focus
      nextMode = 'focus'
    }

    this.state.mode = nextMode
    this.state.status = 'idle'
    this.state.targetEndTime = null
    this.state.remainingSeconds = this.getDurationSeconds(nextMode)

    this.persistState()
    this.notify()
  }

  switchMode(newMode) {
    if (!MODES_CONFIG[newMode] || newMode === this.state.mode) return

    // Manual mode switch stops any running timer without falsely counting it as completed
    this.stopInterval()
    this.state.mode = newMode
    this.state.status = 'idle'
    this.state.targetEndTime = null
    this.state.remainingSeconds = this.getDurationSeconds(newMode)

    this.persistState()
    this.notify()
  }

  // =========================================================================
  // Settings Management
  // =========================================================================
  updateSettings(partial) {
    const prevSettings = { ...this.settings }
    this.settings = this.sanitizeSettings({ ...this.settings, ...partial })
    this.persistSettings()

    // If currently idle, adjust remainingSeconds if the active mode's duration changed
    if (this.state.status === 'idle') {
      const activeDurationKey = `${this.state.mode}Duration`
      if (prevSettings[activeDurationKey] !== this.settings[activeDurationKey]) {
        this.state.remainingSeconds = this.getDurationSeconds(this.state.mode)
        this.persistState()
      }
    }

    this.notify()
  }

  resetSettings() {
    this.settings = { ...DEFAULT_POMODORO_SETTINGS }
    this.persistSettings()

    if (this.state.status === 'idle') {
      this.state.remainingSeconds = this.getDurationSeconds(this.state.mode)
      this.persistState()
    }

    this.notify()
  }

  // =========================================================================
  // External Store Subscription (useSyncExternalStore)
  // =========================================================================
  subscribe = (listener) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  updateSnapshot() {
    const cycle = computeCycleInfo(this.state.completedSessions, this.state.mode)
    const totalDurationSeconds = this.getDurationSeconds(this.state.mode)
    const progress =
      totalDurationSeconds > 0
        ? Math.min(100, Math.max(0, ((totalDurationSeconds - this.state.remainingSeconds) / totalDurationSeconds) * 100))
        : 0

    this.currentSnapshot = {
      mode: this.state.mode,
      status: this.state.status,
      remainingSeconds: this.state.remainingSeconds,
      targetEndTime: this.state.targetEndTime,
      completedSessions: this.state.completedSessions,
      totalFocusSeconds: this.state.totalFocusSeconds,
      totalDurationSeconds,
      progress,
      cycleNumber: cycle.cycleNumber,
      completedInCycle: cycle.completedInCycle,
      isCycleComplete: cycle.isCycleComplete,
      settings: this.settings
    }
  }

  getSnapshot = () => {
    if (!this.currentSnapshot) {
      this.updateSnapshot()
    }
    return this.currentSnapshot
  }

  notify() {
    this.updateSnapshot()
    for (const listener of this.listeners) {
      try {
        listener()
      } catch (e) {
        console.error('[PomodoroService] Listener invocation error:', e)
      }
    }
  }
}

// Global singleton instance in renderer process
export const pomodoroService = new PomodoroService()
if (typeof window !== 'undefined') {
  window.__MILU_POMODORO_SERVICE = pomodoroService
}
