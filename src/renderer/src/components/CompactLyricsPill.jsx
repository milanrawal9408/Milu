import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Music2 } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'
import { isSpacerLine } from '../utils/lrcParser.js'

// Soundwave line constants for 4 clean straight emerald equalizer bars
const LINE1_X = 2.5
const LINE1_DEFAULT_Y1 = 5.5
const LINE1_DEFAULT_Y2 = 13.5
const LINE1_ANIMATE_Y1 = [5.5, 3.5, 6.75, 4.25, 5.5]
const LINE1_ANIMATE_Y2 = [13.5, 15.5, 12.25, 14.75, 13.5]

const LINE2_X = 7.5
const LINE2_DEFAULT_Y1 = 3.0
const LINE2_DEFAULT_Y2 = 16.0
const LINE2_ANIMATE_Y1 = [3.0, 5.75, 1.5, 5.0, 3.0]
const LINE2_ANIMATE_Y2 = [16.0, 13.25, 17.5, 14.0, 16.0]

const LINE3_X = 12.5
const LINE3_DEFAULT_Y1 = 4.0
const LINE3_DEFAULT_Y2 = 15.0
const LINE3_ANIMATE_Y1 = [4.0, 2.0, 6.0, 3.5, 4.0]
const LINE3_ANIMATE_Y2 = [15.0, 17.0, 13.0, 15.5, 15.0]

const LINE4_X = 17.5
const LINE4_DEFAULT_Y1 = 6.25
const LINE4_DEFAULT_Y2 = 12.75
const LINE4_ANIMATE_Y1 = [6.25, 4.25, 7.25, 5.25, 6.25]
const LINE4_ANIMATE_Y2 = [12.75, 14.75, 11.75, 13.75, 12.75]

const StraightSoundwaves = React.memo(function StraightSoundwaves() {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <svg
      width="20"
      height="19"
      viewBox="0 0 20 19"
      fill="none"
      className="overflow-visible select-none shrink-0"
      style={{
        filter:
          'drop-shadow(0 0 2px rgba(52, 211, 153, 0.75)) drop-shadow(0 0 4.5px rgba(52, 211, 153, 0.35))'
      }}
      title="Now Playing Soundwaves"
    >
      <motion.line
        x1={LINE1_X}
        x2={LINE1_X}
        y1={LINE1_DEFAULT_Y1}
        y2={LINE1_DEFAULT_Y2}
        initial={{ y1: LINE1_DEFAULT_Y1, y2: LINE1_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? { y1: LINE1_ANIMATE_Y1, y2: LINE1_ANIMATE_Y2 }
            : { y1: LINE1_DEFAULT_Y1, y2: LINE1_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? { repeat: Infinity, duration: 1.35, delay: 0.05, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <motion.line
        x1={LINE2_X}
        x2={LINE2_X}
        y1={LINE2_DEFAULT_Y1}
        y2={LINE2_DEFAULT_Y2}
        initial={{ y1: LINE2_DEFAULT_Y1, y2: LINE2_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? { y1: LINE2_ANIMATE_Y1, y2: LINE2_ANIMATE_Y2 }
            : { y1: LINE2_DEFAULT_Y1, y2: LINE2_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? { repeat: Infinity, duration: 1.05, delay: 0.18, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <motion.line
        x1={LINE3_X}
        x2={LINE3_X}
        y1={LINE3_DEFAULT_Y1}
        y2={LINE3_DEFAULT_Y2}
        initial={{ y1: LINE3_DEFAULT_Y1, y2: LINE3_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? { y1: LINE3_ANIMATE_Y1, y2: LINE3_ANIMATE_Y2 }
            : { y1: LINE3_DEFAULT_Y1, y2: LINE3_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? { repeat: Infinity, duration: 1.25, delay: 0.1, ease: 'easeInOut' }
            : { duration: 0.2 }
        }
        stroke="#34d399"
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <motion.line
        x1={LINE4_X}
        x2={LINE4_X}
        y1={LINE4_DEFAULT_Y1}
        y2={LINE4_DEFAULT_Y2}
        initial={{ y1: LINE4_DEFAULT_Y1, y2: LINE4_DEFAULT_Y2 }}
        animate={
          !prefersReducedMotion
            ? { y1: LINE4_ANIMATE_Y1, y2: LINE4_ANIMATE_Y2 }
            : { y1: LINE4_DEFAULT_Y1, y2: LINE4_DEFAULT_Y2 }
        }
        transition={
          !prefersReducedMotion
            ? { repeat: Infinity, duration: 1.45, delay: 0.22, ease: 'easeInOut' }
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
 * Checks whether lyric text is empty or a placeholder / non-vocal symbol
 * like "...", "•••", "♪", "[instrumental]", etc.
 */
export default function CompactLyricsPill({
  text = '',
  activeIndex = 0,
  artwork = null,
  eyeColor = '#38bdf8',
  isHovered = false,
  isInstrumental = false
}) {
  // Bouncing dots appear ONLY before the first real lyric line begins (intro, activeIndex < 0)
  // or if there is no valid text. Once activeIndex >= 0 with real text, the last sung line
  // stays displayed continuously right through mid-song breaks.
  const isIntroWaiting = activeIndex < 0 || !text || isSpacerLine(text)

  const rawText = isIntroWaiting ? '' : text.trim()

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      className="w-full h-full px-4 flex items-center justify-between select-none pointer-events-none pb-0.5 overflow-hidden"
    >
      {/* 1. Living Companion Eyes + 22x22 Rounded Album Art (Crisp, true 16px gap via gap-4) */}
      <div className="shrink-0 flex items-center gap-4">
        <div
          className="shrink-0 flex items-center justify-center w-[32px] h-[24px] relative"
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

        <div className="w-[22px] h-[22px] rounded-[6px] bg-white/[0.08] border border-white/15 flex items-center justify-center overflow-hidden shrink-0 shadow-sm relative">
          {artwork ? (
            <img src={artwork} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-tr from-cyan-950/40 via-indigo-950/40 to-purple-950/40">
              <Music2 className="w-2.5 h-2.5 text-white/70" />
            </div>
          )}
        </div>
      </div>

      {/* 2. Synced Lyrics Container (Fixed 420x48 pill with clean CSS word wrap & pure CSS keyframe bouncing dots) */}
      <div className="flex-1 min-w-0 mx-2 relative flex items-center justify-center overflow-hidden h-full">
        <AnimatePresence mode="wait" initial={false}>
          {isIntroWaiting ? (
            <motion.div
              key="intro-instrumental-dots"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="h-6 flex items-center justify-center gap-1.5 overflow-visible"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-sm milu-lyric-dot"
                style={{ animationDelay: '0ms' }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-sm milu-lyric-dot"
                style={{ animationDelay: '160ms' }}
              />
              <span
                className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-sm milu-lyric-dot"
                style={{ animationDelay: '320ms' }}
              />
            </motion.div>
          ) : (
            <motion.p
              key={rawText}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="whitespace-normal break-words text-center text-[11.5px] font-medium text-white/95 leading-[1.22] line-clamp-2 px-1 select-none drop-shadow-sm"
              style={{
                textWrap: 'balance',
                overflowWrap: 'break-word',
                wordBreak: 'break-word'
              }}
              title={rawText}
            >
              {rawText}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* 3. Four Emerald Equalizer Bars — Far Right */}
      <div className="shrink-0 flex items-center justify-end pl-1">
        <StraightSoundwaves />
      </div>
    </motion.div>
  )
}
