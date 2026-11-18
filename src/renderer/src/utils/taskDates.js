/**
 * Local calendar date utilities for Milu Tasks.
 * Strictly avoids UTC conversion (toISOString) so YYYY-MM-DD dates never shift across timezones.
 */

export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getTodayDateString() {
  return getLocalDateString(new Date())
}

export function getTomorrowDateString() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return getLocalDateString(d)
}

export function parseLocalDateString(dateStr) {
  if (typeof dateStr !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const d = new Date(year, month - 1, day)
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null
  }
  return d
}

export function isDueDateOverdue(dateStr, completed = false) {
  if (!dateStr || completed) return false
  if (!parseLocalDateString(dateStr)) return false
  return dateStr < getTodayDateString()
}

export function formatDueDate(dateStr) {
  const parsed = parseLocalDateString(dateStr)
  if (!parsed) return ''

  const today = getTodayDateString()
  if (dateStr === today) return 'Today'

  const tomorrow = getTomorrowDateString()
  if (dateStr === tomorrow) return 'Tomorrow'

  const currentYear = new Date().getFullYear()
  if (parsed.getFullYear() === currentYear) {
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
