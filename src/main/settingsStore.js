import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { app, BrowserWindow } from 'electron'
import { bootLog } from './bootLog.js'

const execFileAsync = promisify(execFile)

const WIN_STARTUP_TASK_NAME = 'MiluStartup'
const WIN_RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const WIN_RUN_VALUE = 'Milu'
const LEGACY_RUN_VALUES = ['Milu', 'com.milu.productivityisland', 'electron.app.Milu']

let cachedRawSettings = null
let cachedSanitizedSettings = null

const settingsChangeListeners = new Set()

export function onAppSettingsChanged(listener) {
  if (typeof listener !== 'function') return () => {}
  settingsChangeListeners.add(listener)
  return () => settingsChangeListeners.delete(listener)
}

export const MODULE_IDS = [
  'music',
  'pomodoro',
  'todo',
  'water',
  'shelf',
  'converter',
  'clipboard',
  'system',
  'weather',
  'calendar',
  'notifications'
]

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
    converter: true,
    clipboard: false,
    system: false,
    weather: false,
    calendar: false,
    notifications: true
  },
  hoverToExpand: true,
  alwaysOnTop: true,
  companionEnabled: true,
  companionAnimations: true,
  companionExpressive: true,
  companionMediaAnimations: {
    groove: true,
    headphones: true
  },
  notificationsEnabled: true,
  pomodoroNotifications: true,
  pomodoroSound: true,
  clipboardAutoClearOnQuit: false,
  toggleHotkey: 'Alt+M',
  ignoreSnippingTool: true,
  hideDuringSnipping: true,
  excludeFromCapture: false,
  showIdleLyrics: true,
  romanizeLyrics: true,
  openAtLogin: true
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

function normalizeToggleHotkey(val, fallback) {
  if (typeof val !== 'string') return fallback
  const trimmed = val.trim().slice(0, 64)
  if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'off') {
    return ''
  }
  return trimmed
}

export function getSettingsFilePath() {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function readRawSettingsFile() {
  if (cachedRawSettings !== null) {
    return cachedRawSettings
  }
  try {
    const filePath = getSettingsFilePath()
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        cachedRawSettings = parsed
        return parsed
      }
    }
  } catch (err) {
    console.error('[SettingsStore] Failed to read settings.json (using defaults):', err)
  }
  cachedRawSettings = {}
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
    cachedRawSettings = data && typeof data === 'object' ? data : {}
    cachedSanitizedSettings = sanitizeAppSettings(cachedRawSettings)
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

  const rawMediaAnims =
    src.companionMediaAnimations && typeof src.companionMediaAnimations === 'object'
      ? src.companionMediaAnimations
      : {}
  const companionMediaAnimations = {
    groove:
      typeof rawMediaAnims.groove === 'boolean'
        ? rawMediaAnims.groove
        : DEFAULT_APP_SETTINGS.companionMediaAnimations.groove,
    headphones:
      typeof rawMediaAnims.headphones === 'boolean'
        ? rawMediaAnims.headphones
        : DEFAULT_APP_SETTINGS.companionMediaAnimations.headphones
  }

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
    companionExpressive:
      typeof src.companionExpressive === 'boolean'
        ? src.companionExpressive
        : DEFAULT_APP_SETTINGS.companionExpressive,
    companionMediaAnimations,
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
    toggleHotkey: normalizeToggleHotkey(src.toggleHotkey, DEFAULT_APP_SETTINGS.toggleHotkey),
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
        : DEFAULT_APP_SETTINGS.romanizeLyrics,
    openAtLogin:
      typeof src.openAtLogin === 'boolean'
        ? src.openAtLogin
        : typeof src.launchAtStartup === 'boolean'
          ? src.launchAtStartup
          : typeof src.autoStart === 'boolean'
            ? src.autoStart
            : DEFAULT_APP_SETTINGS.openAtLogin
  }
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function getCurrentWindowsUserId() {
  const domain = (process.env.USERDOMAIN || '').trim()
  let user = (process.env.USERNAME || '').trim()
  if (!user) {
    try {
      user = (os.userInfo().username || '').trim()
    } catch {}
  }
  if (!user) return ''
  return domain && !user.includes('\\') ? `${domain}\\${user}` : user
}

