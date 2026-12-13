import { Music2, Timer, CheckSquare, Droplets, FolderDown, ArrowLeftRight, ClipboardList, Activity, CloudSun, CalendarDays, Bell } from 'lucide-react'
import { hexToRgb, isValidHex } from '../components/CompanionEyes.jsx'

export const DEFAULT_ACCENT_COLOR = '#38bdf8'
export const DEFAULT_EYE_COLOR = '#38bdf8'

export const ACCENT_PRESETS = [
  { name: 'Milu Cyan', hex: '#38bdf8' },
  { name: 'Ocean Blue', hex: '#60a5fa' },
  { name: 'Mint Teal', hex: '#2dd4bf' },
  { name: 'Emerald', hex: '#34d399' },
  { name: 'Iris Violet', hex: '#a78bfa' },
  { name: 'Warm Amber', hex: '#fbbf24' },
  { name: 'Coral Rose', hex: '#fb7185' }
]

export const EYE_COLOR_PRESETS = [
  { name: 'Milu Cyan', hex: '#38bdf8' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Violet', hex: '#a855f7' },
  { name: 'Rose', hex: '#f43f5e' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Moonlight', hex: '#e2e8f0' }
]

/**
 * Extensible registry of implemented Milu modules.
 * Future modules can be added here to automatically appear in Settings > Modules
 * and participate in visibility toggling without rewriting Settings.
 */
export const MODULES_REGISTRY = [
  {
    id: 'music',
    label: 'Music',
    description: 'Now Playing vinyl turntable, track metadata, and media controls.',
    icon: Music2
  },
  {
    id: 'pomodoro',
    label: 'Pomodoro',
    description: 'Focus timer, break sessions, and compact final-countdown indicator.',
    icon: Timer
  },
  {
    id: 'todo',
    label: 'Tasks',
    description: 'Quick task list with priorities, due dates, inline editing, and filters.',
    icon: CheckSquare
  },
  {
    id: 'water',
    label: 'Water Tracker',
    description: 'Daily hydration gauge with custom quick-add amounts and daily goals.',
    icon: Droplets
  },
  {
    id: 'shelf',
    label: 'Quick File Shelf',
    description: 'Temporary file & folder staging shelf with drag-and-drop and copy.',
    icon: FolderDown
  },
  {
    id: 'converter',
    label: 'Converter',
    description: 'Offline file converter for PDF, Word, Slides, Images, and Spreadsheets.',
    icon: ArrowLeftRight,
    defaultEnabled: true
  },
  {
    id: 'clipboard',
    label: 'Clipboard',
    description: 'Opt-in local history for copied text and images with search and pinning.',
    icon: ClipboardList,
    defaultEnabled: false
  },
  {
    id: 'system',
    label: 'System Monitor',
    description: 'Real-time CPU, RAM, disk, battery, and uptime telemetry with zero overhead.',
    icon: Activity,
    defaultEnabled: false
  },
  {
    id: 'weather',
    label: 'Clock & Weather',
    description: 'Live clock and local weather forecast powered by Open-Meteo.',
    icon: CloudSun,
    defaultEnabled: false
  },
  {
    id: 'calendar',
    label: 'Calendar',
    description: 'Local-first month calendar and daily agenda planner with event tracking.',
    icon: CalendarDays,
    defaultEnabled: false
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Windows 11 notification capture and smart OTP history with one-click copy.',
    icon: Bell,
    defaultEnabled: true
  }
]

export const DEFAULT_ENABLED_MODULES = Object.fromEntries(
  MODULES_REGISTRY.map((m) => [m.id, m.defaultEnabled !== false])
)

export function applyAccentCssVars(accentHex) {
  const safeHex = isValidHex(accentHex)
    ? accentHex.startsWith('#')
      ? accentHex
      : `#${accentHex}`
    : DEFAULT_ACCENT_COLOR
  const rgb = hexToRgb(safeHex) || { r: 56, g: 189, b: 248 }
  const root = document.documentElement
  root.style.setProperty('--milu-accent', safeHex)
  root.style.setProperty('--milu-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`)
}
