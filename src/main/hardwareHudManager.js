import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Cached Hardware Telemetry
let cachedState = {
  volume: {
    level: 50,
    isMuted: false
  },
  brightness: {
    level: 100,
    supported: false
  },
  connectivity: {
    wifiEnabled: false,
    wifiConnected: false,
    wifiSsid: '',
    bluetoothEnabled: false
  }
}

let helperProcess = null
let getWindowRef = null
let stdoutBuffer = ''
let isQuitting = false

// Priority event suppression timestamps
let suppressVolumeUntil = 0

// Generic placeholder Bluetooth names that should never be shown as popups
const GENERIC_BLUETOOTH_NAMES = new Set([
  'bluetooth device',
  'bluetooth le device',
  'unknown device',
  'generic bluetooth radio',
  'microsoft bluetooth enumerator',
  'microsoft bluetooth le enumerator'
])

export function isGenericBluetoothName(name) {
  if (!name || typeof name !== 'string') return true
  return GENERIC_BLUETOOTH_NAMES.has(name.trim().toLowerCase())
}

export function extractBluetoothMac(str) {
  if (!str || typeof str !== 'string') return null
  const colonMatch = str.match(/([0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2})/)
  if (colonMatch) {
    return colonMatch[1].replace(/[:-]/g, '').toLowerCase()
  }
  const hexMatch = str.match(/(?:dev_|_)?([0-9a-fA-F]{12})/i)
  if (hexMatch) {
    return hexMatch[1].toLowerCase()
  }
  return null
}

// Persistent in-memory map: MAC (or unique device key) -> best non-generic friendly name
export const macToFriendlyName = new Map()

// Regexes to strip Windows audio profile wrappers from device names
const WRAPPER_PAREN_REGEX = /^(?:Headset|Headphones|Speakers?)\s*\((.+)\)$/i
const LE_PREFIX_REGEX = /^LE[_-](.+)$/i
const AUDIO_SUFFIX_REGEX = /\s+(?:Hands-Free(?:\s+AG(?:\s+Audio)?)?|Stereo|Audio|AG|Avrcp(?:\s+Transport)?)$/i

export function normalizeDeviceName(name) {
  if (!name || typeof name !== 'string') return ''
  let s = name.trim()

  const mParen = s.match(WRAPPER_PAREN_REGEX)
  if (mParen && mParen[1] && mParen[1].trim()) {
    s = mParen[1].trim()
  }

  const mLe = s.match(LE_PREFIX_REGEX)
  if (mLe && mLe[1] && mLe[1].trim()) {
    s = mLe[1].trim()
  }

  s = s.replace(AUDIO_SUFFIX_REGEX, '').trim()

  return s || name.trim()
}

export function getBluetoothGroupKey(mac, containerId, name) {
  if (containerId && typeof containerId === 'string' && containerId.trim() !== '' && !containerId.includes('00000000-0000-0000-0000-000000000000')) {
    return 'cid:' + containerId.trim().toLowerCase()
  }
  const norm = normalizeDeviceName(name)
  if (norm && !isGenericBluetoothName(norm)) {
    return 'name:' + norm.toLowerCase()
  }
  if (mac && typeof mac === 'string' && mac.trim() !== '') {
    return 'mac:' + mac.trim().toLowerCase()
  }
  return null
}

// Per-Group State Lock (3000ms): groupKey -> { lastConnectedState: boolean, lastTimestamp: number }
export const groupCooldowns = new Map()
export const macCooldowns = groupCooldowns // backward-compatibility alias

// Per-Group coalesce timers for profile grouping (450ms)
export const pendingGroupEvents = new Map()
export const pendingMacEvents = pendingGroupEvents // backward-compatibility alias
export const identifierToGroupKey = new Map()

/**
 * Handle incoming Bluetooth device events with MAC/ContainerId/Canonical grouping,
 * generic filtering, and 450ms coalescing
 */
