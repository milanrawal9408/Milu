import fs from 'fs'
import path from 'path'
import * as electron from 'electron'

const app = electron.app || electron.default?.app || null

const LRCLIB_BASE_URL = 'https://lrclib.net'
const USER_AGENT = 'Milu/0.1.0 (https://github.com/milu/milu)'
const TIMEOUT_MS = 8000
const MAX_CACHE_ENTRIES = 200
const NOT_FOUND_TTL_MS = 120000 // 2-minute in-memory TTL for not_found

// In-memory cache + disk persistence path
const memoryCache = new Map()
let diskCacheLoaded = false
let activeAbortController = null

/**
 * Get path to disk cache file
 */
function getDiskCachePath() {
  try {
    return path.join(app.getPath('userData'), 'lyrics-cache-v5.json')
  } catch {
    return null
  }
}

/**
 * Load cached lyrics from disk safely, strictly filtering out any stale 'not_found' entries
 */
function loadDiskCache() {
  if (diskCacheLoaded) return
  diskCacheLoaded = true

  const filePath = getDiskCachePath()
  if (!filePath) return

  // Remove legacy cache files containing unverified or stale matches
  try {
    const legacyPath = path.join(app.getPath('userData'), 'lyrics-cache.json')
    if (fs.existsSync(legacyPath)) {
      fs.unlinkSync(legacyPath)
    }
  } catch {}
  try {
    const legacyPath3 = path.join(app.getPath('userData'), 'lyrics-cache-v3.json')
    if (fs.existsSync(legacyPath3)) {
      fs.unlinkSync(legacyPath3)
    }
  } catch {}
  try {
    const legacyPath4 = path.join(app.getPath('userData'), 'lyrics-cache-v4.json')
    if (fs.existsSync(legacyPath4)) {
      fs.unlinkSync(legacyPath4)
    }
  } catch {}

  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw)
      let hadNotFound = false

      if (parsed && typeof parsed === 'object') {
        const entries = Array.isArray(parsed) ? parsed : Object.entries(parsed)
        for (const [key, value] of entries) {
          if (key && value && typeof value === 'object') {
            // Strip out stale not_found or empty entries
            if (
              value.status === 'not_found' ||
              (!value.syncedLyrics && !value.plainLyrics && value.status !== 'instrumental')
            ) {
              hadNotFound = true
              continue
            }
            memoryCache.set(key, value)
          }
        }
      }

      // Purge stale not_found entries from disk
      if (hadNotFound) {
        saveDiskCache()
      }
    }
  } catch (err) {
    console.warn('[LyricsService] Failed to load disk cache:', err.message)
  }
}

/**
 * Persist cache to disk with LRU cap, strictly never saving 'not_found'
 */
let saveCacheTimeout = null
function saveDiskCache() {
  if (saveCacheTimeout) clearTimeout(saveCacheTimeout)
  saveCacheTimeout = setTimeout(() => {
    const filePath = getDiskCachePath()
    if (!filePath) return

    try {
      // Keep only valid entries (never 'not_found')
      const entries = Array.from(memoryCache.entries()).filter(
        ([_k, v]) =>
          v &&
          v.status !== 'not_found' &&
          (Boolean(v.syncedLyrics) || Boolean(v.plainLyrics) || v.status === 'instrumental')
      )
      const toSave = entries.slice(-MAX_CACHE_ENTRIES)
      const obj = Object.fromEntries(toSave)

      const dir = path.dirname(filePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      fs.writeFileSync(filePath, JSON.stringify(obj), 'utf8')
    } catch (err) {
      console.warn('[LyricsService] Failed to save disk cache:', err.message)
    }
  }, 1000)
}

const NOISE_SEGMENT_REGEX =
  /^(?:full\s*(?:video|audio|song)|video\s*song|audio\s*song|official\s*(?:music\s*)?video|official\s*audio|lyrical\s*video|lyrics?|new\s*(?:hindi|punjabi|bhojpuri|tamil|telugu)?\s*song|latest\s*(?:hindi|punjabi)?\s*song|new\s*video|latest\s*video|8k|4k|hd|uhd|1080p|hustle(?:\s*2\.0)?|mtv\s*hustle|coke\s*studio|season\s*\d+|remix|lofi|slowed|reverb|teaser|trailer|promo)$/i

const PARENTHETICAL_NOISE_REGEX =
  /\s*[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|official\s*lyric(?:al)?\s*video|lyrical\s*video|full\s*(?:video|audio|song)|video\s*song|audio\s*song|lyrics?|remastered|hd|4k|8k|mv|visualizer|live|teaser|promo|trailer|extended|clean|explicit|bonus\s*track)\s*[\)\]]/gi

const EMBEDDED_NOISE_REGEX =
  /\b(?:8k|4k|hd|video\s*song|full\s*video|lyrical\s*video|official\s*video)\b/gi

export const UNPARENTHESIZED_TITLE_NOISE_REGEX =
  /\b(?:full\s*(?:video|audio|lyrical)?\s*song|video\s*song|audio\s*song|full\s*(?:video|audio)|(?:official\s*)?(?:music\s*)?video|(?:official\s*)?lyric(?:al)?\s*video|official\s*audio|new\s*(?:hindi|punjabi)?\s*song|latest\s*song|4k(?:\s*video)?|8k(?:\s*video)?|hd|uhd|lyrical)\b/gi

