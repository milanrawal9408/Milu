import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { fileURLToPath } from 'url'
import { bootLog } from './bootLog.js'
import { readRawSettingsFile } from './settingsStore.js'
import { updateHideReason } from './window.js'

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
    path.join(process.resourcesPath || '', 'resources', 'hardware-hud-helper.exe'),
    path.join(process.resourcesPath || '', 'hardware-hud-helper.exe'),
    path.join(app.getAppPath(), 'resources/hardware-hud-helper.exe'),
    path.join(__dirname, '../../resources/hardware-hud-helper.exe')
  ]
  if (!app.isPackaged) {
    candidates.push(path.join(process.cwd(), 'resources/hardware-hud-helper.exe'))
  }

  return candidates.filter(Boolean).find((p) => {
    try {
      return fs.existsSync(p)
    } catch {
      return false
    }
  }) || null
}

/**
 * Normalize an app name into a clean icon key.
 * Allowed keys: "whatsapp", "discord", "chrome", "edge", "telegram", "mail", "teams", "slack", "spotify", "windows", "default"
 */
export function classifyApp(appName) {
  if (!appName || typeof appName !== 'string') return 'default'
  const lower = appName.trim().toLowerCase()

  if (lower.includes('whatsapp')) return 'whatsapp'
  if (lower.includes('discord')) return 'discord'
  if (lower.includes('chrome')) return 'chrome'
  if (lower.includes('edge')) return 'edge'
  if (lower.includes('telegram')) return 'telegram'
  if (lower.includes('mail') || lower.includes('outlook') || lower.includes('thunderbird')) return 'mail'
  if (lower.includes('teams')) return 'teams'
  if (lower.includes('slack')) return 'slack'
  if (lower.includes('spotify')) return 'spotify'
  if (lower.includes('windows') || lower.includes('system') || lower.includes('settings')) return 'windows'

  return 'default'
}

function isFalsePositiveNumber(num, fullText) {
  const val = parseInt(num, 10)
  // Check for 4-digit years (e.g. 1990 - 2035)
  if (num.length === 4 && val >= 1990 && val <= 2035) return true

  // Check if preceded by currency symbols ($, €, £, ₹, ¥)
  const idx = fullText.indexOf(num)
  if (idx > 0) {
    const prevChar = fullText[idx - 1]
    if (/[\$€£₹¥]/.test(prevChar)) return true
    // Check if preceded by date separator (e.g. 2026-11-20)
    if (prevChar === '-' || prevChar === '/') return true
  }

  return false
}

/**
 * Smart OTP Extraction.
 * Detect 4- to 8-digit verification/OTP codes when paired with verification context keywords:
 * (otp, code, verification, verify, pin, passcode, login, security, 2fa, authentication).
 * Avoids false positives on years (1990–2035), phone numbers, or currency amounts.
 */
export function extractOtpCode(text) {
  if (!text || typeof text !== 'string') return null
  const lower = text.toLowerCase()

  const hasKeyword = /\b(otp|code|verification|verify|pin|passcode|login|security|2fa|authentication)\b/i.test(lower)
  if (!hasKeyword) return null

  // 1. Direct match: keyword followed by separators and 4-8 digits
  const directRegex = /\b(?:otp|code|pin|passcode|verification|2fa|verify)(?:[\s:=-]+(?:is|:|-|=)?\s*)([0-9]{4,8})\b/i
  const directMatch = text.match(directRegex)
  if (directMatch) {
    const candidate = directMatch[1]
    if (!isFalsePositiveNumber(candidate, text)) {
      return candidate
    }
  }

  // 2. Dash-separated 6-digit code: e.g. "123-456"
  const dashMatch = text.match(/\b([0-9]{3})-([0-9]{3})\b/)
  if (dashMatch) {
    return `${dashMatch[1]}${dashMatch[2]}`
  }

  // 3. Any 4-8 digit standalone sequence if context keyword is present
  const matches = text.matchAll(/\b([0-9]{4,8})\b/g)
  for (const match of matches) {
    const num = match[1]
    if (!isFalsePositiveNumber(num, text)) {
      return num
    }
  }

  return null
}

export function isSnippingToolSuppressed() {
  try {
    const s = readRawSettingsFile()
    if (typeof s.ignoreSnippingTool === 'boolean') {
      return s.ignoreSnippingTool
    }
  } catch {}
  return true // default: true
}

