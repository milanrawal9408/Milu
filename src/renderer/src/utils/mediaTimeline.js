/**
 * Canonical SMTC playback timeline computation.
 * Ensures an idempotent, single-clock calculation across the entire renderer.
 * Eliminates double-extrapolation, backward snaps from polling, and drift.
 */

/**
 * Computes the live playback position in milliseconds.
 *
 * Contract:
 * 1. If isPlaying is false: returns basePositionMs.
 * 2. If lastUpdatedTimeMs is a valid UTC timestamp (within 6 hours in past and <= 5s in future):
 *    accuratePositionMs = basePositionMs + Math.max(0, now - lastUpdatedTimeMs) * playbackRate
 *    (This formula is idempotent: re-receiving the same (basePositionMs, lastUpdatedTimeMs) snapshot
 *     from periodic polls results in continuous, uninterrupted playback without resetting anchor time).
 * 3. If lastUpdatedTimeMs === 0:
 *    accuratePositionMs = basePositionMs + Math.max(0, now - anchorTimeMs) * playbackRate
 * 4. Result is clamped to [0, durationMs] if durationMs > 0.
 *
 * @param {object} params
 * @param {number} params.basePositionMs - Raw position from SMTC snapshot in milliseconds
 * @param {number} params.lastUpdatedTimeMs - UTC Unix ms when SMTC snapshot was captured (or 0)
 * @param {number} params.anchorTimeMs - Local timestamp (Date.now()) when basePositionMs was received/changed
 * @param {boolean} params.isPlaying - Whether playback status is 'playing'
 * @param {number} params.playbackRate - Current playback speed multiplier
 * @param {number} params.durationMs - Track duration in milliseconds (or 0 if unknown)
 * @param {number} [params.now] - Current timestamp (defaults to Date.now())
 * @returns {number} Live position in milliseconds
 */
export function computeLivePositionMs({
  basePositionMs = 0,
  lastUpdatedTimeMs = 0,
  anchorTimeMs = 0,
  isPlaying = false,
  playbackRate = 1.0,
  durationMs = 0,
  now = Date.now()
}) {
  const rate = typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1.0
  const base = typeof basePositionMs === 'number' && Number.isFinite(basePositionMs) ? Math.max(0, basePositionMs) : 0
  const dur = typeof durationMs === 'number' && Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0

  if (!isPlaying) {
    return dur > 0 ? Math.min(base, dur) : base
  }

  let elapsedMs = 0

  // Check if lastUpdatedTimeMs is valid UTC epoch ms (within 6 hours in past and <= 5s in future)
  const isLutValid =
    typeof lastUpdatedTimeMs === 'number' &&
    lastUpdatedTimeMs > 0 &&
    now >= lastUpdatedTimeMs - 5000 &&
    now - lastUpdatedTimeMs <= 6 * 3600 * 1000

  if (isLutValid) {
    elapsedMs = Math.max(0, now - lastUpdatedTimeMs) * rate
  } else if (typeof anchorTimeMs === 'number' && anchorTimeMs > 0) {
    elapsedMs = Math.max(0, now - anchorTimeMs) * rate
  }

  let livePos = base + elapsedMs
  if (dur > 0) {
    livePos = Math.min(livePos, dur)
  }
  return livePos
}
