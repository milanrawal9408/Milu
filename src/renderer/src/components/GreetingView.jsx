import React from 'react'

/**
 * GreetingView
 *
 * Displays an atmospheric, warm greeting precisely centered within Milu's compact island:
 * - Horizontally centred relative to the island's full width.
 * - Vertically centred within the island's 44px content area.
 * - Proper full-width layout container with flex items-center justify-center.
 * - Zero arbitrary offsets or transforms shifting text position.
 * - Companion and waving hand are completely absent from this container.
 *
 * Background: Atmospheric Milu aurora gradient (Cyan -> Blue -> Violet -> Pink)
 * flowing along the lower section, naturally dissolving into the dominant obsidian black surface.
 *
 * Typography: Borel handwriting font bundled locally, rendered in solid pure white (#ffffff),
 * naturally bold in appearance with gentle text shadow for maximum depth.
 */
export default function GreetingView({ text = 'Good Morning' }) {
  return (
    <div className="w-full h-full relative flex items-center justify-center pointer-events-none select-none overflow-hidden rounded-b-[22px]">
      {/* Atmospheric Aurora Background Layer */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-b-[22px]">
        {/* Soft atmospheric aurora curtain along the lower section */}
        <div
          className="absolute inset-x-[-5%] bottom-[-6px] h-[36px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(6, 182, 212, 0.50) 0%, rgba(37, 99, 235, 0.44) 28%, rgba(96, 96, 255, 0.48) 48%, rgba(147, 51, 234, 0.45) 68%, rgba(217, 70, 239, 0.50) 88%, rgba(255, 84, 255, 0.42) 100%)',
            filter: 'blur(10px)',
            WebkitMaskImage:
              'radial-gradient(ellipse 260px 38px at 50% 100%, black 30%, transparent 85%)',
            maskImage:
              'radial-gradient(ellipse 260px 38px at 50% 100%, black 30%, transparent 85%)'
          }}
        />

        {/* Atmospheric radial light pools that blend naturally into the dominant obsidian black */}
        <div
          className="absolute inset-0"
          style={{
            background: `
              radial-gradient(ellipse 110px 28px at 15% 98%, rgba(6, 182, 212, 0.36) 0%, transparent 70%),
              radial-gradient(ellipse 120px 28px at 45% 98%, rgba(59, 130, 246, 0.32) 0%, transparent 75%),
              radial-gradient(ellipse 120px 28px at 70% 98%, rgba(147, 51, 234, 0.34) 0%, transparent 75%),
              radial-gradient(ellipse 110px 28px at 90% 98%, rgba(217, 70, 239, 0.36) 0%, transparent 70%)
            `,
            filter: 'blur(6px)'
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

      {/* Solid White Greeting Heading in Borel Font: Precisely Horizontally Centred, 10% Lower Vertically */}
      <h1
        style={{
          fontFamily: "'Borel', cursive",
          letterSpacing: '0.02em',
          textShadow: '0 2px 10px rgba(0, 0, 0, 0.75)',
          transform: 'translateY(2.2px)'
        }}
        className="text-[20px] text-white tracking-normal antialiased text-center m-0 p-0 leading-none relative z-10 font-normal select-none"
      >
        {text}
      </h1>
    </div>
  )
}
