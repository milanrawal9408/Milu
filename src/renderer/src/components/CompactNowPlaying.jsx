import React from 'react'
import { Music2 } from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'

/**
 * CompactNowPlaying
 * Refined compact Now Playing layout with balanced breathing room:
 * Left to right:
 * 1. Companion eyes on far left.
 * 2. 28px square album artwork (generous breathing gap from companion eyes).
 * 3. Track title (one line, gracefully truncated) and muted artist underneath.
 * Fits within the 242x44px compact island silhouette with zero crowding.
 */
export default function CompactNowPlaying({
  eyeColor = '#38bdf8',
  isHovered = false,
  isPlayingMusic = false,
  companionPaused = false,
  enableExpressiveAnimations = true,
  enabledMediaAnimations = { groove: true, headphones: true },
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
          isPaused={companionPaused}
          isWaving={false}
          enableExpressiveAnimations={enableExpressiveAnimations}
          isPlayingMusic={isPlayingMusic}
          enabledMediaAnimations={enabledMediaAnimations}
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
      <div className="flex-1 min-w-0 flex flex-col justify-center ml-2.5 leading-tight">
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
    </div>
  )
}
