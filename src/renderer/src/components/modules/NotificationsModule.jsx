import React, { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bell,
  Trash2,
  X,
  Copy,
  Check,
  MessageCircle,
  Gamepad2,
  Globe,
  Send,
  Mail,
  Users,
  Hash,
  Music2,
  Monitor
} from 'lucide-react'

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

export function formatNotificationRelativeTime(timestamp) {
  if (!timestamp || !Number.isFinite(timestamp)) return 'Just now'
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (diffSec < 15) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay === 1) return 'Yesterday'
  if (diffDay < 7) return `${diffDay}d ago`
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function renderAppIconComponent(appKey, eyeColor = '#38bdf8', size = 16) {
  const iconProps = {
    size,
    strokeWidth: 2,
    style: { color: eyeColor },
    className: 'shrink-0',
    shapeRendering: 'geometricPrecision'
  }
  switch ((appKey || 'default').toLowerCase()) {
    case 'whatsapp':
      return <MessageCircle {...iconProps} />
    case 'discord':
      return <Gamepad2 {...iconProps} />
    case 'chrome':
    case 'edge':
      return <Globe {...iconProps} />
    case 'telegram':
      return <Send {...iconProps} />
    case 'mail':
      return <Mail {...iconProps} />
    case 'teams':
      return <Users {...iconProps} />
    case 'slack':
      return <Hash {...iconProps} />
    case 'spotify':
      return <Music2 {...iconProps} />
    case 'windows':
      return <Monitor {...iconProps} />
    default:
      return <Bell {...iconProps} />
  }
}

export function NotificationAppIcon({ iconDataUrl, appKey, eyeColor, size = 20 }) {
  const [hasError, setHasError] = useState(false)
  if (iconDataUrl && !hasError) {
    return (
      <img
        src={iconDataUrl}
        alt=""
        className="w-5 h-5 rounded-[4px] object-contain shrink-0 select-none"
        draggable={false}
        onError={() => setHasError(true)}
      />
    )
  }
  return renderAppIconComponent(appKey, eyeColor, size)
}

export function NotificationAvatarBadge({
  avatarDataUrl,
  iconDataUrl,
  appKey,
  eyeColor,
  size = 36,
  badgeSize = 14
}) {
  const [avatarErr, setAvatarErr] = useState(false)
  const [iconErr, setIconErr] = useState(false)

  const showAvatar = avatarDataUrl && !avatarErr

  if (!showAvatar) {
    if (iconDataUrl && !iconErr) {
      return (
        <img
          src={iconDataUrl}
          alt=""
          className={`${size >= 36 ? 'w-5 h-5' : 'w-4 h-4'} rounded-[4px] object-contain shrink-0 select-none`}
          draggable={false}
          onError={() => setIconErr(true)}
        />
      )
    }
    return renderAppIconComponent(appKey, eyeColor, size >= 36 ? 18 : 16)
  }

  return (
    <div className="relative shrink-0 select-none" style={{ width: size, height: size }}>
      <img
        src={avatarDataUrl}
        alt=""
        className="w-full h-full rounded-full object-cover shrink-0 select-none"
        draggable={false}
        onError={() => setAvatarErr(true)}
      />
      {iconDataUrl && !iconErr ? (
        <img
          src={iconDataUrl}
          alt=""
          className={`absolute -bottom-0.5 -right-0.5 ${
            badgeSize === 14 ? 'w-3.5 h-3.5' : 'w-3 h-3'
          } rounded-[3px] ring-[1.5px] ring-black bg-black object-contain shrink-0 select-none`}
          draggable={false}
          onError={() => setIconErr(true)}
        />
      ) : (
        <div
          className={`absolute -bottom-0.5 -right-0.5 ${
            badgeSize === 14 ? 'w-3.5 h-3.5' : 'w-3 h-3'
          } rounded-[3px] ring-[1.5px] ring-black bg-black flex items-center justify-center shrink-0`}
        >
          {renderAppIconComponent(appKey, eyeColor, badgeSize === 14 ? 10 : 8)}
        </div>
      )}
    </div>
  )
}

