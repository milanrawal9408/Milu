import React, { useRef, useState, useCallback, useEffect } from 'react'
import {
  Volume2,
  Volume1,
  VolumeX,
  Sun,
  Bluetooth,
  Headphones,
  Speaker,
  Mouse,
  Keyboard,
  Gamepad2,
  Smartphone,
  Wifi,
  WifiOff,
  Bell,
  MessageCircle,
  Globe,
  Send,
  Mail,
  Users,
  Hash,
  Music2,
  Monitor,
  Check,
  Copy,
  X
} from 'lucide-react'
import CompanionEyes from './CompanionEyes.jsx'

/**
 * HardwareHudPill
 *
 * Interactive, sleek hardware indicator & control pill styled in Milu's active Companion eye color:
 * 1. Volume HUD Mode: Clickable speaker/mute button, interactive horizontal slider, tabular-nums percentage (symmetric 12px gaps).
 * 2. Brightness HUD Mode: Sun icon, interactive horizontal slider, tabular-nums percentage (symmetric 12px gaps).
 * 3. Bluetooth Device Connected Mode: Companion on left, crisp device icon (no thumbnail frame), bold device name + Connected status, nothing on right.
 * 4. System Toggle Mode: Framed tile, vertically centered single-line title (no technical subtitles), Companion-colored ON/OFF pill badge.
 */