export function shouldSuppressNotification(notif, ignoreSnippingTool = true) {
  if (!notif) return true

  const primaryId = String(notif.primaryId || '').toLowerCase()
  const appName = String(notif.appName || '').toLowerCase()
  const title = String(notif.title || '').toLowerCase()
  const body = String(notif.body || '').toLowerCase()

  // Always suppress Milu's own notifications
  if (primaryId.includes('com.milu.productivityisland') || appName.includes('milu')) {
    return true
  }

  // Suppress Snipping Tool notifications whenever ignoreSnippingTool is true
  if (ignoreSnippingTool) {
    const isSnippingApp =
      primaryId.includes('screensketch') ||
      primaryId.includes('snipping tool') ||
      primaryId.includes('snippingtool') ||
      primaryId.includes('screensnip') ||
      primaryId.includes('screen snipping') ||
      appName.includes('screensketch') ||
      appName.includes('snipping tool') ||
      appName.includes('snippingtool') ||
      appName.includes('screensnip') ||
      appName.includes('screen snipping')

    const isSnippingContent =
      title.includes('screenshot copied to clipboard') ||
      title.includes('snip saved to clipboard') ||
      title.includes('markup and share') ||
      body.includes('screenshot copied to clipboard') ||
      body.includes('snip saved to clipboard') ||
      body.includes('markup and share')

    if (isSnippingApp || isSnippingContent) {
      return true
    }
  }

  return false
}

