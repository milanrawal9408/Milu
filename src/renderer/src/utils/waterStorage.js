import { getTodayDateString, parseLocalDateString } from './taskDates.js'

export const WATER_STORAGE_KEY = 'milu_water_state'
export const LEGACY_WATER_COUNT_KEY = 'milu_water_count'

export const GLASS_REFERENCE_ML = 250
export const DEFAULT_GOAL_ML = 2000
export const MIN_GOAL_ML = 250
export const MAX_GOAL_ML = 10000

export const DEFAULT_QUICK_ADD_ML = 250
export const MIN_QUICK_ADD_ML = 10
export const MAX_QUICK_ADD_ML = 2000

export const MAX_DAILY_INTAKE_ML = 25000
export const MAX_UNDO_HISTORY = 50

export const QUICK_ADD_PRESETS = [100, 250, 500]
export const GOAL_PRESETS = [1500, 2000, 2500, 3000]

function toValidInt(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  return Math.round(num)
}

export function sanitizeGoalMl(value, fallback = DEFAULT_GOAL_ML) {
  const intVal = toValidInt(value)
  if (intVal === null || intVal < MIN_GOAL_ML || intVal > MAX_GOAL_ML) {
    return fallback
  }
  return intVal
}

export function sanitizeQuickAddMl(value, fallback = DEFAULT_QUICK_ADD_ML) {
  const intVal = toValidInt(value)
  if (intVal === null || intVal < MIN_QUICK_ADD_ML || intVal > MAX_QUICK_ADD_ML) {
    return fallback
  }
  return intVal
}

export function sanitizeIntakeMl(value, fallback = 0) {
  const intVal = toValidInt(value)
  if (intVal === null) return fallback
  return Math.max(0, Math.min(MAX_DAILY_INTAKE_ML, intVal))
}

function sanitizeHistory(history, intakeMl) {
  if (!Array.isArray(history) || intakeMl <= 0) return []
  const cleaned = []
  for (const entry of history) {
    const intVal = toValidInt(entry)
    if (intVal !== null && intVal > 0 && intVal <= MAX_QUICK_ADD_ML) {
      cleaned.push(intVal)
    }
  }
  return cleaned.slice(-MAX_UNDO_HISTORY)
}

export function createDefaultWaterState(today = getTodayDateString()) {
  return {
    date: today,
    intakeMl: 0,
    goalMl: DEFAULT_GOAL_ML,
    quickAddMl: DEFAULT_QUICK_ADD_ML,
    history: []
  }
}

export function normalizeWaterStateForDay(state, today = getTodayDateString()) {
  const goalMl = sanitizeGoalMl(state?.goalMl, DEFAULT_GOAL_ML)
  const quickAddMl = sanitizeQuickAddMl(state?.quickAddMl, DEFAULT_QUICK_ADD_ML)
  const savedDate =
    typeof state?.date === 'string' && parseLocalDateString(state.date)
      ? state.date
      : null

  // New local calendar day (or missing/corrupt date): reset intake & undo history,
  // while preserving user's daily target and quick-add amount preferences.
  if (!savedDate || savedDate !== today) {
    return {
      date: today,
      intakeMl: 0,
      goalMl,
      quickAddMl,
      history: []
    }
  }

  const intakeMl = sanitizeIntakeMl(state?.intakeMl, 0)
  const history = sanitizeHistory(state?.history, intakeMl)

  return {
    date: today,
    intakeMl,
    goalMl,
    quickAddMl,
    history
  }
}

export function saveWaterState(state) {
  try {
    localStorage.setItem(WATER_STORAGE_KEY, JSON.stringify(state))
  } catch (e) {
    console.error('Failed to save water state:', e)
  }
}

export function loadWaterState(today = getTodayDateString()) {
  try {
    const raw = localStorage.getItem(WATER_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const normalized = normalizeWaterStateForDay(parsed, today)
      // Persist immediately if date rolled over or schema was normalized
      if (parsed?.date !== normalized.date) {
        saveWaterState(normalized)
      }
      return normalized
    }

    // One-time migration from legacy milu_water_count if present
    const legacyRaw = localStorage.getItem(LEGACY_WATER_COUNT_KEY)
    if (legacyRaw !== null) {
      const legacyGlasses = parseInt(legacyRaw, 10)
      if (Number.isFinite(legacyGlasses) && legacyGlasses >= 0) {
        const migrated = {
          date: today,
          intakeMl: sanitizeIntakeMl(legacyGlasses * GLASS_REFERENCE_ML, 0),
          goalMl: DEFAULT_GOAL_ML,
          quickAddMl: DEFAULT_QUICK_ADD_ML,
          history: []
        }
        saveWaterState(migrated)
        return migrated
      }
    }
  } catch (e) {
    console.error('Failed to load water state:', e)
  }

  const initial = createDefaultWaterState(today)
  saveWaterState(initial)
  return initial
}

export function formatGlassCount(intakeMl) {
  const safeMl = Math.max(0, Number(intakeMl) || 0)
  const rawGlasses = safeMl / GLASS_REFERENCE_ML
  const rounded = Math.round(rawGlasses * 10) / 10
  const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
  const unit = rounded === 1 ? 'glass' : 'glasses'
  return `${label} ${unit} today`
}

export function computeWaterMetrics(intakeMl, goalMl) {
  const safeIntake = Math.max(0, Number(intakeMl) || 0)
  const safeGoal = sanitizeGoalMl(goalMl, DEFAULT_GOAL_ML)
  const percent = Math.round((safeIntake / safeGoal) * 100)
  const clampedPercent = Math.max(0, Math.min(100, (safeIntake / safeGoal) * 100))
  const isGoalReached = safeIntake >= safeGoal
  const remainingMl = Math.max(0, safeGoal - safeIntake)
  const exceededMl = Math.max(0, safeIntake - safeGoal)

  return {
    percent,
    clampedPercent,
    isGoalReached,
    remainingMl,
    exceededMl,
    glassesLabel: formatGlassCount(safeIntake)
  }
}
