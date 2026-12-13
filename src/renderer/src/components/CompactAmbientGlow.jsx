import React from 'react'
import { motion } from 'framer-motion'

/**
 * CompactAmbientGlow
 * Renders a dense, continuous, smoothly blended liquid gradient flowing
 * beneath the dark glass surface of Milu's compact notch (220×40px):
 *
 * - Upper region: almost entirely pure obsidian black.
 * - Lower-left: deep cyan and blue (#06b6d4, #0ea5e9, #2563eb).
 * - Lower-centre: electric blue and violet (rgb(96, 96, 255), #4f46e5, #8b5cf6).
 * - Lower-right: violet and soft magenta/pink (#9333ea, #d946ef, rgb(255, 84, 255)).
 * - ABSOLUTELY NO LINES: zero SVG strokes, zero filaments, zero stripes.
 * - Organic motion via GPU-composited CSS keyframes (drifting radial color fields).
 * - Upper dome smooth vertical dissolve via CSS mask-image (keeps eyes crisp on black).
 * - Pauses animations when expanded (`milu-paused`).
 * - Completely unmounts when `enabled === false`, leaving static dark-glass hairline.
 */
export default function CompactAmbientGlow({
  isNavigationOpen = false,
  enabled = true,
  bottomRadius = 22
}) {
  return (
    <motion.div
      initial={false}
      animate={{
        opacity: isNavigationOpen ? 0 : 1
      }}
      transition={{
        duration: 0.2,
        ease: [0.16, 1, 0.3, 1]
      }}
      className={`absolute inset-0 w-full h-full pointer-events-none overflow-hidden select-none ${
        isNavigationOpen ? 'milu-paused' : ''
      }`}
      style={{
        zIndex: 5,
        borderBottomLeftRadius: `${bottomRadius}px`,
        borderBottomRightRadius: `${bottomRadius}px`
      }}
    >
      {enabled ? (
        <div
          className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden"
          style={{
            borderBottomLeftRadius: `${bottomRadius}px`,
            borderBottomRightRadius: `${bottomRadius}px`
          }}
        >
          {/* Organic Animated Mask Shaper (Gentle undulation, curved crests & eye dip, zero lines) */}
          <div className="milu-organic-mask-shaper">
            {/* Base Flowing Color Field (Cyan -> Electric Blue -> Violet -> Soft Pink) */}
            <div className="milu-liquid-field-base" />

            {/* Shifting Deep Cyan & Blue Light Pool (Left / Center) */}
            <div className="milu-liquid-light-left" />

            {/* Shifting Electric Blue & Violet Light Pool (Center) */}
            <div className="milu-liquid-light-center" />

            {/* Shifting Violet & Soft Magenta / Pink Light Pool (Right) */}
            <div className="milu-liquid-light-right" />
          </div>
        </div>
      ) : (
        /* Aurora Disabled State: Subtle static dark-glass bottom hairline reflection */
        <div className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-300">
          <div
            className="absolute inset-x-5 bottom-0 h-[1px] pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 25%, rgba(226, 232, 240, 0.13) 50%, rgba(255, 255, 255, 0.08) 75%, transparent 100%)'
            }}
          />
          <div
            className="absolute inset-x-8 bottom-0 h-[6.6px] pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse 88px 6.6px at 50% 100%, rgba(255, 255, 255, 0.035) 0%, transparent 100%)'
            }}
          />
        </div>
      )}
    </motion.div>
  )
}