export function handleNotificationMessage(msg) {
  if (!msg || typeof msg !== 'object') return
  const appName = typeof msg.appName === 'string' && msg.appName.trim() ? msg.appName.trim() : 'Notification'
  const primaryId = typeof msg.primaryId === 'string' ? msg.primaryId.trim() : ''
  const launchArgs = typeof msg.launchArgs === 'string' ? msg.launchArgs : ''
  const activationType = typeof msg.activationType === 'string' ? msg.activationType : 'foreground'
  const title = typeof msg.title === 'string' ? msg.title.trim() : ''
  const body = typeof msg.body === 'string' ? msg.body.trim() : ''
  const id = typeof msg.id === 'string' ? msg.id : `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const wpnId = typeof msg.wpnId === 'number' ? msg.wpnId : 0
  const tag = typeof msg.tag === 'string' ? msg.tag : ''
  const group = typeof msg.group === 'string' ? msg.group : ''
  const timestamp = typeof msg.timestamp === 'number' ? msg.timestamp : Date.now()
  const iconDataUrl = typeof msg.iconDataUrl === 'string' && msg.iconDataUrl.startsWith('data:image/') ? msg.iconDataUrl : null
  const avatarDataUrl = typeof msg.avatarDataUrl === 'string' && msg.avatarDataUrl.startsWith('data:image/') ? msg.avatarDataUrl : null
  const avatarCircular = Boolean(msg.avatarCircular)

  const appKey = classifyApp(appName)
  const combinedText = `${title} ${body}`
  const otpCode = extractOtpCode(combinedText)

  const payload = {
    id,
    wpnId,
    tag,
    group,
    appName,
    primaryId,
    launchArgs,
    activationType,
    iconDataUrl,
    avatarDataUrl,
    avatarCircular,
    appKey,
    title,
    body,
    timestamp,
    otpCode
  }

  // Pre-filter: Check suppression
  const snippingSuppressed = isSnippingToolSuppressed()
  if (shouldSuppressNotification(payload, snippingSuppressed)) {
    bootLog(
      'HardwareHud',
      `Suppressed incoming notification (app=${payload.appName || 'unknown'}, snipping=${snippingSuppressed}, title=${JSON.stringify(String(payload.title || '').slice(0, 40))})`
    )
    return null
  }

  bootLog(
    'HardwareHud',
    `Notification captured -> IPC notifications:incoming (app=${payload.appName || 'unknown'}, title=${JSON.stringify(String(payload.title || '').slice(0, 48))})`
  )
  sendToWindow('notifications:incoming', payload)
  return payload
}

export function sendTestNotification(override = {}) {
  const payload = {
    id: override.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    wpnId: typeof override.wpnId === 'number' ? override.wpnId : 0,
    tag: override.tag || '',
    group: override.group || '',
    appName: override.appName || 'WhatsApp',
    primaryId: override.primaryId || '',
    launchArgs: override.launchArgs || '',
    activationType: override.activationType || 'foreground',
    iconDataUrl: override.iconDataUrl || null,
    avatarDataUrl: override.avatarDataUrl || null,
    avatarCircular: override.avatarCircular !== undefined ? Boolean(override.avatarCircular) : false,
    appKey: classifyApp(override.appName || 'WhatsApp'),
    title: override.title || 'Security Team',
    body: override.body || 'Your Milu verification code is 849201. Do not share.',
    timestamp: override.timestamp || Date.now(),
    otpCode: override.otpCode !== undefined ? override.otpCode : extractOtpCode(`${override.title || ''} ${override.body || 'Your Milu verification code is 849201. Do not share.'}`)
  }

  if (!override.force && shouldSuppressNotification(payload, isSnippingToolSuppressed())) {
    return null
  }

  sendToWindow('notifications:incoming', payload)
  return payload
}

/**
 * Dispatch notification activation request to hardware helper
 */
export function activateNotification(notif) {
  if (!notif) return { ok: false, error: 'No notification provided' }
  if (!helperProcess || !helperProcess.stdin) {
    console.warn('[HardwareHud] Helper process not available to activate notification')
    return { ok: false, error: 'Hardware helper process not running' }
  }

  try {
    const payload = {
      primaryId: notif.primaryId || '',
      launchArgs: notif.launchArgs || '',
      activationType: notif.activationType || 'foreground',
      appName: notif.appName || ''
    }
    const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
    helperProcess.stdin.write(`ACTIVATE_NOTIFICATION ${b64}\n`)
    return { ok: true }
  } catch (err) {
    console.error('[HardwareHud] Failed to dispatch ACTIVATE_NOTIFICATION:', err)
    return { ok: false, error: err.message }
  }
}

/**
 * Dispatch clear all notifications request to hardware helper
 */
export function clearAllNotifications(primaryIds = []) {
  if (!helperProcess || !helperProcess.stdin) {
    console.warn('[HardwareHud] Helper process not available to clear notifications')
    return { ok: false, error: 'Hardware helper process not running' }
  }

  try {
    const ids = Array.isArray(primaryIds) ? primaryIds.filter(Boolean) : []
    const payload = { primaryIds: ids }
    const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
    helperProcess.stdin.write(`CLEAR_ALL_NOTIFICATIONS ${b64}\n`)
    return { ok: true }
  } catch (err) {
    console.error('[HardwareHud] Failed to dispatch CLEAR_ALL_NOTIFICATIONS:', err)
    return { ok: false, error: err.message }
  }
}

/**
 * Dispatch dismiss notification request to hardware helper
 */
export function dismissNotification(notif) {
  if (!notif) return { ok: false, error: 'No notification provided' }
  if (!helperProcess || !helperProcess.stdin) {
    console.warn('[HardwareHud] Helper process not available to dismiss notification')
    return { ok: false, error: 'Hardware helper process not running' }
  }

  try {
    const payload = {
      primaryId: notif.primaryId || '',
      tag: notif.tag || '',
      group: notif.group || '',
      wpnId: typeof notif.wpnId === 'number' ? notif.wpnId : 0
    }
    const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
    helperProcess.stdin.write(`DISMISS_NOTIFICATION ${b64}\n`)
    return { ok: true }
  } catch (err) {
    console.error('[HardwareHud] Failed to dispatch DISMISS_NOTIFICATION:', err)
    return { ok: false, error: err.message }
  }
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

    case 'notification':
      handleNotificationMessage(msg)
      break

    case 'notification_activate_result':
      console.log('[HardwareHud] Notification activation result:', msg)
      break

    case 'notifications_clear_result':
      console.log('[HardwareHud] Clear all notifications result:', msg)
      break

    case 'notification_dismiss_result':
      console.log('[HardwareHud] Dismiss notification result:', msg)
      break

    case 'snipping_state': {
      const active = Boolean(msg.active)
      updateHideReason('snipping', active)
      break
    }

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
    bootLog('HardwareHud', 'Helper binary not found')
    console.warn('[HardwareHud] Helper binary not found, running with fallback defaults')
    return
  }

  try {
    bootLog('HardwareHud', `Spawning helper: ${helperPath}`)
    helperProcess = spawn(helperPath, [], {
      cwd: path.dirname(helperPath),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore']
    })

    helperProcess.stdout.on('data', handleStdoutChunk)

    helperProcess.on('error', (err) => {
      bootLog('HardwareHud', `Helper process error: ${err?.message || err}`)
      console.warn('[HardwareHud] Helper process error:', err)
      updateHideReason('snipping', false)
    })

    helperProcess.on('exit', (code) => {
      helperProcess = null
      updateHideReason('snipping', false)
      if (!isQuitting) {
        bootLog('HardwareHud', `Helper process exited unexpectedly with code ${code}`)
        console.warn(`[HardwareHud] Helper process exited with code ${code}, will restart if needed`)
      }
    })

    bootLog('HardwareHud', `Notification watcher & helper active (pid=${helperProcess.pid || 'unknown'})`)
    console.log('[HardwareHud] Helper process started successfully')
  } catch (err) {
    bootLog('HardwareHud', `Failed to spawn helper process: ${err?.message || err}`)
    console.error('[HardwareHud] Failed to spawn helper process:', err)
  }
}

/**
 * Stop and clean up the helper process on app exit
 */
export function stopHardwareHud() {
  isQuitting = true
  updateHideReason('snipping', false)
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
