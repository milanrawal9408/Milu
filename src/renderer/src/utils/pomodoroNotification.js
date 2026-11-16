/**
 * System notification dispatcher for Pomodoro completions.
 * Routes through secure Electron IPC bridge with browser Notification fallback.
 */

export async function showPomodoroNotification({ title, body, silent = true }) {
  try {
    if (window.api?.notification?.show) {
      const res = await window.api.notification.show({ title, body, silent })
      if (res?.success) return true
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body, silent })
        return true
      } else if (Notification.permission !== 'denied') {
        const perm = await Notification.requestPermission()
        if (perm === 'granted') {
          new Notification(title, { body, silent })
          return true
        }
      }
    }
  } catch (err) {
    console.warn('[PomodoroNotification] Notification dispatch failed:', err)
  }
  return false
}
