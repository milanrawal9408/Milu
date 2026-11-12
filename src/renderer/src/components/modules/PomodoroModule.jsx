import React, { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { Play, Pause, RotateCcw, Coffee, Flame, CheckCircle2 } from 'lucide-react'

const MODES = {
  focus: { label: 'Focus', defaultSeconds: 25 * 60, color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30' },
  shortBreak: { label: 'Short Break', defaultSeconds: 5 * 60, color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30' },
  longBreak: { label: 'Long Break', defaultSeconds: 15 * 60, color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/30' }
}

export default function PomodoroModule() {
  const [mode, setMode] = useState('focus')
  const [secondsLeft, setSecondsLeft] = useState(MODES.focus.defaultSeconds)
  const [isRunning, setIsRunning] = useState(false)
  const [completedSessions, setCompletedSessions] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_pomodoro_completed')
      return saved ? parseInt(saved, 10) : 1
    } catch {
      return 1
    }
  })

  const timerRef = useRef(null)

  useEffect(() => {
    if (isRunning) {
      timerRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            // Timer finished
            setIsRunning(false)
            if (mode === 'focus') {
              setCompletedSessions((c) => {
                const next = c + 1
                try {
                  localStorage.setItem('milu_pomodoro_completed', next.toString())
                } catch (e) {}
                return next
              })
              setMode('shortBreak')
              return MODES.shortBreak.defaultSeconds
            } else {
              setMode('focus')
              return MODES.focus.defaultSeconds
            }
          }
          return prev - 1
        })
      }, 1000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [isRunning, mode])

  const switchMode = (newMode) => {
    setIsRunning(false)
    setMode(newMode)
    setSecondsLeft(MODES[newMode].defaultSeconds)
  }

  const toggleTimer = (e) => {
    e.stopPropagation()
    setIsRunning((prev) => !prev)
  }

  const resetTimer = (e) => {
    e.stopPropagation()
    setIsRunning(false)
    setSecondsLeft(MODES[mode].defaultSeconds)
  }

  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60
  const formattedTime = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  const totalSeconds = MODES[mode].defaultSeconds
  const progress = ((totalSeconds - secondsLeft) / totalSeconds) * 100

  return (
    <div className="w-full h-full flex items-center justify-between px-4 py-1 select-none">
      {/* Left: Mode Switcher & Session Dots */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-lg border border-white/10">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              switchMode('focus')
            }}
            className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors flex items-center gap-1 ${
              mode === 'focus' ? 'bg-amber-500/20 text-amber-300 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Flame className="w-2.5 h-2.5" />
            Focus
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              switchMode('shortBreak')
            }}
            className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors flex items-center gap-1 ${
              mode === 'shortBreak' ? 'bg-emerald-500/20 text-emerald-300 font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Coffee className="w-2.5 h-2.5" />
            Break
          </button>
        </div>

        {/* Completed Sessions Dots */}
        <div className="flex items-center gap-1.5 px-0.5">
          <span className="text-[9px] text-slate-400 font-mono">Cycle:</span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4].map((dot) => {
              const filled = (completedSessions % 4 || 4) >= dot
              return (
                <div
                  key={dot}
                  className={`w-2 h-2 rounded-full transition-colors ${
                    filled ? 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]' : 'bg-white/10'
                  }`}
                />
              )
            })}
          </div>
          <span className="text-[9px] text-amber-300/80 font-mono">#{completedSessions}</span>
        </div>
      </div>

      {/* Center: Big Digital Clock & Progress Bar */}
      <div className="flex flex-col items-center">
        <div className="text-2xl font-bold font-mono tracking-tight text-white drop-shadow-md">
          {formattedTime}
        </div>
        <div className="w-24 h-1 bg-white/10 rounded-full overflow-hidden mt-1">
          <motion.div
            className={`h-full ${mode === 'focus' ? 'bg-amber-400' : 'bg-emerald-400'}`}
            style={{ width: `${progress}%` }}
            transition={{ ease: 'linear', duration: 0.3 }}
          />
        </div>
      </div>

      {/* Right: Controls (Start / Pause & Reset) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={resetTimer}
          title="Reset Timer"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleTimer}
          title={isRunning ? 'Pause' : 'Start'}
          className={`px-3 py-1.5 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all shadow-md ${
            isRunning
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
              : 'bg-white text-black hover:scale-105 active:scale-95 shadow-white/15'
          }`}
        >
          {isRunning ? (
            <>
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}

