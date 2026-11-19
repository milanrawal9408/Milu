import React from 'react'
import { motion } from 'framer-motion'
import { Bell } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'

/**
 * CompactCalendarAlert
 * High-urgency scheduled event reminder indicator matching the exact
 * layout geometry, spacing, and typography of CompactNowPlaying and CompactClipboardToast:
 *
 * Left to right:
 * 1. Living Companion Eyes on far left (38x28px slot).
 * 2. 28x28px rounded thumbnail slot rendering the event's chosen emoji.
 * 3. Two-line compact text block: event title (bold white) + event time (cyan font).
 * 4. Subtle cyan bell indicator badge on far right.
 */
export default function CompactCalendarAlert({
  eyeColor = '#38bdf8',
  isHovered = false,
  companionEnabled = true,
  isPaused = false,
  item = null,
  onClick = null
}) {
  const emoji = item?.emoji || '📅'
  const title = item?.title || 'Event Reminder'
  const time = item?.time || 'Now'

  return (
    <div
      data-testid="compact-calendar-alert"
      onClick={onClick}
      className="w-full h-full pl-3.5 pr-4 flex items-center justify-between select-none pointer-events-auto cursor-pointer"
      title="Click to view calendar event"
    >
      {/* 1. Living Companion Eyes — Far Left */}
      <div
        className="shrink-0 flex items-center justify-center w-[38px] h-[28px] relative"
        title="Milu Companion"
      >
        {companionEnabled ? (
          <CompanionEyes
            isAwake={true}
            color={eyeColor}
            isHovered={isHovered}
            isPaused={isPaused}
            isWaving={false}
          />
        ) : (
          <div
            className="w-5 h-[2.5px] rounded-full opacity-55"
            style={{ backgroundColor: 'var(--milu-accent, #38bdf8)' }}
          />
        )}
      </div>

      {/* 2 + 3. Thumbnail Slot (Emoji) + Text Content */}
      <motion.div
        key={item?.id || 'alert'}
        initial={{ opacity: 0.6, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="flex-1 min-w-0 flex items-center"
      >
        {/* 2. 28x28px Rounded Thumbnail Slot rendering the chosen Emoji */}
        <div
          data-testid="compact-calendar-thumbnail"
          className="w-[28px] h-[28px] rounded-[7px] bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center overflow-hidden shrink-0 shadow-sm relative ml-2.5"
        >
          <span
            data-testid="compact-calendar-alert-emoji"
            className="text-[15px] leading-none select-none"
          >
            {emoji}
          </span>
        </div>

        {/* 3. Event Title & Scheduled Time */}
        <div className="flex-1 min-w-0 flex flex-col justify-center ml-2.5 mr-2 leading-tight">
          <span
            data-testid="compact-calendar-alert-title"
            className="text-[11px] font-semibold text-white truncate drop-shadow-sm leading-snug tracking-tight"
            title={title}
          >
            {title}
          </span>
          <span
            data-testid="compact-calendar-alert-time"
            className="text-[9px] font-mono text-cyan-400 truncate leading-none mt-0.5 tracking-normal"
            title={time}
          >
            {time}
          </span>
        </div>
      </motion.div>

      {/* 4. Subtle Bell Chime Icon — Far Right */}
      <div className="shrink-0 flex items-center justify-end">
        <div className="w-5 h-5 rounded-full bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
          <Bell size={11} strokeWidth={2} shapeRendering="geometricPrecision" />
        </div>
      </div>
    </div>
  )
}
