import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { parseLrc, parsePlainLyrics, isSpacerLine } from '../utils/lrcParser.js'
import { transliterateToRoman } from '../utils/transliterate.js'

const OFFSETS_STORAGE_KEY = 'milu_lyrics_offsets_v1'
const MAX_OFFSETS_SAVED = 150

/**
 * Load per-track offsets dictionary from localStorage
 */
function loadSavedOffsets() {
  try {
    const raw = localStorage.getItem(OFFSETS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed
    }
  } catch {}
  return {}
}

/**
 * Save per-track offset with LRU cap
 */
function saveTrackOffset(key, offsetMs) {
  if (!key) return
  try {
    const offsets = loadSavedOffsets()
    if (offsetMs === 0) {
      delete offsets[key]
    } else {
      offsets[key] = offsetMs
    }

    // Keep size under MAX_OFFSETS_SAVED
    const keys = Object.keys(offsets)
    if (keys.length > MAX_OFFSETS_SAVED) {
      const excess = keys.slice(0, keys.length - MAX_OFFSETS_SAVED)
      for (const k of excess) delete offsets[k]
    }

    localStorage.setItem(OFFSETS_STORAGE_KEY, JSON.stringify(offsets))
  } catch {}
}

/**
 * Binary search to find the active lyric line index for livePositionMs
 * Returns greatest index i where syncedLines[i].timeMs <= livePositionMs, or -1 if before first line.
 */
