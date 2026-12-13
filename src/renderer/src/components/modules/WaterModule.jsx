import React, { useState, useEffect, useRef, useId } from 'react'
import { motion } from 'framer-motion'
import {
  Droplets,
  Plus,
  Minus,
  Undo2,
  ChevronDown,
  SlidersHorizontal,
  RotateCcw,
  X
} from 'lucide-react'
import { getTodayDateString } from '../../utils/taskDates.js'
import {
  loadWaterState,
  saveWaterState,
  normalizeWaterStateForDay,
  computeWaterMetrics,
  sanitizeGoalMl,
  sanitizeQuickAddMl,
  QUICK_ADD_PRESETS,
  GOAL_PRESETS,
  MIN_QUICK_ADD_ML,
  MAX_QUICK_ADD_ML,
  MIN_GOAL_ML,
  MAX_GOAL_ML,
  MAX_DAILY_INTAKE_ML,
  MAX_UNDO_HISTORY
} from '../../utils/waterStorage.js'

const GLASS_EMPTY_Y = 90
const GLASS_MIN_VISIBLE_Y = 83
const GLASS_FULL_Y = 17

function HydrationGlass({ clampedPercent, intakeMl, isGoalReached }) {
  const rawId = useId()
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '')
  const clipId = `milu-water-clip-${uid}`
  const liquidGradId = `milu-water-liquid-${uid}`
  const glassGradId = `milu-water-glass-${uid}`
  const sheenGradId = `milu-water-sheen-${uid}`

  // Map 0..100% progress accurately to liquid surface Y coordinate
  const fillRatio = Math.max(0, Math.min(1, clampedPercent / 100))
  const liquidTopY =
    intakeMl <= 0
      ? GLASS_EMPTY_Y
      : Number((GLASS_MIN_VISIBLE_Y - fillRatio * (GLASS_MIN_VISIBLE_Y - GLASS_FULL_Y)).toFixed(2))

  return (
    <div className="relative w-[78px] h-[98px] shrink-0 flex items-center justify-center">
      {/* Subtle ambient depth glow behind the vessel */}
      <div
        className="absolute inset-x-1 inset-y-2 rounded-full blur-xl pointer-events-none transition-all duration-700"
        style={{
          background: isGoalReached
            ? 'radial-gradient(circle, rgba(45, 212, 191, 0.34) 0%, rgba(14, 165, 233, 0.14) 55%, transparent 100%)'
            : intakeMl > 0
              ? 'radial-gradient(circle, rgba(56, 189, 248, 0.24) 0%, rgba(2, 132, 199, 0.08) 60%, transparent 100%)'
              : 'radial-gradient(circle, rgba(148, 163, 184, 0.07) 0%, transparent 70%)',
          opacity: isGoalReached ? 1 : intakeMl > 0 ? 0.85 : 0.6
        }}
      />

      <svg
        width="76"
        height="96"
        viewBox="0 0 76 96"
        className="relative z-10 overflow-visible select-none"
        aria-hidden="true"
      >
        <defs>
          {/* Tapered tumbler interior cavity */}
          <clipPath id={clipId}>
            <path d="M 13.5 11.5 L 62.5 11.5 L 57.5 81.5 Q 57 86.5 51.5 86.5 L 24.5 86.5 Q 19 86.5 18.5 81.5 Z" />
          </clipPath>

          {/* Subtle dark glass cavity backdrop */}
          <linearGradient id={glassGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#111722" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#070A0F" stopOpacity="0.96" />
          </linearGradient>

          {/* Restrained cyan/blue water body gradient (gently warms toward teal when goal reached) */}
          <linearGradient id={liquidGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isGoalReached ? '#5EEAD4' : '#38BDF8'} />
            <stop offset="38%" stopColor={isGoalReached ? '#22D3EE' : '#0EA5E9'} />
            <stop offset="100%" stopColor={isGoalReached ? '#0284C7' : '#0369A1'} />
          </linearGradient>

          {/* Delicate left-side glass specular highlight */}
          <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Glass interior backdrop */}
        <path
          d="M 13.5 11.5 L 62.5 11.5 L 57.5 81.5 Q 57 86.5 51.5 86.5 L 24.5 86.5 Q 19 86.5 18.5 81.5 Z"
          fill={`url(#${glassGradId})`}
        />

        {/* Clipped animated liquid + seamless dual-wave surface */}
        <g clipPath={`url(#${clipId})`}>
          <motion.g
            initial={false}
            animate={{ y: liquidTopY }}
            transition={{ type: 'spring', stiffness: 130, damping: 21, mass: 0.9 }}
          >
            {/* Secondary back wave (counter-phase, softer translucency) */}
            <g className="milu-water-wave-back">
              <path
                d="M 0 3.8 Q 19 6.8 38 3.8 T 76 3.8 Q 95 6.8 114 3.8 T 152 3.8 L 152 108 L 0 108 Z"
                fill={isGoalReached ? 'rgba(94, 234, 212, 0.38)' : 'rgba(56, 189, 248, 0.38)'}
              />
            </g>

            {/* Primary front wave + subtle meniscus highlight */}
            <g className="milu-water-wave-front">
              <path
                d="M 0 3.4 Q 19 -0.2 38 3.4 T 76 3.4 Q 95 -0.2 114 3.4 T 152 3.4 L 152 108 L 0 108 Z"
                fill={`url(#${liquidGradId})`}
                fillOpacity="0.95"
              />
              <path
                d="M 0 3.4 Q 19 -0.2 38 3.4 T 76 3.4 Q 95 -0.2 114 3.4 T 152 3.4"
                fill="none"
                stroke={isGoalReached ? 'rgba(204, 251, 241, 0.78)' : 'rgba(224, 242, 254, 0.72)'}
                strokeWidth="1.25"
              />
            </g>
          </motion.g>

          {/* Left specular reflection overlay inside glass */}
          <path
            d="M 15 13 L 22.5 13 L 25.5 83.5 L 20.5 83.5 Z"
            fill={`url(#${sheenGradId})`}
            pointerEvents="none"
          />

          {/* Subtle bottom glass base refraction */}
          <path
            d="M 21 82.5 L 55 82.5 L 53.5 86.5 L 22.5 86.5 Z"
            fill="rgba(255, 255, 255, 0.08)"
            pointerEvents="none"
          />
        </g>

        {/* Etched minimal level ticks along right glass wall (75%, 50%, 25%) */}
        <g stroke="rgba(255, 255, 255, 0.24)" strokeWidth="1" strokeLinecap="round" pointerEvents="none">
          <line x1="54.5" y1="33.5" x2="58.5" y2="33.5" />
          <line x1="52.5" y1="50" x2="57.5" y2="50" />
          <line x1="52.5" y1="66.5" x2="56.5" y2="66.5" />
        </g>

        {/* Outer sculpted glass tumbler silhouette */}
        <path
          d="M 11.5 10.5 L 16.8 82.5 Q 17.5 89 24.5 89 L 51.5 89 Q 58.5 89 59.2 82.5 L 64.5 10.5"
          fill="none"
          stroke={isGoalReached ? 'rgba(94, 234, 212, 0.46)' : 'rgba(255, 255, 255, 0.2)'}
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-colors duration-500"
        />

        {/* Top 3D glass rim ellipse */}
        <ellipse
          cx="38"
          cy="10.5"
          rx="26.5"
          ry="3.1"
          fill="rgba(255, 255, 255, 0.03)"
          stroke={isGoalReached ? 'rgba(94, 234, 212, 0.52)' : 'rgba(255, 255, 255, 0.26)'}
          strokeWidth="1.25"
          className="transition-colors duration-500"
        />
      </svg>
    </div>
  )
}

