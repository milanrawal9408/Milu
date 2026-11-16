import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Droplets, Plus, Minus, RotateCcw, Sparkles } from 'lucide-react'

const GLASS_ML = 250
const TARGET_GLASSES = 8
const TARGET_ML = TARGET_GLASSES * GLASS_ML

export default function WaterModule() {
  const [glasses, setGlasses] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_water_count')
      return saved ? parseInt(saved, 10) : 4
    } catch {
      return 4
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('milu_water_count', glasses.toString())
    } catch (e) {
      console.error('Failed to save water count:', e)
    }
  }, [glasses])

  const addGlass = (e) => {
    e.stopPropagation()
    setGlasses((g) => Math.min(12, g + 1))
  }

  const removeGlass = (e) => {
    e.stopPropagation()
    setGlasses((g) => Math.max(0, g - 1))
  }

  const resetCount = (e) => {
    e.stopPropagation()
    setGlasses(0)
  }

  const currentMl = glasses * GLASS_ML
  const percent = Math.min(100, Math.round((currentMl / TARGET_ML) * 100))
  const isGoalReached = glasses >= TARGET_GLASSES

  return (
    <div className="w-full h-full flex items-center justify-between px-4 py-1 select-none pointer-events-auto">
      {/* Left: Water Flask / Gauge Graphic */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-16 rounded-xl bg-black/60 border border-cyan-500/30 p-1 flex flex-col justify-end relative overflow-hidden shadow-inner shrink-0">
          {/* Animated Water Fill */}
          <motion.div
            className="w-full bg-gradient-to-t from-cyan-600 via-sky-500 to-cyan-400 rounded-b-lg relative overflow-hidden"
            initial={false}
            animate={{ height: `${percent}%` }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          >
            {/* Wave crest */}
            <div className="absolute top-0 inset-x-0 h-1 bg-white/40 blur-[0.5px]" />
          </motion.div>

          {/* Flask markings */}
          <div className="absolute inset-y-1.5 right-1 w-1 flex flex-col justify-between py-1 pointer-events-none opacity-40">
            <div className="w-1 h-[1px] bg-white" />
            <div className="w-1.5 h-[1px] bg-white" />
            <div className="w-1 h-[1px] bg-white" />
            <div className="w-1.5 h-[1px] bg-white" />
          </div>
        </div>

        {/* Text Stats */}
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-bold text-white font-mono">
              {currentMl}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              / {TARGET_ML} ml
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-cyan-300 font-medium mt-0.5">
            <Droplets className="w-3 h-3 text-cyan-400" />
            <span>
              {glasses} of {TARGET_GLASSES} glasses
            </span>
          </div>

          {isGoalReached && (
            <span className="text-[9px] text-emerald-400 flex items-center gap-1 mt-0.5 font-semibold">
              <Sparkles className="w-2.5 h-2.5" />
              Daily goal achieved!
            </span>
          )}
        </div>
      </div>

      {/* Right: Quick + / - and Reset Buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={resetCount}
          title="Reset to 0"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-1.5 bg-white/5 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={removeGlass}
            disabled={glasses === 0}
            title="Remove 250ml"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 disabled:hover:bg-white/10 text-white flex items-center justify-center transition-all active:scale-95 pointer-events-auto cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={addGlass}
            title="Drink 250ml (1 glass)"
            className="px-2.5 h-7 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-semibold text-xs flex items-center gap-1 shadow-md shadow-cyan-500/25 transition-all active:scale-95 pointer-events-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>250ml</span>
          </button>
        </div>
      </div>
    </div>
  )
}