/**
 * Universal stripping of unparenthesized YouTube noise while protecting short real titles
 */
export function stripUnparenthesizedTitleNoise(str) {
  if (!str || typeof str !== 'string') return ''
  let s = str.replace(UNPARENTHESIZED_TITLE_NOISE_REGEX, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  if (/\s+song$/i.test(s)) {
    const withoutSong = s.replace(/\s+song$/i, '').trim()
    if (withoutSong.length >= 2) {
      s = withoutSong
    }
  }
  return s
}

/**
 * Detect if artist string represents a record label, distributor channel, or media aggregator
 */
export function isLabelOrDistributorChannel(artistRaw) {
  if (!artistRaw || typeof artistRaw !== 'string') return true
  const s = artistRaw.trim().toLowerCase()
  if (!s || s === 'topic') return true
  if (isGenericBrowserOrPlayer(s)) return true

  const labelPatterns = [
    /\bt[\s-]?series\b/i,
    /\bsaregama\b/i,
    /\bsony\s*music\b/i,
    /\bzee\s*music\b/i,
    /\byrf\b/i,
    /\byash\s*raj\b/i,
    /\btips\b/i,
    /\bkaanphod\b/i,
    /\bkalamkaar\b/i,
    /\bspeed\s*records\b/i,
    /\bwhite\s*hill\b/i,
    /\bdesi\s*music\b/i,
    /\btimes\s*music\b/i,
    /\buniversal\s*music\b/i,
    /\bwarner\s*music\b/i,
    /\batlantic\s*records\b/i,
    /\brepublic\s*records\b/i,
    /\binterscope\b/i,
    /\bdef\s*jam\b/i,
    /\bvevo\b/i,
    /\bcoke\s*studio\b/i,
    /\bmtv\s*hustle\b/i,
    /\bbollywood\b/i,
    /\bjukebox\b/i,
    /(?:records|entertainment|films|studios|productions|originals|channel|lyrics)\s*$/i
  ]
  return labelPatterns.some((p) => p.test(s))
}

/**
 * Detect if artist string represents a channel, label, or generic media player placeholder
 */
function isChannelOrPlaceholder(str) {
  if (!str) return true
  const s = str.trim()
  if (isLabelOrDistributorChannel(s)) return true
  // Single camelCase word without spaces ending in VEVO or Topic (e.g. PostMaloneVEVO, EminemVEVO)
  if (/^[A-Za-z0-9]+VEVO$/i.test(s)) {
    return true
  }
  // Single camelCase word with uppercase letters and no spaces (e.g. PostMaloneVEVO)
  if (!s.includes(' ') && /^[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*$/.test(s)) {
    return true
  }
  return false
}

/**
 * Sanitize track title and artist string to clean search terms
 */
export function sanitizeSearchQuery({ title = '', artist = '', album = '' }) {
  let cleanTitle = String(title || '').trim().replace(/^\(\d+\)\s*/, '')
  let cleanArtist = String(artist || '').trim()
  let cleanAlbum = String(album || '').trim()

  const isLabel = isLabelOrDistributorChannel(cleanArtist)

  // Strip noise suffixes from artist
  cleanArtist = cleanArtist
    .replace(/\s*-\s*topic\s*$/i, '')
    .replace(/\s*VEVO\s*$/i, '')
    .replace(/\s*Official\s*$/i, '')

  let extractedArtists = []
  let extractedSegmentTokens = []
  let primaryArtist = ''

  // 1. If genuine artist channel and title has "Artist - Song", split
  if (!isLabel) {
    const dashMatch = cleanTitle.match(/\s+[-–—]\s+/)
    if (dashMatch) {
      const parts = cleanTitle.split(/\s+[-–—]\s+/)
      if (parts.length >= 2) {
        const potentialArtist = parts[0].trim()
        const potentialTrack = parts.slice(1).join(' - ').trim()
        const matchesArtist = cleanArtist.toLowerCase() === potentialArtist.toLowerCase()
        const strippedCleanArtist = cleanArtist
          .replace(/vevo|topic|official|records|music/gi, '')
          .trim()
          .toLowerCase()
        const isSubArtist =
          strippedCleanArtist.length >= 3 && potentialArtist.toLowerCase().includes(strippedCleanArtist)
        const isGen = isGenericBrowserOrPlayer(cleanArtist)

        if (isGen || matchesArtist || isSubArtist) {
          cleanArtist = potentialArtist
          cleanTitle = potentialTrack
        }
      }
    }
  }

  // 2. Multi-segment split on |, //, •
  const rawSegments = cleanTitle.split(/\s*(?:\||\/\/|•)\s*/).map((s) => s.trim()).filter(Boolean)

  if (rawSegments.length > 0) {
    let seg0 = rawSegments[0].replace(PARENTHETICAL_NOISE_REGEX, ' ').trim()
    seg0 = seg0.replace(EMBEDDED_NOISE_REGEX, ' ').trim()
    seg0 = stripUnparenthesizedTitleNoise(seg0)

    // Check if seg0 contains colon (e.g. "Movie: Song Name" or "Song Name : Singer1, Singer2")
    if (seg0.includes(':')) {
      const colonParts = seg0.split(/\s*:\s*/)
      if (colonParts.length >= 2) {
        const left = colonParts[0].trim()
        const right = colonParts.slice(1).join(':').trim()

        // If right of colon contains comma or feat/ft, it is artists list (e.g. "Sahiba : Aditya Rikhari, Ankita Chhetri")
        if (right.includes(',') || /\b(?:feat\.?|ft\.?|and|&)\b/i.test(right)) {
          cleanTitle = stripUnparenthesizedTitleNoise(left)
          const rArtists = right
            .split(/\s*(?:,|&|\bfeat\.?|\bft\.?)\s*/i)
            .map((a) => a.trim())
            .filter(Boolean)
          extractedArtists.push(...rArtists)
          extractedSegmentTokens.push(...rArtists)
        } else {
          // e.g. "Mausam: Rabba Mein Toh Mar Gaya Oye"
          cleanTitle = stripUnparenthesizedTitleNoise(right)
          if (!cleanAlbum) cleanAlbum = left
          extractedSegmentTokens.push(left)
        }
      }
    } else if (isLabel) {
      // Check if seg0 has dash
      const dashMatch = seg0.match(/\s+[-–—]\s+/)
      if (dashMatch) {
        const parts = seg0.split(/\s+[-–—]\s+/)
        if (parts.length >= 2) {
          cleanTitle = stripUnparenthesizedTitleNoise(parts[1].trim())
          const art = parts[0].trim()
          extractedArtists.push(art)
          extractedSegmentTokens.push(art)
        }
      } else {
        cleanTitle = stripUnparenthesizedTitleNoise(seg0)
      }
    } else {
      cleanTitle = stripUnparenthesizedTitleNoise(seg0)
    }

    // Inspect remaining pipe segments for album/movie context and performer tokens
    for (let i = 1; i < rawSegments.length; i++) {
      let seg = rawSegments[i].replace(PARENTHETICAL_NOISE_REGEX, ' ').trim()
      seg = seg.replace(EMBEDDED_NOISE_REGEX, ' ').trim()
      seg = stripUnparenthesizedTitleNoise(seg)
      if (!seg || isLabelOrDistributorChannel(seg) || NOISE_SEGMENT_REGEX.test(seg)) continue

      if (!extractedSegmentTokens.includes(seg)) {
        extractedSegmentTokens.push(seg)
      }

      const tokens = seg
        .split(/\s*(?:,|&|\bfeat\.?|\bft\.?)\s*/i)
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && !NOISE_SEGMENT_REGEX.test(t))
      extractedArtists.push(...tokens)
      for (const tok of tokens) {
        if (!extractedSegmentTokens.includes(tok)) {
          extractedSegmentTokens.push(tok)
        }
      }
    }
  }

  // Strip residual parentheticals, quotes, and trailing unparenthesized noise
  cleanTitle = stripUnparenthesizedTitleNoise(cleanTitle)
  cleanTitle = cleanTitle
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ' ')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  cleanTitle = stripUnparenthesizedTitleNoise(cleanTitle)

  cleanArtist = cleanArtist.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim()
  cleanAlbum = cleanAlbum.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim()

  // If label channel and we extracted artists from title, adopt them
  if (isLabel && extractedArtists.length > 0) {
    cleanArtist = extractedArtists.join(', ')
    primaryArtist = extractedArtists[0]
  } else {
    primaryArtist =
      cleanArtist.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\bwith\b|\+|\/)\s*/i)[0].trim() || cleanArtist
  }

  return {
    cleanTitle: cleanTitle || title,
    cleanArtist: cleanArtist || artist,
    primaryArtist: primaryArtist || cleanArtist || artist,
    cleanAlbum,
    isLabelChannel: isLabel,
    extractedArtists,
    extractedSegmentTokens
  }
}