export function handleBluetoothDeviceMessage(msg) {
  const rawMac = msg.mac ? String(msg.mac).trim() : null
  const extractedMac = rawMac || extractBluetoothMac(msg.id || msg.deviceId || msg.name || '')
  const macKey = extractedMac ? extractedMac.toLowerCase() : null
  const rawName = String(msg.name || '').trim()
  const containerId = msg.containerId && String(msg.containerId).trim() !== '' && !msg.containerId.includes('00000000-0000-0000-0000-000000000000')
    ? String(msg.containerId).trim()
    : null
  let name = normalizeDeviceName(rawName)
  const connected = msg.connected !== false
  const status = String(msg.status || (connected ? 'Connected' : 'Disconnected'))
  const hintCategory = msg.category ? String(msg.category).toLowerCase().trim() : null
  const batteryPercent =
    typeof msg.batteryPercent === 'number' && msg.batteryPercent >= 0 && msg.batteryPercent <= 100
      ? Math.round(msg.batteryPercent)
      : null

  // Determine groupKey: check existing mappings first
  let groupKey = null
  if (containerId && identifierToGroupKey.has('cid:' + containerId.toLowerCase())) {
    groupKey = identifierToGroupKey.get('cid:' + containerId.toLowerCase())
  } else if (name && !isGenericBluetoothName(name) && identifierToGroupKey.has('name:' + name.toLowerCase())) {
    groupKey = identifierToGroupKey.get('name:' + name.toLowerCase())
  } else if (macKey && identifierToGroupKey.has('mac:' + macKey)) {
    groupKey = identifierToGroupKey.get('mac:' + macKey)
  } else {
    groupKey = getBluetoothGroupKey(macKey, containerId, name)
  }

  if (!groupKey) return

  // Register identifier aliases to this groupKey
  if (containerId) identifierToGroupKey.set('cid:' + containerId.toLowerCase(), groupKey)
  if (name && !isGenericBluetoothName(name)) identifierToGroupKey.set('name:' + name.toLowerCase(), groupKey)
  if (macKey) identifierToGroupKey.set('mac:' + macKey, groupKey)

  // Fast-path: battery update event on already connected & displayed device
  if (msg.batteryUpdate && batteryPercent !== null) {
    if (pendingGroupEvents.has(groupKey)) {
      pendingGroupEvents.get(groupKey).batteryPercent = batteryPercent
    }
    sendToWindow('hud:bluetooth-battery-updated', {
      mac: macKey || groupKey,
      containerId: containerId || msg.containerId || null,
      name: name || msg.name || null,
      batteryPercent
    })
    return
  }

  // Update friendly name cache
  if (!isGenericBluetoothName(name)) {
    macToFriendlyName.set(groupKey, name)
    if (macKey) macToFriendlyName.set(macKey, name)
  } else if (macToFriendlyName.has(groupKey)) {
    name = macToFriendlyName.get(groupKey)
  } else if (macKey && macToFriendlyName.has(macKey)) {
    name = macToFriendlyName.get(macKey)
  } else {
    return // Drop generic placeholder
  }

  if (isGenericBluetoothName(name)) return

  // Coalesce simultaneous dual-mode profile events (Classic + BLE + HFP) over 450ms
  if (pendingGroupEvents.has(groupKey)) {
    const existing = pendingGroupEvents.get(groupKey)
    clearTimeout(existing.timer)
    if (!isGenericBluetoothName(name)) {
      // Prefer shorter/cleaner normalized name
      if (!existing.name || name.length <= existing.name.length) {
        existing.name = name
      }
    }
    existing.connected = connected
    existing.status = status
    if (batteryPercent !== null) {
      existing.batteryPercent = batteryPercent
    } else if (!connected) {
      existing.batteryPercent = null
    }
    if (macKey && !existing.mac) {
      existing.mac = macKey
    }
    if (containerId && !existing.containerId) {
      existing.containerId = containerId
    }
    const cat = inferDeviceCategory(existing.name, hintCategory || existing.category)
    existing.category = cat
    existing.timer = setTimeout(() => dispatchBluetoothDevice(groupKey), 450)
  } else {
    const cat = inferDeviceCategory(name, hintCategory)
    const entry = {
      name,
      mac: macKey,
      containerId,
      connected,
      status,
      category: cat,
      batteryPercent: connected ? batteryPercent : null,
      timer: setTimeout(() => dispatchBluetoothDevice(groupKey), 450)
    }
    pendingGroupEvents.set(groupKey, entry)
  }
}

