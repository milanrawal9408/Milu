import React, { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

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
 * The eye interior is a pure, solid bright color with a matching soft outer glow.
 * Absolutely zero internal gradients, white highlights, pupils, irises, or patterns.
 */
export function generateEyePalette(hex) {
  const defaultRgb = { r: 56, g: 189, b: 248 } // #38bdf8 default cyan
  const rgb = hexToRgb(hex) || defaultRgb

  const { r, g, b } = rgb

  // Base rgb string for uniform solid fill
  const baseColor = `rgb(${r}, ${g}, ${b})`

  // Soft luminous outer glow matching the exact selected color without bridging the gap
  const awakeGlow = `0 0 2px rgba(${r}, ${g}, ${b}, 0.80), 0 0 4px rgba(${r}, ${g}, ${b}, 0.18)`
  const awakeHoveredGlow = `0 0 3px rgba(${r}, ${g}, ${b}, 0.88), 0 0 6px rgba(${r}, ${g}, ${b}, 0.25)`
  const sleepingGlow = `0 0 2px rgba(${r}, ${g}, ${b}, 0.68), 0 0 4px rgba(${r}, ${g}, ${b}, 0.20)`
  const handFilterGlow = `drop-shadow(0 0 2px rgba(${r}, ${g}, ${b}, 0.82)) drop-shadow(0 0 4px rgba(${r}, ${g}, ${b}, 0.22))`
  const sleepZColor = `rgba(${r}, ${g}, ${b}, 0.9)`
  const sleepZGlow = `0 0 4px rgba(${r}, ${g}, ${b}, 0.75)`

  return {
    baseColor,
    awakeGlow,
    awakeHoveredGlow,
    sleepingGlow,
    handFilterGlow,
    sleepZColor,
    sleepZGlow
  }
}

/**
 * HappyEyeArc
 * Smooth, gentle upward-curving smiling eye arc.
 * Eye height increased by exactly 10% during waving (8px -> 8.8px) with width 13px preserved.
 */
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

/**
 * OpenPalmHand
 * A clean, recognizable open palm with 5 clearly distinguishable fingers,
 * a rounded palm base, and no forearm or long wrist.
 * Height reduced by exactly 20% (17px -> 13.6px) with natural uniform proportions (width 15px -> 12px).
 * Uses the companion's selected eye color and luminous glow.
 */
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
      {/* Rounded Palm Base */}
      <path
        d="M 4.0 8.5 C 3.0 10.5, 4.0 16.5, 7.5 16.5 C 11.0 16.5, 12.8 11.5, 12.8 9.0 Z"
        fill={color}
      />
      {/* Thumb: spread naturally on the left */}
      <path
        d="M 4.6 10.5 C 3.4 11.0, 0.6 9.8, 0.6 8.0 C 0.6 6.8, 1.8 6.6, 2.8 7.4 C 4.0 8.4, 4.8 9.6, 5.1 10.5 Z"
        fill={color}
      />
      {/* Index Finger */}
      <rect x="3.8" y="3.2" width="2.0" height="7.0" rx="1.0" fill={color} />
      {/* Middle Finger (tallest) */}
      <rect x="6.3" y="1.0" width="2.0" height="9.0" rx="1.0" fill={color} />
      {/* Ring Finger */}
      <rect x="8.8" y="2.4" width="2.0" height="7.6" rx="1.0" fill={color} />
      {/* Pinky Finger */}
      <rect x="11.3" y="4.5" width="1.8" height="5.5" rx="0.9" fill={color} />
    </svg>
  )
}

