import React from 'react'
import { motion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  Music2,
  Timer,
  CheckSquare,
  Droplets,
  FolderDown,
  Settings
} from 'lucide-react'

export const MODULES = [
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'todo', label: 'Tasks', icon: CheckSquare },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'shelf', label: 'Shelf', icon: FolderDown }
]

export default function IslandNavBar({
  activeModule,
  onSelectModule,
  onPrevModule,
  onNextModule,
  isSettingsOpen,
  onToggleSettings
}) {
  return (
    <nav
      aria-label="Island Module Navigation"
      className="w-full h-8 px-3 flex items-center justify-between border-t border-white/[0.08] bg-black/80 backdrop-blur-md rounded-b-[29px] relative z-20 select-none"
    >
      {/* Navigation Controls: Chevron Prev + Module Icons + Chevron Next */}
      <div className="flex items-center gap-0.5">
        {/* Previous Module Chevron */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onPrevModule()
          }}
          title="Previous module (Left arrow)"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        {/* Module Icon Buttons with animated active pill indicator */}
        <div className="flex items-center gap-1 px-1">
          {MODULES.map((mod) => {
            const Icon = mod.icon
            const isActive = !isSettingsOpen && activeModule === mod.id

            return (
              <button
                key={mod.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectModule(mod.id)
                }}
                title={mod.label}
                aria-label={mod.label}
                aria-selected={isActive}
                className="relative px-2 py-1 rounded-md text-xs font-medium transition-colors flex items-center justify-center group cursor-pointer pointer-events-auto"
              >
                {/* Active Indicator Pill */}
                {isActive && (
                  <motion.div
                    layoutId="active-module-pill"
                    transition={{
                      type: 'spring',
                      stiffness: 450,
                      damping: 32
                    }}
                    className="absolute inset-0 bg-white/15 rounded-md border border-white/20 shadow-sm pointer-events-none"
                  />
                )}

                {/* Module Icon */}
                <Icon
                  className={`w-3.5 h-3.5 relative z-10 transition-colors ${
                    isActive
                      ? 'text-cyan-300 drop-shadow-[0_0_6px_rgba(56,189,248,0.6)]'
                      : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                />
              </button>
            )
          })}
        </div>

        {/* Next Module Chevron */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onNextModule()
          }}
          title="Next module (Right arrow)"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right Side: Divider + Settings Trigger */}
      <div className="flex items-center gap-1.5">
        <div className="w-[1px] h-3.5 bg-white/10" />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onToggleSettings()
          }}
          title={isSettingsOpen ? 'Back to modules' : 'Settings & Customization'}
          className={`relative p-1.5 rounded-md transition-colors pointer-events-auto cursor-pointer ${
            isSettingsOpen
              ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Settings className={`w-3.5 h-3.5 transition-transform duration-300 ${isSettingsOpen ? 'rotate-90' : ''}`} />
        </button>
      </div>
    </nav>
  )
}