/**
 * Generate normalized cache key
 */
function getCacheKey(artist, title) {
  return `${(artist || '').toLowerCase().trim()}::${(title || '').toLowerCase().trim()}`
}

/**
 * Perform an HTTP request with polite headers and timeout
 */
async function fetchLrclibJson(url, signal) {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json'
    },
    signal
  })

  if (res.status === 404) {
    return null
  }

  if (!res.ok) {
    throw new Error(`LRCLIB responded with HTTP ${res.status}`)
  }

  return await res.json()
}

/**
 * Normalizes text for matching:
 * - lowercase
 * - replace $ -> s (KR$NA -> krsna)
 * - replace & or + -> and
 * - strip diacritics / accents (Señorita -> senorita)
 * - strip punctuation
 * - collapse whitespace
 */
export function normalizeMatchText(text) {
  if (!text || typeof text !== 'string') return ''
  return text
    .toLowerCase()
    .replace(/\$/g, 's')
    .replace(/\bmein\b/g, 'main')
    .replace(/&|\+/g, ' and ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Spaceless variant stripping YouTube/VEVO/Topic/Records suffix handles and all spaces
 */
export function normalizeSpaceless(text) {
  const norm = normalizeMatchText(text)
  return norm
    .replace(/\b(?:vevo|official|topic|music|records)\b/g, '')
    .replace(/[\s_]+/g, '')
}

const ARTIST_STOP_WORDS = new Set([
  'the', 'and', 'feat', 'ft', 'official', 'topic', 'vevo', 'music', 'records', 'prod', 'by'
])

export function getArtistTokens(artistStr) {
  const norm = normalizeMatchText(artistStr)
  return norm
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !ARTIST_STOP_WORDS.has(tok))
}

export function isGenericBrowserOrPlayer(str) {
  if (!str) return true
  const s = str.trim().toLowerCase()
  return (
    s === 'youtube' ||
    s === 'brave' ||
    s === 'chrome' ||
    s === 'edge' ||
    s === 'msedge' ||
    s === 'firefox' ||
    s === 'google chrome' ||
    s === 'unknown artist' ||
    s === 'various artists'
  )
}

/**
 * Mandatory Artist Verification Gate
 */
export function verifyArtistMatch(
  candArtist,
  targetArtist,
  targetPrimary,
  isLabelChannel = false,
  extractedArtists = []
) {
  const artistsToMatch =
    isLabelChannel && extractedArtists && extractedArtists.length > 0
      ? extractedArtists
      : [targetArtist, targetPrimary].filter(Boolean)

  if (artistsToMatch.length === 0) return true

  const candTokens = getArtistTokens(candArtist)
  const candSpace = normalizeSpaceless(candArtist)

  for (const art of artistsToMatch) {
    if (isGenericBrowserOrPlayer(art)) continue
    const targetTokens = getArtistTokens(art)
    const hasTokenOverlap = targetTokens.some((t) =>
      candTokens.some((c) => c === t || (c.length >= 4 && t.length >= 4 && (c.includes(t) || t.includes(c))))
    )
    if (hasTokenOverlap) return true

    const targetSpace = normalizeSpaceless(art)
    if (candSpace && targetSpace && (candSpace.includes(targetSpace) || targetSpace.includes(candSpace))) {
      return true
    }
  }

  return false
}

const TITLE_STOP_WORDS = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'to', 'for', 'with', 'on', 'at'])

