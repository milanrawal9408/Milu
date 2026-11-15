import React, { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { Music2, Headphones } from 'lucide-react'

/**
 * Derives a muted, darker, and rustic shade from any companion eye color.
 * Works seamlessly with both preset colors and arbitrary custom HEX input.
 */
function hexToMutedHsl(hex) {
  if (!hex || typeof hex !== 'string') {
    return {
      rim: 'rgba(255, 255, 255, 0.12)',
      rimGlow: 'rgba(255, 255, 255, 0.05)',
      groove: 'rgba(255, 255, 255, 0.06)'
    }
  }

  let clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('')
  }
  const num = parseInt(clean.substring(0, 6), 16)
  if (isNaN(num)) {
    return {
      rim: 'rgba(255, 255, 255, 0.12)',
      rimGlow: 'rgba(255, 255, 255, 0.05)',
      groove: 'rgba(255, 255, 255, 0.06)'
    }
  }

  const r = ((num >> 16) & 255) / 255
  const g = ((num >> 8) & 255) / 255
  const b = (num & 255) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break
      case g: h = (b - r) / d + 2; break
      case b: h = (r - g) / d + 4; break
    }
    h = Math.round(h * 60)
  }

  // Derive an understated, rustic tone by moderating saturation and lightness
  const mutedS = Math.round(Math.max(18, Math.min(48, s * 100 * 0.55)))
  const mutedL = Math.round(Math.max(22, Math.min(38, l * 100 * 0.65)))

  return {
    rim: `hsla(${h}, ${mutedS}%, ${mutedL + 6}%, 0.55)`,
    rimGlow: `hsla(${h}, ${mutedS}%, ${mutedL}%, 0.25)`,
    groove: `hsla(${h}, ${mutedS}%, ${mutedL + 12}%, 0.16)`
  }
}

/**
 * VinylPlayer
 * A refined miniature animated turntable vinyl record player for Milu's expanded Music module.
 *
 * Visual Refinements:
 * - Slimmer, elegant outer rim with delicate, closely spaced concentric grooves.
 * - Outer rim and groove accents tinted with a muted, rustic derivation of the companion eye colour.
 * - Noticeably enlarged, crisp circular centre artwork (~46% of disc diameter).
 * - Subtle central spindle hole with silver metallic spindle pin.
 * - Continuous, linear, uninterrupted 360-degree rotation (~9s / revolution).
 * - Exact rotation angle preservation on pause, resuming seamlessly without jumps.
 * - Minimalist turntable tonearm with choreographed play/pause movement.
 */