function buildStartupTaskXml(execPath, args = '--autostart') {
  const userId = escapeXml(getCurrentWindowsUserId())
  const command = escapeXml(`"${execPath}"`)
  const argumentsText = escapeXml(args)
  const triggerUserBlock = userId ? `\n      <UserId>${userId}</UserId>` : ''
  const principalUserBlock = userId ? `\n      <UserId>${userId}</UserId>` : ''

  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '  <Triggers>',
    '    <LogonTrigger>',
    `      <Enabled>true</Enabled>${triggerUserBlock}`,
    '    </LogonTrigger>',
    '  </Triggers>',
    '  <Principals>',
    '    <Principal id="Author">',
    ...(userId ? [`      <UserId>${userId}</UserId>`] : []),
    '      <LogonType>InteractiveToken</LogonType>',
    '      <RunLevel>LeastPrivilege</RunLevel>',
    '    </Principal>',
    '  </Principals>',
    '  <Settings>',
    '    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>',
    '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '    <AllowHardTerminate>false</AllowHardTerminate>',
    '    <StartWhenAvailable>true</StartWhenAvailable>',
    '    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>',
    '    <AllowStartOnDemand>true</AllowStartOnDemand>',
    '    <Enabled>true</Enabled>',
    '    <Hidden>false</Hidden>',
    '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>',
    '    <Priority>4</Priority>',
    '  </Settings>',
    '  <Actions Context="Author">',
    '    <Exec>',
    `      <Command>${command}</Command>`,
    `      <Arguments>${argumentsText}</Arguments>`,
    '    </Exec>',
    '  </Actions>',
    '</Task>',
    ''
  ].join('\r\n')
}

async function hasMiluStartupTask(expectedExecPath = null) {
  if (process.platform !== 'win32') return false
  try {
    const { stdout } = await execFileAsync(
      'schtasks.exe',
      ['/Query', '/TN', WIN_STARTUP_TASK_NAME, '/XML'],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 }
    )
    if (!stdout || !stdout.includes('<LogonTrigger>')) return false
    if (!stdout.includes('<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>')) {
      return false
    }
    if (!stdout.includes('--autostart')) return false
    if (expectedExecPath && !stdout.toLowerCase().includes(expectedExecPath.toLowerCase())) {
      return false
    }
    return true
  } catch {
    return false
  }
}

async function hasAnyMiluStartupTask() {
  if (process.platform !== 'win32') return false
  try {
    await execFileAsync('schtasks.exe', ['/Query', '/TN', WIN_STARTUP_TASK_NAME], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000
    })
    return true
  } catch {
    return false
  }
}

async function setMiluStartupTask(enable) {
  if (process.platform !== 'win32') return false
  if (enable) {
    const xmlPath = path.join(
      os.tmpdir(),
      `milu-startup-${process.pid}-${Date.now()}.xml`
    )
    try {
      const xml = buildStartupTaskXml(process.execPath, '--autostart')
      await fs.promises.writeFile(xmlPath, '\uFEFF' + xml, 'utf16le')
      await execFileAsync(
        'schtasks.exe',
        ['/Create', '/TN', WIN_STARTUP_TASK_NAME, '/XML', xmlPath, '/F'],
        { encoding: 'utf8', windowsHide: true, timeout: 5000 }
      )
      const verified = await hasMiluStartupTask(process.execPath)
      bootLog(
        'Startup',
        `Scheduled task ${WIN_STARTUP_TASK_NAME} CREATE -> verified=${verified}, execPath=${process.execPath}`
      )
      return verified
    } catch (err) {
      bootLog(
        'Startup',
        `Scheduled task ${WIN_STARTUP_TASK_NAME} CREATE failed: ${err?.message || err}`
      )
      return false
    } finally {
      try {
        await fs.promises.unlink(xmlPath)
      } catch {}
    }
  } else {
    try {
      if (await hasAnyMiluStartupTask()) {
        await execFileAsync(
          'schtasks.exe',
          ['/Delete', '/TN', WIN_STARTUP_TASK_NAME, '/F'],
          { encoding: 'utf8', windowsHide: true, timeout: 4000 }
        )
        bootLog('Startup', `Scheduled task ${WIN_STARTUP_TASK_NAME} DELETE completed`)
      }
      return true
    } catch (err) {
      bootLog(
        'Startup',
        `Scheduled task ${WIN_STARTUP_TASK_NAME} DELETE failed: ${err?.message || err}`
      )
      return false
    }
  }
}

async function hasWindowsRunEntry(expectedExecPath = null) {
  if (process.platform !== 'win32') return false
  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', WIN_RUN_KEY],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 }
    )
    if (!stdout) return false
    const lines = stdout.split(/\r?\n/)
    for (const valueName of LEGACY_RUN_VALUES) {
      const matchedLine = lines.find((line) =>
        new RegExp(`^\\s*${valueName.replace(/\./g, '\\.')}\\s+REG_`, 'i').test(line)
      )
      if (!matchedLine) continue
      if (!expectedExecPath || matchedLine.toLowerCase().includes(expectedExecPath.toLowerCase())) {
        return true
      }
    }
    return false
  } catch {
    return false
  }
}