export default function WaterModule() {
  const [waterState, setWaterState] = useState(() => loadWaterState())

  // Contextual popover: 'amount' | 'goal' | null
  const [activePopover, setActivePopover] = useState(null)

  // Local input states for contextual popovers
  const [customAmountInput, setCustomAmountInput] = useState('')
  const [amountError, setAmountError] = useState('')

  const [customGoalInput, setCustomGoalInput] = useState('')
  const [goalError, setGoalError] = useState('')

  const amountInputRef = useRef(null)
  const goalInputRef = useRef(null)

  // Centralized synchronous state update + persistence + local-day guard
  const updateWaterState = (updater) => {
    setWaterState((prev) => {
      const currentDayState = normalizeWaterStateForDay(prev, getTodayDateString())
      const next = typeof updater === 'function' ? updater(currentDayState) : updater
      saveWaterState(next)
      return next
    })
  }

  // Keep local calendar day fresh while Milu stays open across midnight
  useEffect(() => {
    const checkDayRollover = () => {
      const today = getTodayDateString()
      setWaterState((prev) => {
        if (prev.date === today) return prev
        const rolled = normalizeWaterStateForDay(prev, today)
        saveWaterState(rolled)
        return rolled
      })
    }

    const intervalId = setInterval(checkDayRollover, 30000)
    window.addEventListener('focus', checkDayRollover)
    document.addEventListener('visibilitychange', checkDayRollover)

    return () => {
      clearInterval(intervalId)
      window.removeEventListener('focus', checkDayRollover)
      document.removeEventListener('visibilitychange', checkDayRollover)
    }
  }, [])

  // Close active popover on Escape without collapsing Milu's expanded island
  useEffect(() => {
    if (!activePopover) return
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setActivePopover(null)
        setAmountError('')
        setGoalError('')
      }
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [activePopover])

  const openAmountPopover = (e) => {
    e.stopPropagation()
    if (activePopover === 'amount') {
      setActivePopover(null)
      setAmountError('')
      return
    }
    setCustomAmountInput(
      QUICK_ADD_PRESETS.includes(waterState.quickAddMl) ? '' : String(waterState.quickAddMl)
    )
    setAmountError('')
    setActivePopover('amount')
  }

  const openGoalPopover = (e) => {
    e.stopPropagation()
    if (activePopover === 'goal') {
      setActivePopover(null)
      setGoalError('')
      return
    }
    setCustomGoalInput(String(waterState.goalMl))
    setGoalError('')
    setActivePopover('goal')
  }

  const closePopover = (e) => {
    if (e) e.stopPropagation()
    setActivePopover(null)
    setAmountError('')
    setGoalError('')
  }

  const handleAddWater = (e) => {
    e.stopPropagation()
    updateWaterState((curr) => {
      const nextIntake = Math.min(MAX_DAILY_INTAKE_ML, curr.intakeMl + curr.quickAddMl)
      const actualAdded = nextIntake - curr.intakeMl
      if (actualAdded <= 0) return curr
      return {
        ...curr,
        intakeMl: nextIntake,
        history: [...curr.history.slice(-(MAX_UNDO_HISTORY - 1)), actualAdded]
      }
    })
  }

  const handleDecrementWater = (e) => {
    e.stopPropagation()
    updateWaterState((curr) => {
      if (curr.intakeMl <= 0) return curr
      const nextIntake = Math.max(0, curr.intakeMl - curr.quickAddMl)
      return {
        ...curr,
        intakeMl: nextIntake,
        history: nextIntake === 0 ? [] : curr.history
      }
    })
  }

  const handleUndoLastAddition = (e) => {
    e.stopPropagation()
    updateWaterState((curr) => {
      if (curr.history.length === 0 || curr.intakeMl <= 0) return curr
      const lastAdded = curr.history[curr.history.length - 1]
      const nextIntake = Math.max(0, curr.intakeMl - lastAdded)
      const nextHistory = nextIntake === 0 ? [] : curr.history.slice(0, -1)
      return {
        ...curr,
        intakeMl: nextIntake,
        history: nextHistory
      }
    })
  }

  const handleSelectQuickAddPreset = (amount, e) => {
    e.stopPropagation()
    const valid = sanitizeQuickAddMl(amount, waterState.quickAddMl)
    updateWaterState((curr) => ({ ...curr, quickAddMl: valid }))
    setAmountError('')
    setActivePopover(null)
  }

  const handleApplyCustomAmount = (e) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    const trimmed = customAmountInput.trim()
    const parsed = /^\d+$/.test(trimmed) ? parseInt(trimmed, 10) : NaN
    if (!Number.isFinite(parsed) || parsed < MIN_QUICK_ADD_ML || parsed > MAX_QUICK_ADD_ML) {
      setAmountError(`Enter ${MIN_QUICK_ADD_ML}–${MAX_QUICK_ADD_ML} ml`)
      return
    }
    updateWaterState((curr) => ({ ...curr, quickAddMl: parsed }))
    setAmountError('')
    setActivePopover(null)
  }

  const handleSelectGoalPreset = (goal, e) => {
    e.stopPropagation()
    const valid = sanitizeGoalMl(goal, waterState.goalMl)
    updateWaterState((curr) => ({ ...curr, goalMl: valid }))
    setGoalError('')
    setActivePopover(null)
  }

  const handleApplyCustomGoal = (e) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    const trimmed = customGoalInput.trim()
    const parsed = /^\d+$/.test(trimmed) ? parseInt(trimmed, 10) : NaN
    if (!Number.isFinite(parsed) || parsed < MIN_GOAL_ML || parsed > MAX_GOAL_ML) {
      setGoalError(`Enter ${MIN_GOAL_ML}–${MAX_GOAL_ML} ml`)
      return
    }
    updateWaterState((curr) => ({ ...curr, goalMl: parsed }))
    setGoalError('')
    setActivePopover(null)
  }

  const handleResetToday = (e) => {
    e.stopPropagation()
    updateWaterState((curr) => ({
      ...curr,
      intakeMl: 0,
      history: []
    }))
    setGoalError('')
    setActivePopover(null)
  }

  const { intakeMl, goalMl, quickAddMl, history } = waterState
  const {
    percent,
    clampedPercent,
    isGoalReached,
    remainingMl,
    exceededMl,
    glassesLabel
  } = computeWaterMetrics(intakeMl, goalMl)

  const canDecrement = intakeMl > 0
  const canUndo = history.length > 0 && intakeMl > 0
  const lastAddedMl = canUndo ? history[history.length - 1] : null

  return (
    <div
      className="relative w-full h-full flex flex-col justify-between py-0.5 px-1.5 select-none text-[#E5E7EB] pointer-events-auto"
      data-testid="water-module"
    >
      {/* Top Header Strip */}
      <div className="w-full h-[18px] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[#A1A1AA] leading-none">
            Water
          </span>

          {isGoalReached && (
            <motion.span
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              data-testid="water-goal-reached-badge"
              className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-full bg-teal-400/10 border border-teal-400/25 text-[9.5px] font-medium text-teal-300 leading-none"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-teal-300 shadow-[0_0_6px_rgba(94,234,212,0.85)]" />
              Goal reached
            </motion.span>
          )}
        </div>

        <button
          type="button"
          data-testid="water-goal-btn"
          onClick={openGoalPopover}
          onMouseDown={(e) => e.stopPropagation()}
          title="Configure daily goal"
          aria-expanded={activePopover === 'goal'}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors cursor-pointer pointer-events-auto ${
            activePopover === 'goal'
              ? 'bg-sky-500/20 text-sky-300 border border-sky-400/35'
              : 'text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/[0.08] border border-transparent'
          }`}
        >
          <SlidersHorizontal className="w-2.5 h-2.5 pointer-events-none" />
          <span>Goal</span>
        </button>
      </div>

      {/* Main Content Area: Left Hero Glass + Right Progress & Controls */}
      <div className="flex-1 min-h-0 flex items-center gap-5 px-1">
        {/* Left: Sculpted Glass Vessel */}
        <HydrationGlass
          clampedPercent={clampedPercent}
          intakeMl={intakeMl}
          isGoalReached={isGoalReached}
        />

        {/* Right: Structured Hierarchy & Balanced Controls */}
        <div className="flex-1 min-w-0 h-[96px] flex flex-col justify-between py-0.5">
          {/* Primary Intake Readout & Progress Percentage */}
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline min-w-0">
              <span
                data-testid="water-intake-value"
                className="text-[25px] font-semibold tracking-tight text-[#E5E7EB] tabular-nums leading-none"
              >
                {intakeMl}
              </span>
              <span
                data-testid="water-goal-value"
                className="text-[12px] font-medium text-[#A1A1AA] tabular-nums ml-1.5 truncate"
              >
                / {goalMl} ml
              </span>
            </div>

            <span
              data-testid="water-percent-value"
              className={`text-[13px] font-semibold tabular-nums leading-none shrink-0 transition-colors duration-300 ${
                isGoalReached
                  ? 'text-teal-300'
                  : intakeMl > 0
                    ? 'text-sky-300'
                    : 'text-[#9CA3AF]'
              }`}
            >
              {percent}%
            </span>
          </div>

          {/* Precision Progress Track + Secondary Glass Count */}
          <div className="w-full">
            <div className="w-full h-[4px] rounded-full bg-white/[0.08] overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${
                  isGoalReached
                    ? 'bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-300'
                    : 'bg-gradient-to-r from-sky-600 via-sky-400 to-cyan-300'
                }`}
                initial={false}
                animate={{ width: `${clampedPercent}%` }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A1AA] min-w-0">
                <Droplets className="w-3 h-3 text-sky-400/90 shrink-0 pointer-events-none" />
                <span data-testid="water-glasses-label" className="truncate">
                  {glassesLabel}
                </span>
              </div>

              <span
                data-testid="water-status-note"
                className={`text-[10.5px] font-medium tabular-nums shrink-0 ${
                  exceededMl > 0
                    ? 'text-sky-300/90'
                    : isGoalReached
                      ? 'text-teal-300/90'
                      : 'text-[#9CA3AF]'
                }`}
              >
                {exceededMl > 0
                  ? `+${exceededMl} ml over`
                  : isGoalReached
                    ? 'Target met'
                    : `${remainingMl} ml left`}
              </span>
            </div>
          </div>

          {/* Controls Row: Split Quick-Add Button + Decrement + Undo */}
          <div className="flex items-center justify-between gap-2">
            {/* Primary Quick-Add Split Control */}
            <div className="inline-flex items-center rounded-xl shadow-[0_2px_10px_rgba(14,165,233,0.16)]">
              <button
                type="button"
                data-testid="water-add-btn"
                onClick={handleAddWater}
                onMouseDown={(e) => e.stopPropagation()}
                title={`Add ${quickAddMl} ml`}
                className="h-[30px] pl-3 pr-2.5 rounded-l-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-[#050A12] font-semibold text-[11.5px] tabular-nums flex items-center gap-1.5 transition-all cursor-pointer pointer-events-auto"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.6] pointer-events-none" />
                <span>{quickAddMl} ml</span>
              </button>

              <button
                type="button"
                data-testid="water-amount-trigger"
                onClick={openAmountPopover}
                onMouseDown={(e) => e.stopPropagation()}
                title="Change quick-add amount"
                aria-expanded={activePopover === 'amount'}
                className={`h-[30px] w-[26px] rounded-r-xl border-l border-[#050A12]/15 text-[#050A12] flex items-center justify-center transition-all cursor-pointer pointer-events-auto ${
                  activePopover === 'amount'
                    ? 'bg-sky-300'
                    : 'bg-sky-400/90 hover:bg-sky-300 active:scale-[0.98]'
                }`}
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 stroke-[2.4] pointer-events-none transition-transform duration-200 ${
                    activePopover === 'amount' ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>

            {/* Secondary Controls: Decrement & Undo */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="water-decrement-btn"
                onClick={handleDecrementWater}
                onMouseDown={(e) => e.stopPropagation()}
                disabled={!canDecrement}
                title={`Remove ${quickAddMl} ml`}
                className="h-[30px] w-[32px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[#E5E7EB] disabled:opacity-35 disabled:hover:bg-white/[0.06] disabled:cursor-not-allowed flex items-center justify-center transition-all active:scale-95 cursor-pointer pointer-events-auto"
              >
                <Minus className="w-3.5 h-3.5 pointer-events-none" />
              </button>

              <button
                type="button"
                data-testid="water-undo-btn"
                onClick={handleUndoLastAddition}
                onMouseDown={(e) => e.stopPropagation()}
                disabled={!canUndo}
                title={lastAddedMl ? `Undo last +${lastAddedMl} ml` : 'Nothing to undo'}
                className="h-[30px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[#D4D4D8] hover:text-white disabled:opacity-35 disabled:hover:bg-white/[0.06] disabled:hover:text-[#D4D4D8] disabled:cursor-not-allowed flex items-center gap-1.5 text-[11px] font-medium transition-all active:scale-95 cursor-pointer pointer-events-auto"
              >
                <Undo2 className="w-3 h-3 pointer-events-none" />
                <span>Undo</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Click-outside backdrop when a contextual popover is open */}
      {activePopover && (
        <div
          className="absolute inset-0 z-30"
          onClick={closePopover}
          onMouseDown={(e) => e.stopPropagation()}
        />
      )}

      {/* Contextual Popover 1: Quick-Add Amount Selector */}
      {activePopover === 'amount' && (
        <div
          data-testid="water-amount-popover"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute right-1 top-[22px] z-40 w-[268px] rounded-xl bg-[#14151A] border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.8)] py-2 px-2.5 pointer-events-auto"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-semibold tracking-[0.14em] uppercase text-[#A1A1AA]">
              Quick-add amount
            </span>
            <button
              type="button"
              onClick={closePopover}
              title="Close"
              className="p-0.5 rounded text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/10 transition-colors cursor-pointer pointer-events-auto"
            >
              <X className="w-3 h-3 pointer-events-none" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {QUICK_ADD_PRESETS.map((preset) => {
              const isSelected = quickAddMl === preset
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`water-preset-${preset}`}
                  onClick={(e) => handleSelectQuickAddPreset(preset, e)}
                  className={`h-[26px] rounded-lg text-[11px] font-medium tabular-nums border transition-colors cursor-pointer pointer-events-auto ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-white/[0.05] border-white/10 text-[#D4D4D8] hover:bg-white/[0.11] hover:text-white'
                  }`}
                >
                  {preset} ml
                </button>
              )
            })}
          </div>

          <form noValidate onSubmit={handleApplyCustomAmount} className="mt-2 flex items-center gap-1.5">
            <input
              ref={amountInputRef}
              type="number"
              inputMode="numeric"
              min={MIN_QUICK_ADD_ML}
              max={MAX_QUICK_ADD_ML}
              value={customAmountInput}
              onChange={(e) => {
                setCustomAmountInput(e.target.value)
                if (amountError) setAmountError('')
              }}
              placeholder={`Custom (${MIN_QUICK_ADD_ML}–${MAX_QUICK_ADD_ML} ml)`}
              data-testid="water-custom-amount-input"
              className="flex-1 min-w-0 h-[26px] px-2 rounded-lg bg-black/60 border border-white/15 focus:border-sky-400/60 focus:outline-none text-[11px] text-[#E5E7EB] placeholder:text-[#7A7A80] tabular-nums"
            />
            <button
              type="submit"
              data-testid="water-custom-amount-apply"
              className="h-[26px] px-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#050A12] text-[11px] font-semibold transition-colors cursor-pointer pointer-events-auto shrink-0"
            >
              Set
            </button>
          </form>

          {amountError && (
            <p data-testid="water-amount-error" className="mt-1 text-[10px] text-rose-300">
              {amountError}
            </p>
          )}
        </div>
      )}

      {/* Contextual Popover 2: Daily Goal Settings */}
      {activePopover === 'goal' && (
        <div
          data-testid="water-goal-popover"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute right-1 top-[22px] z-40 w-[274px] rounded-xl bg-[#14151A] border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.8)] py-2 px-2.5 pointer-events-auto"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-semibold tracking-[0.14em] uppercase text-[#A1A1AA]">
              Daily goal
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="water-reset-today-btn"
                onClick={handleResetToday}
                disabled={intakeMl === 0}
                title="Reset today's intake to 0 ml"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-medium text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer pointer-events-auto"
              >
                <RotateCcw className="w-2.5 h-2.5 pointer-events-none" />
                <span>Reset today</span>
              </button>
              <button
                type="button"
                onClick={closePopover}
                title="Close"
                className="p-0.5 rounded text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/10 transition-colors cursor-pointer pointer-events-auto"
              >
                <X className="w-3 h-3 pointer-events-none" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {GOAL_PRESETS.map((preset) => {
              const isSelected = goalMl === preset
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`water-goal-preset-${preset}`}
                  onClick={(e) => handleSelectGoalPreset(preset, e)}
                  className={`h-[26px] rounded-lg text-[10.5px] font-medium tabular-nums border transition-colors cursor-pointer pointer-events-auto ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-white/[0.05] border-white/10 text-[#D4D4D8] hover:bg-white/[0.11] hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              )
            })}
          </div>

          <form noValidate onSubmit={handleApplyCustomGoal} className="mt-2 flex items-center gap-1.5">
            <input
              ref={goalInputRef}
              type="number"
              inputMode="numeric"
              min={MIN_GOAL_ML}
              max={MAX_GOAL_ML}
              value={customGoalInput}
              onChange={(e) => {
                setCustomGoalInput(e.target.value)
                if (goalError) setGoalError('')
              }}
              placeholder={`Custom (${MIN_GOAL_ML}–${MAX_GOAL_ML} ml)`}
              data-testid="water-custom-goal-input"
              className="flex-1 min-w-0 h-[26px] px-2 rounded-lg bg-black/60 border border-white/15 focus:border-sky-400/60 focus:outline-none text-[11px] text-[#E5E7EB] placeholder:text-[#7A7A80] tabular-nums"
            />
            <button
              type="submit"
              data-testid="water-custom-goal-apply"
              className="h-[26px] px-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#050A12] text-[11px] font-semibold transition-colors cursor-pointer pointer-events-auto shrink-0"
            >
              Save
            </button>
          </form>

          {goalError && (
            <p data-testid="water-goal-error" className="mt-1 text-[10px] text-rose-300">
              {goalError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