/**
 * Mandatory Title Verification Gate
 */
export function verifyTitleMatch(candTitle, targetTitle) {
  const candNorm = normalizeMatchText(candTitle)
  const targetNorm = normalizeMatchText(targetTitle)

  if (!targetNorm) return true
  if (candNorm === targetNorm) return true
  if (candNorm.includes(targetNorm) || targetNorm.includes(candNorm)) return true

  const targetTokens = targetNorm.split(/\s+/).filter((t) => t.length >= 2 && !TITLE_STOP_WORDS.has(t))
  const candTokens = new Set(candNorm.split(/\s+/).filter((t) => t.length >= 2 && !TITLE_STOP_WORDS.has(t)))

  if (targetTokens.length === 0) return true
  const matchCount = targetTokens.filter((t) => candTokens.has(t)).length
  const overlapRatio = matchCount / targetTokens.length

  return overlapRatio >= 0.6
}

/**
 * Verify if candidate album matches any extracted album/movie/track segment tokens
 */
export function verifyAlbumMatch(candAlbum, segmentTokens = []) {
  if (!candAlbum || typeof candAlbum !== 'string' || !Array.isArray(segmentTokens) || segmentTokens.length === 0) {
    return false
  }
  const candNorm = normalizeMatchText(candAlbum)
  if (!candNorm || candNorm.length < 3) return false
  const candSpace = normalizeSpaceless(candAlbum)
  const candWords = candNorm.split(/\s+/).filter((w) => w.length >= 3 && !ARTIST_STOP_WORDS.has(w))

  for (const seg of segmentTokens) {
    if (!seg || typeof seg !== 'string') continue
    const segNorm = normalizeMatchText(seg)
    if (!segNorm || segNorm.length < 3) continue
    if (candNorm === segNorm) return true
    if (candNorm.includes(segNorm) || segNorm.includes(candNorm)) return true
    const segSpace = normalizeSpaceless(seg)
    if (candSpace && segSpace && (candSpace.includes(segSpace) || segSpace.includes(candSpace))) {
      return true
    }
    const segWords = segNorm.split(/\s+/).filter((w) => w.length >= 3 && !ARTIST_STOP_WORDS.has(w))
    if (candWords.length > 0 && segWords.length > 0) {
      const match = candWords.some((cw) =>
        segWords.some((sw) => cw === sw || (cw.length >= 4 && sw.length >= 4 && (cw.includes(sw) || sw.includes(cw))))
      )
      if (match) return true
    }
  }
  return false
}

/**
 * Determine if title is distinctive enough (>= 2 significant words or 1 long word >= 7 chars)
 */
export function isDistinctiveTitle(cleanTitle) {
  if (!cleanTitle || typeof cleanTitle !== 'string') return false
  const norm = normalizeMatchText(cleanTitle)
  if (!norm) return false
  const words = norm.split(/\s+/).filter((w) => w.length >= 2 && !TITLE_STOP_WORDS.has(w))
  if (words.length >= 2) return true
  if (words.length === 1 && words[0].length >= 7) return true
  return false
}