async function cleanupLegacyWindowsRunEntries() {
  if (process.platform !== 'win32') return
  try {
    app.setLoginItemSettings({
      openAtLogin: false,
      path: process.execPath,
      args: ['--autostart']
    })
  } catch {}

  let existingStdout = ''
  try {
    const res = await execFileAsync('reg.exe', ['query', WIN_RUN_KEY], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000
    })
    existingStdout = res.stdout || ''
  } catch {
    return
  }

  for (const valueName of LEGACY_RUN_VALUES) {
    const hasValue = new RegExp(`^\\s*${valueName.replace(/\./g, '\\.')}\\s+REG_`, 'im').test(
      existingStdout
    )
    if (!hasValue) continue
    try {
      await execFileAsync('reg.exe', ['delete', WIN_RUN_KEY, '/v', valueName, '/f'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000
      })
      bootLog('Startup', `Removed slow/duplicate HKCU\\Run value "${valueName}"`)
    } catch {}
  }
}

async function setWindowsRunEntryFallback(enable) {
  if (process.platform !== 'win32') return false
  try {
    if (enable) {
      const cmdValue = `"${process.execPath}" --autostart`
      await execFileAsync(
        'reg.exe',
        ['add', WIN_RUN_KEY, '/v', WIN_RUN_VALUE, '/t', 'REG_SZ', '/d', cmdValue, '/f'],
        { encoding: 'utf8', windowsHide: true, timeout: 4000 }
      )
      const exists = await hasWindowsRunEntry(process.execPath)
      bootLog('Startup', `reg.exe fallback ADD ${WIN_RUN_VALUE}=${cmdValue} -> exists=${exists}`)
      return exists
    } else {
      await cleanupLegacyWindowsRunEntries()
      return true
    }
  } catch (err) {
    bootLog('Startup', `reg.exe fallback(${enable}) failed: ${err?.message || err}`)
    return false
  }
}

export async function getLoginItemState() {
  const stored = Boolean(getAppSettings().openAtLogin)
  if (process.platform !== 'win32') {
    return { supported: false, isPackaged: app.isPackaged, openAtLogin: stored, executableWillLaunchAtLogin: false }
  }
  if (!app.isPackaged) {
    return { supported: true, isPackaged: false, openAtLogin: stored, executableWillLaunchAtLogin: false }
  }
  try {
    const taskExists = await hasMiluStartupTask(process.execPath)
    const regExists = await hasWindowsRunEntry(process.execPath)
    const loginInfo = app.getLoginItemSettings({
      path: process.execPath,
      args: ['--autostart']
    })
    const osEnabled = Boolean(
      taskExists || loginInfo?.openAtLogin || loginInfo?.executableWillLaunchAtLogin || regExists
    )
    return {
      supported: true,
      isPackaged: true,
      openAtLogin: osEnabled,
      executableWillLaunchAtLogin: Boolean(
        taskExists || loginInfo?.executableWillLaunchAtLogin || regExists
      ),
      hasStartupTask: taskExists,
      hasRunRegistryEntry: regExists,
      storedOpenAtLogin: stored
    }
  } catch (err) {
    bootLog('Startup', `getLoginItemState error: ${err?.message || err}`)
    return { supported: true, isPackaged: true, openAtLogin: stored, executableWillLaunchAtLogin: false }
  }
}

export async function syncOpenAtLogin(enabled) {
  if (process.platform !== 'win32') return null
  const shouldOpen = Boolean(enabled)
  try {
    if (app.isPackaged) {
      if (shouldOpen) {
        // Prefer immediate Windows Logon Scheduled Task (bypasses Explorer's 2-10 min HKCU\Run delay).
        let taskActive = await hasMiluStartupTask(process.execPath)
        if (!taskActive) {
          taskActive = await setMiluStartupTask(true)
        }

        if (taskActive) {
          // Clean up slow/duplicate HKCU\Run entries so Windows does not double-launch or throttle startup.
          await cleanupLegacyWindowsRunEntries()
        } else {
          // Fallback only if Task Scheduler creation failed on a restricted system
          await setWindowsRunEntryFallback(true)
        }

        const regExists = await hasWindowsRunEntry(process.execPath)
        bootLog(
          'Startup',
          `syncOpenAtLogin(true) -> startupTask=${taskActive}, fallbackRegRun=${regExists}, execPath=${process.execPath}`
        )
        return {
          openAtLogin: Boolean(taskActive || regExists),
          executableWillLaunchAtLogin: Boolean(taskActive || regExists),
          hasStartupTask: taskActive,
          hasRunRegistryEntry: regExists
        }
      } else {
        await setMiluStartupTask(false)
        await cleanupLegacyWindowsRunEntries()
        const taskActive = await hasAnyMiluStartupTask()
        const regExists = await hasWindowsRunEntry()
        bootLog(
          'Startup',
          `syncOpenAtLogin(false) -> startupTask=${taskActive}, regRun=${regExists}`
        )
        return {
          openAtLogin: Boolean(taskActive || regExists),
          executableWillLaunchAtLogin: Boolean(taskActive || regExists),
          hasStartupTask: taskActive,
          hasRunRegistryEntry: regExists
        }
      }
    } else {
      bootLog('Startup', `Dev mode: skipping startup registration (${shouldOpen})`)
      return {
        openAtLogin: shouldOpen,
        executableWillLaunchAtLogin: false,
        hasStartupTask: false,
        hasRunRegistryEntry: false
      }
    }
  } catch (err) {
    bootLog('Startup', `Failed to update login item settings: ${err?.stack || err}`)
    console.warn('[Settings] Failed to update login item settings:', err)
    return null
  }
}

