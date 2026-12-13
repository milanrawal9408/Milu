/**
 * Enhanced LRC (LyRiCs) parser for synced and plain lyrics.
 * Supports:
 * - Standard [mm:ss.xx] and extended [mm:ss.xxx] timestamps
 * - Multi-timestamp lines e.g. [00:18.40][01:22.10]Chorus
 * - Global [offset:+/-ms] tag
 * - Metadata tag filtering ([ti:], [ar:], etc.)
 * - Strict chronological sorting
 * - Clean plain lyrics fallback
 */

const TIMESTAMP_REGEX = /\[(\d{1,2}):(\d{2})(?:\.(\d{2,3}))?\]/g
const OFFSET_REGEX = /\[offset:\s*([+-]?\d+)\s*\]/i
const METADATA_TAG_REGEX = /^\[(ti|ar|al|by|length|re|ve|offset):.*\]$/i

const NON_LATIN_SCRIPT_REGEX =
  /[\u0900-\u0D7F\u0A00-\u0A7F\u0600-\u06FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/

/**
 * Checks if a string is completely enclosed in parentheses or brackets
 */
export function isFullyParenthesized(text) {
  if (!text || typeof text !== 'string') return false
  const t = text.trim()
  return (
    (t.startsWith('(') && t.endsWith(')')) ||
    (t.startsWith('[') && t.endsWith(']'))
  )
}

/**
 * Checks if parenthesized text represents a multi-word or sentence/clause translation
 * (>= 3 words or contains continuation ellipses like `...` or `…`)
 */
export function isSentenceTranslation(text) {
  if (!isFullyParenthesized(text)) return false
  const inner = text.trim().slice(1, -1).trim()
  if (/\.{3}|…/.test(inner)) return true
  const words = inner.split(/\s+/).filter(Boolean)
  return words.length >= 3
}

/**
 * Strip bilingual / English translation lines from parsed lyrics:
 *
 * Rule A: Same-timestamp or near-simultaneous bilingual pairs (delta <= 200ms)
 * - If line i and i+1 share timestamps (delta <= 200ms):
 *   - If one is parenthesized and one is unparenthesized, drop the parenthesized translation.
 *   - If one is native non-Latin script and the other is Latin, drop the Latin translation.
 *
 * Rule B: Whole-file alternating translation track detection
 * - If >= 25% of lines in the file are sentence translations (>= 3 words or ellipses, min 3 lines),
 *   classify the file as a translation-interleaved LRC and strip all parenthesized sentence translations.
 *
 * Guardrail: On normal single-language tracks (< 25% translations), background ad-libs like `(Ooh)`
 * or `(Yeah)` are preserved.
 */
export function stripTranslationLines(lines) {
  if (!Array.isArray(lines) || lines.length <= 1) return lines || []

  // Rule B whole-file classification
  const sentenceTranslationCount = lines.filter((l) => isSentenceTranslation(l.text)).length
  const isTranslationInterleaved =
    lines.length >= 4 &&
    sentenceTranslationCount >= 3 &&
    sentenceTranslationCount / lines.length >= 0.25

  const droppedIndices = new Set()

  // Rule A: Same-timestamp / near-simultaneous bilingual pairs (delta <= 200ms)
  for (let i = 0; i < lines.length - 1; i++) {
    const cur = lines[i]
    const nxt = lines[i + 1]

    if (typeof cur.timeMs === 'number' && typeof nxt.timeMs === 'number') {
      const delta = Math.abs(cur.timeMs - nxt.timeMs)
      if (delta <= 200) {
        const curParen = isFullyParenthesized(cur.text)
        const nxtParen = isFullyParenthesized(nxt.text)

        if (!curParen && nxtParen) {
          droppedIndices.add(i + 1)
        } else if (curParen && !nxtParen) {
          droppedIndices.add(i)
        } else {
          // Native script vs Latin translation check
          const curNonLatin = NON_LATIN_SCRIPT_REGEX.test(cur.text)
          const nxtNonLatin = NON_LATIN_SCRIPT_REGEX.test(nxt.text)
          const curLatin = /[a-zA-Z]/.test(cur.text) && !curNonLatin
          const nxtLatin = /[a-zA-Z]/.test(nxt.text) && !nxtNonLatin

          if (curNonLatin && nxtLatin) {
            droppedIndices.add(i + 1)
          } else if (curLatin && nxtNonLatin) {
            droppedIndices.add(i)
          }
        }
      }
    }
  }

  // Rule B: Whole-File Alternating Translation Track Detection
  if (isTranslationInterleaved) {
    for (let i = 0; i < lines.length; i++) {
      if (isSentenceTranslation(lines[i].text)) {
        droppedIndices.add(i)
      }
    }
  }

  return lines.filter((_, idx) => !droppedIndices.has(idx))
}

/**
 * Checks if a line is empty or purely a spacer/placeholder
 * (e.g. "", "...", "…", "•••", "• • •", "♪", "♫", "🎶", "[instrumental]", "(instrumental)", "[intro]", "[outro]")
 */
export function isSpacerLine(text) {
  if (!text || typeof text !== 'string') return true
  const s = text.trim().toLowerCase()
  if (!s) return true
  if (
    s === '...' || s === '…' || s === '•••' || s === '• • •' ||
    s === '•' || s === '..' || s === '....' || s === '.....'
  ) return true
  if (
    s === '♪' || s === '♫' || s === '🎶' ||
    s === '♪ ♪ ♪' || s === '♪♪♪' || s === '♫ ♫ ♫' || s === '♫♫♫' ||
    s === '🎶 🎶 🎶' || s === '🎶🎶🎶'
  ) return true
  if (
    s === '[instrumental]' || s === '(instrumental)' || s === 'instrumental' ||
    s === '[intro]' || s === '(intro)' || s === 'intro' ||
    s === '[outro]' || s === '(outro)' || s === 'outro'
  ) return true
  if (/^(\[|\()?instrumental(\s+break)?(\]|\))?$/i.test(s)) return true
  if (/^(\[|\()?intro(\]|\))?$/i.test(s)) return true
  if (/^(\[|\()?outro(\]|\))?$/i.test(s)) return true
  if (/^(\[|\()?music(\]|\))?$/i.test(s)) return true
  if (/^(\[|\()?solo(\]|\))?$/i.test(s)) return true
  // Strip out punctuation, musical symbols, bullets, brackets, dashes, and whitespace
  const stripped = s.replace(/[♪♫🎶•.\s\-_()[\]]/g, '')
  return stripped.length === 0
}

/**
 * Convert mm:ss.xx or mm:ss.xxx timestamp parts into total milliseconds
 */
function parseTimestampToMs(minutesStr, secondsStr, millisOrHundredthsStr) {
  const minutes = parseInt(minutesStr, 10) || 0
  const seconds = parseInt(secondsStr, 10) || 0
  let millis = 0

  if (millisOrHundredthsStr) {
    if (millisOrHundredthsStr.length === 2) {
      // Hundredths of a second (e.g. .45 = 450ms)
      millis = parseInt(millisOrHundredthsStr, 10) * 10
    } else {
      // Milliseconds (e.g. .456 = 456ms)
      millis = parseInt(millisOrHundredthsStr.padEnd(3, '0').slice(0, 3), 10)
    }
  }

  return minutes * 60 * 1000 + seconds * 1000 + millis
}

/**
 * Parse an LRC string into a sorted array of synced line objects:
 * [{ timeMs: number, text: string }]
 */
export function parseLrc(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return []

  const rawLines = lrcText.split(/\r?\n/)
  let globalOffsetMs = 0

  // 1. Check for global [offset:+/-ms]
  for (const line of rawLines) {
    const trimmed = line.trim()
    const offsetMatch = trimmed.match(OFFSET_REGEX)
    if (offsetMatch) {
      const parsed = parseInt(offsetMatch[1], 10)
      if (!Number.isNaN(parsed)) {
        globalOffsetMs = parsed
      }
      break
    }
  }

  const entries = []

  // 2. Parse timestamps and lyrics text
  for (const rawLine of rawLines) {
    const line = rawLine.trim()
    if (!line) continue

    // Skip metadata lines that don't contain lyric text
    if (METADATA_TAG_REGEX.test(line)) continue

    // Collect all timestamps on this line (supports multi-timestamp lines)
    const timestamps = []
    let match
    TIMESTAMP_REGEX.lastIndex = 0

    while ((match = TIMESTAMP_REGEX.exec(line)) !== null) {
      const timeMs = parseTimestampToMs(match[1], match[2], match[3])
      timestamps.push(timeMs)
    }

    if (timestamps.length === 0) continue

    // The lyric text is whatever remains after removing all [mm:ss.xx] timestamp brackets
    const text = line.replace(TIMESTAMP_REGEX, '').trim()

    // Skip empty or spacer/placeholder lines (e.g. instrumental markers, music notes, blank lines)
    if (isSpacerLine(text)) continue

    // Add an entry for each timestamp associated with this line
    for (const ts of timestamps) {
      const adjustedTimeMs = Math.max(0, ts + globalOffsetMs)
      entries.push({
        timeMs: adjustedTimeMs,
        text
      })
    }
  }

  // 3. Sort strictly by timeMs ascending
  entries.sort((a, b) => a.timeMs - b.timeMs)

  // 4. Strip bilingual / translation-interleaved lines
  return stripTranslationLines(entries)
}

/**
 * Parse plain (unsynced) lyrics into clean trimmed lines
 */
export function parsePlainLyrics(plainText) {
  if (!plainText || typeof plainText !== 'string') return []

  const entries = plainText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => !isSpacerLine(line))
    .map((text) => ({
      timeMs: null,
      text
    }))

  return stripTranslationLines(entries)
}