export function dispatchBluetoothDevice(groupKey) {
  const entry = pendingGroupEvents.get(groupKey)
  pendingGroupEvents.delete(groupKey)
  if (!entry) return

  const finalName = entry.name
  const isConn = entry.connected
  const finalStatus = entry.status || (isConn ? 'Connected' : 'Disconnected')

  // Per-Group State Lock (3000ms): ignore duplicate emissions of the exact same state (connected->connected or disconnected->disconnected)
  const canonicalKey = finalName ? 'name:' + finalName.toLowerCase() : null
  const cidKey = entry.containerId ? 'cid:' + entry.containerId.toLowerCase() : null
  const macKey = entry.mac ? 'mac:' + entry.mac.toLowerCase() : null

  let isDuplicate = false
  const now = Date.now()
  for (const k of [groupKey, canonicalKey, cidKey, macKey]) {
    if (!k) continue
    const cd = groupCooldowns.get(k)
    if (cd && cd.lastConnectedState === isConn && (now - cd.lastTimestamp < 3000)) {
      isDuplicate = true
      break
    }
  }

  if (isDuplicate) {
    return
  }

  const lockObj = {
    lastConnectedState: isConn,
    lastTimestamp: now
  }
  groupCooldowns.set(groupKey, lockObj)
  if (canonicalKey) groupCooldowns.set(canonicalKey, lockObj)
  if (cidKey) groupCooldowns.set(cidKey, lockObj)
  if (macKey) groupCooldowns.set(macKey, lockObj)

  // Suppress volume changes for 2500ms after Bluetooth connect or disconnect
  suppressVolumeUntil = Date.now() + 2500

  const category = inferDeviceCategory(finalName, entry.category)
  const brand = inferDeviceBrand(finalName)
  const batteryPercent = isConn && typeof entry.batteryPercent === 'number' ? entry.batteryPercent : null
  const payload = {
    name: finalName,
    mac: entry.mac || groupKey,
    category,
    brand,
    connected: isConn,
    status: finalStatus,
    batteryPercent,
    customIconDataUrl: null
  }

  sendToWindow('hud:bluetooth-device-connected', payload)
}

// Throttling for rapid volume/brightness slider drags
let pendingVolume = null
let volumeThrottleTimer = null
let pendingBrightness = null
let brightnessThrottleTimer = null

/**
 * Infer device category from device name and characteristics.
 * Returns: 'earbuds' | 'headphones' | 'speaker' | 'mouse' | 'keyboard' | 'gamepad' | 'phone' | 'device'
 */
