import React from 'react'

/**
 * NotificationPeekAurora
 * Matches the bottom aurora/appearance gradient on the hover-to-expand
 * Notification Peek (462px wide, rounded-b-[28.6px]) to Milu's idle state pill:
 *
 * - Exact 7 liquid color stops: Cyan (0%) -> Sky Blue (18%) -> Blue (36%) -> Electric Blue (52%) -> Violet (70%) -> Magenta (86%) -> Soft Pink (100%)
 * - 3 wide GPU-composited diffuse light pools across 462px (Cyan on left, Electric Blue in center, Magenta/Pink on right)
 * - Anchored strictly to the bottom edge (h-[34px], bottom-0 inset-x-0)
 * - Soft upward feathered fade into obsidian #000000 via mask-image
 * - Clipped inside rounded-b-[28.6px]
 * - Specular bottom curve reflection sheen
 * - When auroraEnabled is false, respects user's selected appearanceMode
 */
export default function NotificationPeekAurora({
  enabled = true,
  appearanceMode = 'subtle'
}) {
  if (!enabled) {
    if (appearanceMode === 'gradient') {
      return (
        <div className="absolute inset-0 pointer-events-none transition-opacity duration-300">
          <div className="absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(to_top,rgba(30,27,75,0.45),rgba(59,7,100,0.2)_50%,transparent)]" />
          <div className="absolute inset-x-3 bottom-0 h-[2px] blur-[0.5px] bg-[linear-gradient(to_right,transparent,rgba(103,232,249,0.85)_28%,rgba(96,165,250,0.9)_50%,rgba(192,132,252,0.85)_72%,transparent)]" />
          <div className="absolute inset-x-6 bottom-0 h-[10px] blur-md bg-[linear-gradient(to_right,transparent,rgba(34,211,238,0.35)_28%,rgba(99,102,241,0.45)_50%,rgba(168,85,247,0.4)_72%,transparent)]" />
        </div>
      )
    }

    // Default Subtle: static dark-glass bottom hairline reflection matching idle disabled state
    return (
      <div className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-300">
        <div
          className="absolute inset-x-8 bottom-0 h-[1px] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 25%, rgba(226, 232, 240, 0.13) 50%, rgba(255, 255, 255, 0.08) 75%, transparent 100%)'
          }}
        />
        <div
          className="absolute inset-x-12 bottom-0 h-[6.6px] pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 160px 6.6px at 50% 100%, rgba(255, 255, 255, 0.035) 0%, transparent 100%)'
          }}
        />
      </div>
    )
  }

  return (
    <div className="absolute inset-x-0 bottom-0 h-[34px] pointer-events-none overflow-hidden rounded-b-[28.6px] select-none">
      {/* Upward feathered mask shaper to fade into pure black */}
      <div className="milu-peek-aurora-mask">
        {/* Base Flowing Color Field spanning full 462px width */}
        <div className="milu-peek-aurora-base" />

        {/* Shifting Deep Cyan & Sky Blue Light Pool (Left) */}
        <div className="milu-peek-aurora-left" />

        {/* Shifting Electric Blue & Violet Light Pool (Center) */}
        <div className="milu-peek-aurora-center" />

        {/* Shifting Magenta & Soft Pink Light Pool (Right) */}
        <div className="milu-peek-aurora-right" />
      </div>

      {/* Specular Bottom Curve Sheen */}
      <div className="milu-peek-aurora-sheen" />
    </div>
  )
}
