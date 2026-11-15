import React, { useId } from 'react'
import { motion } from 'framer-motion'

/**
 * Continuous Screen-Attached Notch Silhouette
 * Renders the complete mathematically continuous black vector silhouette:
 * - Outward curved bezel ears (concave fillets) with G1/C1 tangent continuity
 * - Straight vertical flanks
 * - Rounded bottom corners with cubic Bézier circular arc approximation
 * - Subpixel top-bleed extension to eliminate monitor-bezel light fringes
 * - Sculpted obsidian dark-glass internal sheen & feathered curved rim lighting
 * Resolution and DPI independent across all Windows display scaling configurations (100%-200%).
 */
export default function NotchSilhouette({
  width = 220,
  height = 40,
  earRadius = 12,
  bottomRadius = 20,
  topBleed = 2,
  className = '',
  animateWidth = false
}) {
  const uid = useId().replace(/:/g, '')
  const clipId = `milu-notch-clip-${uid}`
  const topMaskId = `milu-notch-topmask-${uid}`
  const topMaskGradId = `milu-notch-topmask-grad-${uid}`
  const domeGradId = `milu-notch-dome-${uid}`
  const bottomSheenId = `milu-notch-bottom-${uid}`
  const rimGradId = `milu-notch-rim-${uid}`

  const s = earRadius
  const W = width
  const H = height
  const Rb = bottomRadius
  const totalW = W + 2 * s
  const k = 0.55228475 // Exact cubic Bézier circle constant

  // Ear control offsets
  const c1 = s * k
  const c2 = s * (1 - k)

  // Bottom corner control offsets
  const bk = Rb * k

  const path = `
    M 0 ${-topBleed}
    L 0 0
    C ${c1} 0, ${s} ${c2}, ${s} ${s}
    L ${s} ${H - Rb}
    C ${s} ${H - Rb + bk}, ${s + Rb - bk} ${H}, ${s + Rb} ${H}
    L ${s + W - Rb} ${H}
    C ${s + W - Rb + bk} ${H}, ${s + W} ${H - Rb + bk}, ${s + W} ${H - Rb}
    L ${s + W} ${s}
    C ${s + W} ${c2}, ${totalW - c1} 0, ${totalW} 0
    L ${totalW} ${-topBleed}
    Z
  `.replace(/\s+/g, ' ').trim()

  const PathComponent = animateWidth ? motion.path : 'path'
  const SvgComponent = animateWidth ? motion.svg : 'svg'

  const pathTransition = animateWidth
    ? {
        duration: 0.28,
        ease: [0.16, 1, 0.3, 1]
      }
    : undefined

  return (
    <SvgComponent
      aria-hidden="true"
      className={`absolute top-0 pointer-events-none select-none block ${className}`}
      initial={false}
      animate={animateWidth ? { width: `${totalW}px` } : undefined}
      transition={pathTransition}
      style={{
        left: -s,
        width: `${totalW}px`,
        height: `${H}px`,
        overflow: 'visible'
      }}
      viewBox={`0 0 ${totalW} ${H}`}
    >
      <defs>
        <clipPath id={clipId}>
          <PathComponent
            d={path}
            initial={false}
            animate={animateWidth ? { d: path } : undefined}
            transition={pathTransition}
          />
        </clipPath>

        {/* Fade out any specular effect at the top screen-attachment edge (y <= 2px) */}
        <linearGradient id={topMaskGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#000000" />
          <stop offset="6%" stopColor="#000000" />
          <stop offset="22%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>

        <mask id={topMaskId}>
          <rect x="0" y={-topBleed} width="100%" height={H + topBleed} fill={`url(#${topMaskGradId})`} />
        </mask>

        {/* Ultra-restrained glossy obsidian dome highlight */}
        <linearGradient id={domeGradId} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.038)" />
          <stop offset="38%" stopColor="rgba(255, 255, 255, 0.010)" />
          <stop offset="70%" stopColor="rgba(255, 255, 255, 0)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
        </linearGradient>

        {/* Soft bottom interior glass depth reflection */}
        <linearGradient id={bottomSheenId} x1="0.5" y1="1" x2="0.5" y2="0">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.032)" />
          <stop offset="14%" stopColor="rgba(255, 255, 255, 0.008)" />
          <stop offset="30%" stopColor="rgba(255, 255, 255, 0)" />
        </linearGradient>

        {/* Delicate inner glass edge rim along curves */}
        <linearGradient id={rimGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0)" />
          <stop offset="28%" stopColor="rgba(255, 255, 255, 0.025)" />
          <stop offset="78%" stopColor="rgba(255, 255, 255, 0.055)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0.08)" />
        </linearGradient>
      </defs>

      {/* Pure Black Base Silhouette */}
      <PathComponent
        d={path}
        initial={false}
        animate={animateWidth ? { d: path } : undefined}
        transition={pathTransition}
        fill="#000000"
        stroke="none"
        shapeRendering="geometricPrecision"
      />

      {/* Dark-Glass Glossy Surface Overlays (Strictly Clipped Inside Silhouette) */}
      <g clipPath={`url(#${clipId})`} mask={`url(#${topMaskId})`}>
        {/* Subtle upper gloss sheen */}
        <PathComponent
          d={path}
          initial={false}
          animate={animateWidth ? { d: path } : undefined}
          transition={pathTransition}
          fill={`url(#${domeGradId})`}
          shapeRendering="geometricPrecision"
        />

        {/* Subtle lower depth reflection */}
        <PathComponent
          d={path}
          initial={false}
          animate={animateWidth ? { d: path } : undefined}
          transition={pathTransition}
          fill={`url(#${bottomSheenId})`}
          shapeRendering="geometricPrecision"
        />

        {/* 0.7px inner glass bevel following exact notch ears and rounded bottom */}
        <PathComponent
          d={path}
          initial={false}
          animate={animateWidth ? { d: path } : undefined}
          transition={pathTransition}
          fill="none"
          stroke={`url(#${rimGradId})`}
          strokeWidth="1.4"
          shapeRendering="geometricPrecision"
        />
      </g>
    </SvgComponent>
  )
}