export default function HardwareHudPill({
  mode = 'volume', // 'volume' | 'brightness' | 'bluetooth' | 'system-toggle' | 'notification'
  data = {},
  eyeColor = '#A5B4FC',
  isExpanded,
  onVolumeChange,
  onToggleMute,
  onBrightnessChange,
  onInteractionStart,
  onInteractionEnd,
  onHoverChange,
  onDismiss,
  onOpenHistory,
  onActivate
}) {
  const sliderRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const isDraggingRef = useRef(false)
  isDraggingRef.current = isDragging

  const [isCopied, setIsCopied] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [iconError, setIconError] = useState(false)
  const [avatarError, setAvatarError] = useState(false)

  const isExpandedState = isExpanded !== undefined ? isExpanded : isHovered

  useEffect(() => {
    setIconError(false)
    setAvatarError(false)
  }, [data?.id, data?.iconDataUrl, data?.avatarDataUrl])

  const handleCopyOtp = async (e) => {
    e?.stopPropagation()
    const code = data.otpCode
    if (!code) return
    try {
      if (window.api?.notifications?.copyOtp) {
        await window.api.notifications.copyOtp(code)
      } else if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
      }
    } catch {}
    setIsCopied(true)
    setTimeout(() => {
      setIsCopied(false)
    }, 1800)
  }

  const propLevel = typeof data.level === 'number' ? data.level : 50
  const isMuted = Boolean(data.isMuted)

  // Local optimistic level for instantaneous 60fps/120fps slider response without IPC roundtrip delay
  const [optimisticLevel, setOptimisticLevel] = useState(propLevel)

  useEffect(() => {
    if (!isDraggingRef.current) {
      setOptimisticLevel(propLevel)
    }
  }, [propLevel])

  // Clear dragging on window blur or visibility loss (e.g. Snipping tool Win+Shift+S)
  useEffect(() => {
    const handleBlur = () => {
      if (isDraggingRef.current) {
        setIsDragging(false)
        onInteractionEnd?.()
      }
    }

    window.addEventListener('blur', handleBlur)
    document.addEventListener('visibilitychange', handleBlur)
    return () => {
      window.removeEventListener('blur', handleBlur)
      document.removeEventListener('visibilitychange', handleBlur)
    }
  }, [onInteractionEnd])

  // Compute slider percentage from pointer coordinates
  const computeLevelFromPointer = useCallback((clientX) => {
    if (!sliderRef.current) return 50
    const rect = sliderRef.current.getBoundingClientRect()
    if (rect.width <= 0) return 50
    const ratio = (clientX - rect.left) / rect.width
    return Math.round(Math.max(0, Math.min(100, ratio * 100)))
  }, [])

  // Pointer Down on slider track
  const handlePointerDown = (e) => {
    e.stopPropagation()
    setIsDragging(true)
    onInteractionStart?.()

    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {}

    const newLevel = computeLevelFromPointer(e.clientX)
    setOptimisticLevel(newLevel)
    if (mode === 'volume') {
      onVolumeChange?.(newLevel)
    } else if (mode === 'brightness') {
      onBrightnessChange?.(newLevel)
    }
  }

  // Pointer Move during active drag
  const handlePointerMove = (e) => {
    if (!isDraggingRef.current) return
    e.stopPropagation()
    const newLevel = computeLevelFromPointer(e.clientX)
    setOptimisticLevel(newLevel)
    if (mode === 'volume') {
      onVolumeChange?.(newLevel)
    } else if (mode === 'brightness') {
      onBrightnessChange?.(newLevel)
    }
  }

  // Pointer Up / Cancel
  const handlePointerUp = (e) => {
    if (!isDraggingRef.current) return
    e.stopPropagation()
    setIsDragging(false)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}
    onInteractionEnd?.()
  }

  // Mouse Wheel adjustments on slider track
  const wheelTimerRef = useRef(null)
  const handleWheel = (e) => {
    e.stopPropagation()
    e.preventDefault()
    onInteractionStart?.()

    const step = (e.deltaY < 0 || e.deltaX > 0) ? 2 : -2
    const nextLevel = Math.max(0, Math.min(100, optimisticLevel + step))
    setOptimisticLevel(nextLevel)

    if (mode === 'volume') {
      onVolumeChange?.(nextLevel)
    } else if (mode === 'brightness') {
      onBrightnessChange?.(nextLevel)
    }

    if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)
    wheelTimerRef.current = setTimeout(() => {
      wheelTimerRef.current = null
      if (!isDraggingRef.current) {
        onInteractionEnd?.()
      }
    }, 400)
  }

  useEffect(() => {
    return () => {
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current)
    }
  }, [])

  // Render Category Device Icon for Bluetooth mode (crisp size 16px, no thumbnail box)
  const renderBluetoothDeviceIcon = () => {
    const isConnected = data.connected !== false
    const activeColor = isConnected ? eyeColor : 'rgba(255, 255, 255, 0.5)'

    if (data.customIconDataUrl) {
      return (
        <img
          src={data.customIconDataUrl}
          alt={data.name || 'Bluetooth Device'}
          className={`w-[16px] h-[16px] object-contain shrink-0 ${isConnected ? '' : 'opacity-50'}`}
        />
      )
    }

    const cat = data.category || 'device'
    const iconProps = {
      size: 16,
      strokeWidth: 2,
      style: { color: activeColor },
      shapeRendering: 'geometricPrecision',
      className: 'shrink-0'
    }

    switch (cat) {
      case 'earbuds':
        return (
          <div className="w-[16px] h-[16px] flex items-center justify-center shrink-0">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke={activeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              shapeRendering="geometricPrecision"
            >
              <circle cx="6" cy="7" r="4" />
              <path d="M6 11v8a2 2 0 0 0 2 2" />
              <circle cx="18" cy="7" r="4" />
              <path d="M18 11v8a2 2 0 0 1-2 2" />
            </svg>
          </div>
        )
      case 'headphones':
        return <Headphones {...iconProps} />
      case 'speaker':
        return <Speaker {...iconProps} />
      case 'mouse':
        return <Mouse {...iconProps} />
      case 'keyboard':
        return <Keyboard {...iconProps} />
      case 'gamepad':
        return <Gamepad2 {...iconProps} />
      case 'phone':
        return <Smartphone {...iconProps} />
      default:
        return <Bluetooth {...iconProps} />
    }
  }

  // Render System Toggle Icon (Wi-Fi and Bluetooth only)
  const renderSystemToggleIcon = () => {
    const iconProps = {
      size: 16,
      strokeWidth: 2,
      shapeRendering: 'geometricPrecision',
      className: 'shrink-0'
    }

    switch (data.kind) {
      case 'wifi':
        return data.enabled ? (
          <Wifi {...iconProps} style={{ color: eyeColor }} />
        ) : (
          <WifiOff {...iconProps} className="text-red-400" />
        )
      case 'bluetooth':
      default:
        return data.enabled ? (
          <Bluetooth {...iconProps} style={{ color: eyeColor }} />
        ) : (
          <Bluetooth {...iconProps} className="text-white/50" />
        )
    }
  }

  const renderAppIcon = (size = 16) => {
    if (data?.iconDataUrl && !iconError) {
      return (
        <img
          src={data.iconDataUrl}
          alt=""
          style={{ width: `${size}px`, height: `${size}px` }}
          className="rounded-[4px] object-contain shrink-0 select-none"
          draggable={false}
          onError={() => setIconError(true)}
        />
      )
    }

    const key = (data.appKey || 'default').toLowerCase()
    const iconProps = {
      size,
      strokeWidth: 2,
      style: { color: eyeColor },
      className: 'shrink-0',
      shapeRendering: 'geometricPrecision'
    }
    switch (key) {
      case 'whatsapp':
        return <MessageCircle {...iconProps} />
      case 'discord':
        return <Gamepad2 {...iconProps} />
      case 'chrome':
      case 'edge':
        return <Globe {...iconProps} />
      case 'telegram':
        return <Send {...iconProps} />
      case 'mail':
        return <Mail {...iconProps} />
      case 'teams':
        return <Users {...iconProps} />
      case 'slack':
        return <Hash {...iconProps} />
      case 'spotify':
        return <Music2 {...iconProps} />
      case 'windows':
        return <Monitor {...iconProps} />
      default:
        return <Bell {...iconProps} />
    }
  }

  const renderNotificationVisual = (avatarSize = 24, badgeSize = 12) => {
    if (data?.avatarDataUrl && !avatarError) {
      return (
        <div
          className="relative shrink-0 select-none flex items-center justify-center"
          style={{ width: avatarSize, height: avatarSize }}
        >
          <img
            src={data.avatarDataUrl}
            alt=""
            className="w-full h-full rounded-full object-cover shrink-0 select-none"
            draggable={false}
            onError={() => setAvatarError(true)}
          />
          {data.iconDataUrl && !iconError ? (
            <img
              src={data.iconDataUrl}
              alt=""
              className="w-3 h-3 rounded-[3px] absolute -bottom-0.5 -right-0.5 ring-[1.5px] ring-black bg-black object-contain select-none shrink-0"
              draggable={false}
              onError={() => setIconError(true)}
            />
          ) : (
            <div className="w-3 h-3 rounded-[3px] absolute -bottom-0.5 -right-0.5 ring-[1.5px] ring-black bg-black flex items-center justify-center shrink-0">
              {renderAppIcon(8)}
            </div>
          )}
        </div>
      )
    }

    return renderAppIcon(16)
  }

  return (
    <div
      data-testid="hardware-hud-pill"
      className={`w-full h-full relative flex items-center ${
        isExpandedState && mode === 'notification' ? 'p-0' : 'px-3'
      } select-none text-white pointer-events-auto`}
      onMouseEnter={() => {
        setIsHovered(true)
        onHoverChange?.(true)
      }}
      onMouseLeave={() => {
        setIsHovered(false)
        if (!isDraggingRef.current) {
          onHoverChange?.(false)
        }
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* =========================================================================
          MODE 1: VOLUME HUD (Strictly Symmetric 10px gap-2.5: icon <-> bar === bar <-> percent)
          ========================================================================= */}
      {mode === 'volume' && (
        <div className="w-full flex items-center gap-2.5">
          {/* Clickable Speaker / Mute Button (exact 16px wide, shrink-0) */}
          <button
            type="button"
            data-testid="hud-mute-button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleMute?.()
            }}
            className="p-0 m-0 inline-flex items-center justify-center shrink-0 bg-transparent border-0 focus:outline-none hover:opacity-80 active:scale-95 transition-transform"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || optimisticLevel === 0 ? (
              <VolumeX
                size={16}
                strokeWidth={2}
                style={{ color: isMuted ? '#f87171' : eyeColor }}
                shapeRendering="geometricPrecision"
              />
            ) : optimisticLevel <= 50 ? (
              <Volume1
                size={16}
                strokeWidth={2}
                style={{ color: eyeColor }}
                shapeRendering="geometricPrecision"
              />
            ) : (
              <Volume2
                size={16}
                strokeWidth={2}
                style={{ color: eyeColor }}
                shapeRendering="geometricPrecision"
              />
            )}
          </button>

          {/* Interactive Slider Bar (flex-1 min-w-0) */}
          <div
            ref={sliderRef}
            data-testid="hud-volume-slider"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="flex-1 min-w-0 h-2 bg-white/15 hover:bg-white/20 rounded-full relative overflow-hidden cursor-pointer touch-none transition-colors"
          >
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${isMuted ? 0 : optimisticLevel}%`,
                backgroundColor: eyeColor
              }}
            />
          </div>

          {/* Tabular-Nums Percentage / Muted Readout (shrink-0, no fixed w-box) */}
          {isMuted ? (
            <span className="text-[11px] font-bold text-red-400 whitespace-nowrap leading-none shrink-0 select-none">
              MUTED
            </span>
          ) : (
            <span className="text-[12px] font-semibold tabular-nums text-white whitespace-nowrap leading-none shrink-0 select-none">
              {optimisticLevel}%
            </span>
          )}
        </div>
      )}

      {/* =========================================================================
          MODE 2: BRIGHTNESS HUD (Strictly Symmetric 10px gap-2.5: icon <-> bar === bar <-> percent)
          ========================================================================= */}
      {mode === 'brightness' && (
        <div className="w-full flex items-center gap-2.5">
          {/* Sun Icon (exact 16px wide, shrink-0) */}
          <div className="p-0 m-0 inline-flex items-center justify-center shrink-0 bg-transparent border-0">
            <Sun
              size={16}
              strokeWidth={2}
              style={{ color: eyeColor }}
              shapeRendering="geometricPrecision"
            />
          </div>

          {/* Interactive Slider Bar (flex-1 min-w-0) */}
          <div
            ref={sliderRef}
            data-testid="hud-brightness-slider"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className="flex-1 min-w-0 h-2 bg-white/15 hover:bg-white/20 rounded-full relative overflow-hidden cursor-pointer touch-none transition-colors"
          >
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${optimisticLevel}%`,
                backgroundColor: eyeColor
              }}
            />
          </div>

          {/* Tabular-Nums Percentage Readout (shrink-0, no fixed w-box) */}
          <span className="text-[12px] font-semibold tabular-nums text-white whitespace-nowrap leading-none shrink-0 select-none">
            {optimisticLevel}%
          </span>
        </div>
      )}

      {/* =========================================================================
          MODE 3: BLUETOOTH DEVICE CONNECTED HUD (Option A: Left Eyes, Center Info, Right Battery)
          ========================================================================= */}
      {mode === 'bluetooth' && (
        <div
          className="w-full h-full flex items-center justify-between select-none"
          data-testid="hud-bluetooth-connected-pill"
        >
          {/* Zone 1: Companion Eyes — Left */}
          <div
            className="shrink-0 flex items-center justify-center w-[38px] h-[28px] relative"
            title="Milu Companion"
          >
            <CompanionEyes
              isAwake={true}
              color={eyeColor}
              isHovered={false}
              isPaused={false}
              isWaving={false}
            />
          </div>

          {/* Zone 2: Center Device Icon + Two-Line Truncated Text Stack with exact 12px ml-3 from eyes */}
          <div className="flex items-center gap-2 min-w-0 flex-1 ml-3">
            {/* Crisp Device Vector Icon (size 16, strokeWidth 2, no thumbnail frame box) */}
            <div className="shrink-0 flex items-center justify-center">
              {renderBluetoothDeviceIcon()}
            </div>

            {/* Two-line truncated text stack */}
            <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="text-[12px] font-semibold text-white truncate leading-tight"
                  title={data.name || 'Bluetooth Device'}
                >
                  {data.name || 'Bluetooth Device'}
                </span>
                {data.brand && (
                  <span className="px-1.5 py-0.2 text-[8.5px] font-bold uppercase tracking-wider rounded bg-white/15 text-white/95 shrink-0">
                    {data.brand}
                  </span>
                )}
              </div>
              {data.connected !== false ? (
                <div className="flex items-center gap-1 text-[10px] text-emerald-400 font-medium leading-tight mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span>Connected</span>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-[10px] text-white/50 font-medium leading-tight mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-white/40 shrink-0" />
                  <span>Disconnected</span>
                </div>
              )}
            </div>
          </div>

          {/* Zone 3: Right Option A — Device Battery Readout (Rendered ONLY when connected and batteryPercent is a valid number) */}
          {data.connected !== false &&
            typeof data.batteryPercent === 'number' &&
            data.batteryPercent >= 0 &&
            data.batteryPercent <= 100 && (
              <div
                className="ml-2 shrink-0 flex items-center justify-end"
                data-testid="hud-bluetooth-battery"
              >
                <span
                  className="text-[11px] font-semibold tabular-nums leading-none select-none text-white/85"
                  style={{ color: eyeColor }}
                >
                  {Math.round(data.batteryPercent)}%
                </span>
              </div>
            )}
        </div>
      )}

      {/* =========================================================================
          MODE 4: SYSTEM TOGGLE POPUP (Bluetooth, Wi-Fi, Airplane, Battery Saver)
          ========================================================================= */}
      {mode === 'system-toggle' && (
        <div className="w-full flex items-center justify-between" data-testid="hud-system-toggle-pill">
          {/* Left: Framed Status Tile */}
          <div className="w-[30px] h-[30px] rounded-lg bg-white/[0.08] border border-white/15 flex items-center justify-center shrink-0 shadow-sm relative overflow-hidden">
            {renderSystemToggleIcon()}
          </div>

          {/* Center: Toggle Title & Optional Subtitle (Clean single-line title centered when no subtitle) */}
          <div className="flex-1 min-w-0 flex flex-col justify-center ml-2 mr-2 leading-tight">
            <span className="text-[12px] font-semibold text-white truncate drop-shadow-sm leading-snug tracking-tight">
              {data.title || 'System Setting'}
            </span>
            {data.subtitle ? (
              <span className="text-[9.5px] text-white/60 truncate leading-none mt-0.5 tracking-normal">
                {data.subtitle}
              </span>
            ) : null}
          </div>

          {/* Right: Companion-Colored ON / OFF Badge */}
          <div className="shrink-0 flex items-center justify-end">
            <span
              data-testid="hud-system-toggle-badge"
              className="px-2 py-0.5 rounded-full text-[9.5px] font-bold tracking-wider shrink-0 transition-colors"
              style={{
                backgroundColor: data.enabled ? eyeColor : 'rgba(255, 255, 255, 0.12)',
                color: data.enabled ? '#0f172a' : 'rgba(255, 255, 255, 0.8)'
              }}
            >
              {data.enabled ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODE 5: WINDOWS 11 NOTIFICATION HUD (Style A: Idle-Width Morph + Peek)
          ========================================================================= */}
      {mode === 'notification' && (
        isExpandedState ? (
          /* Stage 2 — Hover-to-Expand Full Message Peek Card (Milu Expanded Bento Style) */
          <div
            data-testid="hud-notification-peek-card"
            className="w-full h-full pt-3.5 pb-4 px-4 flex flex-col justify-between select-none relative z-10 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Bar: App Icon + UPPERCASE MICRO-LABEL (e.g. WHATSAPP · JUST NOW) + History (Bell) & Dismiss (X) Action Buttons */}
            <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="shrink-0 flex items-center justify-center">
                  {renderAppIcon(14)}
                </div>
                <span className="text-[10px] font-bold tracking-wider uppercase text-white/50 truncate">
                  {data.appName || 'NOTIFICATION'} <span className="text-white/20 mx-1">·</span> JUST NOW
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="hud-notification-peek-open-history"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onOpenHistory?.()
                  }}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  title="View notifications history"
                >
                  <Bell size={13} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  data-testid="hud-notification-peek-dismiss"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    onDismiss?.()
                  }}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  title="Dismiss notification"
                >
                  <X size={13} strokeWidth={2} />
                </button>
              </div>
            </div>

            {/* Inner Bento Glass Card */}
            <div
              onClick={() => onActivate?.(data)}
              className="my-auto mb-1 w-full rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.07] p-3 flex items-start gap-3.5 min-w-0 shadow-inner cursor-pointer transition-colors"
            >
              {/* Left Avatar / Icon */}
              {data.avatarDataUrl && !avatarError ? (
                <div className="relative shrink-0 select-none mt-0.5">
                  <img
                    src={data.avatarDataUrl}
                    alt=""
                    className="w-10 h-10 rounded-full object-cover shrink-0 select-none ring-1 ring-white/10 shadow-sm"
                    draggable={false}
                    onError={() => setAvatarError(true)}
                  />
                  {data.iconDataUrl && !iconError ? (
                    <img
                      src={data.iconDataUrl}
                      alt=""
                      className="w-3.5 h-3.5 rounded-[4px] absolute -bottom-0.5 -right-0.5 ring-2 ring-[#0a0a0a] bg-[#0a0a0a] object-contain select-none"
                      draggable={false}
                      onError={() => setIconError(true)}
                    />
                  ) : null}
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0 shadow-sm mt-0.5">
                  {renderAppIcon(20)}
                </div>
              )}

              {/* Center / Right Text Content */}
              <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight">
                {data.title ? (
                  <span className="text-[13px] font-semibold text-white leading-snug truncate tracking-tight">
                    {data.title}
                  </span>
                ) : null}
                {data.body ? (
                  <p className="text-[12px] text-white/75 leading-relaxed line-clamp-2 mt-0.5 select-text tracking-normal font-normal">
                    {data.body}
                  </p>
                ) : null}
              </div>
            </div>

            {/* OTP Action Strip (when otpCode exists) */}
            {data.otpCode ? (
              <div className="border-t border-white/[0.07] pt-2 mt-auto mb-0.5 flex items-center justify-between gap-3 shrink-0 px-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-white/40 shrink-0">
                    VERIFICATION CODE
                  </span>
                  <span className="text-[13px] font-mono font-bold tracking-widest tabular-nums text-white/95">
                    {data.otpCode}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="hud-notification-peek-copy-otp"
                  onClick={handleCopyOtp}
                  className="px-3 py-1 rounded-full text-[11px] font-bold text-[#0a0a0a] inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95 cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: eyeColor
                  }}
                  title={`Copy verification code ${data.otpCode}`}
                >
                  {isCopied ? (
                    <>
                      <Check size={12} strokeWidth={2.5} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} strokeWidth={2.2} />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          /* Stage 1 — Compact Idle-Width Morph */
          <div
            className="w-full h-full flex items-center justify-between select-none"
            data-testid="hud-notification-pill"
          >
            {/* Zone 1: Companion Eyes on Left */}
            <div
              className="shrink-0 flex items-center justify-center w-[38px] h-[28px] relative"
              title="Milu Companion"
            >
              <CompanionEyes
                isAwake={true}
                color={eyeColor}
                isHovered={false}
                isPaused={false}
                isWaving={false}
              />
            </div>

            {/* Zone 2: App Icon / Avatar + Two-Line Truncated Text Stack with exact 12px ml-3 from eyes */}
            <div
              onClick={(e) => {
                e.stopPropagation()
                onActivate?.(data)
              }}
              className="flex items-center gap-2 min-w-0 flex-1 ml-3 cursor-pointer hover:opacity-85 transition-opacity"
            >
              <div className="shrink-0 flex items-center justify-center">
                {renderNotificationVisual(24, 12)}
              </div>

              <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight">
                <span
                  className="text-[12px] font-semibold text-white truncate leading-tight"
                  title={data.title || data.appName || 'Notification'}
                >
                  {data.title || data.appName || 'Notification'}
                </span>
                <span
                  className="text-[10px] text-white/65 truncate leading-tight mt-0.5"
                  title={data.body || ''}
                >
                  {data.body || ''}
                </span>
              </div>
            </div>

            {/* Zone 3: Smart OTP Action Chip (when otpCode is present) */}
            {data.otpCode ? (
              <div className="ml-2.5 shrink-0 flex items-center">
                <button
                  type="button"
                  data-testid="hud-notification-copy-otp"
                  onClick={handleCopyOtp}
                  title={`Copy verification code ${data.otpCode}`}
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-sm"
                  style={{
                    backgroundColor: eyeColor,
                    color: '#0f172a'
                  }}
                >
                  {isCopied ? (
                    <>
                      <Check size={12} strokeWidth={2.5} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={11} strokeWidth={2.2} />
                      <span>Copy {data.otpCode}</span>
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>
        )
      )}
    </div>
  )
}
