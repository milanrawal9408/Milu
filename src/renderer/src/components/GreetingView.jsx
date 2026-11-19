import React from 'react'

/**
 * GreetingView
 *
 * Displays an atmospheric, warm greeting precisely centered within Milu's compact island:
 * - Horizontally centred relative to the island's full width.
 * - Shifted 10% lower vertically for comfortable, natural balance.
 * - Proper full-width layout container with flex items-center justify-center.
 * - Companion and waving hand are completely absent from this container.
 *
 * Background: Atmospheric Milu aurora gradient (Cyan -> Blue -> Violet -> Pink)
 * rendered seamlessly via CompactAmbientGlow along the lower section, matching the idle state.
 *
 * Typography: Borel handwriting font bundled locally, rendered in solid pure white (#ffffff),
 * naturally bold in appearance with gentle text shadow for maximum depth.
 */
export default function GreetingView({ text = 'Good Morning' }) {
  return (
    <div className="w-full h-full relative flex items-center justify-center translate-y-[10%] pointer-events-none select-none">
      {/* Solid White Greeting Heading in Borel Font: Horizontally Centred, Lowered Vertically */}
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
