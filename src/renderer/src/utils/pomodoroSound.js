/**
 * Web Audio API synthesized chimes for Milu Pomodoro module.
 * Produces warm, high-fidelity polyphonic bell chimes without external audio assets.
 * Schedules completion chimes with exact Web Audio clock precision.
 */

let sharedAudioContext = null

export const CHIME_REPEAT_COUNT = 3
export const CHIME_REPEAT_SPACING = 1.3 // Seconds between chime repetitions

function getAudioContext() {
  if (typeof window === 'undefined') return null
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return null
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx()
  }
  if (sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume().catch(() => {})
  }
  return sharedAudioContext
}

/**
 * Play a gentle synthetic bell chime sequence repeated exactly three times.
 * @param {'focus' | 'shortBreak' | 'longBreak'} completedMode
 * @param {number} repeatCount Number of times the chime repeats (default: 3)
 * @param {number} spacing Spacing in seconds between repetitions (default: 1.3s)
 */
export function playCompletionSound(
  completedMode = 'focus',
  repeatCount = CHIME_REPEAT_COUNT,
  spacing = CHIME_REPEAT_SPACING
) {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const baseTime = ctx.currentTime

    // Returns the relative tone descriptors for one repetition
    const getTonesForRepetition = (repOffset) => {
      if (completedMode === 'focus') {
        // Uplifting ascending major triad (C5 -> E5 -> G5)
        return [
          { freq: 523.25, start: repOffset, duration: 1.1, gain: 0.12 },
          { freq: 659.25, start: repOffset + 0.14, duration: 1.2, gain: 0.11 },
          { freq: 783.99, start: repOffset + 0.28, duration: 1.5, gain: 0.10 }
        ]
      } else if (completedMode === 'longBreak') {
        // Warm resonant multi-tone chime (C5 -> G5 -> C6)
        return [
          { freq: 523.25, start: repOffset, duration: 1.2, gain: 0.12 },
          { freq: 783.99, start: repOffset + 0.18, duration: 1.4, gain: 0.11 },
          { freq: 1046.5, start: repOffset + 0.36, duration: 1.7, gain: 0.10 }
        ]
      } else {
        // Gentle dual-tone return chime (E5 -> C5)
        return [
          { freq: 659.25, start: repOffset, duration: 1.0, gain: 0.11 },
          { freq: 523.25, start: repOffset + 0.16, duration: 1.3, gain: 0.12 }
        ]
      }
    }

    // Schedule exactly 3 repetitions using precise Web Audio clock timestamps
    for (let i = 0; i < repeatCount; i++) {
      const repStart = baseTime + i * spacing
      const tones = getTonesForRepetition(repStart)

      tones.forEach(({ freq, start, duration, gain }) => {
        const osc = ctx.createOscillator()
        const gainNode = ctx.createGain()

        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, start)

        // Soft envelope: micro-attack (20ms) to avoid click, exponential decay
        gainNode.gain.setValueAtTime(0.0001, start)
        gainNode.gain.exponentialRampToValueAtTime(gain, start + 0.02)
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration)

        osc.connect(gainNode)
        gainNode.connect(ctx.destination)

        osc.start(start)
        osc.stop(start + duration + 0.05)
      })
    }
  } catch (err) {
    console.warn('[PomodoroSound] Audio playback failed:', err)
  }
}

if (typeof window !== 'undefined') {
  window.__MILU_POMODORO_SOUND = {
    playCompletionSound,
    CHIME_REPEAT_COUNT,
    CHIME_REPEAT_SPACING
  }
}
