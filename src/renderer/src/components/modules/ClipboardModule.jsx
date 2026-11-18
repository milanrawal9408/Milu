import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ClipboardList,
  Search,
  Pin,
  Trash2,
  Check,
  Image as ImageIcon,
  Link2,
  Code2,
  AlignLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  ExternalLink,
  X
} from 'lucide-react'

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'text', label: 'Text' },
  { id: 'images', label: 'Images' },
  { id: 'pinned', label: 'Pinned' }
]

function formatRelativeTime(timestamp, nowMs) {
  if (!timestamp || !Number.isFinite(timestamp)) return ''
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000))
  if (diffSec < 15) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay === 1) return 'Yesterday'
  if (diffDay < 7) return `${diffDay}d ago`
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function classifyTextContent(raw) {
  const trimmed = (raw || '').trim()
  if (!trimmed) return { kind: 'plain' }

  // 1. Hex Color (#RGB or #RRGGBB)
  if (HEX_COLOR_RE.test(trimmed)) {
    return {
      kind: 'hex',
      hex: trimmed.toUpperCase()
    }
  }

  // 2. URL (starts with http:// or https://)
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      const hostname = parsed.hostname.replace(/^www\./i, '')
      const rawPath = `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}${parsed.hash}`
      return {
        kind: 'url',
        hostname: hostname || trimmed,
        pathDisplay: rawPath || parsed.hostname
      }
    } catch {
      const stripped = trimmed.replace(/^https?:\/\//i, '')
      return {
        kind: 'url',
        hostname: stripped.split('/')[0] || 'Link',
        pathDisplay: stripped
      }
    }
  }

  // 3. Code / Log detection
  const hasCodeKeyword =
    /\b(const|let|var|function|return|import|export|async|await|class|interface|type|SELECT|FROM|WHERE|npm|npx|git|docker|curl)\b/.test(
      trimmed
    )
  const hasCodeSyntax = /=>|\[[^\]]{2,}\]|\{[\s\S]*\}|::|!==|===|&&|\|\|/.test(trimmed)
  const hasLogPrefix =
    /^\[\d{2,4}[-/:]|^(ERROR|WARN|INFO|DEBUG|TRACE)\b|\b(Exception|Error|TypeError|SyntaxError):/i.test(
      trimmed
    )
  const symbolCount = (trimmed.match(/[{}()[\];=<>]/g) || []).length

  if (hasCodeKeyword || hasCodeSyntax || hasLogPrefix || symbolCount >= 4) {
    return { kind: 'code' }
  }

  // 4. Plain Text
  return { kind: 'plain' }
}

function computeDeckMask(canScrollLeft, canScrollRight) {
  if (canScrollLeft && canScrollRight) {
    return 'linear-gradient(to right, transparent 0%, black 20px, black calc(100% - 20px), transparent 100%)'
  }
  if (canScrollLeft) {
    return 'linear-gradient(to right, transparent 0%, black 20px, black 100%)'
  }
  if (canScrollRight) {
    return 'linear-gradient(to right, black 0%, black calc(100% - 20px), transparent 100%)'
  }
  return 'none'
}

