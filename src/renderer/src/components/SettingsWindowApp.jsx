import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Palette,
  LayoutGrid,
  PanelTop,
  Sparkles,
  Bell,
  HardDrive,
  Info,
  RotateCcw,
  CheckCircle2,
  ShieldCheck,
  Send,
  Trash2,
  Check,
  Keyboard
} from 'lucide-react'
import CompanionEyes, { isValidHex } from './CompanionEyes.jsx'
import miluLogoUrl from '../assets/icon.png'
import {
  MODULES_REGISTRY,
  ACCENT_PRESETS,
  EYE_COLOR_PRESETS,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_EYE_COLOR,
  DEFAULT_ENABLED_MODULES,
  applyAccentCssVars
} from '../config/modulesRegistry.js'

const SECTIONS = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'modules', label: 'Modules', icon: LayoutGrid },
  { id: 'island', label: 'Island & Behaviour', icon: PanelTop },
  { id: 'companion', label: 'Companion', icon: Sparkles },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'data', label: 'Data & Storage', icon: HardDrive },
  { id: 'about', label: 'About Milu', icon: Info }
]

const DEFAULT_SETTINGS = {
  appearanceMode: 'subtle',
  accentColor: DEFAULT_ACCENT_COLOR,
  eyeColor: DEFAULT_EYE_COLOR,
  auroraEnabled: true,
  enabledModules: { ...DEFAULT_ENABLED_MODULES },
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
  openAtLogin: false
}

function ToggleSwitch({ checked, onChange, disabled = false, label, testId }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked)
      }}
      style={
        checked
          ? {
              backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.30)',
              borderColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.55)'
            }
          : undefined
      }
      className={`relative inline-flex items-center h-[22px] w-[40px] shrink-0 rounded-full border transition-colors duration-150 focus:outline-none ${
        checked ? '' : 'bg-white/[0.08] border-white/[0.14]'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        style={
          checked
            ? { backgroundColor: 'var(--milu-accent, #38bdf8)' }
            : undefined
        }
        className={`inline-block w-[16px] h-[16px] rounded-full shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-[20px]' : 'translate-x-[2px] bg-[#9CA3AF]'
        }`}
      />
    </button>
  )
}

function SettingRow({ title, description, children, dimmed = false }) {
  return (
    <div
      className={`flex items-center justify-between gap-6 px-4 py-3.5 transition-opacity ${
        dimmed ? 'opacity-50' : ''
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[#E5E7EB] leading-snug">{title}</div>
        {description && (
          <div className="text-[11.5px] text-[#9CA3AF] leading-relaxed mt-0.5">{description}</div>
        )}
      </div>
      <div className="shrink-0 flex items-center">{children}</div>
    </div>
  )
}

function readLocalModuleStats() {
  let tasksCount = 0
  let waterIntakeMl = 0
  let waterGoalMl = 2000
  let shelfCount = 0

  try {
    const rawTodos = localStorage.getItem('milu_todos')
    if (rawTodos) {
      const parsed = JSON.parse(rawTodos)
      if (Array.isArray(parsed)) tasksCount = parsed.length
    }
  } catch {}

  try {
    const rawWater = localStorage.getItem('milu_water_state')
    if (rawWater) {
      const parsed = JSON.parse(rawWater)
      if (parsed && typeof parsed === 'object') {
        waterIntakeMl = Number(parsed.intakeMl) || 0
        waterGoalMl = Number(parsed.goalMl) || 2000
      }
    }
  } catch {}

  try {
    const rawShelf = localStorage.getItem('milu_shelf_files')
    if (rawShelf) {
      const parsed = JSON.parse(rawShelf)
      if (Array.isArray(parsed)) shelfCount = parsed.length
    }
  } catch {}

  return { tasksCount, waterIntakeMl, waterGoalMl, shelfCount }
}

function IslandAppearancePreview({ settings }) {
  const isGradient = settings.appearanceMode === 'gradient'
  return (
    <div className="relative rounded-2xl bg-[#07080B] border border-white/[0.07] overflow-hidden px-6 pt-0 pb-5 flex flex-col items-center">
      {/* Subtle desktop top-edge bar simulation */}
      <div className="w-full flex justify-center">
        <div className="relative w-[240px] h-[52px] bg-black rounded-b-[22px] border-x border-b border-white/[0.10] shadow-[0_12px_28px_rgba(0,0,0,0.85)] overflow-hidden flex items-center justify-center">
          {/* Bottom glow preview */}
          {isGradient ? (
            <>
              <div className="absolute inset-x-0 bottom-0 h-8 bg-[linear-gradient(to_top,rgba(30,27,75,0.6),rgba(59,7,100,0.25)_50%,transparent)] pointer-events-none" />
              <div className="absolute inset-x-3 bottom-0 h-[2px] blur-[0.5px] bg-[linear-gradient(to_right,transparent,rgba(103,232,249,0.85)_28%,rgba(96,165,250,0.9)_50%,rgba(192,132,252,0.85)_72%,transparent)] pointer-events-none" />
            </>
          ) : (
            <div
              className="absolute inset-x-4 bottom-0 h-[1.5px] blur-[0.5px] pointer-events-none"
              style={{
                background:
                  'linear-gradient(to right, transparent, rgba(var(--milu-accent-rgb, 56, 189, 248), 0.55), rgba(59,130,246,0.35), transparent)'
              }}
            />
          )}

          {/* Optional compact aurora wash */}
          {settings.auroraEnabled && (
            <div
              className="absolute inset-x-0 bottom-0 h-5 opacity-70 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 22% 100%, rgba(6,182,212,0.72), transparent 62%), radial-gradient(circle at 50% 100%, rgba(79,70,229,0.72), transparent 62%), radial-gradient(circle at 78% 100%, rgba(217,70,239,0.72), transparent 62%)'
              }}
            />
          )}

          {/* Live Companion Eyes or Minimal Indicator */}
          <div className="relative z-10">
            {settings.companionEnabled ? (
              <CompanionEyes
                isAwake={true}
                color={settings.eyeColor}
                isPaused={!settings.companionAnimations}
                enableExpressiveAnimations={settings.companionExpressive !== false}
              />
            ) : (
              <div
                className="w-7 h-[3px] rounded-full opacity-50"
                style={{ backgroundColor: 'var(--milu-accent, #38bdf8)' }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Caption showing live preview state */}
      <div className="mt-3.5 flex items-center gap-3 text-[11px] text-[#9CA3AF]">
        <span>Live Island Preview</span>
        <span className="text-white/20">·</span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: settings.accentColor }}
          />
          <span className="text-[#D4D4D8]">
            {isGradient ? 'Blue-Purple Gradient' : 'Subtle Glow'}
          </span>
        </span>
      </div>
    </div>
  )
}

class SettingsErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[SettingsWindow] Render Error:', error, info?.componentStack || '')
  }

  render() {
    if (this.state.error) {
      return (
        <div
          data-testid="settings-error-boundary"
          className="w-screen h-screen bg-[#0A0B0E] text-[#E5E7EB] flex flex-col items-center justify-center p-8 text-center select-none"
        >
          <div className="max-w-md rounded-2xl bg-white/[0.04] border border-white/[0.10] p-6 space-y-4">
            <h2 className="text-[16px] font-semibold text-white">Milu Settings encountered an error</h2>
            <p className="text-[12px] text-rose-300 font-mono break-words">
              {String(this.state.error?.message || this.state.error || 'Unknown error')}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-[12px] font-medium text-sky-200 transition-colors cursor-pointer"
            >
              Reload Settings
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function eventToElectronAccelerator(e) {
  if (!e) return { kind: 'ignore' }
  const code = e.code || ''
  const key = e.key || ''

  if (key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    return { kind: 'cancel' }
  }
  if (
    ['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(key) ||
    /^(Control|Shift|Alt|Meta)(Left|Right)?$/.test(code)
  ) {
    return { kind: 'modifier-only' }
  }

  let baseKey = ''
  if (/^Key[A-Z]$/.test(code)) {
    baseKey = code.slice(3)
  } else if (/^Digit[0-9]$/.test(code)) {
    baseKey = code.slice(5)
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    baseKey = code
  } else {
    const codeMap = {
      Space: 'Space',
      Tab: 'Tab',
      Enter: 'Enter',
      Backspace: 'Backspace',
      Delete: 'Delete',
      Insert: 'Insert',
      Home: 'Home',
      End: 'End',
      PageUp: 'PageUp',
      PageDown: 'PageDown',
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      Minus: '-',
      Equal: '=',
      BracketLeft: '[',
      BracketRight: ']',
      Backslash: '\\',
      Semicolon: ';',
      Quote: "'",
      Comma: ',',
      Period: '.',
      Slash: '/',
      Backquote: '`'
    }
    baseKey = codeMap[code] || (key.length === 1 ? key.toUpperCase() : '')
  }

  if (!baseKey) return { kind: 'invalid' }

  const isFnKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(baseKey)
  const hasModifier = e.ctrlKey || e.altKey || e.shiftKey || e.metaKey
  if (!hasModifier && !isFnKey) {
    return { kind: 'need-modifier' }
  }

  const parts = []
  if (e.ctrlKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  if (e.metaKey) parts.push('Super')
  parts.push(baseKey)
  return { kind: 'valid', accelerator: parts.join('+') }
}

function mergeSettingsWithDefaults(incoming) {
  if (!incoming || typeof incoming !== 'object') return DEFAULT_SETTINGS
  return {
    ...DEFAULT_SETTINGS,
    ...incoming,
    accentColor: incoming.accentColor || DEFAULT_ACCENT_COLOR,
    eyeColor: incoming.eyeColor || DEFAULT_EYE_COLOR,
    enabledModules: {
      ...DEFAULT_ENABLED_MODULES,
      ...(incoming.enabledModules && typeof incoming.enabledModules === 'object'
        ? incoming.enabledModules
        : {})
    },
    companionMediaAnimations: {
      groove: incoming?.companionMediaAnimations?.groove ?? true,
      headphones: incoming?.companionMediaAnimations?.headphones ?? true
    }
  }
}

function SettingsWindowAppInner() {
  const [activeSection, setActiveSection] = useState(() => {
    const param = new URLSearchParams(window.location.search).get('section')
    return SECTIONS.some((s) => s.id === param) ? param : 'appearance'
  })
  const [settings, setSettings] = useState(() => {
    try {
      const synced = window.api?.settings?.getSync?.()
      if (synced && typeof synced === 'object') {
        return mergeSettingsWithDefaults(synced)
      }
    } catch {}
    return DEFAULT_SETTINGS
  })

  const [accentHexInput, setAccentHexInput] = useState(settings.accentColor)
  const [eyeHexInput, setEyeHexInput] = useState(settings.eyeColor)
  const [appInfo, setAppInfo] = useState({
    name: 'Milu',
    version: '0.1.0',
    description: 'Milu - Windows Productivity Island',
    author: 'Milu Team',
    platform: 'win32',
    arch: 'x64',
    electronVersion: ''
  })
  const [storageInfo, setStorageInfo] = useState({
    settingsFileName: 'settings.json',
    settingsFileBytes: 0,
    storageMode: 'local-only'
  })
  const [localStats, setLocalStats] = useState(() => readLocalModuleStats())
  const [toast, setToast] = useState(null) // { text, tone }
  const [confirmAction, setConfirmAction] = useState(null) // 'reset-prefs' | 'clear-todo' | 'clear-water' | 'clear-shelf' | 'clear-pomodoro' | null
  const [isRecordingHotkey, setIsRecordingHotkey] = useState(false)
  const [hotkeyStatus, setHotkeyStatus] = useState({ registered: true, error: '' })
  const lastNonEmptyHotkeyRef = useRef(settings.toggleHotkey || 'Alt+M')
  if (settings.toggleHotkey) {
    lastNonEmptyHotkeyRef.current = settings.toggleHotkey
  }
  const [companionPreviewTrigger, setCompanionPreviewTrigger] = useState(null)
  const previewIndexRef = useRef(0)
  const previewSeqRef = useRef(0)

  const handlePreviewCompanionExpression = useCallback(() => {
    const EXPRESSIONS = ['happy', 'curious', 'wink', 'excited', 'glanceDown', 'sleepy', 'wakeBounce']
    const type = EXPRESSIONS[previewIndexRef.current % EXPRESSIONS.length]
    previewIndexRef.current += 1
    previewSeqRef.current += 1
    setCompanionPreviewTrigger({ type, id: previewSeqRef.current })
  }, [])

  const toastTimerRef = useRef(null)

  const showToast = useCallback((text, tone = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ text, tone })
    toastTimerRef.current = setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 2400)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Apply accent CSS variables immediately inside Settings window too
  useEffect(() => {
    applyAccentCssVars(settings.accentColor)
    setAccentHexInput(settings.accentColor)
  }, [settings.accentColor])

  useEffect(() => {
    setEyeHexInput(settings.eyeColor)
  }, [settings.eyeColor])

  // Subscribe to settings broadcasts, section navigation, and initial async metadata
  useEffect(() => {
    window.api?.app?.getInfo?.().then((info) => {
      if (info) setAppInfo((prev) => ({ ...prev, ...info }))
    }).catch(() => {})

    window.api?.settings?.getAll?.().then((all) => {
      if (all && typeof all === 'object') setSettings(mergeSettingsWithDefaults(all))
    }).catch(() => {})

    window.api?.settings?.getLoginItemState?.().then((loginState) => {
      if (loginState?.isPackaged && typeof loginState.openAtLogin === 'boolean') {
        setSettings((prev) =>
          prev.openAtLogin === loginState.openAtLogin
            ? prev
            : { ...prev, openAtLogin: loginState.openAtLogin }
        )
      }
    }).catch(() => {})

    window.api?.settings?.getStorageInfo?.().then((info) => {
      if (info) setStorageInfo(info)
    }).catch(() => {})

    window.api?.settings?.getHotkeyStatus?.().then((st) => {
      if (st && typeof st === 'object') setHotkeyStatus(st)
    }).catch(() => {})

    const unsubChanged = window.api?.settings?.onChanged?.((next) => {
      if (next && typeof next === 'object') {
        setSettings(mergeSettingsWithDefaults(next))
      }
    })
    const unsubNav = window.api?.settings?.onNavigateSection?.((section) => {
      if (SECTIONS.some((s) => s.id === section)) {
        setActiveSection(section)
      }
    })

    const refreshStats = () => {
      setLocalStats(readLocalModuleStats())
      window.api?.settings?.getStorageInfo?.().then((info) => {
        if (info) setStorageInfo(info)
      }).catch(() => {})
      window.api?.settings?.getLoginItemState?.().then((loginState) => {
        if (loginState?.isPackaged && typeof loginState.openAtLogin === 'boolean') {
          setSettings((prev) =>
            prev.openAtLogin === loginState.openAtLogin
              ? prev
              : { ...prev, openAtLogin: loginState.openAtLogin }
          )
        }
      }).catch(() => {})
    }
    window.addEventListener('focus', refreshStats)

    return () => {
      unsubChanged?.()
      unsubNav?.()
      window.removeEventListener('focus', refreshStats)
    }
  }, [])

  useEffect(() => {
    if (activeSection === 'data') {
      setLocalStats(readLocalModuleStats())
      window.api?.settings?.getStorageInfo?.().then((info) => {
        if (info) setStorageInfo(info)
      }).catch(() => {})
    }
    setConfirmAction(null)
  }, [activeSection])

  const patchSettings = useCallback(async (patch) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      enabledModules: patch.enabledModules
        ? { ...prev.enabledModules, ...patch.enabledModules }
        : prev.enabledModules,
      companionMediaAnimations: patch.companionMediaAnimations
        ? { ...(prev.companionMediaAnimations || {}), ...patch.companionMediaAnimations }
        : prev.companionMediaAnimations
    }))
    try {
      const res = await window.api?.settings?.update?.(patch)
      if (res?.settings) {
        setSettings(mergeSettingsWithDefaults(res.settings))
      }
      if ('toggleHotkey' in (patch || {})) {
        const st = await window.api?.settings?.getHotkeyStatus?.()
        if (st && typeof st === 'object') {
          setHotkeyStatus(st)
          if (res?.settings?.toggleHotkey && st.ok === false && st.error) {
            showToast(st.error, 'warn')
          }
        }
      }
    } catch (err) {
      console.error('Failed to update setting:', err)
    }
  }, [showToast])

  // Global Hotkey Recorder lifecycle
  useEffect(() => {
    if (!isRecordingHotkey) return undefined
    void window.api?.settings?.pauseHotkey?.()

    const stopRecording = () => {
      setIsRecordingHotkey(false)
      void window.api?.settings?.resumeHotkey?.()
    }

    const onKeyDown = (e) => {
      e.preventDefault()
      e.stopPropagation()
      const parsed = eventToElectronAccelerator(e)
      if (parsed.kind === 'modifier-only') return
      if (parsed.kind === 'cancel') {
        stopRecording()
        return
      }
      if (parsed.kind === 'need-modifier') {
        showToast('Include Ctrl, Alt, or Shift (or use F1-F24)', 'warn')
        return
      }
      if (parsed.kind === 'valid' && parsed.accelerator) {
        lastNonEmptyHotkeyRef.current = parsed.accelerator
        setIsRecordingHotkey(false)
        void window.api?.settings?.resumeHotkey?.()
        void patchSettings({ toggleHotkey: parsed.accelerator })
      }
    }

    const onWindowBlur = () => stopRecording()

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onWindowBlur)
      void window.api?.settings?.resumeHotkey?.()
    }
  }, [isRecordingHotkey, patchSettings, showToast])

  const enabledCount = MODULES_REGISTRY.filter(
    (m) => settings.enabledModules?.[m.id] === true
  ).length

  const handleToggleModule = (moduleId, nextEnabled) => {
    if (!nextEnabled && enabledCount <= 1) {
      showToast('At least one module must remain enabled', 'warn')
      return
    }
    patchSettings({
      enabledModules: {
        ...settings.enabledModules,
        [moduleId]: nextEnabled
      }
    })
  }

  const handleAccentHexChange = (e) => {
    const val = e.target.value
    setAccentHexInput(val)
    if (isValidHex(val)) {
      const formatted = val.startsWith('#') ? val : `#${val}`
      patchSettings({ accentColor: formatted })
    }
  }

  const handleEyeHexChange = (e) => {
    const val = e.target.value
    setEyeHexInput(val)
    if (isValidHex(val)) {
      const formatted = val.startsWith('#') ? val : `#${val}`
      patchSettings({ eyeColor: formatted })
    }
  }

  const handleSendTestNotification = async () => {
    if (!settings.notificationsEnabled) {
      showToast('Enable Milu Notifications first', 'warn')
      return
    }
    try {
      const res = await window.api?.notification?.show?.({
        title: 'Milu Notifications',
        body: 'Desktop notifications are working.',
        silent: !settings.pomodoroSound
      })
      if (res?.success) {
        showToast('Test notification sent', 'info')
      } else {
        showToast('Notifications are disabled or unsupported', 'warn')
      }
    } catch {
      showToast('Could not send notification', 'warn')
    }
  }

  const handleResetPreferences = async () => {
    try {
      const res = await window.api?.settings?.resetDefaults?.()
      if (res?.settings) {
        setSettings(mergeSettingsWithDefaults(res.settings))
      }
      setConfirmAction(null)
      showToast('Preferences reset to defaults · user data preserved', 'info')
    } catch {
      showToast('Could not reset preferences', 'warn')
    }
  }

  const handleClearModuleData = async (moduleId, label) => {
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
      }
      await window.api?.settings?.clearModuleData?.(moduleId)
      setLocalStats(readLocalModuleStats())
      window.api?.settings?.getStorageInfo?.().then((info) => {
        if (info) setStorageInfo(info)
      }).catch(() => {})
      setConfirmAction(null)
      showToast(
        moduleId === 'shelf'
          ? 'File Shelf references cleared · original files untouched'
          : moduleId === 'clipboard'
            ? 'Clipboard history cleared'
            : `${label} data cleared`,
        'info'
      )
    } catch {
      showToast(`Could not clear ${label} data`, 'warn')
    }
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'appearance':
        return (
          <div data-testid="settings-section-appearance" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                Appearance
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Customize Milu's island surface, accent colour, and companion lighting.
              </p>
            </div>

            <IslandAppearancePreview settings={settings} />

            {/* Island Theme */}
            <div className="space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">
                Island Theme
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="theme-option-subtle"
                  onClick={() => patchSettings({ appearanceMode: 'subtle' })}
                  style={
                    settings.appearanceMode === 'subtle'
                      ? {
                          borderColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.55)',
                          backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.08)'
                        }
                      : undefined
                  }
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    settings.appearanceMode === 'subtle'
                      ? ''
                      : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.045]'
                  }`}
                >
                  <div className="w-full h-10 rounded-lg bg-black border border-white/[0.09] relative overflow-hidden mb-2.5 flex items-end justify-center">
                    <div
                      className="w-3/4 h-[2px] blur-[0.5px]"
                      style={{
                        background:
                          'linear-gradient(to right, transparent, rgba(var(--milu-accent-rgb, 56, 189, 248), 0.55), transparent)'
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#E5E7EB]">Subtle Glow</span>
                    {settings.appearanceMode === 'subtle' && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: 'var(--milu-accent, #38bdf8)' }}
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    Pure black with a restrained bottom glow (Default).
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="theme-option-gradient"
                  onClick={() => patchSettings({ appearanceMode: 'gradient' })}
                  style={
                    settings.appearanceMode === 'gradient'
                      ? {
                          borderColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.55)',
                          backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.08)'
                        }
                      : undefined
                  }
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    settings.appearanceMode === 'gradient'
                      ? ''
                      : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.045]'
                  }`}
                >
                  <div className="w-full h-10 rounded-lg bg-black border border-white/[0.09] relative overflow-hidden mb-2.5 flex items-end">
                    <div className="w-full h-6 bg-[linear-gradient(to_top,rgba(30,27,75,0.75),rgba(59,7,100,0.35)_50%,transparent)]" />
                    <div className="absolute inset-x-2 bottom-0 h-[2px] bg-[linear-gradient(to_right,transparent,#67e8f9_28%,#60a5fa_50%,#c084fc_72%,transparent)]" />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#E5E7EB]">
                      Blue-Purple Gradient
                    </span>
                    {settings.appearanceMode === 'gradient' && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: 'var(--milu-accent, #38bdf8)' }}
                      />
                    )}
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    Pure black with a stronger luminous bottom gradient.
                  </p>
                </button>
              </div>
            </div>

            {/* Accent & Eye Colours */}
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              {/* Accent Colour */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[13px] font-medium text-[#E5E7EB]">Accent Colour</div>
                    <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                      Applies to active navbar indicators, subtle island glow, and Settings controls.
                    </div>
                  </div>
                  {(settings.accentColor || DEFAULT_ACCENT_COLOR).toLowerCase() !== DEFAULT_ACCENT_COLOR && (
                    <button
                      type="button"
                      onClick={() => patchSettings({ accentColor: DEFAULT_ACCENT_COLOR })}
                      className="text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    {ACCENT_PRESETS.map((preset) => {
                      const active =
                        (settings.accentColor || DEFAULT_ACCENT_COLOR).toLowerCase() === preset.hex.toLowerCase()
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          data-testid={`accent-preset-${preset.hex.slice(1)}`}
                          title={preset.name}
                          onClick={() => patchSettings({ accentColor: preset.hex })}
                          className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                            active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111318] scale-105' : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      )
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="relative flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 hover:border-white/25 cursor-pointer text-[11px] text-[#D4D4D8]">
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: settings.accentColor }}
                      />
                      <span>Pick</span>
                      <input
                        type="color"
                        value={isValidHex(settings.accentColor) ? settings.accentColor : DEFAULT_ACCENT_COLOR}
                        onChange={(e) => patchSettings({ accentColor: e.target.value })}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </label>

                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/50 border border-white/10 w-[96px]">
                      <span className="text-[11px] text-[#7A7A80] font-mono">#</span>
                      <input
                        type="text"
                        data-testid="accent-hex-input"
                        value={accentHexInput.replace('#', '')}
                        onChange={handleAccentHexChange}
                        maxLength={7}
                        placeholder="38bdf8"
                        className="w-full bg-transparent text-[11px] font-mono text-[#E5E7EB] focus:outline-none uppercase select-text"
                      />
                      {isValidHex(accentHexInput) && (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Companion Eye Colour */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[13px] font-medium text-[#E5E7EB]">
                      Companion Eye Colour
                    </div>
                    <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                      Updates Milu's companion eyes and Music turntable rim accent live.
                    </div>
                  </div>
                  {(settings.eyeColor || DEFAULT_EYE_COLOR).toLowerCase() !== DEFAULT_EYE_COLOR && (
                    <button
                      type="button"
                      onClick={() => patchSettings({ eyeColor: DEFAULT_EYE_COLOR })}
                      className="text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    {EYE_COLOR_PRESETS.map((preset) => {
                      const active = (settings.eyeColor || DEFAULT_EYE_COLOR).toLowerCase() === preset.hex.toLowerCase()
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          data-testid={`eye-preset-${preset.hex.slice(1)}`}
                          title={preset.name}
                          onClick={() => patchSettings({ eyeColor: preset.hex })}
                          className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                            active ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111318] scale-105' : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      )
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="relative flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 hover:border-white/25 cursor-pointer text-[11px] text-[#D4D4D8]">
                      <span
                        className="w-3.5 h-3.5 rounded-sm border border-white/20"
                        style={{ backgroundColor: settings.eyeColor }}
                      />
                      <span>Pick</span>
                      <input
                        type="color"
                        value={isValidHex(settings.eyeColor) ? settings.eyeColor : DEFAULT_EYE_COLOR}
                        onChange={(e) => patchSettings({ eyeColor: e.target.value })}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </label>

                    <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/50 border border-white/10 w-[96px]">
                      <span className="text-[11px] text-[#7A7A80] font-mono">#</span>
                      <input
                        type="text"
                        data-testid="eye-hex-input"
                        value={eyeHexInput.replace('#', '')}
                        onChange={handleEyeHexChange}
                        maxLength={7}
                        placeholder="38bdf8"
                        className="w-full bg-transparent text-[11px] font-mono text-[#E5E7EB] focus:outline-none uppercase select-text"
                      />
                      {isValidHex(eyeHexInput) && (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Ambient Aurora */}
              <SettingRow
                title="Ambient Aurora Lighting"
                description="Subtle animated cyan-to-violet glow along the bottom edge of the compact island."
              >
                <ToggleSwitch
                  checked={settings.auroraEnabled}
                  onChange={(val) => patchSettings({ auroraEnabled: val })}
                  label="Ambient Aurora Lighting"
                  testId="toggle-aurora"
                />
              </SettingRow>
            </div>
          </div>
        )

      case 'modules':
        return (
          <div data-testid="settings-section-modules" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">Modules</h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Choose which modules appear in Milu's navigation bar. Disabling a module hides it
                without deleting any saved data.
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              {MODULES_REGISTRY.map((mod) => {
                const Icon = mod.icon
                const isEnabled = settings.enabledModules?.[mod.id] === true
                const isLastRemaining = isEnabled && enabledCount <= 1

                return (
                  <div
                    key={mod.id}
                    data-testid={`module-row-${mod.id}`}
                    className="flex items-center justify-between gap-4 px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        style={
                          isEnabled
                            ? {
                                backgroundColor:
                                  'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.12)',
                                color: 'var(--milu-accent, #38bdf8)'
                              }
                            : undefined
                        }
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          isEnabled ? '' : 'bg-white/[0.05] text-[#7A7A80]'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-[#E5E7EB]">
                            {mod.label}
                          </span>
                          {isLastRemaining && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-[#9CA3AF]">
                              Required
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#9CA3AF] mt-0.5">{mod.description}</p>
                      </div>
                    </div>

                    <ToggleSwitch
                      checked={isEnabled}
                      disabled={isLastRemaining}
                      onChange={(next) => handleToggleModule(mod.id, next)}
                      label={`Toggle ${mod.label}`}
                      testId={`toggle-module-${mod.id}`}
                    />
                  </div>
                )
              })}
            </div>

            <p className="text-[11.5px] text-[#8E939E]">
              At least one module must remain enabled. Settings stays permanently accessible from
              the navigation bar.
            </p>
          </div>
        )

      case 'island':
        return (
          <div data-testid="settings-section-island" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                Island & Behaviour
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Configure how Milu responds to pointer interaction and window layering.
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              <SettingRow
                title="Hover to Expand"
                description="Automatically expand Milu after briefly resting the cursor on the compact island. When off, click the island to expand."
              >
                <ToggleSwitch
                  checked={settings.hoverToExpand}
                  onChange={(val) => patchSettings({ hoverToExpand: val })}
                  label="Hover to Expand"
                  testId="toggle-hover-expand"
                />
              </SettingRow>

              <SettingRow
                title="Global Toggle Hotkey"
                description={
                  isRecordingHotkey
                    ? 'Press any modifier + key combination (Esc to cancel)...'
                    : settings.toggleHotkey && hotkeyStatus?.ok === false
                      ? hotkeyStatus.error || 'Shortcut could not be registered; try another combination.'
                      : 'Expand or collapse Milu from any app on Windows.'
                }
              >
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="btn-record-hotkey"
                    onClick={() => setIsRecordingHotkey((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-mono transition-colors cursor-pointer ${
                      isRecordingHotkey
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 animate-pulse'
                        : settings.toggleHotkey && hotkeyStatus?.ok === false
                          ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                          : 'bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.12] text-[#E5E7EB]'
                    }`}
                    title="Click to record a new keyboard shortcut"
                  >
                    <Keyboard className="w-3.5 h-3.5 opacity-80" />
                    <span>
                      {isRecordingHotkey
                        ? 'Press keys...'
                        : settings.toggleHotkey || 'Disabled'}
                    </span>
                  </button>

                  {settings.toggleHotkey !== 'Alt+M' && (
                    <button
                      type="button"
                      data-testid="btn-reset-hotkey"
                      onClick={() => {
                        setIsRecordingHotkey(false)
                        lastNonEmptyHotkeyRef.current = 'Alt+M'
                        patchSettings({ toggleHotkey: 'Alt+M' })
                      }}
                      title="Reset shortcut to Alt+M"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] text-[11px] text-[#9CA3AF] hover:text-white transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Alt+M
                    </button>
                  )}

                  <ToggleSwitch
                    checked={Boolean(settings.toggleHotkey)}
                    onChange={(enabled) => {
                      setIsRecordingHotkey(false)
                      patchSettings({
                        toggleHotkey: enabled ? (lastNonEmptyHotkeyRef.current || 'Alt+M') : ''
                      })
                    }}
                    label="Enable Global Toggle Hotkey"
                    testId="toggle-global-hotkey"
                  />
                </div>
              </SettingRow>

              <SettingRow
                title="Always on Top"
                description="Keep Milu floating above standard desktop windows. Genuine fullscreen apps still suppress Milu automatically."
              >
                <ToggleSwitch
                  checked={settings.alwaysOnTop}
                  onChange={(val) => patchSettings({ alwaysOnTop: val })}
                  label="Always on Top"
                  testId="toggle-always-on-top"
                />
              </SettingRow>

              <SettingRow
                title="Launch on Windows Startup"
                description="Automatically start Milu in the background when you sign in to Windows."
              >
                <ToggleSwitch
                  checked={Boolean(settings.openAtLogin)}
                  onChange={(val) => patchSettings({ openAtLogin: val })}
                  label="Launch on Windows Startup"
                  testId="toggle-open-at-login"
                />
              </SettingRow>

              <SettingRow
                title="Island Position"
                description="Milu attaches flush to the top-centre edge of your active display."
              >
                <span className="text-[11.5px] font-medium text-[#D4D4D8] px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/[0.08]">
                  Top-centre (Attached)
                </span>
              </SettingRow>

              <SettingRow
                title="Fullscreen Suppression"
                description="Automatically hides Milu during confirmed fullscreen apps and restores it when returning to the desktop."
              >
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-300 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/20">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Active
                </span>
              </SettingRow>

              <SettingRow
                title="Auto-hide during Snipping Tool"
                description="Temporarily hides Milu while Windows Snipping Tool overlay or screen recorder is active so it never blocks the top-centre snipping bar."
              >
                <ToggleSwitch
                  checked={settings.hideDuringSnipping !== false}
                  onChange={(val) => {
                    patchSettings({ hideDuringSnipping: val })
                    try {
                      window.api?.window?.setHideDuringSnipping?.(val)
                    } catch {}
                  }}
                  label="Auto-hide during Snipping Tool"
                  testId="toggle-hide-during-snipping"
                />
              </SettingRow>

              <SettingRow
                title="Exclude Milu from screenshots"
                description="Prevents Milu from appearing in screen captures, recordings, and window shares (using Windows Content Protection)."
              >
                <ToggleSwitch
                  checked={settings.excludeFromCapture === true}
                  onChange={(val) => {
                    patchSettings({ excludeFromCapture: val })
                    try {
                      window.api?.window?.setContentProtection?.(val)
                    } catch {}
                  }}
                  label="Exclude Milu from screenshots"
                  testId="toggle-exclude-from-capture"
                />
              </SettingRow>

              <SettingRow
                title="Show live lyrics in idle pill"
                description="Display synchronized song lyrics along the compact idle island when music is playing."
              >
                <ToggleSwitch
                  checked={settings.showIdleLyrics !== false}
                  onChange={(val) => patchSettings({ showIdleLyrics: val })}
                  label="Show live lyrics in idle pill"
                  testId="toggle-show-idle-lyrics"
                />
              </SettingRow>

              <SettingRow
                title="Romanize Hindi/Punjabi lyrics (Hinglish)"
                description="Automatically transliterate Devanagari and Gurmukhi lyrics into natural readable English letters."
              >
                <ToggleSwitch
                  checked={settings.romanizeLyrics !== false}
                  onChange={(val) => patchSettings({ romanizeLyrics: val })}
                  label="Romanize Hindi/Punjabi lyrics (Hinglish)"
                  testId="toggle-romanize-lyrics"
                />
              </SettingRow>
            </div>
          </div>
        )

      case 'companion':
        return (
          <div data-testid="settings-section-companion" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                Companion
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Personalize Milu's compact idle companion eyes and motion preferences.
              </p>
            </div>

            {/* Compact Live Companion Card */}
            <div className="rounded-xl bg-[#07080B] border border-white/[0.07] p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-[104px] h-[44px] rounded-2xl bg-black border border-white/[0.12] flex items-center justify-center shrink-0">
                  {settings.companionEnabled ? (
                    <CompanionEyes
                      isAwake={true}
                      color={settings.eyeColor}
                      isPaused={!settings.companionAnimations}
                      enableExpressiveAnimations={settings.companionExpressive !== false}
                      reactionTrigger={companionPreviewTrigger}
                    />
                  ) : (
                    <div
                      className="w-7 h-[3px] rounded-full opacity-50"
                      style={{ backgroundColor: 'var(--milu-accent, #38bdf8)' }}
                    />
                  )}
                </div>
                <div>
                  <div className="text-[13px] font-medium text-[#E5E7EB]">
                    Default Idle Display: Companion
                  </div>
                  <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                    {settings.companionEnabled
                      ? settings.companionAnimations
                        ? settings.companionExpressive !== false
                          ? 'Expressive eyes with glances, winks, happy arcs & reactions.'
                          : 'Minimal blink-only idle eyes.'
                        : 'Static companion eyes (idle animations paused).'
                      : 'Minimal quiet indicator bar on compact island.'}
                  </div>
                </div>
              </div>

              {settings.companionEnabled && settings.companionAnimations && (
                <button
                  type="button"
                  data-testid="companion-preview-btn"
                  onClick={handlePreviewCompanionExpression}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer"
                >
                  Preview
                </button>
              )}
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              <SettingRow
                title="Show Companion on Idle Island"
                description="Display Milu's animated eyes when the compact island is idle. Turn off for a minimal bar."
              >
                <ToggleSwitch
                  checked={settings.companionEnabled}
                  onChange={(val) => patchSettings({ companionEnabled: val })}
                  label="Show Companion on Idle Island"
                  testId="toggle-companion-enabled"
                />
              </SettingRow>

              <SettingRow
                title="Idle Eye Animations"
                description="Allow natural blinking and gentle gaze movement while Milu is resting."
                dimmed={!settings.companionEnabled}
              >
                <ToggleSwitch
                  checked={settings.companionAnimations}
                  disabled={!settings.companionEnabled}
                  onChange={(val) => patchSettings({ companionAnimations: val })}
                  label="Idle Eye Animations"
                  testId="toggle-companion-animations"
                />
              </SettingRow>

              <SettingRow
                title="Expressive Animations"
                description="Allow autonomous glances, curious tilts, winks, happy arcs, and reaction feedback. Turn off for minimal blink-only mode."
                dimmed={!settings.companionEnabled || !settings.companionAnimations}
              >
                <ToggleSwitch
                  checked={settings.companionExpressive !== false}
                  disabled={!settings.companionEnabled || !settings.companionAnimations}
                  onChange={(val) => patchSettings({ companionExpressive: val })}
                  label="Expressive Animations"
                  testId="toggle-companion-expressive"
                />
              </SettingRow>

              <div className="bg-white/[0.015] divide-y divide-white/[0.05]">
                <div className="px-4 pt-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[#9CA3AF]">
                  Media Animations
                </div>

                <SettingRow
                  title="Head-Bob Groove"
                  description="Rhythmic side-to-side nod with floating neon music notes while media plays."
                  dimmed={
                    !settings.companionEnabled ||
                    !settings.companionAnimations ||
                    settings.companionExpressive === false
                  }
                >
                  <ToggleSwitch
                    checked={settings?.companionMediaAnimations?.groove ?? true}
                    disabled={
                      !settings.companionEnabled ||
                      !settings.companionAnimations ||
                      settings.companionExpressive === false
                    }
                    onChange={(val) =>
                      patchSettings({ companionMediaAnimations: { groove: val } })
                    }
                    label="Head-Bob Groove"
                    testId="toggle-companion-media-groove"
                  />
                </SettingRow>

                <SettingRow
                  title="Neon Headphones"
                  description="Minimalist glowing headband arc and ear-cups with a calm sway while media plays."
                  dimmed={
                    !settings.companionEnabled ||
                    !settings.companionAnimations ||
                    settings.companionExpressive === false
                  }
                >
                  <ToggleSwitch
                    checked={settings?.companionMediaAnimations?.headphones ?? true}
                    disabled={
                      !settings.companionEnabled ||
                      !settings.companionAnimations ||
                      settings.companionExpressive === false
                    }
                    onChange={(val) =>
                      patchSettings({ companionMediaAnimations: { headphones: val } })
                    }
                    label="Neon Headphones"
                    testId="toggle-companion-media-headphones"
                  />
                </SettingRow>
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-[#E5E7EB]">Eye Colour Presets</div>
                  <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                    Quick presets — use Appearance for custom HEX codes.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {EYE_COLOR_PRESETS.map((preset) => {
                    const active = settings.eyeColor.toLowerCase() === preset.hex.toLowerCase()
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.name}
                        onClick={() => patchSettings({ eyeColor: preset.hex })}
                        className={`w-5 h-5 rounded-full transition-transform cursor-pointer ${
                          active
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111318] scale-105'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )

      case 'notifications':
        return (
          <div data-testid="settings-section-notifications" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                Notifications
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Control desktop alerts and completion sounds dispatched by Milu.
              </p>
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              <SettingRow
                title="Enable Milu Notifications"
                description="Master toggle for Windows desktop notifications sent by Milu."
              >
                <ToggleSwitch
                  checked={settings.notificationsEnabled}
                  onChange={(val) => patchSettings({ notificationsEnabled: val })}
                  label="Enable Milu Notifications"
                  testId="toggle-notifications-master"
                />
              </SettingRow>

              <SettingRow
                title="Ignore Snipping Tool alerts"
                description="Hides Windows screenshot toasts so they don't collide with Milu's Clipboard alerts."
              >
                <ToggleSwitch
                  checked={settings.ignoreSnippingTool !== false}
                  onChange={(val) => {
                    patchSettings({ ignoreSnippingTool: val })
                    try {
                      localStorage.setItem('milu_ignore_snipping_tool', String(val))
                    } catch {}
                  }}
                  label="Ignore Snipping Tool alerts"
                  testId="toggle-ignore-snipping-tool"
                />
              </SettingRow>

              <SettingRow
                title="Pomodoro Completion Alerts"
                description="Show a desktop notification when a Focus, Short Break, or Long Break session finishes."
                dimmed={!settings.notificationsEnabled}
              >
                <ToggleSwitch
                  checked={settings.pomodoroNotifications}
                  disabled={!settings.notificationsEnabled}
                  onChange={(val) => patchSettings({ pomodoroNotifications: val })}
                  label="Pomodoro Completion Alerts"
                  testId="toggle-pomodoro-notifications"
                />
              </SettingRow>

              <SettingRow
                title="Pomodoro Completion Sound"
                description="Play a gentle chime when a Pomodoro timer finishes."
              >
                <ToggleSwitch
                  checked={settings.pomodoroSound}
                  onChange={(val) => patchSettings({ pomodoroSound: val })}
                  label="Pomodoro Completion Sound"
                  testId="toggle-pomodoro-sound"
                />
              </SettingRow>

              <SettingRow
                title="Test Desktop Notification"
                description="Verify that Windows displays Milu notifications cleanly."
              >
                <button
                  type="button"
                  data-testid="btn-test-notification"
                  onClick={handleSendTestNotification}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-[12px] font-medium text-[#E5E7EB] transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send test
                </button>
              </SettingRow>
            </div>
          </div>
        )

      case 'data':
        return (
          <div data-testid="settings-section-data" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                Data & Storage
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Manage local preferences and module data stored on this computer.
              </p>
            </div>

            {/* Local-First Privacy Assurance */}
            <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20 p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-[13px] font-medium text-[#E5E7EB]">
                  100% Local-First Storage
                </div>
                <p className="text-[11.5px] text-[#A1A1AA] leading-relaxed mt-0.5">
                  All settings, tasks, hydration logs, Pomodoro sessions, and File Shelf references
                  stay strictly on your device. Milu does not use cloud sync, user accounts, or
                  analytics.
                </p>
              </div>
            </div>

            {/* Storage Overview */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
                <div className="text-[11px] text-[#9CA3AF]">Preferences File</div>
                <div className="text-[13px] font-medium text-[#E5E7EB] mt-1 font-mono">
                  {storageInfo.settingsFileName}
                </div>
                <div className="text-[11px] text-[#7A7A80] mt-0.5">
                  {storageInfo.settingsFileBytes > 0
                    ? `${storageInfo.settingsFileBytes} bytes · local`
                    : 'Local userData folder'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
                <div className="text-[11px] text-[#9CA3AF]">Local Module Data</div>
                <div className="text-[12.5px] font-medium text-[#E5E7EB] mt-1 tabular-nums">
                  {localStats.tasksCount} tasks · {localStats.shelfCount} shelved ·{' '}
                  {storageInfo.clipboardCount ?? 0} clipboard
                </div>
                <div className="text-[11px] text-[#7A7A80] mt-0.5 tabular-nums">
                  Water today: {localStats.waterIntakeMl} / {localStats.waterGoalMl} ml
                </div>
              </div>
            </div>

            {/* Clipboard Privacy & Preferences */}
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
              <SettingRow
                title="Auto-clear unpinned clipboard on quit"
                description="Automatically removes unpinned clipboard items and their saved image files when Milu exits. Pinned items are kept."
              >
                <ToggleSwitch
                  checked={Boolean(settings.clipboardAutoClearOnQuit)}
                  onChange={(val) => patchSettings({ clipboardAutoClearOnQuit: val })}
                  label="Auto-clear unpinned clipboard on quit"
                  testId="toggle-clipboard-auto-clear-quit"
                />
              </SettingRow>

              <SettingRow
                title="Reset Preferences to Defaults"
                description="Restores theme, colours, module toggles, and behaviour defaults. Does not delete Tasks, Water, File Shelf, or Pomodoro data."
              >
                {confirmAction === 'reset-prefs' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="confirm-reset-prefs"
                      onClick={handleResetPreferences}
                      className="px-2.5 py-1 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#050A12] text-[11.5px] font-semibold cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[#D4D4D8] text-[11.5px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-reset-prefs"
                    onClick={() => setConfirmAction('reset-prefs')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-[12px] font-medium text-[#E5E7EB] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset defaults
                  </button>
                )}
              </SettingRow>
            </div>

            {/* Separate Explicitly Confirmed Module Data Management */}
            <div className="space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9CA3AF]">
                Clear Individual Module Data
              </h2>
              <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06]">
                {[
                  {
                    id: 'todo',
                    title: 'Clear Tasks',
                    desc: 'Removes saved task items from Milu Tasks.'
                  },
                  {
                    id: 'water',
                    title: 'Reset Water Tracker',
                    desc: "Resets today's hydration log and custom target back to defaults."
                  },
                  {
                    id: 'shelf',
                    title: 'Clear Quick File Shelf',
                    desc: 'Clears shelf references only. Original files on your PC are never deleted.'
                  },
                  {
                    id: 'pomodoro',
                    title: 'Reset Pomodoro Session State',
                    desc: 'Resets active timer progress and completed session counts.'
                  },
                  {
                    id: 'clipboard',
                    title: 'Clear Clipboard History',
                    desc: 'Removes all saved clipboard text and image entries, including pinned items.'
                  },
                  {
                    id: 'weather',
                    title: 'Reset Clock & Weather Data',
                    desc: 'Removes saved city location, clock format, and cached weather forecast.'
                  },
                  {
                    id: 'calendar',
                    title: 'Clear Calendar Events',
                    desc: 'Removes all saved calendar events and agenda notes.'
                  }
                ].map((entry) => {
                  const confirmKey = `clear-${entry.id}`
                  return (
                    <SettingRow key={entry.id} title={entry.title} description={entry.desc}>
                      {confirmAction === confirmKey ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`confirm-clear-${entry.id}`}
                            onClick={() => handleClearModuleData(entry.id, entry.title)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/85 hover:bg-rose-500 text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            Confirm clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction(null)}
                            className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[#D4D4D8] text-[11.5px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid={`btn-clear-${entry.id}`}
                          onClick={() => setConfirmAction(confirmKey)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-400/30 text-[11.5px] font-medium text-[#D4D4D8] hover:text-rose-200 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Clear
                        </button>
                      )}
                    </SettingRow>
                  )
                })}
              </div>
            </div>
          </div>
        )

      case 'about':
        return (
          <div data-testid="settings-section-about" className="space-y-6">
            <div>
              <h1 className="text-[19px] font-semibold text-[#F3F4F6] tracking-tight">
                About Milu
              </h1>
              <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                Application version, architecture, and local-first design details.
              </p>
            </div>

            <div className="rounded-2xl bg-white/[0.025] border border-white/[0.07] p-6 flex items-center gap-5">
              <div className="w-[88px] h-[52px] rounded-2xl bg-black border border-white/[0.14] flex items-center justify-center shrink-0 shadow-lg overflow-hidden">
                <img
                  src={miluLogoUrl}
                  alt="Milu"
                  className="w-11 h-11 object-contain select-none"
                  draggable={false}
                />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[20px] font-semibold text-[#F3F4F6] tracking-tight">
                    {appInfo.name || 'Milu'}
                  </h2>
                  <span
                    data-testid="about-version"
                    className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/[0.07] text-[#D4D4D8] border border-white/[0.10]"
                  >
                    v{appInfo.version}
                  </span>
                </div>
                <p className="text-[12.5px] text-[#9CA3AF] mt-1">
                  {appInfo.description || 'Windows Productivity Island'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.07] divide-y divide-white/[0.06] text-[12.5px]">
              {appInfo.author && (
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[#9CA3AF]">Created by</span>
                  <span className="text-[#E5E7EB] font-medium">{appInfo.author}</span>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[#9CA3AF]">Platform</span>
                <span className="text-[#E5E7EB] font-mono text-[12px]">
                  {appInfo.platform} ({appInfo.arch})
                </span>
              </div>
              {appInfo.electronVersion && (
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[#9CA3AF]">Electron Runtime</span>
                  <span className="text-[#E5E7EB] font-mono text-[12px]">
                    v{appInfo.electronVersion}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-[#9CA3AF]">Privacy & Storage</span>
                <span className="text-emerald-300 font-medium">Local-only · No cloud</span>
              </div>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  return (
    <div
      data-testid="settings-window-app"
      className="w-screen h-screen bg-[#0A0B0E] text-[#E5E7EB] flex overflow-hidden select-none"
    >
      {/* Left Sidebar */}
      <aside className="w-[232px] shrink-0 h-full bg-[#0F1117] border-r border-white/[0.06] flex flex-col justify-between p-4">
        <div className="space-y-5">
          {/* Brand Header */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="w-10 h-7 rounded-xl bg-black border border-white/[0.14] flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={miluLogoUrl}
                alt="Milu"
                className="w-6 h-6 object-contain select-none"
                draggable={false}
              />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#F3F4F6] leading-tight">Milu</div>
              <div className="text-[11px] text-[#8E939E] leading-tight">Settings</div>
            </div>
          </div>

          {/* Section Navigation */}
          <nav aria-label="Settings Sections" className="space-y-1">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon
              const isSelected = activeSection === sec.id
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-testid={`settings-nav-${sec.id}`}
                  data-selected={isSelected ? 'true' : 'false'}
                  onClick={() => setActiveSection(sec.id)}
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.13)'
                        }
                      : undefined
                  }
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                    isSelected
                      ? 'text-[#F3F4F6] font-medium'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon
                    className="w-4 h-4 shrink-0"
                    style={
                      isSelected
                        ? { color: 'var(--milu-accent, #38bdf8)' }
                        : undefined
                    }
                  />
                  <span className="truncate">{sec.label}</span>
                </button>
              )
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="px-2 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#7A7A80]">
          <span>Milu v{appInfo.version}</span>
          <span>Local-only</span>
        </div>
      </aside>

      {/* Right Content Panel */}
      <main className="flex-1 min-w-0 h-full overflow-y-auto px-9 py-8 relative">
        <div className="max-w-[620px] mx-auto pb-8">{renderSection()}</div>

        {/* Subtle Non-Intrusive Feedback Toast */}
        {toast && (
          <div
            data-testid="settings-toast"
            className={`fixed bottom-5 right-6 z-50 px-3.5 py-2 rounded-xl text-[12px] font-medium border shadow-2xl ${
              toast.tone === 'warn'
                ? 'bg-[#1D1610] border-amber-400/30 text-amber-200'
                : 'bg-[#131720] border-white/15 text-[#E5E7EB]'
            }`}
          >
            {toast.text}
          </div>
        )}
      </main>
    </div>
  )
}

export default function SettingsWindowApp() {
  return (
    <SettingsErrorBoundary>
      <SettingsWindowAppInner />
    </SettingsErrorBoundary>
  )
}
