/**
 * Web Audio API synthesized chimes for Milu Calendar module.
 * Produces a warm, pleasant ascending bell chime (F5 -> A5 -> C6).
 * Pure synthesis with zero external audio assets.
 */

let sharedAudioContext = null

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
 * Play a gentle synthetic bell chime for calendar event arrivals.
 */
export function playCalendarChime() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime

    // Warm, polyphonic ascending chime (F5 -> A5 -> C6)
    const tones = [
      { freq: 698.46, start: now, duration: 1.0, gain: 0.12 },
      { freq: 880.0, start: now + 0.14, duration: 1.2, gain: 0.11 },
      { freq: 1046.5, start: now + 0.28, duration: 1.5, gain: 0.1 }
    ]

    tones.forEach(({ freq, start, duration, gain }) => {
      const osc = ctx.createOscillator()
      const gainNode = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, start)

      gainNode.gain.setValueAtTime(0.0001, start)
      gainNode.gain.exponentialRampToValueAtTime(gain, start + 0.02)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration)

      osc.connect(gainNode)
      gainNode.connect(ctx.destination)

      osc.start(start)
      osc.stop(start + duration + 0.05)
    })
  } catch (err) {
    console.warn('[CalendarSound] Audio playback failed:', err)
  }
}

if (typeof window !== 'undefined') {
  window.__MILU_CALENDAR_SOUND = {
    playCalendarChime
  }
}