export default function CompanionEyes({
  isAwake = true,
  color = '#38bdf8',
  isHovered = false,
  isPaused = false,
  isWaving = false
}) {
  const [sleepZCycle, setSleepZCycle] = useState(0)
  const zIntervalRef = useRef(null)

  // Dynamically compute the eye palette whenever color changes
  const palette = useMemo(() => generateEyePalette(color), [color])

  // Floating Z sleep indicator trigger only when explicitly sleeping
  useEffect(() => {
    if (!isAwake && !isPaused) {
      zIntervalRef.current = setInterval(() => {
        setSleepZCycle((prev) => prev + 1)
      }, 4200)
    } else {
      if (zIntervalRef.current) clearInterval(zIntervalRef.current)
    }

    return () => {
      if (zIntervalRef.current) clearInterval(zIntervalRef.current)
    }
  }, [isAwake, isPaused])

  // Refined proportions: 13x17.85px vertically elongated rounded eyes (13px unchanged, +5% height from 17px), 11px clear edge-to-edge gap between solid shapes (10-12px range)
  const eyeStyle = isAwake
    ? {
        width: '13px',
        height: '17.85px',
        borderRadius: '50%',
        backgroundColor: palette.baseColor,
        boxShadow: isHovered ? palette.awakeHoveredGlow : palette.awakeGlow,
        transform: 'translateZ(0)',
        backfaceVisibility: 'hidden'
      }
    : {
        width: '14px',
        height: '2.5px',
        borderRadius: '9999px',
        backgroundColor: palette.baseColor,
        boxShadow: palette.sleepingGlow,
        transform: 'translateZ(0)',
        backfaceVisibility: 'hidden'
      }

  const eyeTransition =
    'background-color 260ms ease, box-shadow 260ms ease, width 220ms cubic-bezier(0.16, 1, 0.3, 1), height 220ms cubic-bezier(0.16, 1, 0.3, 1)'

  return (
    <div className="relative w-full h-full flex items-center justify-center pointer-events-none select-none">
      {/* Interaction Reaction & Gentle Breathing Container */}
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
        className={`relative ${isPaused ? 'milu-paused' : ''}`}
        data-testid="companion-eyes"
      >
        {/* Normal Eye Pair & Gaze Drift Wrapper */}
        <motion.div
          animate={{
            opacity: isWaving ? 0 : 1,
            scale: isWaving ? 0.8 : 1
          }}
          transition={{ duration: 0.22, ease: 'easeInOut' }}
          className={`flex items-center gap-[11px] ${
            isAwake && !isHovered && !isWaving ? 'milu-eye-gaze' : ''
          }`}
          style={{ gap: '11px' }}
        >
          {/* Left Eye */}
          <div
            className={`relative ${isAwake && !isWaving ? 'milu-eye-blink' : ''}`}
            style={{
              ...eyeStyle,
              transition: eyeTransition
            }}
          />

          {/* Right Eye */}
          <div
            className={`relative ${isAwake && !isWaving ? 'milu-eye-blink' : ''}`}
            style={{
              ...eyeStyle,
              transition: eyeTransition
            }}
          />
        </motion.div>

        {/* Happy Smiling Eye Expression (Active During Greeting Wave - NO mouth / smile) */}
        <AnimatePresence>
          {isWaving && (
            <motion.div
              key="companion-happy-face"
              initial={{ opacity: 0, scale: 0.8, y: 1 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.2, ease: 'easeOut' } }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none select-none"
            >
              {/* Smiling Eye Arcs (Strictly 2 curved eyes only, no mouth) */}
              <div className="flex items-center" style={{ gap: '11px' }}>
                <HappyEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
                <HappyEyeArc color={palette.baseColor} glow={palette.handFilterGlow} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 5-Finger Open Palm Waving Hand (Positioned Just Below Eyes) */}
        <AnimatePresence>
          {isWaving && (
            <motion.div
              key="companion-waving-hand"
              initial={{ opacity: 0, scale: 0.35, rotate: -4 }}
              animate={{
                opacity: [0, 1, 1, 1, 1, 0],
                scale: [0.35, 1, 1, 1, 1, 0.35],
                rotate: [0, 18, -10, 16, -8, 12, 0]
              }}
              exit={{
                opacity: 0,
                scale: 0.25,
                transition: { duration: 0.15, ease: 'easeOut' }
              }}
              transition={{
                duration: 1.45,
                times: [0, 0.14, 0.38, 0.58, 0.74, 0.88, 1],
                ease: 'easeInOut'
              }}
              style={{
                position: 'absolute',
                left: 'calc(50% + 22px)',
                top: '4px',
                transformOrigin: '50% 90%' // Smooth pivot at the base of the rounded palm
              }}
              className="pointer-events-none select-none z-20"
            >
              <OpenPalmHand color={palette.baseColor} glow={palette.handFilterGlow} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Sleep 'z' Particle with Complementary Lighting */}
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