export default function ClipboardModule() {
  const [items, setItems] = useState([])
  const [activeFilter, setActiveFilter] = useState('all')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedId, setCopiedId] = useState(null)
  const [statusBanner, setStatusBanner] = useState(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  const [isPaused, setIsPaused] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(-1)

  const copiedTimerRef = useRef(null)
  const bannerTimerRef = useRef(null)
  const searchInputRef = useRef(null)
  const deckRef = useRef(null)
  const tileRefs = useRef(new Map())

  const showBanner = useCallback((text, tone = 'info', durationMs = 1600) => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current)
    setStatusBanner({ text, tone })
    bannerTimerRef.current = setTimeout(() => {
      setStatusBanner(null)
      bannerTimerRef.current = null
    }, durationMs)
  }, [])

  // Load history + pause state and subscribe to live main-process updates
  useEffect(() => {
    let mounted = true
    window.api?.clipboard
      ?.getHistory?.()
      .then((list) => {
        if (mounted && Array.isArray(list)) {
          setItems(list)
        }
      })
      .catch((err) => console.error('Failed to load clipboard history:', err))

    window.api?.clipboard
      ?.getPauseState?.()
      .then((paused) => {
        if (mounted) {
          setIsPaused(Boolean(paused))
        }
      })
      .catch(() => {})

    const unsubscribe = window.api?.clipboard?.onHistoryUpdated?.((nextItems) => {
      if (mounted && Array.isArray(nextItems)) {
        setItems(nextItems)
        setNowMs(Date.now())
      }
    })

    const unsubPause = window.api?.clipboard?.onPauseChanged?.((paused) => {
      if (mounted) {
        setIsPaused(Boolean(paused))
      }
    })

    const clockId = setInterval(() => setNowMs(Date.now()), 60000)

    return () => {
      mounted = false
      unsubscribe?.()
      unsubPause?.()
      clearInterval(clockId)
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current)
    }
  }, [])

  // Auto-focus search input when expanded
  useEffect(() => {
    if (isSearchOpen) {
      const raf = requestAnimationFrame(() => {
        searchInputRef.current?.focus()
      })
      return () => cancelAnimationFrame(raf)
    }
  }, [isSearchOpen])

  // Escape closes search & clears query without collapsing Milu's island
  useEffect(() => {
    if (!isSearchOpen && !searchQuery) return
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setSearchQuery('')
        setIsSearchOpen(false)
      }
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [isSearchOpen, searchQuery])

  const pinnedCount = useMemo(() => items.filter((item) => item.pinned).length, [items])
  const unpinnedCount = useMemo(() => items.filter((item) => !item.pinned).length, [items])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      if (activeFilter === 'text' && item.type !== 'text') return false
      if (activeFilter === 'images' && item.type !== 'image') return false
      if (activeFilter === 'pinned' && !item.pinned) return false

      if (!q) return true
      if (item.type === 'text') {
        return (
          (item.content || '').toLowerCase().includes(q) ||
          (item.preview || '').toLowerCase().includes(q)
        )
      }
      const dimStr = item.width && item.height ? `${item.width}x${item.height}` : ''
      return (
        (item.preview || 'image').toLowerCase().includes(q) || dimStr.toLowerCase().includes(q)
      )
    })
  }, [items, activeFilter, searchQuery])

  const updateScrollEdges = useCallback(() => {
    const el = deckRef.current
    if (!el) {
      setScrollEdges((prev) => (prev.left || prev.right ? { left: false, right: false } : prev))
      return
    }
    const nextLeft = el.scrollLeft > 2
    const nextRight = el.scrollLeft < el.scrollWidth - el.clientWidth - 2
    setScrollEdges((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight }
    )
  }, [])

  // Vertical mouse-wheel -> smooth horizontal scrolling (non-passive so preventDefault is clean)
  useEffect(() => {
    const el = deckRef.current
    if (!el) {
      updateScrollEdges()
      return
    }

    const handleWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth) return
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
        updateScrollEdges()
      }
    }

    el.addEventListener('wheel', handleWheel, { passive: false })
    el.addEventListener('scroll', updateScrollEdges, { passive: true })
    window.addEventListener('resize', updateScrollEdges)

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollEdges())
      ro.observe(el)
    }

    updateScrollEdges()
    const raf = requestAnimationFrame(updateScrollEdges)

    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('wheel', handleWheel)
      el.removeEventListener('scroll', updateScrollEdges)
      window.removeEventListener('resize', updateScrollEdges)
      ro?.disconnect()
    }
  }, [filteredItems, updateScrollEdges])

  const handleScrollDeck = (delta, e) => {
    if (e) e.stopPropagation()
    const el = deckRef.current
    if (!el) return
    el.scrollBy({ left: delta, behavior: 'smooth' })
  }

  const handleCopyItem = useCallback(
    async (item, e) => {
      if (e) e.stopPropagation()
      const copyApi = window.api?.clipboard?.copyItem
      if (typeof copyApi !== 'function') return

      try {
        const res = await copyApi(item.id)
        if (res?.success) {
          if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
          setCopiedId(item.id)
          copiedTimerRef.current = setTimeout(() => {
            setCopiedId(null)
            copiedTimerRef.current = null
          }, 1200)
        } else {
          showBanner('Copy failed', 'warn', 1600)
        }
      } catch (err) {
        console.error('Failed to copy clipboard item:', err)
        showBanner('Copy failed', 'warn', 1600)
      }
    },
    [showBanner]
  )

  const handleTogglePause = async (e) => {
    e.stopPropagation()
    const toggleApi = window.api?.clipboard?.togglePause
    if (typeof toggleApi !== 'function') return
    try {
      const nextPaused = await toggleApi()
      setIsPaused(Boolean(nextPaused))
    } catch (err) {
      console.error('Failed to toggle clipboard pause:', err)
    }
  }

  const handleOpenUrl = async (url, e) => {
    e.stopPropagation()
    const openApi = window.api?.clipboard?.openUrl
    if (typeof openApi !== 'function') return
    try {
      const res = await openApi(url)
      if (!res?.success) {
        showBanner('Invalid URL', 'warn', 1600)
      }
    } catch (err) {
      console.error('Failed to open clipboard URL:', err)
      showBanner('Open failed', 'warn', 1600)
    }
  }

  // Safely reset/clamp keyboard selection when filter/search or filtered list shrinks
  useEffect(() => {
    setSelectedIndex(-1)
  }, [activeFilter, searchQuery])

  useEffect(() => {
    setSelectedIndex((prev) => {
      if (filteredItems.length === 0) return -1
      if (prev >= filteredItems.length) return filteredItems.length - 1
      return prev
    })
  }, [filteredItems.length])

  // Keyboard navigation: Left/Right arrows move tile selection & scroll into view; Enter copies
  useEffect(() => {
    const handleKeyDown = (e) => {
      const activeTag = document.activeElement?.tagName
      const targetTag = e.target?.tagName
      if (
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        targetTag === 'INPUT' ||
        targetTag === 'TEXTAREA'
      ) {
        return
      }
      if (filteredItems.length === 0) return

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setSelectedIndex((prev) => {
          const next = prev < 0 ? 0 : Math.min(filteredItems.length - 1, prev + 1)
          const item = filteredItems[next]
          const el = item ? tileRefs.current.get(item.id) : null
          el?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
          return next
        })
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setSelectedIndex((prev) => {
          const next = prev < 0 ? 0 : Math.max(0, prev - 1)
          const item = filteredItems[next]
          const el = item ? tileRefs.current.get(item.id) : null
          el?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
          return next
        })
      } else if (e.key === 'Enter' && selectedIndex >= 0 && selectedIndex < filteredItems.length) {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        handleCopyItem(filteredItems[selectedIndex])
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [filteredItems, selectedIndex, handleCopyItem])

  const handleTogglePin = async (id, e) => {
    e.stopPropagation()
    const pinApi = window.api?.clipboard?.togglePin
    if (typeof pinApi !== 'function') return
    try {
      const res = await pinApi(id)
      if (res?.success && Array.isArray(res.items)) {
        setItems(res.items)
      }
    } catch (err) {
      console.error('Failed to toggle pin:', err)
    }
  }

  const handleDeleteItem = async (id, e) => {
    e.stopPropagation()
    const delApi = window.api?.clipboard?.deleteItem
    if (typeof delApi !== 'function') return
    try {
      const res = await delApi(id)
      if (res?.success && Array.isArray(res.items)) {
        setItems(res.items)
      }
    } catch (err) {
      console.error('Failed to delete clipboard item:', err)
    }
  }

  const handleClearUnpinned = async (e) => {
    e.stopPropagation()
    if (unpinnedCount === 0) return
    const clearApi = window.api?.clipboard?.clearUnpinned
    if (typeof clearApi !== 'function') return
    try {
      const res = await clearApi()
      if (res?.success && Array.isArray(res.items)) {
        setItems(res.items)
        showBanner('Cleared', 'info', 1500)
      }
    } catch (err) {
      console.error('Failed to clear unpinned items:', err)
    }
  }

  const maskImage = computeDeckMask(scrollEdges.left, scrollEdges.right)

  return (
    <div
      data-testid="clipboard-module"
      className="relative w-full h-full flex flex-col justify-between py-0.5 px-1 select-none text-[#E5E7EB] pointer-events-auto"
    >
      {/* 1. Compact Single-Row Header Bar */}
      <div className="w-full h-[24px] flex items-center justify-between gap-2 shrink-0">
        {/* Left: Label + Count + Compact Borderless Filter Pills */}
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[#A1A1AA] leading-none shrink-0">
            Clipboard
          </span>

          {statusBanner ? (
            <span
              data-testid="clipboard-status-banner"
              className={`text-[9px] font-medium px-1.5 py-[2px] rounded-full leading-none shrink-0 ${statusBanner.tone === 'warn'
                ? 'bg-amber-500/15 text-amber-300'
                : 'bg-sky-500/15 text-sky-300'
                }`}
            >
              {statusBanner.text}
            </span>
          ) : isPaused ? (
            <span
              data-testid="clipboard-paused-badge"
              className="text-[8.5px] font-semibold tracking-[0.12em] uppercase px-1.5 py-[2px] rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25 leading-none shrink-0"
            >
              Paused
            </span>
          ) : (
            items.length > 0 && (
              <span
                data-testid="clipboard-count"
                className="text-[9.5px] font-medium text-[#7C828E] tabular-nums leading-none shrink-0"
              >
                {items.length}
              </span>
            )
          )}

          {/* Compact Filter Pills */}
          <div
            role="tablist"
            aria-label="Filter clipboard items"
            className="flex items-center gap-0.5 ml-1 min-w-0"
          >
            {FILTER_OPTIONS.map((opt) => {
              const isActive = activeFilter === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`clipboard-filter-${opt.id}`}
                  data-active={isActive ? 'true' : 'false'}
                  onClick={(e) => {
                    e.stopPropagation()
                    setActiveFilter(opt.id)
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  style={
                    isActive
                      ? {
                        backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.13)',
                        color: 'var(--milu-accent, #7dd3fc)'
                      }
                      : undefined
                  }
                  className={`px-1.5 h-[20px] rounded-md text-[10px] font-medium leading-none flex items-center gap-1 transition-colors cursor-pointer pointer-events-auto shrink-0 ${isActive ? '' : 'text-[#8E939E] hover:text-[#D4D8E0] hover:bg-white/[0.05]'
                    }`}
                >
                  <span>{opt.label}</span>
                  {opt.id === 'pinned' && pinnedCount > 0 && (
                    <span className="text-[9px] opacity-75 tabular-nums">{pinnedCount}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Pause/Resume + Expandable Compact Search + Clear Button */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="clipboard-pause-btn"
            data-paused={isPaused ? 'true' : 'false'}
            onClick={handleTogglePause}
            onMouseDown={(e) => e.stopPropagation()}
            title={
              isPaused
                ? 'Resume clipboard monitoring'
                : 'Pause clipboard monitoring (privacy mode)'
            }
            aria-label={isPaused ? 'Resume clipboard monitoring' : 'Pause clipboard monitoring'}
            aria-pressed={isPaused}
            className={`w-[22px] h-[22px] rounded-md flex items-center justify-center transition-colors cursor-pointer pointer-events-auto ${isPaused
              ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30 hover:bg-amber-500/25'
              : 'text-[#8E939E] hover:text-[#E5E7EB] hover:bg-white/[0.07]'
              }`}
          >
            {isPaused ? (
              <Play className="w-3 h-3 pointer-events-none" />
            ) : (
              <Pause className="w-3 h-3 pointer-events-none" />
            )}
          </button>

          <AnimatePresence mode="wait" initial={false}>
            {isSearchOpen ? (
              <motion.div
                key="search-expanded"
                initial={{ width: 24, opacity: 0.4 }}
                animate={{ width: 104, opacity: 1 }}
                exit={{ width: 24, opacity: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="h-[22px] rounded-lg bg-white/[0.06] border border-white/[0.10] focus-within:border-sky-400/45 flex items-center gap-1 px-1.5 overflow-hidden"
              >
                <Search className="w-3 h-3 text-[#8E939E] shrink-0 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      setSearchQuery('')
                      setIsSearchOpen(false)
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  placeholder="Search..."
                  aria-label="Search clipboard history"
                  data-testid="clipboard-search-input"
                  className="w-full min-w-0 bg-transparent text-[10px] text-[#E5E7EB] placeholder:text-[#7A7A80] focus:outline-none select-text"
                />
                <button
                  type="button"
                  data-testid="clipboard-search-close"
                  onClick={(e) => {
                    e.stopPropagation()
                    setSearchQuery('')
                    setIsSearchOpen(false)
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  title="Close search"
                  aria-label="Close search"
                  className="text-[#8E939E] hover:text-[#E5E7EB] cursor-pointer pointer-events-auto shrink-0"
                >
                  <X className="w-2.5 h-2.5 pointer-events-none" />
                </button>
              </motion.div>
            ) : (
              <motion.button
                key="search-collapsed"
                type="button"
                data-testid="clipboard-search-toggle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                onClick={(e) => {
                  e.stopPropagation()
                  setIsSearchOpen(true)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                title="Search clipboard"
                aria-label="Search clipboard"
                className="w-[22px] h-[22px] rounded-md flex items-center justify-center text-[#8E939E] hover:text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer pointer-events-auto"
              >
                <Search className="w-3 h-3 pointer-events-none" />
              </motion.button>
            )}
          </AnimatePresence>

          <button
            type="button"
            data-testid="clipboard-clear-btn"
            disabled={unpinnedCount === 0}
            onClick={handleClearUnpinned}
            onMouseDown={(e) => e.stopPropagation()}
            title={
              unpinnedCount > 0
                ? 'Clear unpinned clipboard items (pinned items are kept)'
                : 'No unpinned items to clear'
            }
            className="inline-flex items-center px-1.5 h-[22px] rounded-md text-[10px] font-medium text-[#8E939E] hover:text-[#E5E7EB] hover:bg-white/[0.07] disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-default transition-colors cursor-pointer pointer-events-auto"
          >
            Clear
          </button>
        </div>
      </div>

      {/* 2. Main Body: Empty State or Horizontal Smart-Tile Deck */}
      <div className="flex-1 min-h-0 pt-2 pb-1 flex flex-col">
        {items.length === 0 ? (
          <div className="w-full h-full flex items-center">
            <div
              data-testid="clipboard-empty-state"
              className="w-full h-[94px] rounded-xl bg-white/[0.025] border border-dashed border-white/[0.10] px-4 flex items-center justify-center gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center shrink-0 text-sky-300/85">
                <ClipboardList className="w-4 h-4 pointer-events-none" />
              </div>
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium text-[#E5E7EB] leading-snug">
                  Copy text or images to save them here
                </div>
                <div className="text-[10px] text-[#8E939E] leading-snug mt-0.5">
                  Click any tile to copy back · scroll wheel glides through history
                </div>
              </div>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div
            data-testid="clipboard-no-matches"
            className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[11px] text-[#8E939E]"
          >
            <span>No matching items</span>
            {(activeFilter !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setActiveFilter('all')
                  setSearchQuery('')
                  setIsSearchOpen(false)
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="text-[10px] text-sky-300/85 hover:text-sky-300 transition-colors cursor-pointer pointer-events-auto"
              >
                Show all items
              </button>
            )}
          </div>
        ) : (
          <div className="relative w-full h-full">
            <div
              ref={deckRef}
              data-testid="clipboard-deck"
              style={{
                WebkitMaskImage: maskImage,
                maskImage
              }}
              className="w-full h-full flex items-stretch gap-2 overflow-x-auto overflow-y-hidden milu-clipboard-deck-scroll"
            >
              {filteredItems.map((item, idx) => {
                const isCopied = copiedId === item.id
                const isSelected = idx === selectedIndex
                const isImage = item.type === 'image'
                const smart = isImage ? { kind: 'image' } : classifyTextContent(item.content || item.preview)
                const relTime = formatRelativeTime(item.timestamp, nowMs)

                return (
                  <div
                    key={item.id}
                    ref={(node) => {
                      if (node) tileRefs.current.set(item.id, node)
                      else tileRefs.current.delete(item.id)
                    }}
                    data-testid="clipboard-item"
                    data-item-id={item.id}
                    data-item-type={item.type}
                    data-content-kind={smart.kind}
                    data-pinned={item.pinned ? 'true' : 'false'}
                    data-selected={isSelected ? 'true' : 'false'}
                    onClick={(e) => handleCopyItem(item, e)}
                    title={isImage ? 'Click to copy image' : 'Click to copy text'}
                    className={`group relative w-[132px] h-full shrink-0 rounded-xl overflow-hidden transition-colors duration-150 cursor-pointer pointer-events-auto ${isImage
                      ? 'bg-black/60'
                      : item.pinned
                        ? 'bg-sky-400/[0.045] hover:bg-sky-400/[0.075]'
                        : 'bg-white/[0.04] hover:bg-white/[0.07]'
                      }`}
                  >
                    {/* Crisp Consistent Border Overlay (renders cleanly over both dark text tiles and full-bleed images) */}
                    <div
                      aria-hidden="true"
                      data-testid="clipboard-tile-border"
                      className={`pointer-events-none absolute inset-0 z-10 rounded-xl border transition-all duration-150 ${isSelected
                        ? 'border-cyan-400/60 ring-1 ring-inset ring-cyan-400/60'
                        : item.pinned
                          ? 'border-cyan-400/40 group-hover:border-cyan-400/60'
                          : 'border-white/15 group-hover:border-white/30'
                        }`}
                    />
                    {/* Minimal Persistent Cyan Pin Indicator (shown ONLY when pinned and not hovered) */}
                    {item.pinned && (
                      <div
                        data-testid="clipboard-pinned-indicator"
                        aria-hidden="true"
                        className="absolute top-[6px] right-[6px] z-10 w-6 h-6 rounded-md bg-[#0b0b0e]/95 border border-cyan-400/35 flex items-center justify-center text-cyan-400 pointer-events-none transition-opacity duration-150 opacity-100 group-hover:opacity-0 group-focus-within:opacity-0"
                      >
                        <Pin size={14} strokeWidth={2} />
                      </div>
                    )}

                    {/* Top-Right Hover Action Pill (strictly hidden when not hovered; no backdrop-blur to keep SVG icons crisp) */}
                    <div
                      data-testid="clipboard-tile-actions"
                      className="absolute top-[6px] right-[6px] z-20 bg-[#0b0b0e]/95 border border-white/15 rounded-lg p-[2px] flex items-center gap-[2px] shadow-md opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity duration-150"
                    >
                      {smart.kind === 'url' && (
                        <button
                          type="button"
                          data-testid="clipboard-open-url-btn"
                          onClick={(e) => handleOpenUrl((item.content || '').trim(), e)}
                          onMouseDown={(e) => e.stopPropagation()}
                          title="Open URL in browser"
                          aria-label="Open URL in browser"
                          className="w-6 h-6 rounded-md flex items-center justify-center text-white/80 hover:text-cyan-400 hover:bg-cyan-400/15 transition-colors cursor-pointer"
                        >
                          <ExternalLink size={14} strokeWidth={2} className="pointer-events-none" />
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid="clipboard-pin-btn"
                        onClick={(e) => handleTogglePin(item.id, e)}
                        onMouseDown={(e) => e.stopPropagation()}
                        title={item.pinned ? 'Unpin item' : 'Pin item'}
                        aria-label={item.pinned ? 'Unpin item' : 'Pin item'}
                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${item.pinned
                          ? 'text-cyan-400 bg-cyan-400/15 hover:bg-cyan-400/25'
                          : 'text-white/80 hover:text-cyan-400 hover:bg-cyan-400/15'
                          }`}
                      >
                        <Pin size={14} strokeWidth={2} className="pointer-events-none" />
                      </button>

                      <button
                        type="button"
                        data-testid="clipboard-delete-btn"
                        onClick={(e) => handleDeleteItem(item.id, e)}
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Delete item"
                        aria-label="Delete item"
                        className="w-6 h-6 rounded-md flex items-center justify-center text-white/80 hover:text-red-400 hover:bg-red-400/15 transition-colors cursor-pointer"
                      >
                        <Trash2 size={14} strokeWidth={2} className="pointer-events-none" />
                      </button>
                    </div>

                  {/* Smart Tile Body */}
                  {isImage ? (
                    <div className="relative w-full h-full">
                      <img
                        src={item.content}
                        alt={item.preview || 'Copied image'}
                        data-testid="clipboard-image-thumb"
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03] pointer-events-none"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-[44px] bg-gradient-to-t from-black/90 via-black/50 to-transparent px-2 pb-1.5 flex items-end justify-between gap-1 pointer-events-none">
                        <div className="flex items-center gap-1 min-w-0">
                          <ImageIcon className="w-2.5 h-2.5 text-sky-300/90 shrink-0" />
                          <span className="text-[9.5px] font-medium text-[#F3F4F6] tabular-nums truncate leading-none">
                            {item.width && item.height ? `${item.width}×${item.height}` : 'Image'}
                          </span>
                        </div>
                        <span className="text-[8.5px] text-[#C4C7CE] tabular-nums shrink-0 leading-none">
                          {relTime}
                        </span>
                      </div>
                    </div>
                  ) : smart.kind === 'hex' ? (
                    <div className="w-full h-full p-2 flex flex-col justify-between">
                      <div
                        data-testid="clipboard-hex-swatch"
                        style={{ backgroundColor: smart.hex }}
                        className="w-full h-[46px] rounded-lg ring-1 ring-inset ring-white/15 shadow-sm shrink-0"
                      />
                      <div className="flex flex-col gap-0.5 mt-1">
                        <span
                          data-testid="clipboard-text-preview"
                          className="font-mono text-[11.5px] font-semibold tracking-wider text-[#F3F4F6] leading-tight"
                        >
                          {smart.hex}
                        </span>
                        <span className="text-[8.5px] text-[#8E939E] tabular-nums leading-none">
                          {relTime}
                        </span>
                      </div>
                    </div>
                  ) : smart.kind === 'url' ? (
                    <div className="w-full h-full p-2 flex flex-col justify-between">
                      <div className="flex items-center gap-1 min-w-0 pr-5">
                        <Link2
                          className="w-3 h-3 shrink-0"
                          style={{ color: 'var(--milu-accent, #7dd3fc)' }}
                        />
                        <span
                          data-testid="clipboard-url-host"
                          style={{
                            backgroundColor: 'rgba(var(--milu-accent-rgb, 56, 189, 248), 0.12)',
                            color: 'var(--milu-accent, #7dd3fc)'
                          }}
                          className="text-[9.5px] font-medium px-1.5 py-[2px] rounded-md truncate leading-none"
                        >
                          {smart.hostname}
                        </span>
                      </div>
                      <p
                        data-testid="clipboard-text-preview"
                        className="text-[10.5px] text-[#D1D5DB] leading-[1.35] line-clamp-2 break-all my-auto pt-1"
                      >
                        {smart.pathDisplay}
                      </p>
                      <span className="text-[8.5px] text-[#8E939E] tabular-nums leading-none">
                        {relTime}
                      </span>
                    </div>
                  ) : smart.kind === 'code' ? (
                    <div className="w-full h-full p-2 flex flex-col justify-between">
                      <div className="flex items-center gap-1 text-[#8E939E] pr-5">
                        <Code2
                          className="w-3 h-3 shrink-0"
                          style={{ color: 'var(--milu-accent, #7dd3fc)' }}
                        />
                        <span className="text-[8.5px] font-semibold uppercase tracking-wider leading-none">
                          Code
                        </span>
                      </div>
                      <p
                        data-testid="clipboard-text-preview"
                        className="font-mono text-[10.5px] text-[#D8DEE9] leading-[1.32] line-clamp-3 break-all my-auto pt-0.5"
                      >
                        {item.preview || item.content}
                      </p>
                      <span className="text-[8.5px] text-[#8E939E] tabular-nums leading-none">
                        {relTime}
                      </span>
                    </div>
                  ) : (
                    <div className="w-full h-full p-2 flex flex-col justify-between">
                      <div className="flex items-center gap-1 text-[#7E8591] pr-5">
                        <AlignLeft className="w-3 h-3 shrink-0" />
                        <span className="text-[8.5px] font-semibold uppercase tracking-wider leading-none">
                          Text
                        </span>
                      </div>
                      <p
                        data-testid="clipboard-text-preview"
                        className="text-[11px] text-[#E5E7EB] leading-[1.35] line-clamp-3 break-words my-auto pt-0.5"
                      >
                        {item.preview || item.content}
                      </p>
                      <span className="text-[8.5px] text-[#8E939E] tabular-nums leading-none">
                        {relTime}
                      </span>
                    </div>
                  )}

                  {/* Click-to-Copy Feedback Overlay */}
                  <AnimatePresence>
                    {isCopied && (
                      <motion.div
                        key="copied-overlay"
                        data-testid="clipboard-item-copied"
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 z-30 bg-black/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-1 pointer-events-none"
                      >
                        <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center">
                          <Check className="w-3.5 h-3.5 text-emerald-300 stroke-[2.5]" />
                        </div>
                        <span className="text-[10px] font-medium text-emerald-300 tracking-wide">
                          Copied
                        </span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
            </div>

            {/* Left Horizontal Scroll Button (always visible; muted disabled state at far left) */}
            <button
              type="button"
              data-testid="clipboard-scroll-left"
              disabled={!scrollEdges.left}
              aria-label="Scroll clipboard left"
              onClick={(e) => {
                e.stopPropagation()
                if (scrollEdges.left) handleScrollDeck(-180, e)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className={`absolute left-1 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full border flex items-center justify-center transition-colors duration-150 pointer-events-auto ${scrollEdges.left
                ? 'bg-[#0b0b0e]/95 border-white/20 text-white/85 hover:text-white hover:border-cyan-400/50 hover:bg-[#0b0b0e] cursor-pointer shadow-lg'
                : 'bg-[#0b0b0e]/60 border-white/5 text-white/20 cursor-not-allowed shadow-none'
                }`}
            >
              <ChevronLeft size={14} strokeWidth={2} className="pointer-events-none" />
            </button>

            {/* Right Horizontal Scroll Button (always visible; muted disabled state at far right / no overflow) */}
            <button
              type="button"
              data-testid="clipboard-scroll-right"
              disabled={!scrollEdges.right}
              aria-label="Scroll clipboard right"
              onClick={(e) => {
                e.stopPropagation()
                if (scrollEdges.right) handleScrollDeck(180, e)
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className={`absolute right-1 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full border flex items-center justify-center transition-colors duration-150 pointer-events-auto ${scrollEdges.right
                ? 'bg-[#0b0b0e]/95 border-white/20 text-white/85 hover:text-white hover:border-cyan-400/50 hover:bg-[#0b0b0e] cursor-pointer shadow-lg'
                : 'bg-[#0b0b0e]/60 border-white/5 text-white/20 cursor-not-allowed shadow-none'
                }`}
            >
              <ChevronRight size={14} strokeWidth={2} className="pointer-events-none" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
