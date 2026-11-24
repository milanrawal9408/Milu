import React, { useState } from 'react'
import {
  Sparkles,
  ArrowLeft,
  Pin,
  Minus,
  X,
  Palette,
  Eye,
  RotateCcw,
  CheckCircle2,
  ShieldCheck,
  Mic2,
  Languages
} from 'lucide-react'
import CompanionEyes, { isValidHex } from './CompanionEyes.jsx'

const DEFAULT_EYE_COLOR = '#38bdf8'

const EYE_COLOR_PRESETS = [
  { name: 'Milu Cyan', hex: '#38bdf8' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Violet', hex: '#a855f7' },
  { name: 'Rose', hex: '#f43f5e' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Moonlight', hex: '#e2e8f0' }
]

export default function SettingsView({
  eyeColor,
  setEyeColor,
  hexInput,
  handleHexInputChange,
  handleResetEyeColor,
  appearanceMode,
  setAppearanceMode,
  auroraEnabled,
  setAuroraEnabled,
  isPinned,
  handleTogglePin,
  handleMinimize,
  handleClose,
  onCloseSettings,
  appInfo
}) {
  const [activeTab, setActiveTab] = useState('appearance') // 'appearance' | 'notifications' | 'system'

  const [ignoreSnippingTool, setIgnoreSnippingTool] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_ignore_snipping_tool')
      if (stored !== null) return stored === 'true'
    } catch {}
    return true
  })

  const [hideDuringSnipping, setHideDuringSnipping] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_hide_during_snipping')
      if (stored !== null) return stored === 'true'
    } catch {}
    return true
  })

  const [excludeFromCapture, setExcludeFromCapture] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_exclude_from_capture')
      if (stored !== null) return stored === 'true'
    } catch {}
    return false
  })

  const [showIdleLyrics, setShowIdleLyrics] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_show_idle_lyrics')
      if (stored !== null) return stored === 'true'
    } catch {}
    return true
  })

  const [romanizeLyrics, setRomanizeLyrics] = useState(() => {
    try {
      const stored = localStorage.getItem('milu_romanize_lyrics')
      if (stored !== null) return stored === 'true'
    } catch {}
    return true
  })

  const handleToggleShowIdleLyrics = (e) => {
    e?.stopPropagation()
    const nextVal = !showIdleLyrics
    setShowIdleLyrics(nextVal)
    try {
      localStorage.setItem('milu_show_idle_lyrics', String(nextVal))
      window.api?.settings?.update?.({ showIdleLyrics: nextVal })
    } catch {}
  }

  const handleToggleRomanizeLyrics = (e) => {
    e?.stopPropagation()
    const nextVal = !romanizeLyrics
    setRomanizeLyrics(nextVal)
    try {
      localStorage.setItem('milu_romanize_lyrics', String(nextVal))
      window.api?.settings?.update?.({ romanizeLyrics: nextVal })
    } catch {}
  }

  const handleToggleSnippingTool = (e) => {
    e?.stopPropagation()
    const nextVal = !ignoreSnippingTool
    setIgnoreSnippingTool(nextVal)
    try {
      localStorage.setItem('milu_ignore_snipping_tool', String(nextVal))
      window.api?.settings?.update?.({ ignoreSnippingTool: nextVal })
    } catch {}
  }

  const handleToggleHideDuringSnipping = (e) => {
    e?.stopPropagation()
    const nextVal = !hideDuringSnipping
    setHideDuringSnipping(nextVal)
    try {
      localStorage.setItem('milu_hide_during_snipping', String(nextVal))
      window.api?.settings?.update?.({ hideDuringSnipping: nextVal })
      window.api?.window?.setHideDuringSnipping?.(nextVal)
    } catch {}
  }

  const handleToggleExcludeFromCapture = (e) => {
    e?.stopPropagation()
    const nextVal = !excludeFromCapture
    setExcludeFromCapture(nextVal)
    try {
      localStorage.setItem('milu_exclude_from_capture', String(nextVal))
      window.api?.settings?.update?.({ excludeFromCapture: nextVal })
      window.api?.window?.setContentProtection?.(nextVal)
    } catch {}
  }

  return (
    <div className="w-full h-full flex flex-col min-h-0 select-none text-white pointer-events-auto">
      {/* Header: Back Button + Title + Tabs + Window Controls */}
      <div className="shrink-0 flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onCloseSettings()
            }}
            title="Back to modules"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>

          <span className="text-xs font-semibold text-white tracking-wide">
            Settings
          </span>

          <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-lg border border-white/10 ml-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setActiveTab('appearance')
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors pointer-events-auto cursor-pointer ${
                activeTab === 'appearance'
                  ? 'bg-indigo-500/30 text-indigo-300 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Appearance
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setActiveTab('notifications')
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors pointer-events-auto cursor-pointer ${
                activeTab === 'notifications'
                  ? 'bg-indigo-500/30 text-indigo-300 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Notifications
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setActiveTab('system')
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors pointer-events-auto cursor-pointer ${
                activeTab === 'system'
                  ? 'bg-indigo-500/30 text-indigo-300 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              System
            </button>
          </div>
        </div>

        {/* Window controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTogglePin}
            title={isPinned ? 'Always on Top (Enabled)' : 'Always on Top (Disabled)'}
            className={`p-1 rounded-md transition-colors pointer-events-auto cursor-pointer ${
              isPinned
                ? 'bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/30'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Pin className="w-3 h-3 rotate-45" />
          </button>
          <button
            type="button"
            onClick={handleMinimize}
            title="Minimize"
            className="p-1 rounded-md text-slate-400 hover:bg-white/10 hover:text-white transition-colors pointer-events-auto cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            title="Close"
            className="p-1 rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 transition-colors pointer-events-auto cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Tab Content: strictly bounded in flex-1 min-h-0 so cards never overlap the bottom nav dock */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-0.5 custom-scrollbar">
        {activeTab === 'appearance' ? (
          <div className="space-y-1.5">
            {/* Live Companion Status & Presets Row */}
            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex items-center gap-2">
                <div className="w-12 h-6 rounded-md bg-black border border-white/20 flex items-center justify-center shrink-0 overflow-hidden px-1">
                  <CompanionEyes isAwake={true} color={eyeColor} />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-semibold text-slate-200">
                    Companion Eye Color
                  </span>
                  <span className="text-[8px] text-slate-400 font-mono uppercase">
                    {eyeColor}
                  </span>
                </div>
              </div>

              {/* Eye Color Presets */}
              <div className="flex items-center gap-1">
                {EYE_COLOR_PRESETS.map((preset) => {
                  const isSelected = eyeColor.toLowerCase() === preset.hex.toLowerCase()
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setEyeColor(preset.hex)
                      }}
                      title={preset.name}
                      className={`w-4 h-4 rounded-full transition-transform pointer-events-auto cursor-pointer ${
                        isSelected ? 'ring-2 ring-white scale-110' : 'hover:scale-105'
                      }`}
                      style={{
                        backgroundColor: preset.hex,
                        boxShadow: isSelected ? `0 0 6px ${preset.hex}` : 'none'
                      }}
                    />
                  )
                })}

                {/* Reset to default */}
                {eyeColor !== DEFAULT_EYE_COLOR && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleResetEyeColor()
                    }}
                    title="Reset to default cyan"
                    className="p-1 rounded text-slate-400 hover:text-white pointer-events-auto cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Custom HEX & Native Picker + Glow Selector */}
            <div className="grid grid-cols-2 gap-2">
              {/* Custom Picker */}
              <div className="flex items-center gap-1.5 bg-white/[0.03] p-1 rounded-lg border border-white/5">
                <label className="relative cursor-pointer flex items-center gap-1 px-1 py-0.5 rounded bg-black/40 border border-white/10 hover:border-white/25 pointer-events-auto">
                  <span
                    className="w-3 h-3 rounded shadow-sm border border-white/20"
                    style={{ backgroundColor: eyeColor }}
                  />
                  <span className="text-[9px] text-slate-300 font-medium">Pick</span>
                  <input
                    type="color"
                    value={isValidHex(eyeColor) ? (eyeColor.startsWith('#') ? eyeColor : `#${eyeColor}`) : DEFAULT_EYE_COLOR}
                    onChange={(e) => setEyeColor(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full pointer-events-auto"
                  />
                </label>

                <div className="flex-1 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/40 border border-white/10">
                  <span className="text-[9px] text-slate-500 font-mono">#</span>
                  <input
                    type="text"
                    value={hexInput.replace('#', '')}
                    onChange={handleHexInputChange}
                    onClick={(e) => e.stopPropagation()}
                    maxLength={7}
                    placeholder="38bdf8"
                    className="w-full bg-transparent text-[9px] font-mono text-white focus:outline-none uppercase pointer-events-auto select-text"
                  />
                  {isValidHex(hexInput) && (
                    <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                  )}
                </div>
              </div>

              {/* Notch Glow Mode (Option A vs B) */}
              <div className="flex items-center gap-1 bg-white/[0.03] p-1 rounded-lg border border-white/5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setAppearanceMode('subtle')
                  }}
                  className={`flex-1 py-0.5 px-1 rounded text-[9px] font-medium text-center transition-colors pointer-events-auto cursor-pointer ${
                    appearanceMode === 'subtle'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Subtle Glow
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setAppearanceMode('gradient')
                  }}
                  className={`flex-1 py-0.5 px-1 rounded text-[9px] font-medium text-center transition-colors pointer-events-auto cursor-pointer ${
                    appearanceMode === 'gradient'
                      ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Gradient
                </button>
              </div>
            </div>

            {/* Optional Ambient Aurora Lighting Toggle */}
            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex items-center gap-2 min-w-0">
                {/* Live Mini Preview Thumbnail */}
                <div className="w-6 h-6 rounded-md bg-black border border-white/20 relative overflow-hidden shrink-0 flex items-end justify-center">
                  {auroraEnabled ? (
                    <div
                      className="w-full h-3.5 transition-opacity duration-200"
                      style={{
                        background:
                          'radial-gradient(circle at 20% 100%, rgba(6,182,212,0.85), transparent 68%), radial-gradient(circle at 50% 100%, rgba(37,99,235,0.85), transparent 68%), radial-gradient(circle at 80% 100%, rgba(168,85,247,0.85), transparent 68%)'
                      }}
                    />
                  ) : (
                    <div className="w-4 h-[1px] mb-0.5 rounded-full bg-white/25" />
                  )}
                </div>

                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                    Ambient Aurora Lighting
                  </span>
                  <span className="text-[8px] text-slate-400 truncate leading-tight">
                    Animated cyan-to-violet bottom glow on compact island
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={auroraEnabled}
                aria-label="Toggle Ambient Aurora Lighting"
                onClick={(e) => {
                  e.stopPropagation()
                  setAuroraEnabled((prev) => !prev)
                }}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  auroraEnabled
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    auroraEnabled
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1 rounded-md bg-white/5 text-slate-300 shrink-0">
                  <Mic2 className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                    Show live lyrics in idle pill
                  </span>
                  <span className="text-[8px] text-slate-400 truncate leading-tight">
                    Display synchronized song lyrics along the compact idle island
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showIdleLyrics}
                aria-label="Show live lyrics in idle pill"
                data-testid="toggle-show-idle-lyrics-view"
                onClick={handleToggleShowIdleLyrics}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  showIdleLyrics
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    showIdleLyrics
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>

            {/* Romanize Hindi/Punjabi lyrics (Hinglish) */}
            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <div className="p-1 rounded-md bg-white/5 text-slate-300 shrink-0">
                  <Languages className="w-3.5 h-3.5" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                    Romanize Hindi/Punjabi lyrics (Hinglish)
                  </span>
                  <span className="text-[8px] text-slate-400 truncate leading-tight">
                    Transliterate Devanagari & Gurmukhi lyrics to natural readable English characters
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={romanizeLyrics}
                aria-label="Romanize Hindi and Punjabi lyrics"
                data-testid="toggle-romanize-lyrics-view"
                onClick={handleToggleRomanizeLyrics}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  romanizeLyrics
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    romanizeLyrics
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>
          </div>
        ) : activeTab === 'notifications' ? (
          /* Notifications Tab */
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                  Ignore Snipping Tool alerts
                </span>
                <span className="text-[8.5px] text-slate-400 leading-tight mt-0.5">
                  Hides Windows screenshot toasts so they don't collide with Milu's Clipboard alerts.
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={ignoreSnippingTool}
                aria-label="Ignore Snipping Tool alerts"
                data-testid="toggle-ignore-snipping-tool-view"
                onClick={handleToggleSnippingTool}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  ignoreSnippingTool
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    ignoreSnippingTool
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                  Auto-hide during Snipping Tool
                </span>
                <span className="text-[8.5px] text-slate-400 leading-tight mt-0.5">
                  Temporarily hides Milu while snipping overlay is active so top bar is unobstructed.
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={hideDuringSnipping}
                aria-label="Auto-hide during Snipping Tool"
                data-testid="toggle-hide-during-snipping-view"
                onClick={handleToggleHideDuringSnipping}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  hideDuringSnipping
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    hideDuringSnipping
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>
          </div>
        ) : (
          /* System & Foundation Tab */
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex flex-col justify-between">
                <span className="text-[8px] text-slate-400">Foundation Architecture</span>
                <span className="font-medium text-slate-200">Continuous Screen-Attached</span>
              </div>

              <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex flex-col justify-between">
                <span className="text-[8px] text-slate-400">Display Detection</span>
                <span className="font-medium text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-2.5 h-2.5" /> Full-Screen Active
                </span>
              </div>

              <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex flex-col justify-between">
                <span className="text-[8px] text-slate-400">Compact Dimensions</span>
                <span className="font-mono text-slate-300">242 × 44 DIP</span>
              </div>

              <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex flex-col justify-between">
                <span className="text-[8px] text-slate-400">App Version</span>
                <span className="font-mono text-slate-300">Milu v{appInfo.version}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                  Exclude Milu from screenshots
                </span>
                <span className="text-[8.5px] text-slate-400 leading-tight mt-0.5">
                  Prevents Milu from appearing in screen recordings and captures via Content Protection.
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={excludeFromCapture}
                aria-label="Exclude Milu from screenshots"
                data-testid="toggle-exclude-from-capture-view"
                onClick={handleToggleExcludeFromCapture}
                className={`relative inline-flex items-center h-4 w-8 shrink-0 rounded-full border transition-colors duration-200 focus:outline-none pointer-events-auto cursor-pointer ${
                  excludeFromCapture
                    ? 'bg-cyan-500/30 border-cyan-400/50'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <span
                  className={`inline-block w-3 h-3 rounded-full shadow-sm transition-transform duration-200 ${
                    excludeFromCapture
                      ? 'translate-x-[17px] bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                      : 'translate-x-[2px] bg-slate-400'
                  }`}
                />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