export default function VinylPlayer({
  isPlaying = false,
  isPaused = false,
  hasMedia = true,
  artwork = null,
  displayTitle = '',
  eyeColor = '#38bdf8'
}) {
  const angleRef = useRef(0)
  const discRef = useRef(null)
  const animFrameRef = useRef(null)
  const lastTimeRef = useRef(null)
  const currentSpeedRef = useRef(0)

  // Derive sophisticated rustic accent matching selected eye color
  const tones = hexToMutedHsl(eyeColor)

  // 360 degrees in 9.0 seconds = 40.0 degrees per second
  const TARGET_SPEED = 40.0

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (prefersReducedMotion) return

    let isCancelled = false

    const animateLoop = (now) => {
      if (isCancelled) return

      if (lastTimeRef.current === null) {
        lastTimeRef.current = now
      }

      const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1)
      lastTimeRef.current = now

      if (isPlaying) {
        // Smooth spin-up ramp
        if (currentSpeedRef.current < TARGET_SPEED) {
          currentSpeedRef.current = Math.min(TARGET_SPEED, currentSpeedRef.current + TARGET_SPEED * dt * 2.5)
        }
        angleRef.current = (angleRef.current + currentSpeedRef.current * dt) % 360
        if (discRef.current) {
          discRef.current.style.transform = `rotate(${angleRef.current}deg)`
        }
        animFrameRef.current = requestAnimationFrame(animateLoop)
      } else {
        // Smooth spin-down deceleration to preserve angle
        if (currentSpeedRef.current > 0) {
          currentSpeedRef.current = Math.max(0, currentSpeedRef.current - TARGET_SPEED * dt * 3.5)
          angleRef.current = (angleRef.current + currentSpeedRef.current * dt) % 360
          if (discRef.current) {
            discRef.current.style.transform = `rotate(${angleRef.current}deg)`
          }
          if (currentSpeedRef.current > 0.05) {
            animFrameRef.current = requestAnimationFrame(animateLoop)
          } else {
            currentSpeedRef.current = 0
            lastTimeRef.current = null
          }
        } else {
          lastTimeRef.current = null
        }
      }
    }

    if (isPlaying) {
      lastTimeRef.current = performance.now()
      animFrameRef.current = requestAnimationFrame(animateLoop)
    } else if (currentSpeedRef.current > 0) {
      lastTimeRef.current = performance.now()
      animFrameRef.current = requestAnimationFrame(animateLoop)
    }

    return () => {
      isCancelled = true
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
      }
    }
  }, [isPlaying, prefersReducedMotion])

  // Choreographed tonearm states
  const tonearmVariants = {
    playing: {
      rotate: 22,
      opacity: 1,
      scale: 1,
      transition: {
        rotate: { duration: 0.52, ease: [0.16, 1, 0.3, 1] },
        opacity: { duration: 0.25, ease: 'easeOut' },
        scale: { duration: 0.45, ease: 'easeOut' }
      }
    },
    paused: {
      rotate: 0,
      opacity: 0,
      scale: 0.94,
      transition: {
        rotate: { duration: 0.48, ease: [0.16, 1, 0.3, 1] },
        opacity: { duration: 0.45, ease: 'easeInOut', delay: 0.05 },
        scale: { duration: 0.45, ease: 'easeInOut' }
      }
    }
  }

  return (
    <div
      className="w-[102px] h-[82px] relative flex items-center justify-start shrink-0 select-none"
      title={hasMedia ? (isPlaying ? 'Playing on Turntable' : 'Turntable Paused') : 'No Media'}
    >
      {/* =====================================================================
          1. REFINED VINYL RECORD DISC
          - Slim, delicate outer rim tinted with muted eye color.
          - Closely spaced fine microgrooves without heavy circular outlines.
          - Fixed anisotropic specular sheen overlay.
          - Noticeably enlarged centre label (~46% diameter) for clear visibility.
          - Refined central spindle hole with metallic silver pin.
          ===================================================================== */}
      <div
        ref={discRef}
        className="w-[78px] h-[78px] rounded-full bg-[#090a0c] absolute left-0 top-[2px] overflow-hidden"
        style={{
          border: `1px solid ${tones.rim}`,
          boxShadow: `0 4px 14px rgba(0,0,0,0.85), 0 0 1px ${tones.rimGlow}`,
          willChange: 'transform'
        }}
      >
        {/* Delicate Microgrooves Pattern */}
        <svg
          viewBox="0 0 78 78"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Delicate outer lead-in groove with subtle eye colour tint */}
          <circle cx="39" cy="39" r="37.2" fill="none" stroke={tones.groove} strokeWidth="0.5" />
          <circle cx="39" cy="39" r="35.8" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="0.35" />

          {/* Concentric audio grooves surrounding the 65% artwork label (r=25.5 to r=35) */}
          <circle cx="39" cy="39" r="34.4" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="0.35" />
          <circle cx="39" cy="39" r="33.0" fill="none" stroke={tones.groove} strokeWidth="0.4" />
          <circle cx="39" cy="39" r="31.6" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="0.35" />
          <circle cx="39" cy="39" r="30.2" fill="none" stroke="rgba(255,255,255,0.025)" strokeWidth="0.35" />
          <circle cx="39" cy="39" r="28.8" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="0.35" />
          <circle cx="39" cy="39" r="27.4" fill="none" stroke="rgba(255,255,255,0.025)" strokeWidth="0.35" />

          {/* Transition groove around label border */}
          <circle cx="39" cy="39" r="26.2" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.4" />
        </svg>

        {/* Realistic Anisotropic Specular Light Sheen Overlay */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            background:
              'conic-gradient(from 125deg, transparent 0deg, rgba(255, 255, 255, 0.08) 28deg, transparent 60deg, transparent 180deg, rgba(255, 255, 255, 0.08) 208deg, transparent 240deg)'
          }}
        />

        {/* Prominent Circular Centre Label (~65% of Disc Diameter = 51px) */}
        <div
          className="w-[51px] h-[51px] rounded-full absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden shadow-sm"
          style={{
            boxShadow: '0 0 0 1px rgba(0,0,0,0.7), inset 0 0 3px rgba(0,0,0,0.5)'
          }}
        >
          {artwork ? (
            <img
              src={artwork}
              alt={displayTitle}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-tr from-cyan-950 via-indigo-950 to-purple-950">
              {hasMedia ? (
                <Music2 className="w-5 h-5 text-white/80" />
              ) : (
                <Headphones className="w-5 h-5 text-slate-400" />
              )}
            </div>
          )}
        </div>

        {/* Refined Center Spindle Hole & Metallic Pin (5px with 1.2px silver pin) */}
        <div
          className="w-[5px] h-[5px] rounded-full bg-[#040506] border border-white/45 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-10"
          style={{ boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.9)' }}
        >
          <div className="w-[1.2px] h-[1.2px] rounded-full bg-[#e2e8f0] shadow-xs" />
        </div>
      </div>

      {/* =====================================================================
          2. MINIMALIST TURNTABLE TONEARM & STYLUS
          - Top-right gimbal bearing pivot with counterweight.
          - Slender metallic wand with gradient finish.
          - Angled cartridge headshell and needle resting on outer groove.
          - Smooth choreographed rotation and fade animation.
          ===================================================================== */}
      <motion.div
        className="absolute top-0 left-[78px] w-[26px] h-[76px] pointer-events-none"
        style={{ transformOrigin: '13px 12px' }}
        variants={tonearmVariants}
        initial={false}
        animate={isPlaying ? 'playing' : 'paused'}
      >
        <svg
          viewBox="0 0 26 76"
          className="w-full h-full overflow-visible"
        >
          <defs>
            <linearGradient id="tonearmWandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f1f5f9" />
              <stop offset="50%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <filter id="tonearmShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2.5" stdDeviation="1.5" floodColor="rgba(0,0,0,0.65)" />
            </filter>
          </defs>

          {/* Tonearm Shaft / Wand */}
          <path
            d="M 13 12 L 10 44 L 2 60"
            fill="none"
            stroke="url(#tonearmWandGrad)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#tonearmShadow)"
          />

          {/* Cartridge Headshell & Stylus Needle */}
          <g transform="translate(2, 60) rotate(-24)" filter="url(#tonearmShadow)">
            <rect
              x="-2.6"
              y="0"
              width="5.2"
              height="10"
              rx="1"
              fill="#0f172a"
              stroke="#475569"
              strokeWidth="0.6"
            />
            {/* Stylus needle highlight */}
            <line
              x1="0"
              y1="9"
              x2="0"
              y2="12.5"
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeLinecap="round"
            />
          </g>

          {/* Gimbal Bearing Pivot Base */}
          <circle
            cx="13"
            cy="12"
            r="6.5"
            fill="#1e293b"
            stroke="#64748b"
            strokeWidth="1"
            filter="url(#tonearmShadow)"
          />
          <circle
            cx="13"
            cy="12"
            r="3.5"
            fill="#334155"
            stroke="#94a3b8"
            strokeWidth="0.75"
          />
          <circle
            cx="13"
            cy="12"
            r="1.3"
            fill="#e2e8f0"
          />

          {/* Upper Counterweight / Adjustment Screw */}
          <rect
            x="11"
            y="2"
            width="4"
            height="4.5"
            rx="1"
            fill="#475569"
            stroke="#64748b"
            strokeWidth="0.5"
          />
        </svg>
      </motion.div>
    </div>
  )
}
