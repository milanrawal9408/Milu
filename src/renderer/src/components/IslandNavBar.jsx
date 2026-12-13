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
  ArrowLeftRight,
  ClipboardList,
  Activity,
  CloudSun,
  CalendarDays,
  Bell,
  Settings
} from 'lucide-react'

export const MODULES = [
  { id: 'music', label: 'Music', icon: Music2 },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'todo', label: 'Tasks', icon: CheckSquare },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'shelf', label: 'Shelf', icon: FolderDown },
  { id: 'converter', label: 'Converter', icon: ArrowLeftRight },
  { id: 'clipboard', label: 'Clipboard', icon: ClipboardList },
  { id: 'system', label: 'System', icon: Activity },
  { id: 'weather', label: 'Weather', icon: CloudSun },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Bell }
]

export default function IslandNavBar({
  activeModule,
  visibleModules = MODULES,
  onSelectModule,
  onPrevModule,
  onNextModule,
  isSettingsOpen,
  onToggleSettings,
  unreadNotificationsCount = 0,
  eyeColor = '#38bdf8'
}) {
  const navModules = Array.isArray(visibleModules) && visibleModules.length > 0 ? visibleModules : MODULES
  const hasMultipleModules = navModules.length > 1

  return (
    <nav
      aria-label="Island Module Navigation"
      data-testid="island-navbar"
      className="w-full h-8 px-5 grid grid-cols-[1fr_auto_1fr] items-center border-t border-white/[0.07] bg-black/85 backdrop-blur-md rounded-b-[29px] relative z-20 select-none"
    >
      {/* Left Spacer Column: mirrors right column so center navigation stays mathematically centered */}
      <div aria-hidden="true" />

      {/* Center Column: Independently Centered Main Navigation */}
      <div
        data-testid="navbar-main-group"
        className="justify-self-center flex items-center gap-1.5"
      >
        {/* Previous Module Chevron (subtly less prominent than module icons) */}
        <button
          type="button"
          data-testid="navbar-prev-btn"
          disabled={!hasMultipleModules}
          onClick={(e) => {
            e.stopPropagation()
            onPrevModule()
          }}
          onMouseDown={(e) => e.stopPropagation()}
          title="Previous module (Left arrow)"
          aria-label="Previous module"
          className="w-7 h-[26px] rounded-xl flex items-center justify-center text-[#7C828E] hover:text-[#D4D8E0] hover:bg-white/[0.06] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default active:scale-95 transition-all duration-150 pointer-events-auto cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5 stroke-[1.75] pointer-events-none" />
        </button>

        {/* Module Icon Buttons with integrated floating dock active state */}
        <div
          data-testid="navbar-modules-group"
          className="flex items-center gap-1.5"
        >
          {navModules.map((mod) => {
            const Icon = mod.icon
            const isActive = !isSettingsOpen && activeModule === mod.id

            return (
              <motion.button
                key={mod.id}
                type="button"
                data-testid={`navbar-module-${mod.id}`}
                data-active={isActive ? 'true' : 'false'}
                whileTap={{ scale: 0.94 }}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectModule(mod.id)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                title={mod.label}
                aria-label={mod.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-9 h-[26px] rounded-xl flex items-center justify-center transition-colors duration-150 group cursor-pointer pointer-events-auto ${
                  isActive ? '' : 'hover:bg-white/[0.06]'
                }`}
              >
                {/* Soft, borderless translucent dock indicator */}
                {isActive && (
                  <motion.div
                    layoutId="active-module-pill"
                    transition={{
                      type: 'spring',
                      stiffness: 460,
                      damping: 34
                    }}
                    style={{ backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.11)' }}
                    className="absolute inset-0 rounded-xl pointer-events-none flex items-end justify-center pb-[1.5px]"
                  >
                    <span
                      style={{ backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.78)' }}
                      className="w-3 h-[1.5px] rounded-full"
                    />
                  </motion.div>
                )}

                {/* Module Icon */}
                <Icon
                  style={
                    isActive
                      ? {
                          color: 'var(--milu-accent, #7dd3fc)',
                          filter: 'drop-shadow(0 0 4px rgba(var(--milu-accent-rgb, 56, 189, 248), 0.28))'
                        }
                      : undefined
                  }
                  className={`w-4 h-4 stroke-[1.85] relative z-10 pointer-events-none transition-colors duration-150 ${
                    isActive ? '' : 'text-[#B0B5BF] group-hover:text-[#E5E7EB]'
                  }`}
                />

                {/* Subtle Companion-colored unread indicator dot for Notifications */}
                {mod.id === 'notifications' && unreadNotificationsCount > 0 && !isActive && (
                  <span
                    data-testid="navbar-notifications-unread-dot"
                    className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full pointer-events-none transition-transform"
                    style={{
                      backgroundColor: eyeColor || '#38bdf8',
                      boxShadow: `0 0 5px ${eyeColor || '#38bdf8'}`
                    }}
                  />
                )}
              </motion.button>
            )
          })}
        </div>

        {/* Next Module Chevron */}
        <button
          type="button"
          data-testid="navbar-next-btn"
          disabled={!hasMultipleModules}
          onClick={(e) => {
            e.stopPropagation()
            onNextModule()
          }}
          onMouseDown={(e) => e.stopPropagation()}
          title="Next module (Right arrow)"
          aria-label="Next module"
          className="w-7 h-[26px] rounded-xl flex items-center justify-center text-[#7C828E] hover:text-[#D4D8E0] hover:bg-white/[0.06] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-default active:scale-95 transition-all duration-150 pointer-events-auto cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5 stroke-[1.75] pointer-events-none" />
        </button>
      </div>

      {/* Right Column: Subtle Divider + Settings Trigger (does not shift centered navigation) */}
      <div
        data-testid="navbar-settings-group"
        className="justify-self-end flex items-center gap-2.5"
      >
        <div
          aria-hidden="true"
          className="w-[1px] h-3.5 bg-white/[0.09] shrink-0"
        />

        <motion.button
          type="button"
          data-testid="navbar-settings-btn"
          data-active={isSettingsOpen ? 'true' : 'false'}
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation()
            onToggleSettings()
          }}
          onMouseDown={(e) => e.stopPropagation()}
          title={isSettingsOpen ? 'Focus Milu Settings' : 'Open Milu Settings'}
          aria-label="Settings"
          aria-pressed={isSettingsOpen}
          style={
            isSettingsOpen
              ? {
                  backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.11)',
                  color: 'var(--milu-accent, #7dd3fc)'
                }
              : undefined
          }
          className={`relative w-8 h-[26px] rounded-xl flex items-center justify-center transition-colors duration-150 pointer-events-auto cursor-pointer ${
            isSettingsOpen ? '' : 'text-[#A8AEB8] hover:text-[#E5E7EB] hover:bg-white/[0.06]'
          }`}
        >
          <Settings
            className={`w-[15px] h-[15px] stroke-[1.85] pointer-events-none transition-transform duration-300 ${
              isSettingsOpen ? 'rotate-90' : ''
            }`}
          />
        </motion.button>
      </div>
    </nav>
  )
}