export default function NotificationsModule({
  notifications: propNotifications,
  onDismissNotification,
  onClearAllNotifications,
  onCopyOtp,
  onActivateNotification,
  eyeColor = '#38bdf8',
  onClearUnread
}) {
  const [internalItems, setInternalItems] = useState(() => getStoredNotifications())
  const items = propNotifications !== undefined ? propNotifications : internalItems
  const [copiedId, setCopiedId] = useState(null)

  // Clear unread badge on mount
  useEffect(() => {
    onClearUnread?.()
  }, [onClearUnread])

  // Sync with live incoming notifications if propNotifications not provided
  useEffect(() => {
    if (propNotifications !== undefined) return
    const handleStorageChange = () => {
      setInternalItems(getStoredNotifications())
    }
    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [propNotifications])

  const handleClearAll = useCallback((e) => {
    e?.stopPropagation()
    if (onClearAllNotifications) {
      onClearAllNotifications()
    } else {
      setInternalItems([])
      saveStoredNotifications([])
    }
  }, [onClearAllNotifications])

  const handleDismissItem = useCallback((id, e) => {
    e?.stopPropagation()
    const item = items.find((it) => it.id === id)
    if (onDismissNotification) {
      onDismissNotification(item || id)
    } else {
      setInternalItems((prev) => {
        const next = prev.filter((it) => it.id !== id)
        saveStoredNotifications(next)
        return next
      })
    }
  }, [items, onDismissNotification])

  const handleCopyOtp = useCallback(async (id, code, e) => {
    e?.stopPropagation()
    if (!code) return
    if (onCopyOtp) {
      await onCopyOtp(id, code)
    } else {
      try {
        if (window.api?.notifications?.copyOtp) {
          await window.api.notifications.copyOtp(code)
        } else if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(code)
        }
      } catch {}
    }
    setCopiedId(id)
    setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur))
    }, 1800)
  }, [onCopyOtp])

  return (
    <div
      data-testid="notifications-module"
      className="relative w-full h-full flex flex-col min-h-0 pt-0.5 pb-1 px-3 select-none text-white pointer-events-auto"
    >
      {/* Header: Title + Count Badge + Clear All */}
      <div className="w-full flex items-center justify-between shrink-0 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#A1A1AA] leading-none">
            Notifications
          </span>
          {items.length > 0 && (
            <span
              data-testid="notifications-count-badge"
              className="px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums bg-white/[0.08] text-white/80 leading-none"
            >
              {items.length}
            </span>
          )}
        </div>

        {items.length > 0 && (
          <button
            type="button"
            data-testid="notifications-clear-all-btn"
            onClick={handleClearAll}
            className="flex items-center gap-1 text-[10.5px] font-medium text-[#A1A1AA] hover:text-rose-400 transition-colors duration-150 cursor-pointer pointer-events-auto leading-none"
            title="Clear all notification history"
          >
            <Trash2 size={12} strokeWidth={2} />
            <span>Clear all</span>
          </button>
        )}
      </div>

      {/* Scrollable Feed or Clean Empty State */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5 scroll-smooth milu-tasks-scroll">
        {items.length === 0 ? (
          <div
            data-testid="notifications-empty-state"
            className="h-full flex flex-col items-center justify-center text-center py-6"
          >
            <Bell size={20} strokeWidth={2} className="text-white/25 mb-1.5" />
            <span className="text-[12px] font-medium text-white/40 tracking-tight leading-snug">
              No recent notifications
            </span>
            <span className="text-[10px] text-white/25 mt-0.5">
              Windows 11 toast alerts and verification codes appear here
            </span>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {items.map((item) => {
              const isCopied = copiedId === item.id
              return (
                <motion.div
                  key={item.id}
                  data-testid={`notification-row-${item.id}`}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => onActivateNotification?.(item)}
                  className="w-full p-2.5 rounded-[12px] bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.07] transition-colors relative group cursor-pointer"
                >
                  {/* Notification Content: DP + Badge layout if avatarDataUrl present, else clean App Icon layout */}
                  {item.avatarDataUrl ? (
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="shrink-0 mt-0.5">
                        <NotificationAvatarBadge
                          avatarDataUrl={item.avatarDataUrl}
                          iconDataUrl={item.iconDataUrl}
                          appKey={item.appKey}
                          eyeColor={eyeColor}
                          size={36}
                          badgeSize={14}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="text-[10px] font-medium text-white/50 shrink-0">
                              {item.appName}
                            </span>
                            <span className="text-[12px] font-semibold text-white truncate min-w-0">
                              {item.title || item.body || item.appName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[9.5px] text-white/40 tabular-nums">
                              {formatNotificationRelativeTime(item.timestamp)}
                            </span>
                            <button
                              type="button"
                              data-testid={`notification-dismiss-${item.id}`}
                              onClick={(e) => handleDismissItem(item.id, e)}
                              className="w-4 h-4 rounded-full flex items-center justify-center text-white/35 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                              title="Dismiss notification"
                            >
                              <X size={12} strokeWidth={2} />
                            </button>
                          </div>
                        </div>
                        {item.body && item.title && item.body.trim() !== item.title.trim() ? (
                          <p className="text-[11px] text-white/70 line-clamp-2 leading-relaxed mt-0.5 select-text">
                            {item.body}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Top line: Icon + App Name + Title + Timestamp + Dismiss */}
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div className="shrink-0 flex items-center justify-center">
                            <NotificationAppIcon
                              iconDataUrl={item.iconDataUrl}
                              appKey={item.appKey}
                              eyeColor={eyeColor}
                              size={20}
                            />
                          </div>
                          <span className="text-[10px] font-medium text-white/50 shrink-0">
                            {item.appName}
                          </span>
                          <span className="text-[12px] font-semibold text-white truncate min-w-0">
                            {item.title || item.body || item.appName}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[9.5px] text-white/40 tabular-nums">
                            {formatNotificationRelativeTime(item.timestamp)}
                          </span>
                          <button
                            type="button"
                            data-testid={`notification-dismiss-${item.id}`}
                            onClick={(e) => handleDismissItem(item.id, e)}
                            className="w-4 h-4 rounded-full flex items-center justify-center text-white/35 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title="Dismiss notification"
                          >
                            <X size={12} strokeWidth={2} />
                          </button>
                        </div>
                      </div>

                      {/* Body Preview */}
                      {item.body && item.title && item.body.trim() !== item.title.trim() ? (
                        <p className="text-[11px] text-white/70 line-clamp-2 leading-relaxed mt-1 select-text">
                          {item.body}
                        </p>
                      ) : null}
                    </>
                  )}

                  {/* OTP Code Action Chip */}
                  {item.otpCode ? (
                    <div className="mt-2 flex items-center justify-start">
                      <button
                        type="button"
                        data-testid={`notification-copy-otp-${item.id}`}
                        onClick={(e) => handleCopyOtp(item.id, item.otpCode, e)}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-sm"
                        style={{
                          backgroundColor: eyeColor,
                          color: '#0f172a'
                        }}
                        title={`Copy verification code ${item.otpCode}`}
                      >
                        {isCopied ? (
                          <>
                            <Check size={12} strokeWidth={2.5} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={11} strokeWidth={2.2} />
                            <span>Copy {item.otpCode}</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}
                </motion.div>
              )
            })}
          </AnimatePresence>
        )}
      </div>
    </div>
  )
}