/**
 * Detect if synced lyrics contain alternating translation lines
 */
export function isTranslationInterleavedText(syncedLyrics) {
  if (!syncedLyrics || typeof syncedLyrics !== 'string') return false
  const lines = syncedLyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let totalCount = 0
  let translationCount = 0

  for (const rawLine of lines) {
    const text = rawLine.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim()
    if (!text) continue
    totalCount++
    const isParens = /^\([^\)]+\)$|^\[[^\]]+\]$/.test(text)
    if (isParens) {
      const inside = text.slice(1, -1).trim()
      const words = inside.split(/\s+/).filter(Boolean)
      if (words.length >= 3 || inside.includes('...') || inside.includes('…')) {
        translationCount++
      }
    }
  }

  return totalCount > 0 && translationCount >= 3 && translationCount / totalCount >= 0.25
}

/**
 * Checks whether candidate passes mandatory gates before scoring
 */
export function isValidCandidate(
  candidate,
  cleanTitle,
  cleanArtist,
  primaryArtist,
  durationSec,
  isLabelChannel = false,
  extractedArtists = [],
  extractedSegmentTokens = []
) {
  if (!candidate || typeof candidate !== 'object') return false

  // Mandatory Title Gate
  if (!verifyTitleMatch(candidate.trackName, cleanTitle)) {
    return false
  }

  // Mandatory Artist / Channel Gate
  if (!isLabelChannel) {
    if (!verifyArtistMatch(candidate.artistName, cleanArtist, primaryArtist, false)) {
      return false
    }
  } else {
    const artistMatched =
      extractedArtists && extractedArtists.length > 0
        ? verifyArtistMatch(
            candidate.artistName,
            cleanArtist,
            primaryArtist,
            true,
            extractedArtists
          )
        : false

    const albumMatched =
      candidate.albumName && extractedSegmentTokens && extractedSegmentTokens.length > 0
        ? verifyAlbumMatch(candidate.albumName, extractedSegmentTokens)
        : false

    const exactTitle = normalizeMatchText(candidate.trackName) === normalizeMatchText(cleanTitle)
    const distinctive = isDistinctiveTitle(cleanTitle)
    const videoCutDuration =
      durationSec > 0 &&
      typeof candidate.duration === 'number' &&
      candidate.duration > 0 &&
      Math.abs(candidate.duration - durationSec) <= 50

    const distinctiveTitleMatched = exactTitle && distinctive && videoCutDuration

    if (!artistMatched && !albumMatched && !distinctiveTitleMatched) {
      const tightDuration =
        exactTitle &&
        durationSec > 0 &&
        typeof candidate.duration === 'number' &&
        Math.abs(candidate.duration - durationSec) <= 10

      if (!tightDuration) {
        return false
      }
    }
  }

  // Duration Guard (reject extreme duration mismatches > 60s)
  if (durationSec > 0 && typeof candidate.duration === 'number' && candidate.duration > 0) {
    const diff = Math.abs(candidate.duration - durationSec)
    if (diff > 60) return false
  }

  // Must have some content
  if (!candidate.syncedLyrics && !candidate.plainLyrics && !candidate.instrumental) {
    return false
  }

  return true
}

/**
 * Score search candidate for best match
 */
export function scoreCandidate(
  candidate,
  cleanTitle,
  cleanArtist,
  primaryArtist,
  durationSec,
  isLabelChannel = false,
  extractedArtists = [],
  extractedSegmentTokens = []
) {
  if (
    !isValidCandidate(
      candidate,
      cleanTitle,
      cleanArtist,
      primaryArtist,
      durationSec,
      isLabelChannel,
      extractedArtists,
      extractedSegmentTokens
    )
  ) {
    return -1
  }

  let score = 0

  // 1. Synced lyrics preference (heaviest weight)
  if (candidate.syncedLyrics && typeof candidate.syncedLyrics === 'string' && candidate.syncedLyrics.trim()) {
    score += 60
  } else if (candidate.plainLyrics && typeof candidate.plainLyrics === 'string' && candidate.plainLyrics.trim()) {
    score += 20
  } else if (candidate.instrumental) {
    score += 15
  }

  // 2. Duration match (if known, within ±12s)
  if (durationSec > 0 && typeof candidate.duration === 'number' && candidate.duration > 0) {
    const diff = Math.abs(candidate.duration - durationSec)
    if (diff <= 3) score += 35
    else if (diff <= 6) score += 25
    else if (diff <= 12) score += 15
    else if (diff > 20) score -= 30
    else if (diff > 40) score -= 50
  }

  // 3. Name matching
  const candNorm = normalizeMatchText(candidate.trackName)
  const targetNorm = normalizeMatchText(cleanTitle)
  if (candNorm === targetNorm) score += 30
  else if (candNorm.includes(targetNorm) || targetNorm.includes(candNorm)) score += 18

  const candArtNorm = normalizeMatchText(candidate.artistName)
  const targetArtNorm = normalizeMatchText(cleanArtist)
  const primArtNorm = normalizeMatchText(primaryArtist)
  if (candArtNorm === targetArtNorm || (primArtNorm && candArtNorm === primArtNorm)) {
    score += 30
  } else if (
    candArtNorm.includes(targetArtNorm) ||
    targetArtNorm.includes(candArtNorm) ||
    (primArtNorm && (candArtNorm.includes(primArtNorm) || primArtNorm.includes(candArtNorm)))
  ) {
    score += 15
  } else if (
    isLabelChannel &&
    extractedArtists.some((art) => {
      const artNorm = normalizeMatchText(art)
      return candArtNorm.includes(artNorm) || artNorm.includes(candArtNorm)
    })
  ) {
    score += 25
  }

  // 4. Album context match bonus
  if (
    candidate.albumName &&
    extractedSegmentTokens &&
    extractedSegmentTokens.length > 0 &&
    verifyAlbumMatch(candidate.albumName, extractedSegmentTokens)
  ) {
    score += 25
  }

  // 5. Prefer Romanized/Latin candidates over non-Latin script (tie-breaker bonus)
  const lyricsSample = (candidate.syncedLyrics || candidate.plainLyrics || '').slice(0, 300)
  if (lyricsSample && !/[\u0900-\u0D7F\u0A00-\u0A7F]/.test(lyricsSample) && /[a-zA-Z]/.test(lyricsSample)) {
    score += 15
  }

  // 6. Translation-interleaved penalty (-25) to prefer clean native/Romanized synced versions
  if (candidate.syncedLyrics && isTranslationInterleavedText(candidate.syncedLyrics)) {
    score -= 25
  }

  return score
}