export function getAppSettings() {
  if (cachedSanitizedSettings === null) {
    cachedSanitizedSettings = sanitizeAppSettings(readRawSettingsFile())
  }
  return cachedSanitizedSettings
}

export function broadcastSettingsChanged(sanitizedSettings) {
  for (const listener of settingsChangeListeners) {
    try {
      listener(sanitizedSettings)
    } catch {}
  }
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

  const normalizedPatch = patch && typeof patch === 'object' ? { ...patch } : {}
  if (typeof normalizedPatch.openAtLogin !== 'boolean') {
    if (typeof normalizedPatch.launchAtStartup === 'boolean') {
      normalizedPatch.openAtLogin = normalizedPatch.launchAtStartup
    } else if (typeof normalizedPatch.autoStart === 'boolean') {
      normalizedPatch.openAtLogin = normalizedPatch.autoStart
    }
  }
  delete normalizedPatch.launchAtStartup
  delete normalizedPatch.autoStart

  const mergedCandidate = {
    ...current,
    ...normalizedPatch,
    enabledModules:
      normalizedPatch.enabledModules && typeof normalizedPatch.enabledModules === 'object'
        ? { ...current.enabledModules, ...normalizedPatch.enabledModules }
        : current.enabledModules,
    companionMediaAnimations:
      normalizedPatch.companionMediaAnimations &&
      typeof normalizedPatch.companionMediaAnimations === 'object'
        ? {
            ...current.companionMediaAnimations,
            ...normalizedPatch.companionMediaAnimations
          }
        : current.companionMediaAnimations
  }

  const next = sanitizeAppSettings(mergedCandidate)

  // Keep embedded milu_pomodoro_settings notification flags synchronized if stored on disk
  const nextRaw = {
    ...existingRaw,
    ...next
  }
  delete nextRaw.launchAtStartup
  delete nextRaw.autoStart

  if (nextRaw.milu_pomodoro_settings && typeof nextRaw.milu_pomodoro_settings === 'object') {
    nextRaw.milu_pomodoro_settings = {
      ...nextRaw.milu_pomodoro_settings,
      notificationsEnabled: next.pomodoroNotifications,
      soundEnabled: next.pomodoroSound
    }
  }

  writeRawSettingsFile(nextRaw)
  if (typeof normalizedPatch.openAtLogin === 'boolean') {
    void syncOpenAtLogin(normalizedPatch.openAtLogin).catch(() => {})
  }
  broadcastSettingsChanged(next)
  return next
}

export function resetAppSettingsToDefaults() {
  const existingRaw = readRawSettingsFile()
  // Preserve non-preference module records (never silently delete user data)
  const nextRaw = {
    ...existingRaw,
    ...DEFAULT_APP_SETTINGS,
    enabledModules: { ...DEFAULT_APP_SETTINGS.enabledModules },
    companionMediaAnimations: { ...DEFAULT_APP_SETTINGS.companionMediaAnimations }
  }
  delete nextRaw.launchAtStartup
  delete nextRaw.autoStart
  if (nextRaw.milu_pomodoro_settings && typeof nextRaw.milu_pomodoro_settings === 'object') {
    nextRaw.milu_pomodoro_settings = {
      ...nextRaw.milu_pomodoro_settings,
      notificationsEnabled: DEFAULT_APP_SETTINGS.pomodoroNotifications,
      soundEnabled: DEFAULT_APP_SETTINGS.pomodoroSound
    }
  }
  const sanitized = sanitizeAppSettings(nextRaw)
  writeRawSettingsFile(nextRaw)
  void syncOpenAtLogin(DEFAULT_APP_SETTINGS.openAtLogin).catch(() => {})
  broadcastSettingsChanged(sanitized)
  return sanitized
}
