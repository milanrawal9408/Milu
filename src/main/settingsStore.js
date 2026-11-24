import fs from 'fs'
import path from 'path'
import { app, BrowserWindow } from 'electron'

export const MODULE_IDS = ['music', 'pomodoro', 'todo', 'water', 'shelf', 'clipboard', 'system', 'weather', 'calendar']

export const DEFAULT_APP_SETTINGS = {
  appearanceMode: 'subtle', // 'subtle' | 'gradient'
  accentColor: '#38bdf8',
  eyeColor: '#38bdf8',
  auroraEnabled: true,
  enabledModules: {
    music: true,
    pomodoro: true,
    todo: true,
    water: true,
    shelf: true,
    clipboard: false,
    system: false,
    weather: false,
    calendar: false
  },
  hoverToExpand: true,
  alwaysOnTop: true,
  companionEnabled: true,
  companionAnimations: true,
  notificationsEnabled: true,
  pomodoroNotifications: true,
  pomodoroSound: true,
  clipboardAutoClearOnQuit: false,
  ignoreSnippingTool: true,
  hideDuringSnipping: true,
  excludeFromCapture: false,
  showIdleLyrics: true,
  romanizeLyrics: true
}

function isValidHexColor(val) {
  if (typeof val !== 'string') return false
  return /^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(val.trim())
}

function normalizeHexColor(val, fallback) {
  if (!isValidHexColor(val)) return fallback
  const trimmed = val.trim()
  return trimmed.startsWith('#') ? trimmed.toLowerCase() : `#${trimmed.toLowerCase()}`
}

export function getSettingsFilePath() {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function readRawSettingsFile() {
  try {
    const filePath = getSettingsFilePath()
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed
      }
    }
  } catch (err) {
    console.error('[SettingsStore] Failed to read settings.json (using defaults):', err)
  }
  return {}
}

export function writeRawSettingsFile(data) {
  try {
    const filePath = getSettingsFilePath()
    const dir = path.dirname(filePath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8')
    return true
  } catch (err) {
    console.error('[SettingsStore] Failed to write settings.json:', err)
    return false
  }
}

export function sanitizeAppSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}

  // Sanitize enabledModules and guarantee at least one module stays enabled
  const rawModules =
    src.enabledModules && typeof src.enabledModules === 'object' ? src.enabledModules : {}
  const enabledModules = {}
  for (const id of MODULE_IDS) {
    enabledModules[id] =
      typeof rawModules[id] === 'boolean'
        ? rawModules[id]
        : Boolean(DEFAULT_APP_SETTINGS.enabledModules[id])
  }
  const hasAnyEnabled = MODULE_IDS.some((id) => enabledModules[id])
  if (!hasAnyEnabled) {
    enabledModules.music = true
  }

  // Pull legacy Pomodoro notification defaults if present and new keys are unset
  const legacyPomo =
    src.milu_pomodoro_settings && typeof src.milu_pomodoro_settings === 'object'
      ? src.milu_pomodoro_settings
      : null

  return {
    appearanceMode: src.appearanceMode === 'gradient' ? 'gradient' : 'subtle',
    accentColor: normalizeHexColor(src.accentColor, DEFAULT_APP_SETTINGS.accentColor),
    eyeColor: normalizeHexColor(src.eyeColor, DEFAULT_APP_SETTINGS.eyeColor),
    auroraEnabled:
      typeof src.auroraEnabled === 'boolean'
        ? src.auroraEnabled
        : DEFAULT_APP_SETTINGS.auroraEnabled,
    enabledModules,
    hoverToExpand:
      typeof src.hoverToExpand === 'boolean'
        ? src.hoverToExpand
        : DEFAULT_APP_SETTINGS.hoverToExpand,
    alwaysOnTop:
      typeof src.alwaysOnTop === 'boolean' ? src.alwaysOnTop : DEFAULT_APP_SETTINGS.alwaysOnTop,
    companionEnabled:
      typeof src.companionEnabled === 'boolean'
        ? src.companionEnabled
        : DEFAULT_APP_SETTINGS.companionEnabled,
    companionAnimations:
      typeof src.companionAnimations === 'boolean'
        ? src.companionAnimations
        : DEFAULT_APP_SETTINGS.companionAnimations,
    notificationsEnabled:
      typeof src.notificationsEnabled === 'boolean'
        ? src.notificationsEnabled
        : DEFAULT_APP_SETTINGS.notificationsEnabled,
    pomodoroNotifications:
      typeof src.pomodoroNotifications === 'boolean'
        ? src.pomodoroNotifications
        : typeof legacyPomo?.notificationsEnabled === 'boolean'
          ? legacyPomo.notificationsEnabled
          : DEFAULT_APP_SETTINGS.pomodoroNotifications,
    pomodoroSound:
      typeof src.pomodoroSound === 'boolean'
        ? src.pomodoroSound
        : typeof legacyPomo?.soundEnabled === 'boolean'
          ? legacyPomo.soundEnabled
          : DEFAULT_APP_SETTINGS.pomodoroSound,
    clipboardAutoClearOnQuit:
      typeof src.clipboardAutoClearOnQuit === 'boolean'
        ? src.clipboardAutoClearOnQuit
        : DEFAULT_APP_SETTINGS.clipboardAutoClearOnQuit,
    ignoreSnippingTool:
      typeof src.ignoreSnippingTool === 'boolean'
        ? src.ignoreSnippingTool
        : DEFAULT_APP_SETTINGS.ignoreSnippingTool,
    hideDuringSnipping:
      typeof src.hideDuringSnipping === 'boolean'
        ? src.hideDuringSnipping
        : DEFAULT_APP_SETTINGS.hideDuringSnipping,
    excludeFromCapture:
      typeof src.excludeFromCapture === 'boolean'
        ? src.excludeFromCapture
        : DEFAULT_APP_SETTINGS.excludeFromCapture,
    showIdleLyrics:
      typeof src.showIdleLyrics === 'boolean'
        ? src.showIdleLyrics
        : DEFAULT_APP_SETTINGS.showIdleLyrics,
    romanizeLyrics:
      typeof src.romanizeLyrics === 'boolean'
        ? src.romanizeLyrics
        : DEFAULT_APP_SETTINGS.romanizeLyrics
  }
}