/**
 * Select candidate with highest match score
 */
export function pickBestCandidate(
  candidates,
  cleanTitle,
  cleanArtist,
  primaryArtist,
  durationSec,
  isLabelChannel = false,
  extractedArtists = [],
  extractedSegmentTokens = []
) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null
  let bestCandidate = null
  let bestScore = -1

  for (const cand of candidates) {
    const score = scoreCandidate(
      cand,
      cleanTitle,
      cleanArtist,
      primaryArtist,
      durationSec,
      isLabelChannel,
      extractedArtists,
      extractedSegmentTokens
    )
    if (score > bestScore) {
      bestScore = score
      bestCandidate = cand
    }
  }

  return bestScore > 0 ? bestCandidate : null
}

const NETEASE_TIMEOUT_MS = 3500

/**
 * Keyless backup provider: Search NetEase Cloud Music
 */
async function fetchNetEaseCandidates(query, signal) {
  if (!query) return []
  try {
    const url = `https://music.163.com/api/search/get/web?s=${encodeURIComponent(query)}&type=1&limit=6`
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://music.163.com'
      },
      signal
    })
    if (!res.ok) return []
    const data = await res.json()
    const songs = data.result?.songs
    if (!Array.isArray(songs)) return []

    return songs.map((s) => ({
      id: s.id,
      trackName: s.name || '',
      artistName: Array.isArray(s.artists) ? s.artists.map((a) => a.name).join(', ') : '',
      albumName: s.album?.name || '',
      duration: typeof s.duration === 'number' ? Math.round(s.duration / 1000) : 0,
      source: 'netease'
    }))
  } catch {
    return []
  }
}

/**
 * Keyless backup provider: Fetch NetEase lyrics by song ID
 */
async function fetchNetEaseLyrics(songId, signal) {
  if (!songId) return null
  try {
    const url = `https://music.163.com/api/song/lyric?id=${songId}&lv=1&tv=-1`
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://music.163.com'
      },
      signal
    })
    if (!res.ok) return null
    const data = await res.json()
    const lrc = data.lrc?.lyric
    if (typeof lrc === 'string' && lrc.trim().length > 0 && !data.nolyric && !data.uncollected) {
      return lrc.trim()
    }
    return null
  } catch {
    return null
  }
}

/**
 * Main Fetch Lyrics API
 */