export function inferDeviceCategory(name, hintCategory) {
  const normName = normalizeDeviceName(name || '')
  const lower = (normName || String(name || '')).toLowerCase()

  // Earbuds check on name takes highest priority over headphones/headset (e.g. "Headset (TWS)" -> earbuds)
  if (
    lower.includes('airpod') ||
    lower.includes('buds') ||
    lower.includes('earbud') ||
    lower.includes('airdopes') ||
    lower.includes('pods') ||
    lower.includes('tws') ||
    lower.includes('earphones') ||
    lower.includes('in-ear') ||
    lower.includes('dot') ||
    lower.includes('enco') ||
    lower.includes('freebuds') ||
    lower.includes('wf-') ||
    lower.includes('linkbuds')
  ) {
    return 'earbuds'
  }

  // If hintCategory is explicitly specified and not generic 'device', honor it
  if (hintCategory && typeof hintCategory === 'string' && hintCategory !== 'device') {
    const hint = hintCategory.toLowerCase()
    if (hint === 'earbuds' || hint === 'phone' || hint === 'speaker' ||
      hint === 'mouse' || hint === 'keyboard' || hint === 'gamepad') {
      return hint
    }
    if (hint === 'headphones') {
      return 'headphones'
    }
  }

  if (!lower) return 'device'

  // Phone
  if (
    lower.includes('phone') ||
    lower.includes('iphone') ||
    lower.includes('pixel') ||
    lower.includes('galaxy') ||
    lower.includes('oneplus') ||
    lower.includes('xiaomi') ||
    lower.includes('redmi')
  ) {
    return 'phone'
  }

  // Headphones / Headset
  if (
    lower.includes('headphone') ||
    lower.includes('headset') ||
    lower.includes('tune') ||
    lower.includes('q20') ||
    lower.includes('q30') ||
    lower.includes('q35') ||
    lower.includes('wh-') ||
    lower.includes('anc') ||
    lower.includes('over-ear') ||
    lower.includes('on-ear')
  ) {
    return 'headphones'
  }

  // Speaker
  if (
    lower.includes('speaker') ||
    lower.includes('flip') ||
    lower.includes('go') ||
    lower.includes('charge') ||
    lower.includes('stone') ||
    lower.includes('boom') ||
    lower.includes('soundlink') ||
    lower.includes('pill') ||
    lower.includes('wonderboom') ||
    lower.includes('emberton') ||
    lower.includes('willen') ||
    lower.includes('pulse')
  ) {
    return 'speaker'
  }

  // Mouse
  if (
    lower.includes('mouse') ||
    lower.includes('mx master') ||
    lower.includes('anywhere') ||
    lower.includes('trackball') ||
    lower.includes('deathadder') ||
    lower.includes('viper')
  ) {
    return 'mouse'
  }

  // Keyboard
  if (
    lower.includes('keyboard') ||
    lower.includes('keychron') ||
    lower.includes('k380') ||
    lower.includes('k810') ||
    lower.includes('blackwidow') ||
    lower.includes('huntsman') ||
    lower.includes('craft')
  ) {
    return 'keyboard'
  }

  // Gamepad / Controller
  if (
    lower.includes('controller') ||
    lower.includes('gamepad') ||
    lower.includes('xbox') ||
    lower.includes('dualsense') ||
    lower.includes('dualshock') ||
    lower.includes('joy-con')
  ) {
    return 'gamepad'
  }

  // Phone / Tablet
  if (
    lower.includes('iphone') ||
    lower.includes('galaxy') ||
    lower.includes('pixel') ||
    lower.includes('oneplus') ||
    lower.includes('xiaomi') ||
    lower.includes('redmi') ||
    lower.includes('phone')
  ) {
    return 'phone'
  }

  return 'device'
}

/**
 * Infer normalized brand key from device name.
 * Returns: 'boat' | 'jbl' | 'sony' | 'apple' | 'samsung' | 'oneplus' | 'bose' | 'marshall' | 'logitech' | 'razer' | null
 */
export function inferDeviceBrand(name) {
  if (!name || typeof name !== 'string') return null
  const lower = name.toLowerCase()

  if (
    lower.includes('boat') ||
    lower.includes('airdopes') ||
    lower.includes('rockerz') ||
    lower.includes('immortal') ||
    lower.includes('nirvana') ||
    lower.includes('stone') ||
    lower.includes('bassheads') ||
    lower.includes('wave')
  ) {
    return 'boAt'
  }

  if (
    lower.includes('jbl') ||
    lower.includes('flip') ||
    lower.includes('tune') ||
    lower.includes('charge') ||
    lower.includes('partybox') ||
    lower.includes('pulse') ||
    lower.includes('endurance')
  ) {
    return 'JBL'
  }

  if (
    lower.includes('sony') ||
    lower.includes('wh-1000') ||
    lower.includes('wf-1000') ||
    lower.includes('linkbuds')
  ) {
    return 'Sony'
  }

  if (
    lower.includes('apple') ||
    lower.includes('airpod') ||
    lower.includes('beats') ||
    lower.includes('iphone') ||
    lower.includes('ipad')
  ) {
    return 'Apple'
  }

  if (
    lower.includes('samsung') ||
    lower.includes('galaxy') ||
    lower.includes('buds live') ||
    lower.includes('buds pro')
  ) {
    return 'Samsung'
  }

  if (
    lower.includes('oneplus') ||
    lower.includes('nord') ||
    lower.includes('bullets')
  ) {
    return 'OnePlus'
  }

  if (
    lower.includes('bose') ||
    lower.includes('quietcomfort') ||
    lower.includes('soundlink')
  ) {
    return 'Bose'
  }

  if (
    lower.includes('marshall') ||
    lower.includes('emberton') ||
    lower.includes('major') ||
    lower.includes('motif') ||
    lower.includes('willen')
  ) {
    return 'Marshall'
  }

  if (
    lower.includes('logitech') ||
    lower.includes('logi') ||
    lower.includes('mx master') ||
    lower.includes('anywhere')
  ) {
    return 'Logitech'
  }

  if (
    lower.includes('razer') ||
    lower.includes('hammerhead') ||
    lower.includes('blackshark') ||
    lower.includes('kraken')
  ) {
    return 'Razer'
  }

  if (lower.includes('soundcore') || lower.includes('anker')) {
    return 'Soundcore'
  }

  if (lower.includes('realme')) {
    return 'realme'
  }

  return null
}

