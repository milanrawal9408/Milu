import React from 'react'
import { ArrowLeft, RotateCcw, Bell, Volume2, Sparkles, Flame, Coffee } from 'lucide-react'

export default function PomodoroSettingsView({
  settings,
  updateSettings,
  resetSettings,
  onClose
}) {
  const handleDurationChange = (key, delta, min, max) => {
    const current = settings[key] || min
    const next = Math.min(max, Math.max(min, current + delta))
    updateSettings({ [key]: next })
  }

  return (
    <div className="w-full h-full flex flex-col justify-between py-1 px-1 text-white select-none pointer-events-auto">
      {/* Header */}
      <div className="flex items-center justify-between pb-1 mb-1 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onClose()
            }}
            title="Back to timer"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-semibold text-white tracking-wide">
            Pomodoro Settings
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            resetSettings()
          }}
          title="Reset settings to defaults"
          className="text-[9px] text-slate-400 hover:text-white flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      {/* Two-Column Grid: Durations on Left, Toggles on Right */}
      <div className="flex-1 min-h-0 grid grid-cols-2 gap-2 text-[10px]">
        {/* Left Column: Durations */}
        <div className="flex flex-col justify-around bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
            Durations (minutes)
          </span>

          {/* Focus Duration */}
          <div className="flex items-center justify-between py-0.5">
            <span className="flex items-center gap-1 text-amber-300 font-medium text-[10px]">
              <Flame className="w-3 h-3 text-amber-400" />
              Focus:
            </span>
            <div className="flex items-center gap-1 bg-black/40 px-1 py-0.5 rounded border border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('focusDuration', -1, 1, 90)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                -
              </button>
              <span className="w-7 text-center font-mono font-bold text-white text-[11px]">
                {settings.focusDuration}m
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('focusDuration', 1, 1, 90)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                +
              </button>
            </div>
          </div>

          {/* Short Break Duration */}
          <div className="flex items-center justify-between py-0.5">
            <span className="flex items-center gap-1 text-emerald-300 font-medium text-[10px]">
              <Coffee className="w-3 h-3 text-emerald-400" />
              Short Break:
            </span>
            <div className="flex items-center gap-1 bg-black/40 px-1 py-0.5 rounded border border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('shortBreakDuration', -1, 1, 30)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                -
              </button>
              <span className="w-7 text-center font-mono font-bold text-white text-[11px]">
                {settings.shortBreakDuration}m
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('shortBreakDuration', 1, 1, 30)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                +
              </button>
            </div>
          </div>

          {/* Long Break Duration */}
          <div className="flex items-center justify-between py-0.5">
            <span className="flex items-center gap-1 text-cyan-300 font-medium text-[10px]">
              <Sparkles className="w-3 h-3 text-cyan-400" />
              Long Break:
            </span>
            <div className="flex items-center gap-1 bg-black/40 px-1 py-0.5 rounded border border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('longBreakDuration', -1, 1, 60)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                -
              </button>
              <span className="w-7 text-center font-mono font-bold text-white text-[11px]">
                {settings.longBreakDuration}m
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleDurationChange('longBreakDuration', 1, 1, 60)
                }}
                className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded text-xs"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Toggles */}
        <div className="flex flex-col justify-around bg-white/[0.03] p-1.5 rounded-lg border border-white/5">
          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
            Automation & Alerts
          </span>

          {/* Auto-start Breaks */}
          <label className="flex items-center justify-between cursor-pointer py-0.5 group">
            <span className="text-slate-300 text-[10px] group-hover:text-white transition-colors">
              Auto-start Breaks
            </span>
            <input
              type="checkbox"
              checked={settings.autoStartBreaks}
              onChange={(e) => updateSettings({ autoStartBreaks: e.target.checked })}
              className="sr-only"
            />
            <div
              className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition-colors ${
                settings.autoStartBreaks ? 'bg-amber-400' : 'bg-white/10'
              }`}
            >
              <div
                className={`bg-black w-2.5 h-2.5 rounded-full shadow-md transform transition-transform ${
                  settings.autoStartBreaks ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </div>
          </label>

          {/* Auto-start Focus */}
          <label className="flex items-center justify-between cursor-pointer py-0.5 group">
            <span className="text-slate-300 text-[10px] group-hover:text-white transition-colors">
              Auto-start Focus
            </span>
            <input
              type="checkbox"
              checked={settings.autoStartFocus}
              onChange={(e) => updateSettings({ autoStartFocus: e.target.checked })}
              className="sr-only"
            />
            <div
              className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition-colors ${
                settings.autoStartFocus ? 'bg-amber-400' : 'bg-white/10'
              }`}
            >
              <div
                className={`bg-black w-2.5 h-2.5 rounded-full shadow-md transform transition-transform ${
                  settings.autoStartFocus ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </div>
          </label>

          {/* Completion Notifications */}
          <label className="flex items-center justify-between cursor-pointer py-0.5 group">
            <span className="flex items-center gap-1 text-slate-300 text-[10px] group-hover:text-white transition-colors">
              <Bell className="w-2.5 h-2.5 text-slate-400" />
              Notifications
            </span>
            <input
              type="checkbox"
              checked={settings.notificationsEnabled}
              onChange={(e) => updateSettings({ notificationsEnabled: e.target.checked })}
              className="sr-only"
            />
            <div
              className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition-colors ${
                settings.notificationsEnabled ? 'bg-amber-400' : 'bg-white/10'
              }`}
            >
              <div
                className={`bg-black w-2.5 h-2.5 rounded-full shadow-md transform transition-transform ${
                  settings.notificationsEnabled ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </div>
          </label>

          {/* Completion Chime */}
          <label className="flex items-center justify-between cursor-pointer py-0.5 group">
            <span className="flex items-center gap-1 text-slate-300 text-[10px] group-hover:text-white transition-colors">
              <Volume2 className="w-2.5 h-2.5 text-slate-400" />
              Completion Chime
            </span>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
              className="sr-only"
            />
            <div
              className={`w-7 h-3.5 flex items-center rounded-full p-0.5 transition-colors ${
                settings.soundEnabled ? 'bg-amber-400' : 'bg-white/10'
              }`}
            >
              <div
                className={`bg-black w-2.5 h-2.5 rounded-full shadow-md transform transition-transform ${
                  settings.soundEnabled ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </div>
          </label>
        </div>
      </div>
    </div>
  )
}