export async function fetchLyrics({ title, artist, album, durationSec }) {
  if (!title && !artist) {
    return {
      status: 'not_found',
      syncedLyrics: null,
      plainLyrics: null,
      trackName: '',
      artistName: '',
      duration: 0,
      cached: false
    }
  }

  loadDiskCache()

  const {
    cleanTitle,
    cleanArtist,
    primaryArtist,
    cleanAlbum,
    isLabelChannel,
    extractedArtists,
    extractedSegmentTokens
  } = sanitizeSearchQuery({
    title,
    artist,
    album
  })
  const cacheKey = getCacheKey(cleanArtist, cleanTitle)

  // 1. Check in-memory cache
  if (memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey)
    if (cached.status === 'not_found') {
      if (Date.now() - (cached.timestamp || 0) < NOT_FOUND_TTL_MS) {
        return {
          ...cached,
          cached: true
        }
      } else {
        memoryCache.delete(cacheKey)
      }
    } else {
      return {
        ...cached,
        cached: true
      }
    }
  }

  // 2. Abort previous in-flight request if track changed
  if (activeAbortController) {
    activeAbortController.abort()
  }
  const controller = new AbortController()
  activeAbortController = controller

  // Timeout signal
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    let result = null
    const hasSynced = (res) =>
      Boolean(
        res &&
          res.syncedLyrics &&
          typeof res.syncedLyrics === 'string' &&
          res.syncedLyrics.trim().length > 0
      )

    // -----------------------------------------------------------------------
    // STEP 1: Primary Lookup via GET /api/get (cleanTitle & cleanArtist)
    // -----------------------------------------------------------------------
    try {
      const getParams = new URLSearchParams()
      if (cleanTitle) getParams.set('track_name', cleanTitle)
      if (cleanArtist) getParams.set('artist_name', cleanArtist)
      if (cleanAlbum) getParams.set('album_name', cleanAlbum)
      if (typeof durationSec === 'number' && durationSec > 0) {
        getParams.set('duration', Math.round(durationSec).toString())
      }

      const getUrl = `${LRCLIB_BASE_URL}/api/get?${getParams.toString()}`
      const direct = await fetchLrclibJson(getUrl, controller.signal)

      if (
        direct &&
        isValidCandidate(
          direct,
          cleanTitle,
          cleanArtist,
          primaryArtist,
          durationSec,
          isLabelChannel,
          extractedArtists,
          extractedSegmentTokens
        )
      ) {
        result = direct
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err
    }

    // -----------------------------------------------------------------------
    // STEP 2: Fallback Lookup via GET /api/search (cleanTitle & cleanArtist)
    // -----------------------------------------------------------------------
    if (!hasSynced(result)) {
      try {
        const searchParams = new URLSearchParams()
        if (cleanTitle) searchParams.set('track_name', cleanTitle)
        if (cleanArtist) searchParams.set('artist_name', cleanArtist)

        const candidates = await fetchLrclibJson(
          `${LRCLIB_BASE_URL}/api/search?${searchParams.toString()}`,
          controller.signal
        )
        const best = pickBestCandidate(
          candidates,
          cleanTitle,
          cleanArtist,
          primaryArtist,
          durationSec,
          isLabelChannel,
          extractedArtists,
          extractedSegmentTokens
        )
        if (best && (hasSynced(best) || !result)) {
          result = best
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err
      }
    }

    // -----------------------------------------------------------------------
    // STEP 3: Fallback with Primary Artist if cleanArtist is multi-artist
    // -----------------------------------------------------------------------
    if (!hasSynced(result) && primaryArtist && primaryArtist.toLowerCase() !== cleanArtist.toLowerCase()) {
      try {
        const pGetParams = new URLSearchParams()
        pGetParams.set('track_name', cleanTitle)
        pGetParams.set('artist_name', primaryArtist)
        if (typeof durationSec === 'number' && durationSec > 0) {
          pGetParams.set('duration', Math.round(durationSec).toString())
        }

        const pDirect = await fetchLrclibJson(
          `${LRCLIB_BASE_URL}/api/get?${pGetParams.toString()}`,
          controller.signal
        )
        if (
          hasSynced(pDirect) &&
          isValidCandidate(
            pDirect,
            cleanTitle,
            cleanArtist,
            primaryArtist,
            durationSec,
            isLabelChannel,
            extractedArtists,
            extractedSegmentTokens
          )
        ) {
          result = pDirect
        } else {
          const pSearchParams = new URLSearchParams()
          pSearchParams.set('track_name', cleanTitle)
          pSearchParams.set('artist_name', primaryArtist)

          const pCandidates = await fetchLrclibJson(
            `${LRCLIB_BASE_URL}/api/search?${pSearchParams.toString()}`,
            controller.signal
          )
          const pBest = pickBestCandidate(
            pCandidates,
            cleanTitle,
            cleanArtist,
            primaryArtist,
            durationSec,
            isLabelChannel,
            extractedArtists,
            extractedSegmentTokens
          )
          if (pBest && (hasSynced(pBest) || !result)) {
            result = pBest
          }
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err
      }
    }

    // -----------------------------------------------------------------------
    // STEP 4: Broad Search fallback (?q=cleanTitle primaryArtist)
    // -----------------------------------------------------------------------
    if (!hasSynced(result)) {
      try {
        const hasArtist = Boolean(
          (cleanArtist && !isGenericBrowserOrPlayer(cleanArtist)) ||
          (primaryArtist && !isGenericBrowserOrPlayer(primaryArtist))
        )
        const qList = []
        if (hasArtist) {
          qList.push(`${cleanTitle} ${primaryArtist || cleanArtist}`.trim())
          if (isLabelChannel && extractedArtists.length > 0) {
            for (const art of extractedArtists) {
              const qArt = `${cleanTitle} ${art}`.trim()
              if (!qList.includes(qArt)) qList.push(qArt)
            }
          }
        }
        if (isLabelChannel && extractedSegmentTokens.length > 0) {
          for (const seg of extractedSegmentTokens) {
            const qSeg = `${cleanTitle} ${seg}`.trim()
            if (!qList.includes(qSeg)) qList.push(qSeg)
          }
        }
        if (!qList.includes(cleanTitle)) {
          qList.push(cleanTitle)
        }
        if (/\bmein\b/i.test(cleanTitle)) {
          const qMain = cleanTitle.replace(/\bmein\b/gi, 'main')
          if (!qList.includes(qMain)) qList.push(qMain)
        }

        for (const q of qList) {
          if (!q) continue
          const qParams = new URLSearchParams()
          qParams.set('q', q)
          const qCandidates = await fetchLrclibJson(
            `${LRCLIB_BASE_URL}/api/search?${qParams.toString()}`,
            controller.signal
          )
          const qBest = pickBestCandidate(
            qCandidates,
            cleanTitle,
            cleanArtist,
            primaryArtist,
            durationSec,
            isLabelChannel,
            extractedArtists,
            extractedSegmentTokens
          )
          if (qBest && (hasSynced(qBest) || !result)) {
            result = qBest
            if (hasSynced(result)) break
          }
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err
      }
    }

    // -----------------------------------------------------------------------
    // STEP 5: NetEase Cloud Music Fallback (if LRCLIB yielded no synced lyrics)
    // -----------------------------------------------------------------------
    if (!hasSynced(result)) {
      try {
        const neQueries = []
        if (cleanTitle) {
          if (primaryArtist && !isGenericBrowserOrPlayer(primaryArtist)) {
            neQueries.push(`${cleanTitle} ${primaryArtist}`)
          } else if (cleanArtist && !isGenericBrowserOrPlayer(cleanArtist)) {
            neQueries.push(`${cleanTitle} ${cleanArtist}`)
          }
          if (isLabelChannel && extractedSegmentTokens.length > 0) {
            for (const seg of extractedSegmentTokens) {
              const qSeg = `${cleanTitle} ${seg}`.trim()
              if (!neQueries.includes(qSeg)) neQueries.push(qSeg)
            }
          }
          if (!neQueries.includes(cleanTitle)) {
            neQueries.push(cleanTitle)
          }
        }

        for (const neQ of neQueries) {
          const neController = new AbortController()
          const neTimer = setTimeout(() => neController.abort(), NETEASE_TIMEOUT_MS)
          try {
            const neCands = await fetchNetEaseCandidates(neQ, neController.signal)
            clearTimeout(neTimer)

            const validNeCands = neCands.filter((c) =>
              isValidCandidate(
                c,
                cleanTitle,
                cleanArtist,
                primaryArtist,
                durationSec,
                isLabelChannel,
                extractedArtists,
                extractedSegmentTokens
              )
            )

            for (const cand of validNeCands) {
              const lyricsController = new AbortController()
              const lyricsTimer = setTimeout(() => lyricsController.abort(), NETEASE_TIMEOUT_MS)
              try {
                const lrcText = await fetchNetEaseLyrics(cand.id, lyricsController.signal)
                clearTimeout(lyricsTimer)
                if (lrcText) {
                  cand.syncedLyrics = lrcText
                  cand.plainLyrics = null
                  if (!result || (hasSynced(cand) && !hasSynced(result))) {
                    result = cand
                    break
                  }
                }
              } catch {
                clearTimeout(lyricsTimer)
              }
            }

            if (hasSynced(result)) break
          } catch {
            clearTimeout(neTimer)
          }
        }
      } catch {
        // Safe fail-fast on NetEase fallback
      }
    }

    clearTimeout(timeoutId)

    // Normalize final payload
    let status = 'not_found'
    let syncedLyrics = null
    let plainLyrics = null

    if (result) {
      if (result.instrumental) {
        status = 'instrumental'
      } else if (result.syncedLyrics && typeof result.syncedLyrics === 'string' && result.syncedLyrics.trim()) {
        status = 'synced'
        syncedLyrics = result.syncedLyrics.trim()
        plainLyrics = result.plainLyrics ? result.plainLyrics.trim() : null
      } else if (result.plainLyrics && typeof result.plainLyrics === 'string' && result.plainLyrics.trim()) {
        status = 'plain'
        plainLyrics = result.plainLyrics.trim()
      }
    }

    const payload = {
      status,
      syncedLyrics,
      plainLyrics,
      trackName: result?.trackName || cleanTitle,
      artistName: result?.artistName || cleanArtist,
      duration: result?.duration || durationSec || 0,
      timestamp: Date.now(),
      cached: false
    }

    // Save in memory cache
    memoryCache.set(cacheKey, payload)

    // Only persist valid matches to disk (never 'not_found')
    if (status !== 'not_found') {
      saveDiskCache()
    }

    return payload
  } catch (err) {
    clearTimeout(timeoutId)
    if (err.name === 'AbortError') {
      return {
        status: 'aborted',
        syncedLyrics: null,
        plainLyrics: null,
        trackName: cleanTitle,
        artistName: cleanArtist,
        duration: durationSec || 0,
        cached: false
      }
    }

    console.warn('[LyricsService] Error fetching lyrics:', err.message)
    return {
      status: 'not_found',
      syncedLyrics: null,
      plainLyrics: null,
      trackName: cleanTitle,
      artistName: cleanArtist,
      duration: durationSec || 0,
      cached: false
    }
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null
    }
  }
}