/**
 * Resolves path to hardware-hud-helper.exe
 */
export function resolveHelperPath() {
  const candidates = [
    app.isPackaged ? path.join(process.resourcesPath, 'hardware-hud-helper.exe') : null,
    path.join(process.resourcesPath, 'hardware-hud-helper.exe'),
    path.join(app.getAppPath(), 'resources/hardware-hud-helper.exe'),
    path.join(process.cwd(), 'resources/hardware-hud-helper.exe'),
    path.join(__dirname, '../../resources/hardware-hud-helper.exe')
  ].filter(Boolean)

  return candidates.find((p) => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  }) || null
}

/**
 * Broadcast event to renderer window
 */
function sendToWindow(channel, payload) {
  if (!getWindowRef) return
  try {
    const win = getWindowRef()
    if (win && !win.isDestroyed() && win.webContents) {
      win.webContents.send(channel, payload)
    }
  } catch (err) {
    console.warn(`[HardwareHud] Failed to send ${channel}:`, err)
  }
}

/**
 * Process a single JSON line from the helper process stdout
 */
function handleJsonMessage(msg) {
  if (!msg || typeof msg !== 'object') return

  switch (msg.type) {
    case 'init':
      if (msg.volume) {
        cachedState.volume = {
          level: typeof msg.volume.level === 'number' ? msg.volume.level : cachedState.volume.level,
          isMuted: Boolean(msg.volume.isMuted)
        }
      }
      if (msg.brightness) {
        cachedState.brightness = {
          level: typeof msg.brightness.level === 'number' ? msg.brightness.level : cachedState.brightness.level,
          supported: Boolean(msg.brightness.supported)
        }
      }
      if (msg.connectivity) {
        cachedState.connectivity = {
          wifiEnabled: Boolean(msg.connectivity.wifiEnabled),
          wifiConnected: Boolean(msg.connectivity.wifiConnected),
          wifiSsid: String(msg.connectivity.wifiSsid || ''),
          bluetoothEnabled: Boolean(msg.connectivity.bluetoothEnabled)
        }
      }
      sendToWindow('hud:connectivity-changed', cachedState.connectivity)
      break

    case 'volume':
      cachedState.volume = {
        level: typeof msg.level === 'number' ? msg.level : cachedState.volume.level,
        isMuted: Boolean(msg.isMuted)
      }
      // Priority 2: Suppress automatic volume change popup when Bluetooth device connects
      if (Date.now() >= suppressVolumeUntil) {
        sendToWindow('hud:volume-changed', cachedState.volume)
      }
      break

    case 'brightness':
      cachedState.brightness = {
        level: typeof msg.level === 'number' ? msg.level : cachedState.brightness.level,
        supported: Boolean(msg.supported)
      }
      sendToWindow('hud:brightness-changed', cachedState.brightness)
      break

    case 'connectivity':
      cachedState.connectivity = {
        wifiEnabled: Boolean(msg.wifiEnabled),
        wifiConnected: Boolean(msg.wifiConnected),
        wifiSsid: String(msg.wifiSsid || ''),
        bluetoothEnabled: Boolean(msg.bluetoothEnabled)
      }
      sendToWindow('hud:connectivity-changed', cachedState.connectivity)
      break

    case 'bluetooth_device':
    case 'bluetooth_connected':
      handleBluetoothDeviceMessage(msg)
      break

    case 'system_toggle': {
      const kind = String(msg.kind || 'bluetooth')
      // Only Bluetooth and Wi-Fi system toggles are supported
      if (kind !== 'bluetooth' && kind !== 'wifi') break

      const enabled = Boolean(msg.enabled)
      const title = String(msg.title || '')
      let subtitle = String(msg.subtitle || '').trim()

      // Filter out technical jargon subtitles
      if (
        subtitle.toLowerCase().includes('radio') ||
        subtitle.toLowerCase().includes('power throttling') ||
        subtitle.toLowerCase() === 'standard power' ||
        subtitle.toLowerCase() === 'normal power'
      ) {
        subtitle = ''
      }

      sendToWindow('hud:system-toggle', { kind, enabled, title, subtitle })
      break
    }

    default:
      break
  }
}

