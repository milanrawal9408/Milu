import { useState, useEffect, useRef, useCallback } from 'react'
import { computeLivePositionMs } from '../utils/mediaTimeline.js'

export const DEFAULT_MEDIA_STATE = {
  hasMedia: false,
  sourceApp: '',
  title: '',
  artist: '',
  album: '',
  status: 'none',
  duration: 0,
  durationMs: 0,
  position: 0,
  positionMs: 0,
  playbackRate: 1.0,
  canPlay: false,
  canPause: false,
  canNext: false,
  canPrev: false,
  canSeek: false,
  artwork: null,
  isMuted: false,
  lastUpdatedTimeMs: 0
}

/**
 * Custom hook to interface with the Windows GSMTC Media Bridge via window.api.media.
 * Provides real-time synchronization, smooth drift-free canonical timeline interpolation,
 * capability-aware playback controls, and safe unmount cleanup.
 */
export function useMediaSession() {
  const [mediaState, setMediaState] = useState(DEFAULT_MEDIA_STATE)
  const [currentPosition, setCurrentPosition] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // Canonical drift-free references
  const currentTrackKeyRef = useRef('')
  const trackChangeTimeRef = useRef(0)
  const lastTrackPrevPosRef = useRef(0)
  const basePosMsRef = useRef(0)
  const lastRecordedLutRef = useRef(0)
  const anchorTimeMsRef = useRef(0)
  const lastRecordedPosMsRef = useRef(0)
  const lastRecordedStatusRef = useRef('none')
  const playbackRateRef = useRef(1.0)
  const durationMsRef = useRef(0)
  const isPlayingRef = useRef(false)
  const timerRef = useRef(null)
  const sequenceIdRef = useRef(0)

  // Resynchronizes local interpolation with OS state using idempotent timeline logic
  const syncTimeline = useCallback((state) => {
    const now = Date.now()
    const incomingPosMs =
      typeof state.positionMs === 'number' && Number.isFinite(state.positionMs)
        ? state.positionMs
        : typeof state.position === 'number' && Number.isFinite(state.position)
        ? Math.round(state.position * 1000)
        : 0
    const incomingDurMs =
      typeof state.durationMs === 'number' && Number.isFinite(state.durationMs)
        ? state.durationMs
        : typeof state.duration === 'number' && Number.isFinite(state.duration)
        ? Math.round(state.duration * 1000)
        : 0
    const incomingRate =
      typeof state.playbackRate === 'number' && Number.isFinite(state.playbackRate) && state.playbackRate > 0
        ? state.playbackRate
        : 1.0
    const incomingLut = typeof state.lastUpdatedTimeMs === 'number' ? state.lastUpdatedTimeMs : 0
    const normalizedStatus = String(state.status || state.playbackStatus || 'none').toLowerCase()
    const incomingPlaying = Boolean(state.isPlaying || normalizedStatus === 'playing')
    const incomingTrackKey = `${(state.title || '').trim()}::${(state.artist || '').trim()}`

    const trackChanged = incomingTrackKey !== currentTrackKeyRef.current
    if (trackChanged) {
      lastTrackPrevPosRef.current = basePosMsRef.current
      currentTrackKeyRef.current = incomingTrackKey
      trackChangeTimeRef.current = now
    }

    // Track-Change Guard:
    // If Brave auto-advances a YouTube playlist/mix, incoming position might briefly carry over
    // the previous track's position (e.g. 235s). If track changed recently (<1500ms) and
    // position matches previous track or is >5000ms with a stale LUT, anchor smoothly at 0ms.
    const isNewTrackGrace = now - trackChangeTimeRef.current < 1500
    const isStaleFromOldTrack =
      trackChanged ||
      (isNewTrackGrace &&
        (incomingPosMs === lastTrackPrevPosRef.current ||
          (incomingPosMs > 5000 && incomingLut > 0 && incomingLut < trackChangeTimeRef.current)))

    if (isStaleFromOldTrack) {
      basePosMsRef.current = 0
      lastRecordedLutRef.current = 0
      anchorTimeMsRef.current = now
      lastRecordedPosMsRef.current = 0
    } else {
      if (incomingLut > 0) {
        basePosMsRef.current = incomingPosMs
        lastRecordedLutRef.current = incomingLut
      } else {
        const posChangedSignificantly = Math.abs(incomingPosMs - lastRecordedPosMsRef.current) > 500
        const statusChanged = state.status !== lastRecordedStatusRef.current
        if (posChangedSignificantly || statusChanged || trackChanged) {
          basePosMsRef.current = incomingPosMs
          anchorTimeMsRef.current = now
          lastRecordedPosMsRef.current = incomingPosMs
        }
      }
    }

    lastRecordedStatusRef.current = state.status
    durationMsRef.current = incomingDurMs
    playbackRateRef.current = incomingRate
    isPlayingRef.current = incomingPlaying

    // Compute immediate live position
    const liveMs = computeLivePositionMs({
      basePositionMs: basePosMsRef.current,
      lastUpdatedTimeMs: lastRecordedLutRef.current,
      anchorTimeMs: anchorTimeMsRef.current,
      isPlaying: isPlayingRef.current,
      playbackRate: playbackRateRef.current,
      durationMs: durationMsRef.current,
      now
    })
    setCurrentPosition(liveMs / 1000)

    // Clear any existing interpolation timer
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }

    // High-precision 100ms drift-free interpolation loop while actively playing
    if (incomingPlaying && incomingDurMs > 0) {
      timerRef.current = setInterval(() => {
        const tickNow = Date.now()
        const currentLiveMs = computeLivePositionMs({
          basePositionMs: basePosMsRef.current,
          lastUpdatedTimeMs: lastRecordedLutRef.current,
          anchorTimeMs: anchorTimeMsRef.current,
          isPlaying: isPlayingRef.current,
          playbackRate: playbackRateRef.current,
          durationMs: durationMsRef.current,
          now: tickNow
        })

        if (durationMsRef.current > 0 && currentLiveMs >= durationMsRef.current) {
          setCurrentPosition(durationMsRef.current / 1000)
          if (timerRef.current) {
            clearInterval(timerRef.current)
            timerRef.current = null
          }
        } else {
          setCurrentPosition(currentLiveMs / 1000)
        }
      }, 100)
    }
  }, [])

  // Process incoming media state from IPC or getState
  const applyMediaState = useCallback((state, seqId) => {
    if (seqId && seqId < sequenceIdRef.current) {
      // Discard stale update
      return
    }
    if (seqId) {
      sequenceIdRef.current = seqId
    }

    if (!state || typeof state !== 'object') {
      setMediaState(DEFAULT_MEDIA_STATE)
      syncTimeline(DEFAULT_MEDIA_STATE)
      setIsLoading(false)
      return
    }

    setMediaState((prev) => {
      // Check if track changed to smoothly handle transitions and clear stale artwork immediately
      const prevTrackKey = `${(prev.title || '').trim()}::${(prev.artist || '').trim()}`
      const incomingTrackKey = `${(state.title || '').trim()}::${(state.artist || '').trim()}`
      const trackChanged = incomingTrackKey !== prevTrackKey
      const artwork = trackChanged
        ? (state.artwork || null)
        : (state.artwork !== undefined ? state.artwork : prev.artwork)

      return {
        ...DEFAULT_MEDIA_STATE,
        ...state,
        artwork
      }
    })

    syncTimeline(state)
    setIsLoading(false)
    setError(null)
  }, [syncTimeline])

  // Initial fetch and subscription
  useEffect(() => {
    let isMounted = true
    const currentSeq = ++sequenceIdRef.current

    if (!window.api?.media) {
      console.warn('[useMediaSession] window.api.media is unavailable.')
      setIsLoading(false)
      return
    }

    // 1. Initial State Retrieval
    window.api.media.getState()
      .then((initialState) => {
        if (!isMounted) return
        applyMediaState(initialState, currentSeq)
      })
      .catch((err) => {
        if (!isMounted) return
        console.warn('[useMediaSession] Error fetching initial media state:', err)
        setError(err.message || 'Failed to fetch media state')
        setIsLoading(false)
      })

    // 2. Event Subscription
    const unsubscribe = window.api.media.onStateChange((newState) => {
      if (!isMounted) return
      applyMediaState(newState, ++sequenceIdRef.current)
    })

    // Cleanup on unmount
    return () => {
      isMounted = false
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
    }
  }, [applyMediaState])

  // Playback action methods
  const play = useCallback(async () => {
    if (!window.api?.media?.play) return { success: false }
    try {
      return await window.api.media.play()
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  const pause = useCallback(async () => {
    if (!window.api?.media?.pause) return { success: false }
    try {
      return await window.api.media.pause()
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  const toggle = useCallback(async () => {
    if (!window.api?.media?.toggle) return { success: false }
    try {
      return await window.api.media.toggle()
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  const next = useCallback(async () => {
    if (!window.api?.media?.next) return { success: false }
    try {
      return await window.api.media.next()
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  const prev = useCallback(async () => {
    if (!window.api?.media?.prev) return { success: false }
    try {
      return await window.api.media.prev()
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  const seek = useCallback(async (secondsOrMs) => {
    if (!window.api?.media?.seek) return { success: false }
    let validSec = typeof secondsOrMs === 'number' && Number.isFinite(secondsOrMs) ? secondsOrMs : 0
    const maxDurSec = durationMsRef.current > 0 ? durationMsRef.current / 1000 : 0
    if (maxDurSec > 0 && validSec > maxDurSec * 1.5) {
      validSec = validSec / 1000
    }
    validSec = Math.max(0, Math.min(validSec, maxDurSec || validSec))

    // Optimistically update local position and canonical anchor
    const posMs = Math.round(validSec * 1000)
    basePosMsRef.current = posMs
    lastRecordedLutRef.current = 0
    anchorTimeMsRef.current = Date.now()
    lastRecordedPosMsRef.current = posMs
    setCurrentPosition(validSec)

    try {
      return await window.api.media.seek(validSec)
    } catch (err) {
      return { success: false, error: err.message }
    }
  }, [])

  return {
    mediaState,
    hasMedia: mediaState.hasMedia,
    sourceApp: mediaState.sourceApp,
    title: mediaState.title,
    artist: mediaState.artist,
    album: mediaState.album,
    status: mediaState.status,
    isPlaying: Boolean(
      mediaState.isPlaying ||
        String(mediaState.status || mediaState.playbackStatus || '').toLowerCase() === 'playing'
    ),
    isPaused: String(mediaState.status || mediaState.playbackStatus || '').toLowerCase() === 'paused',
    isMuted: !!mediaState.isMuted,
    duration: durationMsRef.current > 0 ? durationMsRef.current / 1000 : mediaState.duration || 0,
    durationMs: durationMsRef.current || Math.round((mediaState.duration || 0) * 1000),
    currentPosition: Math.max(0, currentPosition),
    positionMs: Math.round(Math.max(0, currentPosition) * 1000),
    playbackRate: playbackRateRef.current,
    lastUpdatedTimeMs: lastRecordedLutRef.current,
    artwork: mediaState.artwork,
    canPlay: !!mediaState.canPlay,
    canPause: !!mediaState.canPause,
    canNext: !!mediaState.canNext,
    canPrev: !!mediaState.canPrev,
    canSeek: !!mediaState.canSeek,
    isLoading,
    error,
    play,
    pause,
    toggle,
    next,
    prev,
    seek
  }
}
