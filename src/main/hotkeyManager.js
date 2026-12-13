import { globalShortcut } from 'electron'
import { bootLog } from './bootLog.js'
import { getAppSettings, onAppSettingsChanged } from './settingsStore.js'
import { notifyHotkeyToggled, showIsland } from './window.js'

let getWindowFn = null
let activeAccelerator = ''
let desiredAccelerator = ''
let isPaused = false
let lastRegistrationOk = true
let lastRegistrationError = ''
let unsubscribeSettings = null
let isInitialized = false
let lastTriggeredAt = 0

function unregisterActiveHotkey() {
  if (activeAccelerator) {
    try {
      globalShortcut.unregister(activeAccelerator)
    } catch {}
    activeAccelerator = ''
  }
}

function applyAccelerator(rawAcc) {
  const next = typeof rawAcc === 'string' ? rawAcc.trim() : ''
  desiredAccelerator = next
  unregisterActiveHotkey()

  if (!next) {
    lastRegistrationOk = true
    lastRegistrationError = ''
    return getToggleHotkeyState()
  }

  if (isPaused) {
    return getToggleHotkeyState()
  }

  try {
    const ok = globalShortcut.register(next, () => {
      const now = Date.now()
      if (now - lastTriggeredAt < 240) return
      lastTriggeredAt = now

      const win = typeof getWindowFn === 'function' ? getWindowFn() : null
      if (!win || win.isDestroyed()) return
      try {
        if (!win.isVisible()) {
          showIsland(win)
        }
        notifyHotkeyToggled()
        win.webContents?.send('island:toggle-hotkey')
      } catch {}
    })

    if (ok) {
      activeAccelerator = next
      lastRegistrationOk = true
      lastRegistrationError = ''
      bootLog('Hotkey', `Registered global toggle hotkey: ${next}`)
    } else {
      activeAccelerator = ''
      lastRegistrationOk = false
      lastRegistrationError = `Shortcut "${next}" is unavailable or already used by another app.`
      bootLog('Hotkey', `Failed to register global toggle hotkey: ${next}`)
    }
  } catch (err) {
    activeAccelerator = ''
    lastRegistrationOk = false
    lastRegistrationError = err?.message || `Invalid shortcut "${next}"`
    bootLog('Hotkey', `Error registering "${next}": ${lastRegistrationError}`)
  }

  return getToggleHotkeyState()
}

export function initToggleHotkey(getWindow) {
  getWindowFn = getWindow
  const current = getAppSettings().toggleHotkey
  applyAccelerator(current)

  if (!unsubscribeSettings) {
    unsubscribeSettings = onAppSettingsChanged((nextSettings) => {
      const nextHotkey = typeof nextSettings?.toggleHotkey === 'string' ? nextSettings.toggleHotkey : ''
      if (nextHotkey !== desiredAccelerator) {
        applyAccelerator(nextHotkey)
      }
    })
  }
  isInitialized = true
  return getToggleHotkeyState()
}

export function pauseToggleHotkey() {
  isPaused = true
  unregisterActiveHotkey()
  return getToggleHotkeyState()
}

export function resumeToggleHotkey() {
  isPaused = false
  if (isInitialized) {
    return applyAccelerator(getAppSettings().toggleHotkey)
  }
  return getToggleHotkeyState()
}

export function getToggleHotkeyState() {
  return {
    accelerator: desiredAccelerator,
    registered: Boolean(activeAccelerator && activeAccelerator === desiredAccelerator),
    ok: lastRegistrationOk,
    error: lastRegistrationError,
    paused: isPaused
  }
}

export function stopToggleHotkey() {
  isPaused = false
  if (unsubscribeSettings) {
    try {
      unsubscribeSettings()
    } catch {}
    unsubscribeSettings = null
  }
  unregisterActiveHotkey()
  try {
    globalShortcut.unregisterAll()
  } catch {}
  isInitialized = false
}
