import { useState, useEffect, useRef, useCallback } from 'react'

export const DEFAULT_MEDIA_STATE = {
  hasMedia: false,
  sourceApp: '',
  title: '',
  artist: '',
  album: '',
  status: 'none',
  duration: 0,
  position: 0,
  canPlay: false,
  canPause: false,
  canNext: false,
  canPrev: false,
  canSeek: false,
  artwork: null,
  isMuted: false
}

/**
 * Custom hook to interface with the Windows GSMTC Media Bridge via window.api.media.
 * Provides real-time synchronization, smooth local timeline interpolation,
 * capability-aware playback controls, and safe unmount cleanup.
 */
export function useMediaSession() {
  const [mediaState, setMediaState] = useState(DEFAULT_MEDIA_STATE)
  const [currentPosition, setCurrentPosition] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // References to maintain precise drift-free local timeline interpolation
  const lastSyncTimeRef = useRef(0)
  const basePositionRef = useRef(0)
  const durationRef = useRef(0)
  const isPlayingRef = useRef(false)
  const timerRef = useRef(null)
  const sequenceIdRef = useRef(0)

  // Resynchronizes local interpolation with OS state
  const syncTimeline = useCallback((state) => {
    const pos = typeof state.position === 'number' && Number.isFinite(state.position) ? state.position : 0
    const dur = typeof state.duration === 'number' && Number.isFinite(state.duration) ? state.duration : 0
    const isPlaying = state.status === 'playing'

    basePositionRef.current = pos
    lastSyncTimeRef.current = performance.now()
    durationRef.current = dur
    isPlayingRef.current = isPlaying
    setCurrentPosition(pos)

    // Clear any existing interpolation timer
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }

    // Advance position locally while playing between OS events
    if (isPlaying && dur > 0) {
      timerRef.current = setInterval(() => {
        const elapsed = (performance.now() - lastSyncTimeRef.current) / 1000
        const interpolated = basePositionRef.current + elapsed

        if (interpolated >= durationRef.current) {
          setCurrentPosition(durationRef.current)
          if (timerRef.current) {
            clearInterval(timerRef.current)
            timerRef.current = null
          }
        } else {
          setCurrentPosition(interpolated)
        }
      }, 250)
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
      // Check if track changed to smoothly handle transitions
      return {
        ...DEFAULT_MEDIA_STATE,
        ...state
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

  const seek = useCallback(async (seconds) => {
    if (!window.api?.media?.seek) return { success: false }
    const validSec = Math.max(0, Math.min(seconds, durationRef.current || seconds))

    // Optimistically update local position
    basePositionRef.current = validSec
    lastSyncTimeRef.current = performance.now()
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
    isPlaying: mediaState.status === 'playing',
    isPaused: mediaState.status === 'paused',
    isMuted: !!mediaState.isMuted,
    duration: mediaState.duration || 0,
    currentPosition: Math.max(0, currentPosition),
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
