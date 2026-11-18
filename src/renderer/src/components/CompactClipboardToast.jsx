import React from 'react'
import { motion } from 'framer-motion'
import { ClipboardList, Image as ImageIcon, Check } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'

/**
 * CompactClipboardToast
 * Transient compact-island "Copied" notification indicator matching the exact
 * layout geometry, spacing, and typography of CompactNowPlaying and CompactPomodoroCountdown:
 *
 * Left to right:
 * 1. Living Companion Eyes on far left (38x28px slot).
 * 2. 28x28px rounded thumbnail (for image copies) or subtle accent clipboard badge (for text copies).
 * 3. Two-line compact text block: uppercase `COPIED` label + single-line truncated preview or `Image · W×H`.
 * 4. Subtle emerald check badge on far right for balanced weight without clutter.
 */
export default function CompactClipboardToast({
  eyeColor = '#38bdf8',
  isHovered = false,
  companionEnabled = true,
  isPaused = false,
  item = null
}) {
  const isImage = item?.type === 'image'
  const thumbSrc = isImage ? item?.thumbnail || item?.content || null : null
  const hasDimensions =
    isImage &&
    typeof item?.width === 'number' &&
    typeof item?.height === 'number' &&
    item.width > 0 &&
    item.height > 0

  const subtitle = isImage
    ? hasDimensions
      ? `Image · ${item.width}×${item.height}`
      : 'Image'
    : (item?.preview || 'Copied text').trim() || 'Copied text'

  const updateKey = item?.seq ?? item?.id ?? 'toast'

  return (
    <div
      data-testid="compact-clipboard-toast"
      data-item-type={isImage ? 'image' : 'text'}
      className="w-full h-full pl-3.5 pr-4 flex items-center justify-between select-none pointer-events-none"
    >
      {/* 1. Living Companion Eyes — Far Left (exact match to CompactNowPlaying & CompactPomodoroCountdown) */}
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

      {/* 2 + 3. Thumbnail/Badge + Text Content (animates subtly on rapid consecutive copies without blinking eyes) */}
      <motion.div
        key={updateKey}
        initial={{ opacity: 0.6, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        className="flex-1 min-w-0 flex items-center"
      >
        {/* 2. 28x28px Rounded Thumbnail or Subtle Clipboard Badge */}
        {isImage ? (
          <div className="w-[28px] h-[28px] rounded-[7px] bg-white/[0.08] border border-white/15 flex items-center justify-center overflow-hidden shrink-0 shadow-sm relative ml-2.5">
            {thumbSrc ? (
              <img
                src={thumbSrc}
                alt="Copied image"
                data-testid="compact-clipboard-thumbnail"
                className="w-full h-full object-cover"
              />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-white/70" />
            )}
          </div>
        ) : (
          <div
            className="w-[28px] h-[28px] rounded-[7px] border flex items-center justify-center overflow-hidden shrink-0 shadow-sm relative ml-2.5"
            style={{
              backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.12)',
              borderColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.24)'
            }}
          >
            <ClipboardList
              className="w-3.5 h-3.5"
              style={{ color: 'var(--milu-accent, #7dd3fc)' }}
            />
          </div>
        )}

        {/* 3. COPIED Label + Single-Line Truncated Preview */}
        <div className="flex-1 min-w-0 flex flex-col justify-center ml-2.5 mr-2 leading-tight">
          <span
            data-testid="compact-clipboard-label"
            className="text-[8.5px] font-semibold uppercase tracking-[0.14em] leading-none opacity-90"
            style={{ color: 'var(--milu-accent, #7dd3fc)' }}
          >
            Copied
          </span>
          <span
            data-testid="compact-clipboard-preview"
            className="text-[11px] font-medium text-white truncate drop-shadow-sm leading-snug tracking-tight mt-0.5"
            title={subtitle}
          >
            {subtitle}
          </span>
        </div>
      </motion.div>

      {/* 4. Subtle Check Indicator — Far Right */}
      <div
        className="shrink-0 w-[18px] h-[18px] rounded-full bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center"
        aria-hidden="true"
      >
        <Check className="w-2.5 h-2.5 text-emerald-400 stroke-[2.5]" />
      </div>
    </div>
  )
}
