import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Music2 } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'
import { isSpacerLine } from '../utils/lrcParser.js'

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
  isInstrumental = false,
  isPlayingMusic = false,
  companionPaused = false,
  enableExpressiveAnimations = true,
  enabledMediaAnimations = { groove: true, headphones: true }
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
            isPaused={companionPaused}
            isWaving={false}
            enableExpressiveAnimations={enableExpressiveAnimations}
            isPlayingMusic={isPlayingMusic}
            enabledMediaAnimations={enabledMediaAnimations}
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
      <div className="flex-1 min-w-0 ml-3 mr-1 relative flex items-center justify-center overflow-hidden h-full">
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
    </motion.div>
  )
}
