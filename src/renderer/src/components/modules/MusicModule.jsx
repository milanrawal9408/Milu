import React, { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Music2
} from 'lucide-react'

const PLAYLIST = [
  {
    id: 1,
    title: 'Midnight Echoes',
    artist: 'Milu Lo-Fi',
    duration: 184, // 3:04
    coverGradient: 'from-cyan-500/30 via-indigo-500/30 to-purple-500/30',
    accentColor: '#38bdf8'
  },
  {
    id: 2,
    title: 'Starlit Workspace',
    artist: 'Milu Ambient',
    duration: 215, // 3:35
    coverGradient: 'from-emerald-500/30 via-teal-500/30 to-cyan-500/30',
    accentColor: '#10b981'
  },
  {
    id: 3,
    title: 'Neon Rain Companion',
    artist: 'Chillhop Lab',
    duration: 162, // 2:42
    coverGradient: 'from-purple-500/30 via-pink-500/30 to-rose-500/30',
    accentColor: '#a855f7'
  }
]

function formatTime(seconds) {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

export default function MusicModule() {
  const [trackIndex, setTrackIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(42)
  const [isMuted, setIsMuted] = useState(false)

  const currentTrack = PLAYLIST[trackIndex]
  const timerRef = useRef(null)

  useEffect(() => {
    if (isPlaying) {
      timerRef.current = setInterval(() => {
        setCurrentTime((prev) => {
          if (prev >= currentTrack.duration) {
            setTrackIndex((i) => (i + 1) % PLAYLIST.length)
            return 0
          }
          return prev + 1
        })
      }, 1000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [isPlaying, currentTrack.duration])

  const togglePlay = (e) => {
    e.stopPropagation()
    setIsPlaying((prev) => !prev)
  }

  const handlePrev = (e) => {
    e.stopPropagation()
    setCurrentTime(0)
    setTrackIndex((i) => (i - 1 + PLAYLIST.length) % PLAYLIST.length)
  }

  const handleNext = (e) => {
    e.stopPropagation()
    setCurrentTime(0)
    setTrackIndex((i) => (i + 1) % PLAYLIST.length)
  }

  const handleSeek = (e) => {
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const percent = Math.max(0, Math.min(1, clickX / rect.width))
    setCurrentTime(Math.round(percent * currentTrack.duration))
  }

  const toggleMute = (e) => {
    e.stopPropagation()
    setIsMuted((prev) => !prev)
  }

  const progressPercent = (currentTime / currentTrack.duration) * 100

  return (
    <div className="w-full flex items-center justify-between px-2.5 select-none">
      {/* Left: Album Artwork + Equalizer + Metadata */}
      <div className="flex items-center gap-3">
        {/* Album Artwork */}
        <div
          className={`w-[52px] h-[52px] rounded-xl bg-gradient-to-tr ${currentTrack.coverGradient} border border-white/15 flex items-center justify-center relative overflow-hidden shadow-lg shrink-0`}
        >
          {/* Vinyl groove rings */}
          <div className="absolute inset-1 rounded-lg border border-white/10" />
          <div className="absolute inset-2.5 rounded-md border border-white/5" />

          {/* Equalizer animation when playing */}
          {isPlaying ? (
            <div className="flex items-end gap-0.5 h-5 z-10">
              {[0.4, 0.8, 0.6, 0.9, 0.5].map((delay, idx) => (
                <motion.div
                  key={idx}
                  className="w-1 bg-white rounded-full"
                  animate={{
                    height: ['3px', '16px', '6px', '14px', '3px']
                  }}
                  transition={{
                    repeat: Infinity,
                    duration: 1.1,
                    delay: delay,
                    ease: 'easeInOut'
                  }}
                />
              ))}
            </div>
          ) : (
            <Music2 className="w-5 h-5 text-white/70 relative z-10" />
          )}
        </div>

        {/* Track Details */}
        <div className="flex flex-col justify-center max-w-[130px]">
          <span className="text-xs font-semibold text-white truncate drop-shadow-sm leading-snug">
            {currentTrack.title}
          </span>
          <span className="text-[10px] text-slate-400 truncate leading-tight mt-0.5">
            {currentTrack.artist}
          </span>
          <span className="text-[9px] text-cyan-400 font-mono mt-1 flex items-center gap-1.5 leading-none">
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: currentTrack.accentColor }}
            />
            {isPlaying ? 'Playing' : 'Paused'}
          </span>
        </div>
      </div>

      {/* Right: Playback Controls & Scrubber */}
      <div className="flex flex-col justify-center items-end gap-1.5 flex-1 max-w-[195px] pl-2">
        {/* Button Row - Center-aligned with album artwork */}
        <div className="flex items-center gap-2">
          {/* Volume / Mute */}
          <button
            type="button"
            onClick={toggleMute}
            title={isMuted ? 'Unmute' : 'Mute'}
            className="p-1 rounded-md text-slate-400 hover:text-white transition-colors"
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Previous Track */}
          <button
            type="button"
            onClick={handlePrev}
            title="Previous Track"
            className="p-1 rounded-md text-slate-300 hover:text-white transition-colors"
          >
            <SkipBack className="w-3.5 h-3.5 fill-current" />
          </button>

          {/* Play / Pause Primary Button */}
          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? 'Pause' : 'Play'}
            className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-md shadow-white/20"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </button>

          {/* Next Track */}
          <button
            type="button"
            onClick={handleNext}
            title="Next Track"
            className="p-1 rounded-md text-slate-300 hover:text-white transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5 fill-current" />
          </button>
        </div>

        {/* Progress Bar & Timers */}
        <div className="w-full flex items-center gap-1.5 text-[9px] font-mono text-slate-400">
          <span className="w-6 text-right">{formatTime(currentTime)}</span>
          <div
            onClick={handleSeek}
            className="flex-1 h-1.5 bg-white/10 hover:bg-white/20 rounded-full cursor-pointer relative overflow-hidden transition-colors"
          >
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-indigo-400 rounded-full transition-all duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="w-6">{formatTime(currentTrack.duration)}</span>
        </div>
      </div>
    </div>
  )
}
