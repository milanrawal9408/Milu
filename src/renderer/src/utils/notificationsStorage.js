const STORAGE_KEY = 'milu_notifications_v1'

export function getStoredNotifications() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {}
  return []
}

export function saveStoredNotifications(items) {
  if (!Array.isArray(items)) return
  const list = items.slice(0, 50)

  const trySave = (data) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      return true
    } catch {
      return false
    }
  }

  // Attempt 1: Standard cleanup (keep avatars for newest 15, strip for older)
  let candidate = list.map((item, idx) => {
    let sanitized = item
    if (idx >= 15 && sanitized?.avatarDataUrl) {
      const { avatarDataUrl, ...rest } = sanitized
      sanitized = rest
    }
    return sanitized
  })
  if (trySave(candidate)) return

  // Attempt 2: Keep avatars for only newest 5, strip older
  candidate = list.map((item, idx) => {
    let sanitized = item
    if (idx >= 5 && sanitized?.avatarDataUrl) {
      const { avatarDataUrl, ...rest } = sanitized
      sanitized = rest
    }
    return sanitized
  })
  if (trySave(candidate)) return

  // Attempt 3: Strip all avatarDataUrls, keep iconDataUrls
  candidate = list.map((item) => {
    if (item?.avatarDataUrl) {
      const { avatarDataUrl, ...rest } = item
      return rest
    }
    return item
  })
  if (trySave(candidate)) return

  // Attempt 4: Strip both avatarDataUrls and iconDataUrls (keep all text, IDs, timestamps, app names, OTPs)
  candidate = list.map((item) => {
    const { avatarDataUrl, iconDataUrl, ...rest } = item || {}
    return rest
  })
  trySave(candidate)
}