/**
 * Handle incoming stdout chunks from the helper process
 */
function handleStdoutChunk(chunk) {
  stdoutBuffer += chunk.toString('utf8')
  const lines = stdoutBuffer.split('\n')
  stdoutBuffer = lines.pop() // Retain incomplete remainder

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || !line.startsWith('{')) continue
    try {
      const parsed = JSON.parse(line)
      handleJsonMessage(parsed)
    } catch { }
  }
}

/**
 * Initialize Hardware HUD Manager & spawn background helper
 */
export function initHardwareHud(getWindow) {
  getWindowRef = getWindow

  const helperPath = resolveHelperPath()
  if (!helperPath) {
    console.warn('[HardwareHud] Helper binary not found, running with fallback defaults')
    return
  }

  try {
    helperProcess = spawn(helperPath, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore']
    })

    helperProcess.stdout.on('data', handleStdoutChunk)

    helperProcess.on('error', (err) => {
      console.warn('[HardwareHud] Helper process error:', err)
    })

    helperProcess.on('exit', (code) => {
      helperProcess = null
      if (!isQuitting) {
        console.warn(`[HardwareHud] Helper process exited with code ${code}, will restart if needed`)
      }
    })

    console.log('[HardwareHud] Helper process started successfully')
  } catch (err) {
    console.error('[HardwareHud] Failed to spawn helper process:', err)
  }
}

/**
 * Stop and clean up the helper process on app exit
 */
export function stopHardwareHud() {
  isQuitting = true
  if (helperProcess) {
    try {
      helperProcess.stdin.write('EXIT\n')
    } catch { }
    try {
      helperProcess.kill()
    } catch { }
    helperProcess = null
  }
}

/**
 * Set master system volume (0–100) with clean throttling
 */
export function setMasterVolume(level) {
  const bounded = Math.max(0, Math.Min ? Math.Min(100, level) : Math.min(100, level))
  pendingVolume = bounded

  // Optimistically update cache immediately for instant UI feedback
  cachedState.volume.level = bounded
  cachedState.volume.isMuted = false

  if (volumeThrottleTimer) return

  volumeThrottleTimer = setTimeout(() => {
    volumeThrottleTimer = null
    if (pendingVolume !== null && helperProcess && helperProcess.stdin) {
      try {
        helperProcess.stdin.write(`SET_VOLUME ${pendingVolume}\n`)
      } catch { }
      pendingVolume = null
    }
  }, 35) // ~30fps smooth rate limiting
}

/**
 * Toggle Windows master volume mute
 */
export function toggleMasterMute() {
  cachedState.volume.isMuted = !cachedState.volume.isMuted
  if (helperProcess && helperProcess.stdin) {
    try {
      helperProcess.stdin.write('TOGGLE_MUTE\n')
    } catch { }
  }
  return cachedState.volume
}

/**
 * Set screen brightness (0–100) with clean throttling
 */
export function setScreenBrightness(level) {
  const bounded = Math.max(0, Math.min(100, level))
  pendingBrightness = bounded

  cachedState.brightness.level = bounded

  if (brightnessThrottleTimer) return

  brightnessThrottleTimer = setTimeout(() => {
    brightnessThrottleTimer = null
    if (pendingBrightness !== null && helperProcess && helperProcess.stdin) {
      try {
        helperProcess.stdin.write(`SET_BRIGHTNESS ${pendingBrightness}\n`)
      } catch { }
      pendingBrightness = null
    }
  }, 30)
}

/**
 * Return current cached hardware state
 */
export function getHardwareHudState() {
  return cachedState
}
