import React from 'react'
import { motion } from 'framer-motion'

/**
 * GreetingView
 *
 * Displays an atmospheric, warm greeting centered inside Milu's expanded black notch.
 *
 * Background: Continuous, atmospheric Milu aurora gradient (Cyan -> Blue -> Violet -> Pink)
 * flowing along the lower section, naturally dissolving into the dominant obsidian black surface.
 *
 * Typography: Borel handwriting font bundled locally, rendered in solid pure white (#ffffff),
 * naturally bold in appearance with gentle text shadow for maximum depth.
 */
export default function GreetingView({ text = 'Good Morning', isExiting = false }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none select-none px-6">
      {/* Expanded Atmospheric Aurora Background Layer */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-b-[29px]">
        {/* Soft atmospheric aurora curtain along the lower section */}
        <div
          className="absolute inset-x-[-5%] bottom-[-10px] h-[110px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(6, 182, 212, 0.46) 0%, rgba(37, 99, 235, 0.42) 28%, rgba(96, 96, 255, 0.45) 48%, rgba(147, 51, 234, 0.42) 68%, rgba(217, 70, 239, 0.46) 88%, rgba(255, 84, 255, 0.40) 100%)',
            filter: 'blur(28px)',
            WebkitMaskImage:
              'radial-gradient(ellipse 360px 105px at 50% 100%, black 30%, transparent 85%)',
            maskImage:
              'radial-gradient(ellipse 360px 105px at 50% 100%, black 30%, transparent 85%)'
          }}
        />

        {/* Atmospheric radial light pools that blend naturally into the dominant obsidian black */}
        <div
          className="absolute inset-0"
          style={{
            background: `
              radial-gradient(ellipse 170px 85px at 15% 98%, rgba(6, 182, 212, 0.36) 0%, transparent 70%),
              radial-gradient(ellipse 190px 90px at 45% 98%, rgba(59, 130, 246, 0.32) 0%, transparent 75%),
              radial-gradient(ellipse 190px 90px at 70% 98%, rgba(147, 51, 234, 0.34) 0%, transparent 75%),
              radial-gradient(ellipse 170px 85px at 90% 98%, rgba(217, 70, 239, 0.36) 0%, transparent 70%)
            `,
            filter: 'blur(12px)'
          }}
        />

        {/* Delicate bottom edge reflection matching Milu's ambient glow */}
        <div
          className="absolute inset-x-[10px] bottom-0 h-[1.5px]"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(6, 182, 212, 0.6) 15%, rgba(59, 130, 246, 0.7) 38%, rgba(147, 51, 234, 0.7) 68%, rgba(236, 72, 153, 0.6) 88%, transparent 100%)',
            filter: 'blur(0.5px)'
          }}
        />
      </div>

      {/* Solid White Greeting Heading in Borel Font */}
      <motion.h1
        initial={{ opacity: 0, y: 7, scale: 0.985 }}
        animate={{
          opacity: isExiting ? 0 : 1,
          y: isExiting ? -4 : 0,
          scale: isExiting ? 0.99 : 1
        }}
        transition={{
          duration: isExiting ? 0.22 : 0.36,
          ease: [0.16, 1, 0.3, 1]
        }}
        style={{
          fontFamily: "'Borel', cursive",
          letterSpacing: '0.02em',
          textShadow: '0 2px 14px rgba(0, 0, 0, 0.7)'
        }}
        className="text-[40px] text-white tracking-normal antialiased text-center m-0 p-0 leading-none relative z-10 font-normal"
      >
        {text}
      </motion.h1>
    </div>
  )
}
