import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Mic2,
  RotateCcw,
  Music2,
  RefreshCw,
  Timer
} from 'lucide-react'
import { useMediaSession } from '../../hooks/useMediaSession.js'
import { useSyncedLyrics } from '../../hooks/useSyncedLyrics.js'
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

export default function MusicModule({
  eyeColor: propEyeColor,
  syncedLyrics: externalSyncedLyrics = null,
  isLyricsOpen: propIsLyricsOpen = false,
  onToggleLyrics: propOnToggleLyrics = undefined
}) {
  const resolvedEyeColor =
    propEyeColor ||
    (() => {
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
    playbackRate,
    lastUpdatedTimeMs,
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

  // Synced lyrics hook (use external if provided by parent App.jsx to avoid duplicate loops)
  const localSyncedLyrics = useSyncedLyrics({
    title,
    artist,
    album,
    duration,
    isPlaying,
    currentPosition,
    playbackRate,
    lastUpdatedTimeMs
  })

  const lyrics = externalSyncedLyrics || localSyncedLyrics
  const {
    status: lyricsStatus,
    syncedLines = [],
    plainLines = [],
    activeIndex = -1,
    offsetMs = 0,
    rawPositionMs = 0,
    nudgeOffset,
    setCustomOffset,
    resetOffset,
    refetch: refetchLyrics
  } = lyrics || {}

  // Canonical media-presence check (matches App.jsx active-track check)
  const hasActiveMedia = Boolean((hasMedia || (title && title.trim().length > 0)) && title && title.trim().length > 0)
  const isLyricsMode = Boolean(propIsLyricsOpen && hasActiveMedia)

  const handleToggleLyrics = useCallback(() => {
    propOnToggleLyrics?.()
  }, [propOnToggleLyrics])

  const [isSyncPopoverOpen, setIsSyncPopoverOpen] = useState(false)
  const [isTapToSyncActive, setIsTapToSyncActive] = useState(false)
  const [showSyncButton, setShowSyncButton] = useState(false)

  // 1-Click Tap line to sync handler
  const handleLyricLineClick = useCallback((line) => {
    if (isTapToSyncActive) {
      if (typeof line?.timeMs === 'number') {
        const curRaw = typeof rawPositionMs === 'number' && rawPositionMs > 0 ? rawPositionMs : currentPosition * 1000
        const calculatedOffsetMs = Math.round(line.timeMs - curRaw)
        if (typeof setCustomOffset === 'function') {
          setCustomOffset(calculatedOffsetMs)
        }
        setIsTapToSyncActive(false)
        setIsSyncPopoverOpen(false)
      }
      return
    }
    if (canSeek && typeof line?.timeMs === 'number') {
      seek(line.timeMs)
    }
  }, [isTapToSyncActive, rawPositionMs, currentPosition, setCustomOffset, canSeek, seek])

  // Auto-scroll references
  const lyricsViewportRef = useRef(null)
  const activeLineRef = useRef(null)
  const isUserScrollingRef = useRef(false)
  const userScrollTimeoutRef = useRef(null)
  const hasInitialPositionedRef = useRef(false)
  const currentSongKeyRef = useRef('')

  // Reset initial positioned state when track changes
  useEffect(() => {
    const key = `${(title || '').trim()}::${(artist || '').trim()}`
    if (key !== currentSongKeyRef.current) {
      currentSongKeyRef.current = key
      hasInitialPositionedRef.current = false
    }
  }, [title, artist])

  // Reset when lyrics mode toggles off
  useEffect(() => {
    if (!isLyricsMode) {
      hasInitialPositionedRef.current = false
    }
  }, [isLyricsMode])

  // Canonical scroll-to-active line helper
  const scrollToActive = useCallback((smooth = false) => {
    if (!isLyricsMode || isUserScrollingRef.current) return
    const container = lyricsViewportRef.current
    const activeEl = activeLineRef.current
    if (!container || !activeEl) return

    const cHeight = container.clientHeight
    if (cHeight <= 0) return

    const targetScrollTop = Math.max(
      0,
      activeEl.offsetTop - (cHeight / 2) + (activeEl.offsetHeight / 2)
    )

    if (!smooth) {
      container.scrollTop = targetScrollTop
    } else {
      container.scrollTo({
        top: targetScrollTop,
        behavior: 'smooth'
      })
    }
  }, [isLyricsMode])

  // Snap instantly before first paint on expand / tab switch (zero scroll from top)
  // Double rAF ensures active line stays perfectly centered as 462px -> 680px width transition & flex layout complete
  // Smooth-scroll on subsequent activeIndex ticks while panel remains open
  useLayoutEffect(() => {
    if (!isLyricsMode) return
    if (!hasInitialPositionedRef.current) {
      scrollToActive(false)
      const raf1 = requestAnimationFrame(() => {
        scrollToActive(false)
        const raf2 = requestAnimationFrame(() => {
          scrollToActive(false)
          if (lyricsViewportRef.current && lyricsViewportRef.current.clientHeight > 0) {
            hasInitialPositionedRef.current = true
          }
        })
        return () => cancelAnimationFrame(raf2)
      })
      return () => cancelAnimationFrame(raf1)
    } else {
      scrollToActive(true)
    }
  }, [activeIndex, isLyricsMode, scrollToActive])

  // User manual scroll detection
  const handleLyricsScroll = useCallback(() => {
    isUserScrollingRef.current = true
    setShowSyncButton(true)

    if (userScrollTimeoutRef.current) clearTimeout(userScrollTimeoutRef.current)
    userScrollTimeoutRef.current = setTimeout(() => {
      isUserScrollingRef.current = false
      setShowSyncButton(false)
    }, 4000)
  }, [])

  const handleManualSync = useCallback((e) => {
    e?.stopPropagation()
    isUserScrollingRef.current = false
    setShowSyncButton(false)
    if (activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      })
    }
  }, [])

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

  const progressPercent =
    duration > 0 ? Math.max(0, Math.min(100, (currentPosition / duration) * 100)) : 0

  const isPlayButtonDisabled = isPlaying ? !canPause : !canPlay
  const displayTitle = title || (hasMedia ? 'Unknown Track' : '')
  const displayArtist = artist || (album || (sourceApp || (hasMedia ? 'Unknown Artist' : '')))
  const displaySource = formatSourceApp(sourceApp)

  // =========================================================================
  // STATE 1: No Active Media Session
  // =========================================================================
  if (!hasActiveMedia) {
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
          <VinylPlayer
            isPlaying={false}
            isPaused={false}
            hasMedia={false}
            artwork={null}
            displayTitle="No Media Playing"
            eyeColor={resolvedEyeColor}
          />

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

            <div className="flex items-center gap-3.5 mt-2 -ml-1.5">
              <button
                type="button"
                onClick={handlePrev}
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer pointer-events-auto shrink-0 aspect-square flex-none"
                title="Previous Track"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={handleToggle}
                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer pointer-events-auto shadow-sm shrink-0 aspect-square flex-none"
                title="Play / Resume"
              >
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="p-1.5 rounded-full text-slate-500 hover:text-slate-300 hover:bg-white/10 active:scale-95 transition-all cursor-pointer pointer-events-auto shrink-0 aspect-square flex-none"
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
  // SUB-COMPONENT: Vinyl Player Column (100% width when Lyrics OFF, 40% when Lyrics ON)
  // =========================================================================
  const renderPlayerColumn = (isSplit = false) => (
    <div
      className={`h-full flex flex-col justify-between select-none min-w-0 overflow-hidden ${
        isSplit ? 'w-[40%] shrink-0' : 'w-full'
      }`}
    >
      {/* Section A: Header with subtle Lyrics Toggle Pill */}
      <div className="w-full flex items-center justify-between shrink-0 mb-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-bold tracking-[0.18em] uppercase text-slate-400">
            Now Playing
          </span>
        </div>

        {/* Clean, subtle Lyrics toggle button (Zero clunky native tooltip) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            handleToggleLyrics()
          }}
          className={`px-2 py-0.5 rounded-full transition-all cursor-pointer pointer-events-auto flex items-center gap-1 text-[10px] font-semibold border ${
            isLyricsMode
              ? 'bg-white/15 text-white border-white/20 shadow-sm'
              : 'text-white/50 border-white/10 hover:text-white hover:bg-white/10'
          }`}
          style={{ color: isLyricsMode ? resolvedEyeColor : undefined }}
          aria-label={isLyricsMode ? 'Close Lyrics' : 'Show Synced Lyrics'}
        >
          <Mic2 className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Lyrics</span>
        </button>
      </div>

      {/* Section B: Content Area (Turntable + Metadata + Controls) */}
      <div className="w-full flex-1 flex items-center gap-2.5 pt-0.5 min-h-0">
        <VinylPlayer
          isPlaying={isPlaying}
          isPaused={isPaused}
          hasMedia={hasMedia}
          artwork={artwork}
          displayTitle={displayTitle}
          eyeColor={resolvedEyeColor}
        />

        <div className="flex-1 min-w-0 pr-0.5 flex flex-col justify-center">
          <h3
            data-testid="music-track-title"
            className="block w-full text-[13px] font-semibold text-white truncate drop-shadow-sm leading-[1.3] tracking-tight"
            title={displayTitle}
          >
            {displayTitle}
          </h3>

          <p
            data-testid="music-track-artist"
            className="block w-full text-[11px] text-slate-300 font-medium truncate mt-0.5 leading-[1.35]"
            title={displayArtist}
          >
            {displayArtist}
          </p>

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

          <div
            data-testid="music-controls"
            className="flex items-center gap-3.5 mt-2 -ml-1.5"
          >
            <button
              type="button"
              data-testid="music-prev-btn"
              onClick={handlePrev}
              disabled={!canPrev}
              title={canPrev ? 'Previous Track' : 'Previous (Unsupported)'}
              className={`p-1.5 rounded-full transition-all pointer-events-auto shrink-0 aspect-square flex-none ${
                canPrev
                  ? 'text-white/90 hover:text-white hover:bg-white/15 active:scale-95 cursor-pointer'
                  : 'text-slate-500 opacity-60 cursor-not-allowed'
              }`}
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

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
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all pointer-events-auto shrink-0 aspect-square flex-none ${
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

            <button
              type="button"
              data-testid="music-next-btn"
              onClick={handleNext}
              disabled={!canNext}
              title={canNext ? 'Next Track' : 'Next (Unsupported)'}
              className={`p-1.5 rounded-full transition-all pointer-events-auto shrink-0 aspect-square flex-none ${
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
        className="w-full flex items-center gap-2 shrink-0 select-none pt-1"
      >
        <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-left shrink-0">
          {formatTime(currentPosition)}
        </span>

        <div
          onClick={canSeek ? handleSeek : undefined}
          title={canSeek ? 'Click to seek' : 'Seek unsupported'}
          className={`flex-1 h-3 flex items-center relative group ${
            canSeek ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
          }`}
        >
          <div className="w-full h-1.5 bg-white/10 group-hover:bg-white/15 rounded-full overflow-hidden relative transition-colors">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 rounded-full transition-all duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {canSeek && (
            <div
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white shadow-sm shadow-black/80 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
              style={{ left: `calc(${progressPercent}% - 5px)` }}
            />
          )}
        </div>

        <span className="text-[10px] font-mono tabular-nums leading-none text-slate-400 w-8 text-right shrink-0">
          {formatTime(duration)}
        </span>
      </div>
    </div>
  )

  // =========================================================================
  // SUB-COMPONENT: Dedicated Minimalist Bento Glass Lyrics Card (Right 60%)
  // =========================================================================
  const renderLyricsColumn = () => (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden h-full bg-white/[0.04] border border-white/[0.07] rounded-2xl relative select-none">
      {/* Context-aware minimal floating pill for plain/unsynced lyrics only */}
      {lyricsStatus === 'plain' && (
        <div className="absolute top-2 right-2.5 text-[9px] uppercase tracking-wider text-white/35 bg-black/50 px-1.5 py-0.5 rounded-full pointer-events-none z-10 border border-white/[0.06] backdrop-blur-sm">
          Unsynced
        </div>
      )}

      {/* Scrollable Lyrics Viewport (takes 100% of vertical height with top/bottom fade masks) */}
      <div
        ref={lyricsViewportRef}
        onWheel={handleLyricsScroll}
        onTouchMove={handleLyricsScroll}
        className="w-full h-full flex-1 min-h-0 overflow-y-auto px-4 py-3 milu-tasks-scroll relative select-text"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)'
        }}
      >
        {/* STATE A: Loading Skeleton */}
        {lyricsStatus === 'loading' && (
          <div className="w-full h-full flex flex-col justify-center gap-2.5 px-2 animate-pulse">
            <div className="h-3.5 bg-white/[0.07] rounded-full w-3/4 mx-auto" />
            <div className="h-4.5 bg-white/[0.12] rounded-full w-5/6 mx-auto" />
            <div className="h-3.5 bg-white/[0.07] rounded-full w-2/3 mx-auto" />
            <div className="h-3 bg-white/[0.05] rounded-full w-1/2 mx-auto" />
          </div>
        )}

        {/* STATE B: Synced Lyrics Active List */}
        {lyricsStatus === 'synced' && syncedLines.length > 0 && (
          <div
            className="space-y-2 py-3"
            style={{ paddingTop: '38%', paddingBottom: '38%' }}
          >
            {syncedLines.map((line, idx) => {
              const isActive = idx === activeIndex
              return (
                <p
                  key={`${line.timeMs}-${idx}`}
                  ref={isActive ? activeLineRef : null}
                  onClick={() => handleLyricLineClick(line)}
                  className={`transition-all duration-200 select-text leading-snug cursor-pointer ${
                    isActive
                      ? 'text-[15px] font-semibold text-white drop-shadow-sm scale-[1.01] origin-left'
                      : isTapToSyncActive
                      ? 'text-[13px] font-medium text-cyan-200/60 hover:text-cyan-300 hover:bg-white/5 rounded px-1'
                      : 'text-[13px] font-medium text-white/35 hover:text-white/75'
                  }`}
                  title={
                    isTapToSyncActive
                      ? 'Click to sync lyrics to this line'
                      : canSeek
                      ? `Seek to ${formatTime(line.timeMs / 1000)}`
                      : undefined
                  }
                >
                  {line.text}
                </p>
              )
            })}
          </div>
        )}

        {/* STATE C: Plain Unsynced Lyrics */}
        {lyricsStatus === 'plain' && plainLines.length > 0 && (
          <div className="space-y-1.5 py-3">
            {plainLines.map((line, idx) => (
              <p
                key={idx}
                className="text-[13px] font-medium text-white/75 leading-relaxed select-text"
              >
                {line.text}
              </p>
            ))}
          </div>
        )}

        {/* STATE D: Instrumental Track */}
        {lyricsStatus === 'instrumental' && (
          <div className="w-full h-full flex flex-col items-center justify-center text-center py-6">
            <Music2 className="w-5 h-5 text-emerald-400/60 mb-1" />
            <span className="text-[12px] font-semibold text-white/70">
              Instrumental Track
            </span>
            <span className="text-[9.5px] text-white/35 mt-0.5">
              No vocal lyrics for this piece
            </span>
          </div>
        )}

        {/* STATE E: Not Found / Error */}
        {(lyricsStatus === 'not_found' ||
          (lyricsStatus === 'synced' && syncedLines.length === 0)) && (
          <div className="w-full h-full flex flex-col items-center justify-center text-center py-6">
            <Mic2 className="w-4 h-4 text-white/25 mb-1" />
            <span className="text-[11.5px] font-medium text-white/50">
              No lyrics found
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                refetchLyrics()
              }}
              className="mt-2 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 text-white/70 hover:text-white text-[9.5px] font-medium flex items-center gap-1 transition-all active:scale-95 cursor-pointer pointer-events-auto border border-white/10"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              <span>Retry search</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Re-Sync Button if user manually scrolled */}
      <AnimatePresence>
        {showSyncButton && lyricsStatus === 'synced' && (
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            onClick={handleManualSync}
            className="absolute bottom-2.5 right-9 px-2 py-0.5 rounded-full bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-300 border border-cyan-400/40 text-[9px] font-bold shadow-md cursor-pointer pointer-events-auto flex items-center gap-1 z-10"
            title="Re-center on active lyric"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Sync</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Subtle Bottom-Right Corner Sync Control Icon (Hidden-until-hover or tinted when offset is active) */}
      {lyricsStatus === 'synced' && syncedLines.length > 0 && (
        <div className="absolute bottom-2 right-2.5 z-20 flex items-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setIsSyncPopoverOpen((v) => !v)
              if (isSyncPopoverOpen) setIsTapToSyncActive(false)
            }}
            className={`p-1 rounded-full transition-all cursor-pointer pointer-events-auto ${
              isSyncPopoverOpen || offsetMs !== 0
                ? 'opacity-90 bg-white/10'
                : 'opacity-35 hover:opacity-85 hover:bg-white/10'
            }`}
            style={{
              color: offsetMs !== 0 ? resolvedEyeColor : 'rgba(255, 255, 255, 0.7)'
            }}
            aria-label="Lyrics synchronization settings"
          >
            <Timer className="w-3 h-3" strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Floating Offset & 1-Click Tap-to-Sync Popover */}
      <AnimatePresence>
        {isSyncPopoverOpen && lyricsStatus === 'synced' && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.94 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-8 right-2.5 bg-black/90 border border-white/15 rounded-xl px-2.5 py-1.5 flex flex-col gap-1.5 shadow-2xl backdrop-blur-md z-30 pointer-events-auto text-[10px]"
          >
            {isTapToSyncActive ? (
              <div className="flex items-center justify-between gap-2 select-none">
                <span className="text-[10px] text-cyan-300 font-medium animate-pulse whitespace-nowrap">
                  Click the line singing now
                </span>
                <button
                  type="button"
                  onClick={() => setIsTapToSyncActive(false)}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/70 hover:text-white text-[9px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 select-none">
                {/* Coarse -1s */}
                <button
                  type="button"
                  onClick={() => nudgeOffset?.(-1000)}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-[9.5px] cursor-pointer"
                  title="-1.0s coarse"
                >
                  -1s
                </button>
                {/* Fine -0.25s */}
                <button
                  type="button"
                  onClick={() => nudgeOffset?.(-250)}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-[9.5px] cursor-pointer"
                  title="-0.25s fine"
                >
                  -0.25s
                </button>
                {/* Reset / Live offset display */}
                <button
                  type="button"
                  onClick={() => resetOffset?.()}
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] cursor-pointer transition-colors ${
                    offsetMs !== 0
                      ? 'bg-cyan-500/25 text-cyan-300 hover:bg-cyan-500/35'
                      : 'bg-white/5 text-white/50 hover:bg-white/10'
                  }`}
                  title="Click to reset offset to 0.0s"
                >
                  {offsetMs > 0 ? `+${(offsetMs / 1000).toFixed(2)}s` : offsetMs < 0 ? `${(offsetMs / 1000).toFixed(2)}s` : '0.0s'}
                </button>
                {/* Fine +0.25s */}
                <button
                  type="button"
                  onClick={() => nudgeOffset?.(250)}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-[9.5px] cursor-pointer"
                  title="+0.25s fine"
                >
                  +0.25s
                </button>
                {/* Coarse +1s */}
                <button
                  type="button"
                  onClick={() => nudgeOffset?.(1000)}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white/80 hover:text-white font-mono text-[9.5px] cursor-pointer"
                  title="+1.0s coarse"
                >
                  +1s
                </button>
                {/* Tap line mode button */}
                <button
                  type="button"
                  onClick={() => setIsTapToSyncActive(true)}
                  className="ml-1 px-2 py-0.5 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/30 text-[9.5px] font-semibold cursor-pointer whitespace-nowrap"
                  title="Click to activate 1-click line tap sync"
                >
                  Tap line
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )

  // =========================================================================
  // STATE 2: Active Media Session (Single View vs 40% / 60% Split View)
  // =========================================================================
  if (!isLyricsMode) {
    return (
      <div
        data-testid="music-module"
        className="w-full h-full pt-0.5 pb-1.5 px-1.5 select-none pointer-events-auto"
      >
        {renderPlayerColumn(false)}
      </div>
    )
  }

  return (
    <div
      data-testid="music-module"
      className="w-full h-full flex gap-3 pt-0.5 pb-1.5 px-1.5 select-none pointer-events-auto min-w-0"
    >
      {renderPlayerColumn(true)}
      {renderLyricsColumn()}
    </div>
  )
}