function binarySearchActiveIndex(lines, livePositionMs) {
  if (!lines || lines.length === 0) return -1
  if (livePositionMs < lines[0].timeMs) return -1

  let low = 0
  let high = lines.length - 1
  let best = 0

  while (low <= high) {
    const mid = (low + high) >> 1
    if (lines[mid].timeMs <= livePositionMs) {
      best = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }

  return best
}

/**
 * Hook for synced LRCLIB lyrics with high-precision local timeline interpolation
 */
export function useSyncedLyrics({
  title = '',
  artist = '',
  album = '',
  duration = 0,
  isPlaying = false,
  currentPosition = 0,
  playbackRate = 1.0,
  lastUpdatedTimeMs = 0,
  romanizeLyrics = true
}) {
  const [lyricsData, setLyricsData] = useState({
    status: 'idle', // 'idle' | 'loading' | 'synced' | 'plain' | 'instrumental' | 'not_found'
    syncedLyrics: null,
    plainLyrics: null,
    trackName: '',
    artistName: ''
  })

  const [activeIndex, setActiveIndex] = useState(-1)
  const [isInstrumentalGap, setIsInstrumentalGap] = useState(false)
  const [offsetMs, setOffsetMs] = useState(0)
  const [refreshCounter, setRefreshCounter] = useState(0)

  // Track key for caching and fetching
  const trackKey = useMemo(() => {
    const t = (title || '').toLowerCase().trim()
    const a = (artist || '').toLowerCase().trim()
    return t || a ? `${a}::${t}` : ''
  }, [title, artist])

  // Source-isolated offset key (includes raw title, artist, rounded duration)
  // so syncing a YouTube video with intro never contaminates Spotify studio version
  const offsetStorageKey = useMemo(() => {
    const t = (title || '').toLowerCase().trim()
    const a = (artist || '').toLowerCase().trim()
    const d = Math.round(Number(duration) || 0)
    return t || a ? `${a}::${t}::${d}` : ''
  }, [title, artist, duration])

  // Parse lines whenever raw lyrics change
  const rawSyncedLines = useMemo(() => {
    if (!lyricsData.syncedLyrics) return []
    return parseLrc(lyricsData.syncedLyrics).filter((entry) => entry && !isSpacerLine(entry.text))
  }, [lyricsData.syncedLyrics])

  // Apply Hinglish/Punjabi transliteration if enabled (instantly toggles without re-fetching)
  const syncedLines = useMemo(() => {
    if (!romanizeLyrics) return rawSyncedLines
    return rawSyncedLines.map((line) => ({
      ...line,
      text: transliterateToRoman(line.text)
    }))
  }, [rawSyncedLines, romanizeLyrics])

  const rawPlainLines = useMemo(() => {
    if (!lyricsData.plainLyrics) return []
    return parsePlainLyrics(lyricsData.plainLyrics)
  }, [lyricsData.plainLyrics])

  const plainLines = useMemo(() => {
    if (!romanizeLyrics) return rawPlainLines
    return rawPlainLines.map((line) => ({
      ...line,
      text: transliterateToRoman(line.text)
    }))
  }, [rawPlainLines, romanizeLyrics])

  // Restore saved track offset when offsetStorageKey changes
  useEffect(() => {
    if (!offsetStorageKey) {
      setOffsetMs(0)
      return
    }
    const saved = loadSavedOffsets()
    setOffsetMs(typeof saved[offsetStorageKey] === 'number' ? saved[offsetStorageKey] : 0)
  }, [offsetStorageKey])

  // 1. Fetch lyrics on track change with 250ms debounce
  useEffect(() => {
    if (!title && !artist) {
      setLyricsData({
        status: 'idle',
        syncedLyrics: null,
        plainLyrics: null,
        trackName: '',
        artistName: ''
      })
      setActiveIndex(-1)
      setIsInstrumentalGap(false)
      return
    }

    setLyricsData((prev) => ({ ...prev, status: 'loading' }))

    const timer = setTimeout(async () => {
      try {
        if (!window.api?.lyrics?.fetch) {
          setLyricsData({
            status: 'not_found',
            syncedLyrics: null,
            plainLyrics: null,
            trackName: title,
            artistName: artist
          })
          return
        }

        const res = await window.api.lyrics.fetch({
          title,
          artist,
          album,
          durationSec: duration
        })

        if (!res || res.status === 'aborted') return

        setLyricsData({
          status: res.status || 'not_found',
          syncedLyrics: res.syncedLyrics || null,
          plainLyrics: res.plainLyrics || null,
          trackName: res.trackName || title,
          artistName: res.artistName || artist
        })
      } catch (err) {
        console.warn('[useSyncedLyrics] Fetch error:', err)
        setLyricsData({
          status: 'not_found',
          syncedLyrics: null,
          plainLyrics: null,
          trackName: title,
          artistName: artist
        })
      }
    }, 250)

    return () => clearTimeout(timer)
  }, [trackKey, duration, refreshCounter])

  // 2. Local timeline interpolation anchor & refs
  const isPlayingRef = useRef(isPlaying)
  isPlayingRef.current = isPlaying

  const durationMsRef = useRef(0)
  durationMsRef.current = duration > 0 ? duration * 1000 : 0

  const offsetMsRef = useRef(offsetMs)
  offsetMsRef.current = offsetMs

  const activeIndexRef = useRef(activeIndex)
  activeIndexRef.current = activeIndex

  const isInstrumentalGapRef = useRef(isInstrumentalGap)
  isInstrumentalGapRef.current = isInstrumentalGap

  const rawPositionMsRef = useRef(0)

  // Reset active index on trackKey change so previous track never bleeds into new track
  useEffect(() => {
    rawPositionMsRef.current = Math.max(0, currentPosition * 1000)
    setActiveIndex(-1)
    setIsInstrumentalGap(false)
  }, [trackKey])

  // Canonical single-clock timeline synchronization
  // Uses the authoritative live playback position from useMediaSession directly.
  // Guarantees zero double-extrapolation, zero divergence from seek bar, and zero clock drift.
  useEffect(() => {
    if (lyricsData.status !== 'synced' || syncedLines.length === 0) {
      if (activeIndexRef.current !== -1) setActiveIndex(-1)
      if (isInstrumentalGapRef.current) setIsInstrumentalGap(false)
      return
    }

    const rawPos = Math.max(0, currentPosition * 1000)
    rawPositionMsRef.current = rawPos
    let livePos = rawPos + offsetMsRef.current
    if (durationMsRef.current > 0) {
      livePos = Math.max(0, Math.min(livePos, durationMsRef.current))
    } else {
      livePos = Math.max(0, livePos)
    }

    // Fast binary search
    const idx = binarySearchActiveIndex(syncedLines, livePos)

    // Gap is true ONLY before the first real lyric line begins (song intro).
    // Once lyrics start (idx >= 0), the last sung line stays displayed continuously
    // through mid-song instrumental breaks until the next lyric line arrives.
    const gap = idx === -1

    // ONLY re-render when state changes
    if (idx !== activeIndexRef.current) {
      activeIndexRef.current = idx
      setActiveIndex(idx)
    }
    if (gap !== isInstrumentalGapRef.current) {
      isInstrumentalGapRef.current = gap
      setIsInstrumentalGap(gap)
    }
  }, [lyricsData.status, syncedLines, currentPosition, offsetMs])

  // Offset adjustment handlers
  const nudgeOffset = useCallback((deltaMs) => {
    setOffsetMs((prev) => {
      const next = prev + deltaMs
      offsetMsRef.current = next
      if (offsetStorageKey) saveTrackOffset(offsetStorageKey, next)
      return next
    })
  }, [offsetStorageKey])

  const setCustomOffset = useCallback((newOffsetMs) => {
    const val = typeof newOffsetMs === 'number' && Number.isFinite(newOffsetMs) ? newOffsetMs : 0
    setOffsetMs(val)
    offsetMsRef.current = val
    if (offsetStorageKey) saveTrackOffset(offsetStorageKey, val)
  }, [offsetStorageKey])

  const resetOffset = useCallback(() => {
    setOffsetMs(0)
    offsetMsRef.current = 0
    if (offsetStorageKey) saveTrackOffset(offsetStorageKey, 0)
  }, [offsetStorageKey])

  const refetch = useCallback(() => {
    setRefreshCounter((c) => c + 1)
  }, [])

  const activeLine = activeIndex >= 0 && activeIndex < syncedLines.length ? syncedLines[activeIndex] : null
  const nextLine = activeIndex + 1 < syncedLines.length ? syncedLines[activeIndex + 1] : null

  return {
    status: lyricsData.status,
    syncedLyrics: lyricsData.syncedLyrics,
    plainLyrics: lyricsData.plainLyrics,
    syncedLines,
    plainLines,
    activeIndex,
    activeLine,
    nextLine,
    isInstrumentalGap,
    offsetMs,
    rawPositionMs: rawPositionMsRef.current,
    nudgeOffset,
    setCustomOffset,
    resetOffset,
    refetch
  }
}
