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
 * Generates an organic, complementary lighting palette from any selected base HEX color.
 */
export function generateEyePalette(hex) {
  const defaultRgb = { r: 56, g: 189, b: 248 } // #38bdf8 default cyan
  const rgb = hexToRgb(hex) || defaultRgb

  const { r, g, b } = rgb

  // Light soft tint (mix ~65% white) for sleep slits and specular highlights
  const rLight = Math.round(r + (255 - r) * 0.65)
  const gLight = Math.round(g + (255 - g) * 0.65)
  const bLight = Math.round(b + (255 - b) * 0.65)
  const colorLight = `rgb(${rLight}, ${gLight}, ${bLight})`

  // Soft intermediate tint (mix ~35% white)
  const rSoft = Math.round(r + (255 - r) * 0.35)
  const gSoft = Math.round(g + (255 - g) * 0.35)
  const bSoft = Math.round(b + (255 - b) * 0.35)
  const colorSoft = `rgb(${rSoft}, ${gSoft}, ${bSoft})`

  // Base rgb string (transitionable natively via CSS background-color)
  const baseColor = `rgb(${r}, ${g}, ${b})`

  // Complementary deeper gradient tone for rich dimensional depth
  const rDeep = Math.round(r * 0.72)
  const gDeep = Math.round(g * 0.68)
  const bDeep = Math.round(Math.min(255, b * 1.05 + 15))
  const colorDeep = `rgb(${rDeep}, ${gDeep}, ${bDeep})`

  // Darkened shadow channel for bottom internal shading
  const rShade = Math.round(r * 0.22)
  const gShade = Math.round(g * 0.22)
  const bShade = Math.round(b * 0.35)

  const awakeInsetDepth = `inset 0 1.4px 1.6px rgba(255, 255, 255, 0.52), inset 0 -2.5px 3.5px rgba(${rShade}, ${gShade}, ${bShade}, 0.58)`

  return {
    baseColor,
    colorLight,
    colorSoft,
    colorDeep,
    awakeGradient: `linear-gradient(180deg, ${colorSoft} 0%, ${baseColor} 55%, ${colorDeep} 100%)`,
    awakeBoxShadow: `${awakeInsetDepth}, 0 0 6px rgba(${r}, ${g}, ${b}, 0.68), 0 0 12px rgba(${rDeep}, ${gDeep}, ${bDeep}, 0.28)`,
    awakeHoveredBoxShadow: `${awakeInsetDepth}, 0 0 9px rgba(${r}, ${g}, ${b}, 0.85), 0 0 16px rgba(${rDeep}, ${gDeep}, ${bDeep}, 0.40)`,
    awakeGlow: `0 0 6px rgba(${r}, ${g}, ${b}, 0.68), 0 0 12px rgba(${rDeep}, ${gDeep}, ${bDeep}, 0.28)`,
    sleepingGradient: `linear-gradient(180deg, #ffffff 0%, ${colorLight} 60%, ${colorSoft} 100%)`,
    sleepingGlow: `0 0 5px rgba(${rLight}, ${gLight}, ${bLight}, 0.7), 0 0 10px rgba(${r}, ${g}, ${b}, 0.35)`,
    specularSecondary: colorLight,
    sleepZColor: `rgba(${rLight}, ${gLight}, ${bLight}, 0.9)`,
    sleepZGlow: `0 0 4px rgba(${r}, ${g}, ${b}, 0.75)`
  }
}

export default function CompanionEyes({
  isAwake = true,
  color = '#38bdf8',
  isHovered = false,
  isPaused = false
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

  // Preserved proportions: 11x14px rounded pills awake, 12x2.5px slits when asleep
  const eyeStyle = isAwake
    ? {
        width: '11px',
        height: '14px',
        borderRadius: '9999px',
        backgroundColor: palette.baseColor,
        backgroundImage:
          'linear-gradient(180deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.06) 48%, rgba(0, 0, 0, 0.34) 100%)',
        boxShadow: isHovered ? palette.awakeHoveredBoxShadow : palette.awakeBoxShadow,
        filter: isHovered ? 'brightness(1.08)' : 'brightness(1)'
      }
    : {
        width: '12px',
        height: '2.5px',
        borderRadius: '3px',
        backgroundColor: palette.colorLight,
        backgroundImage: palette.sleepingGradient,
        boxShadow: palette.sleepingGlow
      }

  const eyeTransition =
    'background-color 300ms ease, box-shadow 300ms ease, filter 200ms ease, width 220ms cubic-bezier(0.16, 1, 0.3, 1), height 220ms cubic-bezier(0.16, 1, 0.3, 1)'

  const renderEyeHighlights = () => {
    if (!isAwake) return null
    return (
      <>
        {/* Subtle upper-dome glass lens sheen */}
        <span className="absolute top-[1px] inset-x-[2px] h-[2.5px] rounded-full bg-gradient-to-b from-white/55 to-transparent pointer-events-none" />
        {/* Primary crisp specular highlight */}
        <span className="absolute top-[2px] right-[2px] w-[3px] h-[3.5px] rounded-full bg-white/95 pointer-events-none" />
        {/* Soft secondary internal bounce light */}
        <span
          style={{ backgroundColor: palette.specularSecondary }}
          className="absolute bottom-[2px] left-[2.2px] w-[1.6px] h-[1.6px] rounded-full opacity-80 pointer-events-none"
        />
      </>
    )
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center pointer-events-none select-none">
      {/* Interaction Reaction & Gentle Breathing Container */}
      <motion.div
        initial={false}
        animate={{
          y: !isAwake ? [-0.9, 0.9, -0.9] : isHovered ? -0.5 : 0,
          scale: !isAwake ? 1 : isHovered ? 1.13 : 1.08
        }}
        transition={{
          y: !isAwake
            ? { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
          scale: { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        }}
        className={`relative ${isPaused ? 'milu-paused' : ''}`}
      >
        {/* Gaze Drift Wrapper (CSS compositor animation; pauses calmly when hovered) */}
        <div
          className={`flex items-center gap-2.5 ${
            isAwake && !isHovered ? 'milu-eye-gaze' : ''
          }`}
        >
          {/* Left Eye */}
          <div
            className={`relative overflow-hidden ${isAwake ? 'milu-eye-blink' : ''}`}
            style={{
              ...eyeStyle,
              transition: eyeTransition
            }}
          >
            {renderEyeHighlights()}
          </div>

          {/* Right Eye */}
          <div
            className={`relative overflow-hidden ${isAwake ? 'milu-eye-blink' : ''}`}
            style={{
              ...eyeStyle,
              transition: eyeTransition
            }}
          >
            {renderEyeHighlights()}
          </div>
        </div>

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