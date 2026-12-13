import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

const SLEEPY_IDLE_MS = 5 * 60 * 1000
const NIGHT_SLEEPY_IDLE_MS = 45 * 1000
const WAKE_OPEN_MS = 380
const WAKE_BEAT_MS = 80
const POST_GREETING_WAVE_MS = 1450
const MEDIA_COOLDOWN_MIN_MS = 18000
const MEDIA_COOLDOWN_MAX_MS = 24000

const EXPRESSIVE_WEIGHTS = [
  ['blink', 25],
  ['doubleBlink', 12],
  ['slowBlink', 9],
  ['glanceLeft', 10],
  ['glanceRight', 10],
  ['lookBothWays', 8],
  ['glanceDown', 7],
  ['curious', 6],
  ['wink', 5],
  ['heartEyes', 8]
]

const DEFAULT_MEDIA_ANIMATIONS = {
  groove: true,
  headphones: true
}

const EYE_EXPRESSIONS = {
  idle: { l: [0, 0, 1, 1], r: [0, 0, 1, 1], ms: 240, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  blink: { l: [0, 0, 1.04, 0.14], r: [0, 0, 1.04, 0.14], ms: 85, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  slowBlink: { l: [0, 0.4, 1.03, 0.12], r: [0, 0.4, 1.03, 0.12], ms: 160, ease: 'ease-in-out' },
  glanceLeft: { l: [-7, -0.8, 1, 1], r: [-7, -0.8, 0.95, 0.95], ms: 260, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  glanceRight: { l: [7, -0.8, 0.95, 0.95], r: [7, -0.8, 1, 1], ms: 260, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  glanceDown: { l: [0, 3.5, 1, 0.88], r: [0, 3.5, 1, 0.88], ms: 240, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  curiousLeft: { l: [-2.5, -1, 1, 1.1], r: [-2.5, 1, 1, 0.76], ms: 230, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  curiousRight: { l: [2.5, 1, 1, 0.76], r: [2.5, -1, 1, 1.1], ms: 230, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  winkLeft: { l: [0, 0.6, 1.06, 0.14], r: [0, -0.3, 1.06, 1.06], ms: 130, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  winkRight: { l: [0, -0.3, 1.06, 1.06], r: [0, 0.6, 1.06, 0.14], ms: 130, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  musicGroove: { l: [0, 0.5, 1.02, 0.86], r: [0, 0.5, 1.02, 0.86], ms: 300, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  musicHeadphones: { l: [1.2, 2.5, 0.78, 0.78], r: [-1.2, 2.5, 0.78, 0.78], ms: 380, ease: 'ease-out' },
  sleepy: { l: [0, 1.2, 1.02, 0.45], r: [0, 1.2, 1.02, 0.45], ms: 380, ease: 'ease-in-out' }
}

const SLEEP_STAGE_LID = {
  none: { clip: 'inset(-6px -6px -6px -6px)', opacity: 1, ms: 260, ease: 'ease-out' },
  opening: { clip: 'inset(-6px -6px -6px -6px)', opacity: 1, ms: 350, ease: 'ease-out' },
  wakingOpen: { clip: 'inset(-6px -6px -6px -6px)', opacity: 1, ms: 360, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  stage1: { clip: 'inset(8px -6px -6px -6px)', opacity: 0.88, ms: 900, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  stage2_close: { clip: 'inset(16px -6px -6px -6px)', opacity: 0.80, ms: 500, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  stage2_open: { clip: 'inset(11.5px -6px -6px -6px)', opacity: 0.85, ms: 380, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  stage3: { clip: 'inset(18px -6px -6px -6px)', opacity: 0.72, ms: 950, ease: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  stage3_curve: { clip: 'inset(18px -6px -6px -6px)', opacity: 0, ms: 450, ease: 'ease-in-out' },
  asleep: { clip: 'inset(18px -6px -6px -6px)', opacity: 0, ms: 450, ease: 'ease-in-out' }
}

function randomBetween(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1))
}

function getActiveMediaPool(isMusicPlaying, enabledMap) {
  if (!isMusicPlaying) return []
  const pool = []
  if (enabledMap?.groove !== false) pool.push('musicGroove')
  if (enabledMap?.headphones !== false) pool.push('musicHeadphones')
  return pool
}

function chooseMediaExpression(mediaPool, lastMediaAnim) {
  if (mediaPool.length === 0) return null
  const filtered =
    mediaPool.length > 1 && lastMediaAnim
      ? mediaPool.filter((m) => m !== lastMediaAnim)
      : mediaPool
  return filtered[Math.floor(Math.random() * filtered.length)]
}

function pickWeightedExpression(
  lastNonBlink,
  isMusicPlaying = false,
  enabledMap = DEFAULT_MEDIA_ANIMATIONS,
  lastMediaAnim = null,
  mediaCooldownElapsed = true
) {
  const mediaPool = getActiveMediaPool(isMusicPlaying, enabledMap)

  // Calm ~30% combined media weight ONLY after 18s-24s randomized cooldown has elapsed
  if (mediaPool.length > 0 && mediaCooldownElapsed) {
    const canPickSingleMedia = mediaPool.length > 1 || lastNonBlink !== mediaPool[0]
    if (canPickSingleMedia && Math.random() < 0.30) {
      return chooseMediaExpression(mediaPool, lastMediaAnim)
    }
  }

  const pool = EXPRESSIVE_WEIGHTS.filter(([name]) => name !== lastNonBlink)
  const total = pool.reduce((sum, [, w]) => sum + w, 0)
  let roll = Math.random() * total
  for (const [name, weight] of pool) {
    roll -= weight
    if (roll <= 0) return name
  }
  return 'blink'
}

function isSleepyHour(date = new Date()) {
  const h = date.getHours()
  return h >= 23 || h < 5
}

/**
 * Validates whether a given string is a valid 3 or 6 character HEX code.
 */
export function isValidHex(hex) {
  if (typeof hex !== 'string') return false
  return /^#?([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(hex.trim())
}

/**
 * Parses a HEX string into { r, g, b } integer channels.
 */
export function hexToRgb(hex) {
  if (!isValidHex(hex)) return null
  let cleaned = hex.replace('#', '').trim()
  if (cleaned.length === 3) {
    cleaned = cleaned.split('').map((c) => c + c).join('')
  }
  const num = parseInt(cleaned, 16)
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  }
}

/**
 * Generates an organic, uniform luminous lighting palette from any selected base HEX color.
 */
export function generateEyePalette(hex) {
  const defaultRgb = { r: 56, g: 189, b: 248 }
  const rgb = hexToRgb(hex) || defaultRgb
  const { r, g, b } = rgb

  return {
    baseColor: `rgb(${r}, ${g}, ${b})`,
    awakeGlow: `0 0 2px rgba(${r}, ${g}, ${b}, 0.80), 0 0 4px rgba(${r}, ${g}, ${b}, 0.18)`,
    awakeHoveredGlow: `0 0 3px rgba(${r}, ${g}, ${b}, 0.88), 0 0 6px rgba(${r}, ${g}, ${b}, 0.25)`,
    sleepingGlow: `0 0 2px rgba(${r}, ${g}, ${b}, 0.68), 0 0 4px rgba(${r}, ${g}, ${b}, 0.20)`,
    handFilterGlow: `drop-shadow(0 0 2px rgba(${r}, ${g}, ${b}, 0.82)) drop-shadow(0 0 4px rgba(${r}, ${g}, ${b}, 0.22))`,
    sleepZColor: `rgba(${r}, ${g}, ${b}, 0.9)`,
    sleepZGlow: `0 0 4px rgba(${r}, ${g}, ${b}, 0.75)`
  }
}

function HappyEyeArc({ color, glow }) {
  return (
    <svg
      width="13"
      height="8.8"
      viewBox="0 0 13 8"
      preserveAspectRatio="none"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: glow }}
      className="overflow-visible select-none pointer-events-none"
    >
      <path
        d="M 1.5 6.5 C 3.2 1.5, 9.8 1.5, 11.5 6.5"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

function HeartEyeSvg({ color, glow }) {
  return (
    <svg
      width="15"
      height="14"
      viewBox="0 0 16 15"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: glow }}
      className="overflow-visible select-none pointer-events-none"
    >
      <path
        d="M 8 4.1 C 7.2 1.5, 3.8 0.8, 1.8 2.7 C 0.2 4.2, 0.3 7.6, 3.0 10.1 C 4.9 11.8, 6.7 13.0, 8 14.0 C 9.3 13.0, 11.1 11.8, 13.0 10.1 C 15.7 7.6, 15.8 4.2, 14.2 2.7 C 12.2 0.8, 8.8 1.5, 8 4.1 Z"
        fill={color}
      />
    </svg>
  )
}

function SleepingEyeArc({ color, glow }) {
  return (
    <svg
      width="13"
      height="8.5"
      viewBox="0 0 13 8"
      preserveAspectRatio="none"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: glow }}
      className="overflow-visible select-none pointer-events-none"
    >
      <path
        d="M 1.5 2 C 3.4 6.6, 9.6 6.6, 11.5 2"
        stroke={color}
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MusicNoteSvg({ color, glow, size = 10.5 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ color, filter: glow }}
      className="overflow-visible select-none pointer-events-none"
    >
      <path
        d="M4.5 9.2V2.6L10 1.6V7.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse cx="3.1" cy="9.4" rx="1.6" ry="1.25" fill="currentColor" />
      <ellipse cx="8.6" cy="7.9" rx="1.5" ry="1.2" fill="currentColor" />
    </svg>
  )
}

const HEADPHONE_COLOR = '#FFFFFF'

function HeadphonesOverlay() {
  return (
    <svg
      width="46"
      height="30"
      viewBox="-23 -15 46 30"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        filter:
          'drop-shadow(0 1px 1.4px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 6px rgba(255, 255, 255, 0.45))'
      }}
      className="block shrink-0 overflow-visible select-none pointer-events-none"
    >
      {/* Dark separation contour behind circular headband for crisp edge contrast */}
      <path
        d="M -18.3 1.9 A 18.8 18.8 0 0 1 18.3 1.9"
        stroke="#070A12"
        strokeWidth="3.8"
        strokeLinecap="round"
        opacity="0.88"
        fill="none"
      />

      {/* Round, circular clean white headband arch + sculpted crown */}
      <path
        d="M -18.3 1.9 A 18.8 18.8 0 0 1 18.3 1.9"
        stroke={HEADPHONE_COLOR}
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M -10.6 -9.3 A 18.8 18.8 0 0 1 10.6 -9.3"
        stroke={HEADPHONE_COLOR}
        strokeWidth="3.1"
        strokeLinecap="round"
        fill="none"
      />

      {/* Left cushioned ear-cup flanking the glowing eyes */}
      <rect
        x="-20.9"
        y="-1.5"
        width="3.8"
        height="9.4"
        rx="1.9"
        fill="#0B101B"
        stroke={HEADPHONE_COLOR}
        strokeWidth="1.35"
      />
      <rect x="-20.0" y="0.4" width="0.72" height="5.6" rx="0.36" fill="#FFFFFF" opacity="0.34" />
      <rect x="-18.3" y="1.1" width="0.85" height="4.2" rx="0.42" fill={HEADPHONE_COLOR} opacity="0.35" />

      {/* Right cushioned ear-cup flanking the glowing eyes */}
      <rect
        x="17.1"
        y="-1.5"
        width="3.8"
        height="9.4"
        rx="1.9"
        fill="#0B101B"
        stroke={HEADPHONE_COLOR}
        strokeWidth="1.35"
      />
      <rect x="19.28" y="0.4" width="0.72" height="5.6" rx="0.36" fill="#FFFFFF" opacity="0.34" />
      <rect x="17.45" y="1.1" width="0.85" height="4.2" rx="0.42" fill={HEADPHONE_COLOR} opacity="0.35" />
    </svg>
  )
}

function OpenPalmHand({ color, glow }) {
  return (
    <svg
      width="12"
      height="13.6"
      viewBox="0 0 15 17"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: glow }}
      className="overflow-visible select-none pointer-events-none"
    >
      <path
        d="M 4.0 8.5 C 3.0 10.5, 4.0 16.5, 7.5 16.5 C 11.0 16.5, 12.8 11.5, 12.8 9.0 Z"
        fill={color}
      />
      <path
        d="M 4.6 10.5 C 3.4 11.0, 0.6 9.8, 0.6 8.0 C 0.6 6.8, 1.8 6.6, 2.8 7.4 C 4.0 8.4, 4.8 9.6, 5.1 10.5 Z"
        fill={color}
      />
      <rect x="3.8" y="3.2" width="2.0" height="7.0" rx="1.0" fill={color} />
      <rect x="6.3" y="1.0" width="2.0" height="9.0" rx="1.0" fill={color} />
      <rect x="8.8" y="2.4" width="2.0" height="7.6" rx="1.0" fill={color} />
      <rect x="11.3" y="4.5" width="1.8" height="5.5" rx="0.9" fill={color} />
    </svg>
  )
}

export default function CompanionEyes({
  isAwake = true,
  color = '#38bdf8',
  isHovered = false,
  isPaused = false,
  isWaving = false,
  isSleeping = false,
  wakeSignal = 0,
  moodOverride = null,
  reactionTrigger = null,
  proximityGaze = null,
  isPlayingMusic = false,
  enableExpressiveAnimations = true,
  enabledMediaAnimations = DEFAULT_MEDIA_ANIMATIONS
}) {
  const [expression, setExpression] = useState('idle')
  const [sleepStage, setSleepStage] = useState('none') // 'none' | 'opening' | 'wakingOpen' | 'stage1' | 'stage2_close' | 'stage2_open' | 'stage3' | 'stage3_curve' | 'asleep'
  const [isWakeBeatActive, setIsWakeBeatActive] = useState(false)
  const [isWakeWaving, setIsWakeWaving] = useState(false)
  const [sleepZCycle, setSleepZCycle] = useState(0)
  const [isDocHidden, setIsDocHidden] = useState(
    () => typeof document !== 'undefined' && Boolean(document.hidden)
  )

  const timersRef = useRef([])
  const sleepTimersRef = useRef([])
  const wakeTimersRef = useRef([])
  const zIntervalRef = useRef(null)
  const lastNonBlinkRef = useRef(null)
  const lastInteractionAtRef = useRef(Date.now())
  const lastReactionIdRef = useRef(null)
  const lastHandledWakeSignalRef = useRef(wakeSignal)
  const sleepStageRef = useRef('none')
  const wasHoveredRef = useRef(isHovered)
  const wasPausedRef = useRef(isPaused)
  const wasSleepingPropRef = useRef(false)
  const isSleepyStateRef = useRef(false)
  const altSideRef = useRef(false)
  const lastMediaAnimationAtRef = useRef(0)
  const mediaCooldownMsRef = useRef(randomBetween(MEDIA_COOLDOWN_MIN_MS, MEDIA_COOLDOWN_MAX_MS))
  const lastMediaAnimRef = useRef(null)
  const normalizedMediaAnims = useMemo(
    () => ({
      groove: enabledMediaAnimations?.groove !== false,
      headphones: enabledMediaAnimations?.headphones !== false
    }),
    [
      enabledMediaAnimations?.groove,
      enabledMediaAnimations?.headphones
    ]
  )
  const enabledMediaAnimsRef = useRef(normalizedMediaAnims)
  enabledMediaAnimsRef.current = normalizedMediaAnims
  const isPlayingMusicRef = useRef(Boolean(isPlayingMusic))
  isPlayingMusicRef.current = Boolean(isPlayingMusic)
  const wasPlayingMusicRef = useRef(Boolean(isPlayingMusic))
  const expressionRef = useRef(expression)
  expressionRef.current = expression
  const palette = useMemo(() => generateEyePalette(color), [color])

  const updateSleepStage = useCallback((next) => {
    sleepStageRef.current = next
    setSleepStage(next)
  }, [])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) clearTimeout(id)
    timersRef.current = []
  }, [])

  const clearSleepTimers = useCallback(() => {
    for (const id of sleepTimersRef.current) clearTimeout(id)
    sleepTimersRef.current = []
  }, [])

  const clearWakeTimers = useCallback(() => {
    for (const id of wakeTimersRef.current) clearTimeout(id)
    wakeTimersRef.current = []
  }, [])

  const after = useCallback((fn, delayMs) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id)
      fn()
    }, delayMs)
    timersRef.current.push(id)
    return id
  }, [])

  const afterSleep = useCallback((fn, delayMs) => {
    const id = setTimeout(() => {
      sleepTimersRef.current = sleepTimersRef.current.filter((t) => t !== id)
      fn()
    }, delayMs)
    sleepTimersRef.current.push(id)
    return id
  }, [])

  const afterWake = useCallback((fn, delayMs) => {
    const id = setTimeout(() => {
      wakeTimersRef.current = wakeTimersRef.current.filter((t) => t !== id)
      fn()
    }, delayMs)
    wakeTimersRef.current.push(id)
    return id
  }, [])

  // Pause immediately when page/window becomes hidden
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const onVis = () => setIsDocHidden(Boolean(document.hidden))
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const effectivelyPaused = Boolean(isPaused || isDocHidden)
  const isWakeTransition = Boolean((isAwake && sleepStage === 'wakingOpen') || isWakeBeatActive)
  const isFallingOrAsleep = Boolean(
    isAwake && sleepStage !== 'none' && sleepStage !== 'opening' && sleepStage !== 'wakingOpen'
  )
  const isCalmWaveActive = Boolean(isWaving || isWakeWaving)
  const effectiveAwake = Boolean(isAwake && !isSleeping && !isFallingOrAsleep && !isWakeTransition)

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      clearTimers()
      clearSleepTimers()
      clearWakeTimers()
    }
  }, [clearTimers, clearSleepTimers, clearWakeTimers])

  // Floating Z sleep indicator only when explicitly !isAwake
  useEffect(() => {
    if (!isAwake && !effectivelyPaused) {
      zIntervalRef.current = setInterval(() => {
        setSleepZCycle((prev) => prev + 1)
      }, 4200)
    } else if (zIntervalRef.current) {
      clearInterval(zIntervalRef.current)
      zIntervalRef.current = null
    }
    return () => {
      if (zIntervalRef.current) clearInterval(zIntervalRef.current)
    }
  }, [isAwake, effectivelyPaused])

  // Cancel wake sub-timers cleanly if greeting wave supersedes
  useEffect(() => {
    if (isWaving) {
      clearWakeTimers()
      setIsWakeBeatActive(false)
      setIsWakeWaving(false)
      if (sleepStageRef.current === 'wakingOpen') {
        updateSleepStage('none')
      }
    }
  }, [isWaving, clearWakeTimers, updateSleepStage])

  // Gradual 3-stage falling-asleep sequence + two-stage wake sequence
  useEffect(() => {
    const prevSleeping = wasSleepingPropRef.current

    if (!isAwake || effectivelyPaused) {
      wasSleepingPropRef.current = false
      clearSleepTimers()
      clearWakeTimers()
      setIsWakeBeatActive(false)
      setIsWakeWaving(false)
      updateSleepStage('none')
      return
    }

    wasSleepingPropRef.current = isSleeping

    if (isSleeping && !prevSleeping) {
      clearTimers()
      clearSleepTimers()
      clearWakeTimers()
      setIsWakeBeatActive(false)
      setIsWakeWaving(false)
      setExpression('idle')

      // Stage 1 (0ms -> 950ms): Droop eyelids to ~55% open over 900ms
      updateSleepStage('stage1')

      // Stage 2 (950ms -> 1950ms): Heavy slow blink (10% over 500ms, hold 120ms, lazy open to 35% over 380ms)
      afterSleep(() => {
        updateSleepStage('stage2_close')
        afterSleep(() => {
          updateSleepStage('stage2_open')
        }, 620)
      }, 950)

      // Stage 3 (1950ms -> 3200ms): Final close from 35% to 0% over 950ms, cross-fade to curves, then fade in z's
      afterSleep(() => {
        updateSleepStage('stage3')
        afterSleep(() => {
          updateSleepStage('stage3_curve')
          afterSleep(() => {
            updateSleepStage('asleep')
          }, 450)
        }, 800)
      }, 1950)
      return
    }

    if (!isSleeping && prevSleeping) {
      const stageAtWake = sleepStageRef.current
      clearTimers()
      clearSleepTimers()
      clearWakeTimers()
      lastInteractionAtRef.current = Date.now()
      isSleepyStateRef.current = false

      const isWakeSignalNew = wakeSignal !== lastHandledWakeSignalRef.current
      lastHandledWakeSignalRef.current = wakeSignal

      const completedOrClosingDeep =
        stageAtWake === 'stage3' || stageAtWake === 'stage3_curve' || stageAtWake === 'asleep'

      if (completedOrClosingDeep && isWakeSignalNew && !isWaving) {
        // Phase A (0ms -> 380ms): Fade out z's (~180ms) and smoothly open closed curves into normal pill eyes (zero bounce)
        setIsWakeWaving(false)
        setIsWakeBeatActive(true)
        setExpression('idle')
        updateSleepStage('wakingOpen')

        // Brief natural open-eye beat (380ms -> 460ms) before starting wave
        afterWake(() => {
          updateSleepStage('none')

          // Phase B (460ms -> 1910ms): Trigger exact calm wave, then return to idle
          afterWake(() => {
            setIsWakeBeatActive(false)
            setIsWakeWaving(true)
            afterWake(() => {
              setIsWakeWaving(false)
            }, POST_GREETING_WAVE_MS)
          }, WAKE_BEAT_MS)
        }, WAKE_OPEN_MS)
      } else {
        // Early cancellation during Stage 1 or Stage 2 -> smoothly open eyes back to idle (350ms ease-out)
        setIsWakeBeatActive(false)
        setIsWakeWaving(false)
        updateSleepStage('opening')
        afterSleep(() => {
          updateSleepStage('none')
        }, 360)
      }
    }
  }, [
    isSleeping,
    wakeSignal,
    isAwake,
    isWaving,
    effectivelyPaused,
    afterSleep,
    afterWake,
    clearTimers,
    clearSleepTimers,
    clearWakeTimers,
    updateSleepStage
  ])

  const runExpression = useCallback(
    (kind, onDone) => {
      clearTimers()
      if (kind === 'blink') {
        setExpression('blink')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 140)
        return
      }
      if (kind === 'doubleBlink') {
        setExpression('blink')
        after(() => {
          setExpression('idle')
          after(() => {
            setExpression('blink')
            after(() => {
              setExpression('idle')
              onDone?.()
            }, 120)
          }, 100)
        }, 120)
        return
      }
      if (kind === 'slowBlink') {
        const restState = isSleepyStateRef.current ? 'sleepy' : 'idle'
        setExpression('slowBlink')
        after(() => {
          setExpression(restState)
          onDone?.()
        }, 320)
        return
      }
      if (kind === 'lookBothWays') {
        altSideRef.current = !altSideRef.current
        const first = altSideRef.current ? 'glanceLeft' : 'glanceRight'
        const second = altSideRef.current ? 'glanceRight' : 'glanceLeft'
        setExpression(first)
        after(() => {
          setExpression(second)
          after(() => {
            setExpression('idle')
            onDone?.()
          }, 700)
        }, 700)
        return
      }
      if (kind === 'curious') {
        altSideRef.current = !altSideRef.current
        setExpression(altSideRef.current ? 'curiousLeft' : 'curiousRight')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 1800)
        return
      }
      if (kind === 'wink') {
        altSideRef.current = !altSideRef.current
        setExpression(altSideRef.current ? 'winkLeft' : 'winkRight')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 420)
        return
      }
      if (kind === 'glanceLeft' || kind === 'glanceRight') {
        setExpression(kind)
        after(() => {
          setExpression('idle')
          onDone?.()
        }, randomBetween(1400, 2400))
        return
      }
      if (kind === 'glanceDown') {
        setExpression('glanceDown')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 1600)
        return
      }
      if (kind === 'heartEyes') {
        setExpression('heartEyes')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, randomBetween(1700, 2100))
        return
      }
      if (kind === 'happy') {
        setExpression('happy')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 850)
        return
      }
      if (kind === 'excited') {
        setExpression('excited')
        after(() => {
          setExpression('idle')
          onDone?.()
        }, 850)
        return
      }
      if (kind === 'musicGroove') {
        setExpression('musicGroove')
        after(() => {
          lastMediaAnimationAtRef.current = Date.now()
          mediaCooldownMsRef.current = randomBetween(MEDIA_COOLDOWN_MIN_MS, MEDIA_COOLDOWN_MAX_MS)
          setExpression('idle')
          onDone?.()
        }, 3200)
        return
      }
      if (kind === 'musicHeadphones') {
        setExpression('musicHeadphones')
        after(() => {
          lastMediaAnimationAtRef.current = Date.now()
          mediaCooldownMsRef.current = randomBetween(MEDIA_COOLDOWN_MIN_MS, MEDIA_COOLDOWN_MAX_MS)
          setExpression('idle')
          onDone?.()
        }, 3400)
        return
      }
      if (kind === 'sleepy') {
        isSleepyStateRef.current = true
        setExpression('sleepy')
        onDone?.()
        return
      }
      setExpression('idle')
      onDone?.()
    },
    [after, clearTimers]
  )

  const scheduleNextIdleTick = useCallback(
    (overrideDelayMs = null) => {
      if (effectivelyPaused || !effectiveAwake || isCalmWaveActive) return
      if (moodOverride === 'happy') {
        isSleepyStateRef.current = false
        setExpression('happy')
        return
      }
      if (moodOverride === 'sleepy') {
        isSleepyStateRef.current = true
        setExpression('sleepy')
        after(() => {
          if (!effectivelyPaused && effectiveAwake && !isCalmWaveActive) {
            runExpression('slowBlink', scheduleNextIdleTick)
          }
        }, randomBetween(5500, 9000))
        return
      }

      const idleElapsed = Date.now() - lastInteractionAtRef.current
      const sleepyThreshold = isSleepyHour() ? NIGHT_SLEEPY_IDLE_MS : SLEEPY_IDLE_MS
      if (enableExpressiveAnimations && idleElapsed >= sleepyThreshold) {
        isSleepyStateRef.current = true
        setExpression('sleepy')
        after(() => {
          if (!effectivelyPaused && effectiveAwake && !isCalmWaveActive && isSleepyStateRef.current) {
            runExpression('slowBlink', scheduleNextIdleTick)
          }
        }, randomBetween(5500, 9000))
        return
      }

      isSleepyStateRef.current = false
      setExpression('idle')

      const activeMediaPool = getActiveMediaPool(
        isPlayingMusicRef.current,
        enabledMediaAnimsRef.current
      )
      const isPlayingEligible = Boolean(enableExpressiveAnimations && activeMediaPool.length > 0)
      const delayMs =
        overrideDelayMs != null
          ? overrideDelayMs
          : isPlayingEligible
            ? randomBetween(4800, 8200)
            : randomBetween(3200, 7500)

      after(() => {
        if (effectivelyPaused || !effectiveAwake || isCalmWaveActive) return
        if (!enableExpressiveAnimations) {
          runExpression('blink', scheduleNextIdleTick)
          return
        }

        const mediaCooldownElapsed =
          lastMediaAnimationAtRef.current === 0 ||
          Date.now() - lastMediaAnimationAtRef.current >= mediaCooldownMsRef.current

        const nextExpr = pickWeightedExpression(
          lastNonBlinkRef.current,
          isPlayingMusicRef.current,
          enabledMediaAnimsRef.current,
          lastMediaAnimRef.current,
          mediaCooldownElapsed
        )

        const isMediaExpr =
          nextExpr === 'musicGroove' ||
          nextExpr === 'musicHeadphones'

        if (isMediaExpr) {
          lastMediaAnimRef.current = nextExpr
          lastNonBlinkRef.current = nextExpr
        } else if (!nextExpr.includes('Blink') && nextExpr !== 'blink') {
          lastNonBlinkRef.current = nextExpr
        }
        runExpression(nextExpr, scheduleNextIdleTick)
      }, delayMs)
    },
    [
      after,
      effectivelyPaused,
      enableExpressiveAnimations,
      effectiveAwake,
      isCalmWaveActive,
      moodOverride,
      runExpression
    ]
  )

  // Hover or unpause interaction gently returns from drowsy sleepy to calm idle (zero bounce)
  useEffect(() => {
    const hoveredStarted = isHovered && !wasHoveredRef.current
    const unpausedJustChanged = wasPausedRef.current && !isPaused
    wasHoveredRef.current = isHovered
    wasPausedRef.current = isPaused

    if (hoveredStarted || unpausedJustChanged) {
      lastInteractionAtRef.current = Date.now()
      if (isSleepyStateRef.current) {
        isSleepyStateRef.current = false
        if (!effectivelyPaused && effectiveAwake && !isCalmWaveActive && !moodOverride) {
          setExpression('idle')
          if (!unpausedJustChanged) {
            scheduleNextIdleTick()
          }
        }
      }
    }
  }, [isHovered, isPaused, effectivelyPaused, effectiveAwake, isCalmWaveActive, moodOverride, scheduleNextIdleTick])

  // Reactive feedback override
  useEffect(() => {
    if (!reactionTrigger || reactionTrigger.id == null || reactionTrigger.id === lastReactionIdRef.current) {
      return
    }
    lastReactionIdRef.current = reactionTrigger.id
    if (effectivelyPaused || !effectiveAwake || isCalmWaveActive) return

    const type = reactionTrigger.type || 'excited'
    if (type !== 'sleepy') {
      lastInteractionAtRef.current = Date.now()
      isSleepyStateRef.current = false
    }
    if (!enableExpressiveAnimations && type !== 'sleepy') {
      runExpression('blink', scheduleNextIdleTick)
      return
    }
    runExpression(type === 'wakeBounce' ? 'idle' : type, scheduleNextIdleTick)
  }, [
    reactionTrigger,
    effectivelyPaused,
    effectiveAwake,
    isCalmWaveActive,
    enableExpressiveAnimations,
    runExpression,
    scheduleNextIdleTick
  ])

  // Play-transition kickoff AND instant cancel on pause or setting disable
  useEffect(() => {
    const prevPlaying = wasPlayingMusicRef.current
    const nowPlaying = Boolean(isPlayingMusic)
    wasPlayingMusicRef.current = nowPlaying

    const activeMediaSlot =
      expressionRef.current === 'musicGroove'
        ? 'groove'
        : expressionRef.current === 'musicHeadphones'
          ? 'headphones'
          : null

    if (activeMediaSlot && (!nowPlaying || !normalizedMediaAnims[activeMediaSlot])) {
      clearTimers()
      setExpression('idle')
      if (!effectivelyPaused && effectiveAwake && !isCalmWaveActive) {
        scheduleNextIdleTick()
      }
      return
    }

    if (!prevPlaying && nowPlaying) {
      const pool = getActiveMediaPool(true, normalizedMediaAnims)
      if (
        pool.length > 0 &&
        enableExpressiveAnimations &&
        !effectivelyPaused &&
        effectiveAwake &&
        !isCalmWaveActive &&
        !moodOverride &&
        expressionRef.current === 'idle'
      ) {
        clearTimers()
        scheduleNextIdleTick(randomBetween(5000, 7500))
      }
    }
  }, [
    isPlayingMusic,
    normalizedMediaAnims,
    enableExpressiveAnimations,
    effectivelyPaused,
    effectiveAwake,
    isCalmWaveActive,
    moodOverride,
    clearTimers,
    scheduleNextIdleTick
  ])

  // Master autonomous idle scheduler lifecycle
  useEffect(() => {
    clearTimers()
    if (effectivelyPaused || !effectiveAwake || isCalmWaveActive) {
      if (effectivelyPaused || !isAwake) {
        isSleepyStateRef.current = false
        setExpression('idle')
      }
      return undefined
    }
    const initialPool = getActiveMediaPool(isPlayingMusicRef.current, enabledMediaAnimsRef.current)
    if (enableExpressiveAnimations && initialPool.length > 0 && !moodOverride) {
      scheduleNextIdleTick(randomBetween(5000, 7500))
    } else {
      scheduleNextIdleTick()
    }
    return () => clearTimers()
  }, [
    effectivelyPaused,
    effectiveAwake,
    isAwake,
    isCalmWaveActive,
    moodOverride,
    enableExpressiveAnimations,
    clearTimers,
    scheduleNextIdleTick
  ])

  const showOsSleepCurve = Boolean(isAwake && (sleepStage === 'stage3_curve' || sleepStage === 'asleep') && !isCalmWaveActive)
  const showSleepZs = Boolean(showOsSleepCurve && sleepStage === 'asleep')
  const showHappyArcs = Boolean(!showOsSleepCurve && !isFallingOrAsleep && (isCalmWaveActive || expression === 'happy' || expression === 'excited'))
  const isSleepyMode = Boolean(
    effectiveAwake && !showHappyArcs && (expression === 'sleepy' || (expression === 'slowBlink' && isSleepyStateRef.current))
  )
  const showHeartEyes = Boolean(
    effectiveAwake &&
      !effectivelyPaused &&
      !showOsSleepCurve &&
      !isFallingOrAsleep &&
      !isCalmWaveActive &&
      !showHappyArcs &&
      !isSleepyMode &&
      expression === 'heartEyes'
  )
  const showMusicGroove = Boolean(
    effectiveAwake && isPlayingMusic && !effectivelyPaused && !showHappyArcs && !isSleepyMode && expression === 'musicGroove'
  )
  const showMusicHeadphones = Boolean(
    effectiveAwake && isPlayingMusic && !effectivelyPaused && !showHappyArcs && !isSleepyMode && expression === 'musicHeadphones'
  )
  const showMusicVibe = Boolean(
    effectiveAwake && isPlayingMusic && !effectivelyPaused && !showHappyArcs && !isSleepyMode && expression === 'idle'
  )

  const profile = EYE_EXPRESSIONS[expression] || EYE_EXPRESSIONS.idle
  const lid = SLEEP_STAGE_LID[sleepStage] || SLEEP_STAGE_LID.none
  const isLidActive = sleepStage !== 'none'

  const canApplyProximity = Boolean(
    effectiveAwake &&
      !effectivelyPaused &&
      !showHappyArcs &&
      !showHeartEyes &&
      !isSleepyMode &&
      !isCalmWaveActive &&
      !isFallingOrAsleep &&
      expression === 'idle' &&
      proximityGaze?.active
  )
  const proxX = canApplyProximity
    ? Math.max(-4, Math.min(4, Number(proximityGaze.x) || 0))
    : 0
  const proxY = canApplyProximity
    ? Math.max(-1, Math.min(2.5, Number(proximityGaze.y) || 0))
    : 0

  const buildEyeStyle = (tuple) => {
    const [x, y, sx, sy] = tuple
    const finalX = x + proxX
    const finalY = y + proxY
    if (!isAwake) {
      return {
        width: '14px',
        height: '2.5px',
        borderRadius: '9999px',
        backgroundColor: palette.baseColor,
        boxShadow: palette.sleepingGlow,
        transform: 'translateZ(0)',
        transition: 'background-color 260ms ease, box-shadow 260ms ease, width 220ms ease, height 220ms ease',
        backfaceVisibility: 'hidden'
      }
    }
    const moveMs = canApplyProximity ? 180 : profile.ms
    const moveEase = canApplyProximity ? 'ease-out' : profile.ease
    const transitionStr = isLidActive
      ? `clip-path ${lid.ms}ms ${lid.ease}, opacity ${lid.ms}ms ease, transform ${moveMs}ms ${moveEase}, background-color 260ms ease, box-shadow 260ms ease`
      : `transform ${moveMs}ms ${moveEase}, clip-path 350ms ease-out, opacity 280ms ease-out, background-color 260ms ease, box-shadow 260ms ease`

    return {
      width: '13px',
      height: '17.85px',
      borderRadius: '50%',
      backgroundColor: palette.baseColor,
      boxShadow: isHovered ? palette.awakeHoveredGlow : palette.awakeGlow,
      clipPath: lid.clip,
      opacity: lid.opacity,
      transform: `translate3d(${finalX}px, ${finalY}px, 0) scale(${sx}, ${sy})`,
      transition: transitionStr,
      backfaceVisibility: 'hidden',
      willChange: 'transform, clip-path, opacity'
    }
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center pointer-events-none select-none overflow-visible">
      <motion.div
        initial={false}
        animate={{
          y: !isAwake ? [-0.8, 0.8, -0.8] : isHovered ? -0.5 : 0,
          scale: !isAwake ? 1 : isHovered ? 1.08 : 1
        }}
        transition={{
          y: !isAwake
            ? { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
          scale: { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        }}
        className={`relative overflow-visible ${effectivelyPaused ? 'milu-paused' : ''}`}
        data-testid="companion-eyes"
        data-expression={
          sleepStage === 'asleep'
            ? 'osSleep'
            : sleepStage === 'wakingOpen'
              ? 'wakingOpen'
              : isFallingOrAsleep
                ? sleepStage
                : isWakeWaving
                  ? 'wakeWave'
                  : showHappyArcs
                    ? (expression === 'excited' ? 'excited' : 'happy')
                    : expression
        }
      >
        {/* Swaying Eyes + Optional Neon Headphones Layer (locked sway motion, zero notch clipping) */}
        <div
          className={`relative overflow-visible ${
            showMusicHeadphones ? 'milu-eye-music-headphones' : ''
          }`}
        >
          {/* Standard Glowing Pill Eyes (smoothly drooped via top-down eyelid clipPath during sleep Stages 1-3) */}
          <div
            className={`flex items-center transition-all duration-200 overflow-visible ${
              showHappyArcs || showHeartEyes ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
            } ${
              isSleepyMode
                ? 'milu-eye-sleepy-breathe'
                : showMusicGroove
                  ? 'milu-eye-music-groove'
                  : showMusicVibe
                    ? 'milu-eye-music-vibe'
                    : ''
            }`}
            style={{ gap: '11px' }}
          >
            <div style={buildEyeStyle(profile.l)} />
            <div style={buildEyeStyle(profile.r)} />
          </div>

          {/* Neon Headphones Overlay (flex-centered with shrink-0 so 44x28 SVG never squishes or shifts) */}
          <AnimatePresence>
            {showMusicHeadphones && (
              <motion.div
                key="companion-music-headphones"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.38, ease: 'easeOut' } }}
                transition={{ duration: 0.38, ease: 'easeOut' }}
                className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none select-none overflow-visible"
              >
                <HeadphonesOverlay />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Staggered Minimalist Glowing Neon SVG Music Notes (Only during active musicGroove) */}
        <AnimatePresence>
          {showMusicGroove && (
            <motion.div
              key="companion-music-notes"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } }}
              exit={{ opacity: 0, transition: { duration: 0.16, ease: 'easeOut' } }}
              className="absolute inset-0 pointer-events-none select-none overflow-visible"
            >
              {[
                { delay: '0s', right: '-9px', top: '-1px', size: 9.5 },
                { delay: '0.65s', right: '-14px', top: '3px', size: 10.5 }
              ].map((note, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  style={{
                    right: note.right,
                    top: note.top,
                    animationDelay: note.delay
                  }}
                  className="absolute pointer-events-none milu-music-note"
                >
                  <MusicNoteSvg
                    color={palette.baseColor}
                    glow={palette.handFilterGlow}
                    size={note.size}
                  />
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Delayed Staggered Minimalist Neon z Glyphs (Bolder, stays cleanly inside compact notch) */}
        <AnimatePresence>
          {showSleepZs && (
            <motion.div
              key="companion-sleep-zs"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.45, ease: 'easeIn' } }}
              exit={{ opacity: 0, transition: { duration: 0.18, ease: 'easeOut' } }}
              className="absolute inset-0 z-10 pointer-events-none overflow-visible"
            >
              {[
                { delay: '-0.45s', right: '-11px', top: '2px', size: '9.5px' },
                { delay: '0.55s', right: '-15px', top: '-1px', size: '11px' },
                { delay: '1.55s', right: '-10px', top: '4px', size: '8.5px' }
              ].map((z, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{
                    color: palette.baseColor,
                    textShadow: `0 0 6px ${palette.baseColor}, ${palette.sleepZGlow}`,
                    WebkitTextStroke: '0.28px currentColor',
                    right: z.right,
                    top: z.top,
                    fontSize: z.size,
                    animationDelay: z.delay
                  }}
                  className="absolute font-extrabold leading-none pointer-events-none select-none milu-sleep-z"
                >
                  z
                </span>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* OS Idle Sleep Closed Curve Eyes */}
        <AnimatePresence>
          {showOsSleepCurve && (
            <motion.div
              key="companion-os-sleep"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.22, ease: 'easeOut' } }}
              transition={{ duration: 0.45, ease: 'easeInOut' }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-visible"
            >
              <div className="flex items-center milu-eye-sleepy-breathe" style={{ gap: '11px' }}>
                <SleepingEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
                <SleepingEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Glowing Upward Smile Arcs (^ ^) — Zero Vertical Bounce on Wake */}
        <AnimatePresence>
          {showHappyArcs && (
            <motion.div
              key="companion-happy-face"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.22, ease: 'easeOut' } }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className={`absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-visible ${
                !isCalmWaveActive ? 'milu-eye-excited-bounce' : ''
              }`}
            >
              <div className="flex items-center" style={{ gap: '11px' }}>
                <HappyEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
                <HappyEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Glowing Heart Eyes — Identical Eye Color & Glow, Normal Awake Idle Only */}
        <AnimatePresence>
          {showHeartEyes && (
            <motion.div
              key="companion-heart-eyes"
              initial={{ opacity: 0, scale: 0.72 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.78, transition: { duration: 0.22, ease: 'easeOut' } }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-visible"
            >
              <div className="flex items-center" style={{ gap: '10px' }}>
                <HeartEyeSvg color={palette.baseColor} glow={palette.handFilterGlow} />
                <HeartEyeSvg color={palette.baseColor} glow={palette.handFilterGlow} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Unified Calm Normal Wave (Shared by Post-Greeting AND Waking From Sleep) */}
        <AnimatePresence>
          {isCalmWaveActive && (
            <motion.div
              key="companion-waving-hand"
              initial={{ opacity: 0, scale: 0.35, rotate: -4 }}
              animate={{
                opacity: [0, 1, 1, 1, 1, 0.9, 0],
                scale: [0.35, 1, 1, 1, 1, 0.9, 0.35],
                rotate: [0, 18, -10, 16, -8, 12, 0]
              }}
              exit={{
                opacity: 0,
                scale: 0.25,
                transition: { duration: 0.15, ease: 'easeOut' }
              }}
              transition={{
                duration: 1.45,
                times: [0, 0.14, 0.34, 0.54, 0.72, 0.88, 1],
                ease: 'easeInOut'
              }}
              style={{
                position: 'absolute',
                left: 'calc(50% + 22px)',
                top: '4px',
                transformOrigin: '50% 90%'
              }}
              className="pointer-events-none select-none z-20"
            >
              <OpenPalmHand color={palette.baseColor} glow={palette.handFilterGlow} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Legacy !isAwake Floating Sleep 'z' Particle */}
        <AnimatePresence>
          {!isAwake && (
            <motion.span
              key={`z-${sleepZCycle}`}
              initial={{ opacity: 0, y: 0, x: 0, scale: 0.7 }}
              animate={{
                opacity: [0, 0.85, 0.85, 0],
                y: -10,
                x: 4,
                scale: 1
              }}
              transition={{
                duration: 2.2,
                times: [0, 0.2, 0.7, 1],
                ease: 'easeOut'
              }}
              style={{
                color: palette.sleepZColor,
                textShadow: palette.sleepZGlow
              }}
              className="absolute -right-3 -top-2 text-[8px] font-bold pointer-events-none"
            >
              z
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
