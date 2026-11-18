import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Headphones
} from 'lucide-react'
import { useMediaSession } from '../../hooks/useMediaSession.js'
import VinylPlayer from './VinylPlayer.jsx'

function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00'
  const totalSeconds = Math.floor(seconds)
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

function formatSourceApp(raw) {
  if (!raw) return ''
  const lower = raw.toLowerCase()
  if (lower.includes('spotify')) return 'Spotify'
  if (lower.includes('brave')) return 'Brave'
  if (lower.includes('chrome')) return 'Chrome'
  if (lower.includes('edge') || lower.includes('msedge')) return 'Edge'
  if (lower.includes('apple')) return 'Apple Music'
  if (lower.includes('firefox')) return 'Firefox'
  if (lower.includes('vlc')) return 'VLC'
  if (lower.includes('screensketch')) return 'Snipping Tool'
  const clean = raw.split('.')[0]
  return clean.length > 0 ? clean : raw
}

export default function MusicModule({ eyeColor: propEyeColor }) {
  const resolvedEyeColor = propEyeColor || (() => {
    try {
      const fromSettings = window.api?.settings?.getSync?.('eyeColor')
      if (fromSettings) return fromSettings
      const saved = localStorage.getItem('milu_companion_eye_color')
      if (saved) return saved
    } catch {}
    return '#38bdf8'
  })()
  const {
    hasMedia,
    sourceApp,
    title,
    artist,
    album,
    isPlaying,
    isPaused,
    duration,
    currentPosition,
    artwork,
    canPlay,
    canPause,
    canNext,
    canPrev,
    canSeek,
    toggle,
    next,
    prev,
    seek
  } = useMediaSession()

  const handleToggle = (e) => {
    e.stopPropagation()
    toggle()
  }

  const handlePrev = (e) => {
    e.stopPropagation()
    if (canPrev) prev()
  }

  const handleNext = (e) => {
    e.stopPropagation()
    if (canNext) next()
  }

  const handleSeek = (e) => {
    e.stopPropagation()
    if (!canSeek || duration <= 0) return

    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const percent = Math.max(0, Math.min(1, clickX / rect.width))
    seek(percent * duration)
  }

  const progressPercent = duration > 0
    ? Math.max(0, Math.min(100, (currentPosition / duration) * 100))
    : 0

  const isPlayButtonDisabled = isPlaying ? !canPause : !canPlay
  const displayTitle = title || (hasMedia ? 'Unknown Track' : '')
  const displayArtist = artist || (album || (sourceApp || (hasMedia ? 'Unknown Artist' : '')))
  const displaySource = formatSourceApp(sourceApp)

  // =========================================================================
  // STATE 1: No Active Media Session
  // =========================================================================
  if (!hasMedia) {
    return (
      <div
        data-testid="music-module"
        className="w-full h-full flex flex-col justify-between pt-0.5 pb-1.5 px-1.5 select-none pointer-events-auto"
      >
        {/* Section A: Header */}
        <div className="w-full flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-slate-400">
              Now Playing
            </span>
          </div>
        </div>

        {/* Section B: Main music content */}
        <div className="w-full flex-1 flex items-center gap-2.5 pt-1">
          {/* Left: Static Turntable Vinyl Presentation */}
          <VinylPlayer
            isPlaying={false}
            isPaused={false}
            hasMedia={false}
            artwork={null}
            displayTitle="No Media Playing"
            eyeColor={resolvedEyeColor}
          />

          {/* Right: Metadata + Disabled Controls */}
          <div className="flex-1 min-w-0 pr-0.5 flex flex-col justify-center">
            <h3 className="block w-full text-sm font-semibold text-slate-300 drop-shadow-sm leading-[1.3] truncate">
              No Media Playing
            </h3>
            <p className="block w-full text-xs text-slate-400 leading-[1.35] mt-0.5 truncate">
              Play audio in Spotify, YouTube, or browser
            </p>
            <p className="block w-full text-[10px] text-slate-400 font-mono leading-[1.3] mt-0.5 truncate">
              Waiting for Windows media session
            </p>

            {/* Playback Controls (Optically flush-aligned with metadata left edge) */}
            <div className="flex items-center gap-3.5 mt-2 -ml-1.5">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer pointer-events-auto"
                title="Previous Track"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={handleToggle}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer pointer-events-auto shadow-sm"
                title="Play / Resume"
              >
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer pointer-events-auto"
                title="Next Track"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>
          </div>
        </div>

        {/* Section C: Timeline Row */}
        <div
          data-testid="music-timeline"
          className="w-full flex items-center gap-2 shrink-0 opacity-30 select-none cursor-not-allowed"
        >
          <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-left shrink-0">
            0:00
          </span>
          <div className="flex-1 h-1.5 bg-white/10 rounded-full relative overflow-hidden" />
          <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-right shrink-0">
            0:00
          </span>
        </div>
      </div>
    )
  }

  // =========================================================================
  // STATE 2: Active Media Session (Playing or Paused)
  // =========================================================================
  return (
    <div
      data-testid="music-module"
      className="w-full h-full flex flex-col justify-between pt-0.5 pb-1.5 px-1.5 select-none pointer-events-auto"
    >
      {/* Section A: Header (Playback state communicated visually through turntable) */}
      <div className="w-full flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-slate-400">
            Now Playing
          </span>
        </div>
      </div>

      {/* Section B: Main music content */}
      <div className="w-full flex-1 flex items-center gap-2.5 pt-1">
        {/* Left: Animated Turntable Vinyl Record Player */}
        <VinylPlayer
          isPlaying={isPlaying}
          isPaused={isPaused}
          hasMedia={hasMedia}
          artwork={artwork}
          displayTitle={displayTitle}
          eyeColor={resolvedEyeColor}
        />

        {/* Right: Metadata + Playback Controls Group */}
        <div className="flex-1 min-w-0 pr-0.5 flex flex-col justify-center">
          {/* Track Title (strict single-line ellipsis truncation with clean descender clearance) */}
          <h3
            data-testid="music-track-title"
            className="block w-full text-[13px] font-semibold text-white truncate drop-shadow-sm leading-[1.3] tracking-tight"
            title={displayTitle}
          >
            {displayTitle}
          </h3>

          {/* Artist Name */}
          <p
            data-testid="music-track-artist"
            className="block w-full text-[11px] text-slate-300 font-medium truncate mt-0.5 leading-[1.35]"
            title={displayArtist}
          >
            {displayArtist}
          </p>

          {/* Secondary Album & Source Information */}
          {(album || displaySource) && (
            <p
              data-testid="music-track-meta"
              className="w-full min-w-0 text-[9.5px] text-slate-400 mt-0.5 leading-[1.3] flex items-center gap-1.5"
            >
              {album && (
                <span className="min-w-0 truncate" title={album}>
                  {album}
                </span>
              )}
              {album && displaySource && <span className="text-slate-400 text-[8px] shrink-0">•</span>}
              {displaySource && (
                <span className="font-mono text-[9px] uppercase tracking-wider text-cyan-400/80 shrink-0">
                  {displaySource}
                </span>
              )}
            </p>
          )}

          {/* Properly Grouped Playback Controls (optically flush-aligned with title left edge) */}
          <div
            data-testid="music-controls"
            className="flex items-center gap-3.5 mt-2 -ml-1.5"
          >
            {/* Previous Track */}
            <button
              type="button"
              data-testid="music-prev-btn"
              onClick={handlePrev}
              disabled={!canPrev}
              title={canPrev ? 'Previous Track' : 'Previous (Unsupported)'}
              className={`p-1.5 rounded-full transition-all pointer-events-auto ${
                canPrev
                  ? 'text-white/90 hover:text-white hover:bg-white/15 active:scale-95 cursor-pointer'
                  : 'text-slate-500 opacity-60 cursor-not-allowed'
              }`}
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            {/* Primary Prominent Circular Play/Pause Button */}
            <button
              type="button"
              data-testid="music-toggle-btn"
              onClick={handleToggle}
              disabled={isPlayButtonDisabled}
              title={
                isPlayButtonDisabled
                  ? 'Playback control unsupported'
                  : isPlaying
                  ? 'Pause'
                  : 'Play'
              }
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all pointer-events-auto ${
                isPlayButtonDisabled
                  ? 'bg-white/30 text-black/50 opacity-30 cursor-not-allowed'
                  : 'bg-white text-black shadow-md shadow-white/20 hover:scale-105 active:scale-95 hover:bg-slate-100 hover:shadow-cyan-400/20 cursor-pointer'
              }`}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            {/* Next Track */}
            <button
              type="button"
              data-testid="music-next-btn"
              onClick={handleNext}
              disabled={!canNext}
              title={canNext ? 'Next Track' : 'Next (Unsupported)'}
              className={`p-1.5 rounded-full transition-all pointer-events-auto ${
                canNext
                  ? 'text-white/90 hover:text-white hover:bg-white/15 active:scale-95 cursor-pointer'
                  : 'text-slate-500 opacity-60 cursor-not-allowed'
              }`}
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>
        </div>
      </div>

      {/* Section C: Dedicated Full-Width Timeline Row */}
      <div
        data-testid="music-timeline"
        className="w-full flex items-center gap-2 shrink-0 select-none"
      >
        {/* Elapsed Time */}
        <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-left shrink-0">
          {formatTime(currentPosition)}
        </span>

        {/* Longer, Dedicated Progress Scrubber */}
        <div
          onClick={canSeek ? handleSeek : undefined}
          title={canSeek ? 'Click to seek' : 'Seek unsupported'}
          className={`flex-1 h-3 flex items-center relative group ${
            canSeek ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
          }`}
        >
          {/* Base Track */}
          <div className="w-full h-1.5 bg-white/10 group-hover:bg-white/15 rounded-full overflow-hidden relative transition-colors">
            {/* Cyan-to-Blue Fluid Gradient Fill */}
            <div
              className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 rounded-full transition-all duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Interactive Thumb Knob on Hover */}
          {canSeek && (
            <div
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-sm shadow-black/80 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
              style={{ left: `calc(${progressPercent}% - 5px)` }}
            />
          )}
        </div>

        {/* Total Duration */}
        <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-right shrink-0">
          {formatTime(duration)}
        </span>
      </div>
    </div>
  )
}