export function getAppSettings() {
  return sanitizeAppSettings(readRawSettingsFile())
}

export function broadcastSettingsChanged(sanitizedSettings) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win && !win.isDestroyed() && win.webContents) {
      try {
        win.webContents.send('settings:changed', sanitizedSettings)
      } catch {}
    }
  }
}

export function updateAppSettings(patch = {}) {
  const existingRaw = readRawSettingsFile()
  const current = sanitizeAppSettings(existingRaw)

  const mergedCandidate = {
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {}),
    enabledModules:
      patch && patch.enabledModules && typeof patch.enabledModules === 'object'
        ? { ...current.enabledModules, ...patch.enabledModules }
        : current.enabledModules
  }

  const next = sanitizeAppSettings(mergedCandidate)

  // Keep embedded milu_pomodoro_settings notification flags synchronized if stored on disk
  const nextRaw = {
    ...existingRaw,
    ...next
  }
  if (nextRaw.milu_pomodoro_settings && typeof nextRaw.milu_pomodoro_settings === 'object') {
    nextRaw.milu_pomodoro_settings = {
      ...nextRaw.milu_pomodoro_settings,
      notificationsEnabled: next.pomodoroNotifications,
      soundEnabled: next.pomodoroSound
    }
  }

  writeRawSettingsFile(nextRaw)
  broadcastSettingsChanged(next)
  return next
}

export function resetAppSettingsToDefaults() {
  const existingRaw = readRawSettingsFile()
  // Preserve non-preference module records (never silently delete user data)
  const nextRaw = {
    ...existingRaw,
    ...DEFAULT_APP_SETTINGS,
    enabledModules: { ...DEFAULT_APP_SETTINGS.enabledModules }
  }
  if (nextRaw.milu_pomodoro_settings && typeof nextRaw.milu_pomodoro_settings === 'object') {
    nextRaw.milu_pomodoro_settings = {
      ...nextRaw.milu_pomodoro_settings,
      notificationsEnabled: DEFAULT_APP_SETTINGS.pomodoroNotifications,
      soundEnabled: DEFAULT_APP_SETTINGS.pomodoroSound
    }
  }
  const sanitized = sanitizeAppSettings(nextRaw)
  writeRawSettingsFile(nextRaw)
  broadcastSettingsChanged(sanitized)
  return sanitized
}
