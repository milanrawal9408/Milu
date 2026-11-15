import React from 'react'
import { motion } from 'framer-motion'
import { Music2 } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'

// Stable immutable constants for soundwave lines (prevents re-allocation and mid-animation interruptions)
const LINE1_X = 3
const LINE1_DEFAULT_Y1 = 5.5
const LINE1_DEFAULT_Y2 = 13.5
const LINE1_ANIMATE_Y1 = [5.5, 3.5, 6.75, 4.25, 5.5]
const LINE1_ANIMATE_Y2 = [13.5, 15.5, 12.25, 14.75, 13.5]

const LINE2_X = 8
const LINE2_DEFAULT_Y1 = 3.0
const LINE2_DEFAULT_Y2 = 16.0
const LINE2_ANIMATE_Y1 = [3.0, 5.75, 1.5, 5.0, 3.0]
const LINE2_ANIMATE_Y2 = [16.0, 13.25, 17.5, 14.0, 16.0]

const LINE3_X = 13
const LINE3_DEFAULT_Y1 = 6.25
const LINE3_DEFAULT_Y2 = 12.75
const LINE3_ANIMATE_Y1 = [6.25, 4.25, 7.25, 5.25, 6.25]
const LINE3_ANIMATE_Y2 = [12.75, 14.75, 11.75, 13.75, 12.75]

/**
 * Three perfectly straight slender vertical soundwave lines.
 * Replaces conventional rectangular equalizer bars and curved paths with clean, straight vertical strokes:
 * - Exactly three straight vertical lines (x1 === x2).
 * - Thin strokes with consistent thickness (strokeWidth="1.6").
 * - Rounded endpoints (strokeLinecap="round").
 * - Slightly different heights (Line 1: ~8px, Line 2: ~13px, Line 3: ~6.5px).
 * - Subtle modern emerald green glow.
 * - Smooth vertical height modulation with independent speeds and phases.
 * - Perfectly straight throughout animation: no curves, no waves, no bending, no morphing, no horizontal motion.
 */
const StraightSoundwaveLines = React.memo(function StraightSoundwaveLines() {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <svg
      width="16"
      height="19"
      viewBox="0 0 16 19"
      fill="none"
      className="overflow-visible select-none shrink-0"
      style={{
        filter:
          'drop-shadow(0 0 2px rgba(52, 211, 153, 0.75)) drop-shadow(0 0 4.5px rgba(52, 211, 153, 0.35))'
      }}
      title="Now Playing Soundwaves"
    >
      {/* Line 1 (Left) */}
      <motion.line
        x1={LINE1_X}
        x2={LINE1_X}
        y1={LINE1_DEFAULT_Y1}
        y2={LINE1_DEFAULT_Y2}
        initial={{ y1: LINE1_DEFAULT_Y1, y2: LINE1_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? {
                y1: LINE1_ANIMATE_Y1,
                y2: LINE1_ANIMATE_Y2
              }
            : { y1: LINE1_DEFAULT_Y1, y2: LINE1_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? {
                repeat: Infinity,
                duration: 1.35,
                delay: 0.05,
                ease: 'easeInOut'
              }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />

      {/* Line 2 (Middle - Tallest) */}
      <motion.line
        x1={LINE2_X}
        x2={LINE2_X}
        y1={LINE2_DEFAULT_Y1}
        y2={LINE2_DEFAULT_Y2}
        initial={{ y1: LINE2_DEFAULT_Y1, y2: LINE2_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? {
                y1: LINE2_ANIMATE_Y1,
                y2: LINE2_ANIMATE_Y2
              }
            : { y1: LINE2_DEFAULT_Y1, y2: LINE2_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? {
                repeat: Infinity,
                duration: 1.05,
                delay: 0.18,
                ease: 'easeInOut'
              }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />

      {/* Line 3 (Right - Shorter) */}
      <motion.line
        x1={LINE3_X}
        x2={LINE3_X}
        y1={LINE3_DEFAULT_Y1}
        y2={LINE3_DEFAULT_Y2}
        initial={{ y1: LINE3_DEFAULT_Y1, y2: LINE3_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? {
                y1: LINE3_ANIMATE_Y1,
                y2: LINE3_ANIMATE_Y2
              }
            : { y1: LINE3_DEFAULT_Y1, y2: LINE3_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? {
                repeat: Infinity,
                duration: 1.5,
                delay: 0.12,
                ease: 'easeInOut'
              }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </svg>
  )
})

/**
 * CompactNowPlaying
 * Refined compact Now Playing layout with balanced breathing room:
 * Left to right:
 * 1. Companion eyes on far left.
 * 2. 28px square album artwork (generous breathing gap from companion eyes).
 * 3. Track title (one line, gracefully truncated) and muted artist underneath.
 * 4. Exactly three subtle animated green equalizer bars on far right.
 * Fits within the 242x44px compact island silhouette with zero crowding.
 */
export default function CompactNowPlaying({
  eyeColor = '#38bdf8',
  isHovered = false,
  artwork = null,
  title = '',
  artist = ''
}) {
  const displayTitle = title || 'Unknown Track'
  const displayArtist = artist || 'Unknown Artist'

  return (
    <div className="w-full h-full pl-3.5 pr-4 flex items-center justify-between select-none pointer-events-none">
      {/* 1. Living Companion Eyes — Far Left */}
      <div
        className="shrink-0 flex items-center justify-center w-[38px] h-[28px] relative"
        title="Milu Companion"
      >
        <CompanionEyes
          isAwake={true}
          color={eyeColor}
          isHovered={isHovered}
          isPaused={false}
          isWaving={false}
        />
      </div>

      {/* 2. Square Album Artwork (~28px) with generous breathing room from eyes */}
      <div className="w-[28px] h-[28px] rounded-[7px] bg-white/[0.08] border border-white/15 flex items-center justify-center overflow-hidden shrink-0 shadow-sm relative ml-2.5">
        {artwork ? (
          <img
            src={artwork}
            alt={displayTitle}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-tr from-cyan-950/40 via-indigo-950/40 to-purple-950/40">
            <Music2 className="w-3.5 h-3.5 text-white/70" />
          </div>
        )}
      </div>

      {/* 3. Track Title & Artist — Proper Text Area with Two-Level Hierarchy */}
      <div className="flex-1 min-w-0 flex flex-col justify-center ml-2.5 mr-2 leading-tight">
        <span
          className="text-[11px] font-medium text-white truncate drop-shadow-sm leading-snug tracking-tight"
          title={displayTitle}
        >
          {displayTitle}
        </span>
        <span
          className="text-[9px] text-slate-400 truncate leading-none mt-0.5 tracking-normal"
          title={displayArtist}
        >
          {displayArtist}
        </span>
      </div>

      {/* 4. Exactly Three Slender Straight Vertical Soundwave Lines — Far Right */}
      <div className="shrink-0 flex items-center justify-end">
        <StraightSoundwaveLines />
      </div>
    </div>
  )
}
