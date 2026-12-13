import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Trash2,
  Clock,
  X
} from 'lucide-react'

const STORAGE_KEY = 'milu_calendar_events_v1'

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
]

const WEEKDAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

const MINUTE_STEPS = [
  '00',
  '05',
  '10',
  '15',
  '20',
  '25',
  '30',
  '35',
  '40',
  '45',
  '50',
  '55'
]

const CURATED_EMOJIS = [
  '📅', '⏰', '💼', '💻', '🚀', '🎯', '📌', '📝',
  '📞', '🤝', '📊', '💡', '⚡', '🔥', '✅', '🔔',
  '📚', '🎓', '🧠', '🧪', '🛠️', '🎨', '🎬', '🎧',
  '🎮', '⚽', '🏏', '🏋️', '🏃', '🧘', '🏥', '💊',
  '🎂', '🎉', '🎁', '❤️', '✨', '🌟', '☀️', '🌙',
  '✈️', '🚆', '🚗', '🏠', '🛒', '🍔', '☕', '🍕',
  '💰', '💳', '📈', '🔒', '🔑', '📦', '🧹', '🌱',
  '🐾', '🎵', '📷', '🏆', '🥇', '⏳', '🧭', '💬'
]

function extractFirstGrapheme(str) {
  if (!str) return ''
  const trimmed = str.trim()
  if (!trimmed) return ''
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    try {
      const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
      const iterator = segmenter.segment(trimmed)[Symbol.iterator]()
      const first = iterator.next().value
      if (first && first.segment) return first.segment
    } catch {}
  }
  return Array.from(trimmed)[0] || ''
}

function formatDateKey(year, month, day) {
  const y = String(year)
  const m = String(month + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function loadSavedEvents() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed
      }
    }
  } catch {}
  return {}
}

export default function CalendarModule() {
  const [now] = useState(() => new Date())
  const todayKey = useMemo(
    () => formatDateKey(now.getFullYear(), now.getMonth(), now.getDate()),
    [now]
  )

  const [viewYear, setViewYear] = useState(() => now.getFullYear())
  const [viewMonth, setViewMonth] = useState(() => now.getMonth())
  const [selectedDateKey, setSelectedDateKey] = useState(() => todayKey)

  // Events map: { [dateKey: string]: Array<{ id, title, time, isAllDay }> }
  const [eventsMap, setEventsMap] = useState(() => loadSavedEvents())

  // Inline Month & Year Jump Picker state
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [pickerMode, setPickerMode] = useState('months') // 'months' | 'years'

  // Inline Quick-Add form state
  const [isAddingEvent, setIsAddingEvent] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [selectedEmoji, setSelectedEmoji] = useState('📅')
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false)
  const [customEmojiInput, setCustomEmojiInput] = useState('')
  const [isAllDay, setIsAllDay] = useState(true)
  const [timeHour, setTimeHour] = useState('09')
  const [timeMinute, setTimeMinute] = useState('00')
  const [timeAmPm, setTimeAmPm] = useState('AM')
  const [activeTimePopover, setActiveTimePopover] = useState(null) // null | 'hour' | 'minute'
  const titleInputRef = useRef(null)
  const customEmojiInputRef = useRef(null)

  const hourListRef = useRef(null)
  const minuteListRef = useRef(null)
  const selectedHourRef = useRef(null)
  const selectedMinuteRef = useRef(null)

  // Auto-scroll selected item into view when time popover opens
  useEffect(() => {
    if (activeTimePopover === 'hour' && selectedHourRef.current) {
      selectedHourRef.current.scrollIntoView({ block: 'nearest' })
    }
    if (activeTimePopover === 'minute' && selectedMinuteRef.current) {
      selectedMinuteRef.current.scrollIntoView({ block: 'nearest' })
    }
  }, [activeTimePopover])

  // Click-outside listener for time popovers
  useEffect(() => {
    if (!activeTimePopover) return
    const handlePointerDown = (e) => {
      if (
        activeTimePopover &&
        !e.target.closest('[data-testid="time-popover-hours"]') &&
        !e.target.closest('[data-testid="time-popover-minutes"]') &&
        !e.target.closest('[data-testid="time-hour-btn"]') &&
        !e.target.closest('[data-testid="time-minute-btn"]')
      ) {
        setActiveTimePopover(null)
      }
    }
    window.addEventListener('pointerdown', handlePointerDown)
    return () => window.removeEventListener('pointerdown', handlePointerDown)
  }, [activeTimePopover])

  // Auto-focus title input when Add form opens
  useEffect(() => {
    if (isAddingEvent && !isEmojiPickerOpen && titleInputRef.current) {
      titleInputRef.current.focus()
    }
  }, [isAddingEvent, isEmojiPickerOpen])

  // Auto-focus custom emoji input when Emoji picker opens
  useEffect(() => {
    if (isEmojiPickerOpen && customEmojiInputRef.current) {
      customEmojiInputRef.current.focus()
    }
  }, [isEmojiPickerOpen])

  const saveEvents = (updated) => {
    setEventsMap(updated)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    } catch {}
  }

  // Month navigation handlers
  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const handleJumpToToday = () => {
    const currentDate = new Date()
    setViewYear(currentDate.getFullYear())
    setViewMonth(currentDate.getMonth())
    setSelectedDateKey(formatDateKey(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate()))
    setIsPickerOpen(false)
  }

  // Throttled mouse-wheel navigation refs (~150ms cooldown)
  const lastWheelTimeRef = useRef(0)
  const lastHourWheelRef = useRef(0)
  const lastMinuteWheelRef = useRef(0)

  const handleCalendarWheel = (e) => {
    const nowTs = Date.now()
    if (nowTs - lastWheelTimeRef.current < 150) return

    const isForward = e.deltaY > 0 || e.deltaX > 0
    const isBackward = e.deltaY < 0 || e.deltaX < 0
    if (!isForward && !isBackward) return

    lastWheelTimeRef.current = nowTs

    if (!isPickerOpen) {
      if (isForward) {
        handleNextMonth()
      } else {
        handlePrevMonth()
      }
    } else if (pickerMode === 'months') {
      setViewYear((y) => (isForward ? y + 1 : y - 1))
    } else if (pickerMode === 'years') {
      setViewYear((y) => (isForward ? y + 12 : y - 12))
    }
  }

  const handleHourWheel = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const nowTs = Date.now()
    if (nowTs - lastHourWheelRef.current < 100) return
    lastHourWheelRef.current = nowTs

    const currentH = parseInt(timeHour, 10) || 12
    const delta = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1
    let nextH = currentH + delta
    if (nextH > 12) nextH = 1
    if (nextH < 1) nextH = 12
    setTimeHour(String(nextH).padStart(2, '0'))
  }

  const handleMinuteWheel = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const nowTs = Date.now()
    if (nowTs - lastMinuteWheelRef.current < 100) return
    lastMinuteWheelRef.current = nowTs

    const idx = MINUTE_STEPS.indexOf(timeMinute)
    const currentIdx = idx >= 0 ? idx : 0
    const delta = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1
    let nextIdx = (currentIdx + delta + MINUTE_STEPS.length) % MINUTE_STEPS.length
    setTimeMinute(MINUTE_STEPS[nextIdx])
  }

  const minuteOptions = useMemo(() => {
    if (MINUTE_STEPS.includes(timeMinute)) return MINUTE_STEPS
    return [...MINUTE_STEPS, timeMinute].sort()
  }, [timeMinute])

  // Calendar Grid generation
  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay()
    const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate()

    const cells = []

    // Leading days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i
      const prevDate = new Date(viewYear, viewMonth - 1, d)
      cells.push({
        day: d,
        year: prevDate.getFullYear(),
        month: prevDate.getMonth(),
        isOutside: true,
        dateKey: formatDateKey(prevDate.getFullYear(), prevDate.getMonth(), d)
      })
    }

    // Days in current month
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      cells.push({
        day: d,
        year: viewYear,
        month: viewMonth,
        isOutside: false,
        dateKey: formatDateKey(viewYear, viewMonth, d)
      })
    }

    // Trailing days from next month (compact 5 rows if <= 35, else 6 rows)
    const totalSlots = cells.length <= 35 ? 35 : 42
    const remaining = totalSlots - cells.length
    for (let d = 1; d <= remaining; d++) {
      const nextDate = new Date(viewYear, viewMonth + 1, d)
      cells.push({
        day: d,
        year: nextDate.getFullYear(),
        month: nextDate.getMonth(),
        isOutside: true,
        dateKey: formatDateKey(nextDate.getFullYear(), nextDate.getMonth(), d)
      })
    }

    return cells
  }, [viewYear, viewMonth])

  const handleSelectDay = (cell) => {
    setSelectedDateKey(cell.dateKey)
    if (cell.isOutside) {
      setViewYear(cell.year)
      setViewMonth(cell.month)
    }
  }

  // 12-Year Window for Year Picker
  const yearRangeStart = useMemo(() => {
    return Math.floor(viewYear / 12) * 12
  }, [viewYear])

  const yearRangeList = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => yearRangeStart + i)
  }, [yearRangeStart])

  // Formatted selected date: e.g. "Thu, Nov 19"
  const formattedSelectedDate = useMemo(() => {
    try {
      const d = parseDateKey(selectedDateKey)
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      }).format(d)
    } catch {
      return selectedDateKey
    }
  }, [selectedDateKey])

  // Events for selected date
  const dayEvents = useMemo(() => {
    const list = Array.isArray(eventsMap[selectedDateKey]) ? eventsMap[selectedDateKey] : []
    return [...list].sort((a, b) => {
      // Timed events first, then all-day events
      const aHasTime = Boolean(a.time && !a.isAllDay)
      const bHasTime = Boolean(b.time && !b.isAllDay)
      if (aHasTime && !bHasTime) return -1
      if (!aHasTime && bHasTime) return 1
      if (aHasTime && bHasTime) return (a.time || '').localeCompare(b.time || '')
      return (a.createdAt || 0) - (b.createdAt || 0)
    })
  }, [eventsMap, selectedDateKey])

  const handleAddEvent = () => {
    const trimmed = newTitle.trim()
    if (!trimmed) return

    const formattedTime = isAllDay ? undefined : `${timeHour}:${timeMinute} ${timeAmPm}`

    const newEvt = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: trimmed,
      time: formattedTime,
      isAllDay,
      emoji: selectedEmoji || '📅',
      createdAt: Date.now()
    }

    const currentList = Array.isArray(eventsMap[selectedDateKey]) ? eventsMap[selectedDateKey] : []
    const updated = {
      ...eventsMap,
      [selectedDateKey]: [...currentList, newEvt]
    }

    saveEvents(updated)
    setNewTitle('')
    setSelectedEmoji('📅')
    setIsEmojiPickerOpen(false)
    setCustomEmojiInput('')
    setActiveTimePopover(null)
    setIsAllDay(true)
    setIsAddingEvent(false)
  }

  const handleCloseAddForm = () => {
    setIsAddingEvent(false)
    setNewTitle('')
    setSelectedEmoji('📅')
    setIsEmojiPickerOpen(false)
    setCustomEmojiInput('')
    setActiveTimePopover(null)
    setIsAllDay(true)
  }

  const handleDeleteEvent = (id) => {
    const currentList = Array.isArray(eventsMap[selectedDateKey]) ? eventsMap[selectedDateKey] : []
    const filtered = currentList.filter((e) => e.id !== id)

    const updated = { ...eventsMap }
    if (filtered.length > 0) {
      updated[selectedDateKey] = filtered
    } else {
      delete updated[selectedDateKey]
    }

    saveEvents(updated)
  }

  const isViewingCurrentMonth =
    viewYear === now.getFullYear() && viewMonth === now.getMonth()
  const isTodaySelected = selectedDateKey === todayKey
  const showTodayBtn = !isViewingCurrentMonth || !isTodaySelected

  const isSixRowMonth = calendarCells.length > 35

  return (
    <div
      data-testid="calendar-module"
      className="w-full h-full flex flex-col min-h-0 select-none text-white pointer-events-auto"
    >
      {/* 1. Header Row (NO neon dot, matching Clipboard & Weather typography) */}
      <div className="h-6 shrink-0 mb-1 flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold tracking-wider uppercase text-white/90">
            CALENDAR
          </span>

          {/* Clickable Month & Year Jump Picker Pill */}
          <button
            type="button"
            data-testid="calendar-jump-picker-btn"
            aria-label="Toggle Month and Year Picker"
            onClick={() => {
              setIsPickerOpen((prev) => !prev)
              setPickerMode('months')
            }}
            onWheel={handleCalendarWheel}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
              isPickerOpen
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40'
                : 'text-white/70 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border-white/10 hover:border-white/20'
            }`}
          >
            <span data-testid="calendar-view-month-label">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <ChevronDown
              size={12}
              strokeWidth={2}
              shapeRendering="geometricPrecision"
              className={`transition-transform duration-150 ${
                isPickerOpen ? 'rotate-180 text-cyan-400' : 'text-white/40'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {showTodayBtn && (
            <button
              type="button"
              data-testid="calendar-today-btn"
              onClick={handleJumpToToday}
              className="text-[9px] font-semibold text-cyan-400 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 px-2 py-0.5 rounded-full transition-colors cursor-pointer mr-0.5"
            >
              Today
            </button>
          )}

          <button
            type="button"
            data-testid="calendar-prev-month-btn"
            aria-label="Previous month"
            onClick={handlePrevMonth}
            className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <ChevronLeft size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
          </button>
          <button
            type="button"
            data-testid="calendar-next-month-btn"
            aria-label="Next month"
            onClick={handleNextMonth}
            className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <ChevronRight size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
          </button>
        </div>
      </div>

      {/* 2. Body: 2-Column Bento Grid (Left: Month Grid / Picker, Right: Day Agenda) */}
      <div className="w-full flex-1 min-h-0 grid grid-cols-2 gap-2.5 items-stretch">
        {/* -----------------------------------------------------------------------
            LEFT CARD: COMPACT MONTH GRID or INLINE JUMP PICKER
            ----------------------------------------------------------------------- */}
        <div
          data-testid="calendar-card-grid"
          onWheel={handleCalendarWheel}
          className="bg-white/[0.04] border border-white/15 rounded-xl p-2 min-h-0 h-full flex flex-col justify-between overflow-hidden relative w-full"
        >
          {isPickerOpen ? (
            /* =====================================================================
                INLINE MONTH & YEAR JUMP PICKER
                ===================================================================== */
            <div
              data-testid="calendar-inline-picker"
              className="w-full h-full flex flex-col justify-between"
            >
              {pickerMode === 'months' ? (
                <>
                  {/* Step Year Header */}
                  <div className="flex items-center justify-between pb-1 border-b border-white/10 shrink-0">
                    <button
                      type="button"
                      data-testid="picker-prev-year-btn"
                      onClick={() => setViewYear((y) => y - 1)}
                      className="p-1 rounded text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ChevronLeft size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                    </button>
                    <button
                      type="button"
                      data-testid="picker-switch-to-years-btn"
                      onClick={() => setPickerMode('years')}
                      title="Click to select year range"
                      className="text-[11px] font-bold font-mono tracking-wide text-white/90 hover:text-cyan-300 px-2 py-0.5 rounded hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      {viewYear}
                    </button>
                    <button
                      type="button"
                      data-testid="picker-next-year-btn"
                      onClick={() => setViewYear((y) => y + 1)}
                      className="p-1 rounded text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ChevronRight size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                    </button>
                  </div>

                  {/* 4x3 Months Grid */}
                  <div className="grid grid-cols-4 grid-rows-3 gap-1 flex-1 min-h-0 pt-1.5">
                    {SHORT_MONTHS.map((mName, mIdx) => {
                      const isActive = mIdx === viewMonth
                      return (
                        <button
                          key={mName}
                          type="button"
                          data-testid={`picker-month-${mIdx}`}
                          onClick={() => {
                            setViewMonth(mIdx)
                            setIsPickerOpen(false)
                          }}
                          className={`w-full h-full flex items-center justify-center rounded text-[10px] font-mono transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-400/40'
                              : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {mName}
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : (
                <>
                  {/* Step 12-Year Window Header */}
                  <div className="flex items-center justify-between pb-1 border-b border-white/10 shrink-0">
                    <button
                      type="button"
                      data-testid="picker-prev-year-range-btn"
                      onClick={() => setViewYear((y) => y - 12)}
                      className="p-1 rounded text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ChevronLeft size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                    </button>
                    <span className="text-[10px] font-bold font-mono text-white/80">
                      {yearRangeStart}–{yearRangeStart + 11}
                    </span>
                    <button
                      type="button"
                      data-testid="picker-next-year-range-btn"
                      onClick={() => setViewYear((y) => y + 12)}
                      className="p-1 rounded text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ChevronRight size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                    </button>
                  </div>

                  {/* 4x3 Years Grid */}
                  <div className="grid grid-cols-4 grid-rows-3 gap-1 flex-1 min-h-0 pt-1.5">
                    {yearRangeList.map((yVal) => {
                      const isActive = yVal === viewYear
                      return (
                        <button
                          key={yVal}
                          type="button"
                          data-testid={`picker-year-${yVal}`}
                          onClick={() => {
                            setViewYear(yVal)
                            setPickerMode('months')
                          }}
                          className={`w-full h-full flex items-center justify-center rounded text-[10px] font-mono transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-400/40'
                              : 'text-white/70 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {yVal}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* =====================================================================
                STANDARD DAY GRID
                ===================================================================== */
            <>
              {/* Weekday Labels Header */}
              <div className="grid grid-cols-7 mb-0.5">
                {WEEKDAY_NAMES.map((w, idx) => (
                  <span
                    key={idx}
                    className="text-[9px] font-bold text-white/40 text-center tracking-wider uppercase leading-none py-0.5"
                  >
                    {w}
                  </span>
                ))}
              </div>

              {/* Day Cells Grid */}
              <div
                data-testid="calendar-days-container"
                className={`w-full flex-1 min-h-0 grid grid-cols-7 ${
                  isSixRowMonth ? 'grid-rows-6 gap-y-[1px]' : 'grid-rows-5 gap-y-0.5'
                } gap-x-0.5`}
              >
                {calendarCells.map((cell) => {
                  const isSelected = cell.dateKey === selectedDateKey
                  const isToday = cell.dateKey === todayKey
                  const hasEvents =
                    Array.isArray(eventsMap[cell.dateKey]) && eventsMap[cell.dateKey].length > 0

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      data-testid={`calendar-day-${cell.dateKey}`}
                      data-selected={isSelected ? 'true' : 'false'}
                      data-today={isToday ? 'true' : 'false'}
                      data-outside={cell.isOutside ? 'true' : 'false'}
                      onClick={() => handleSelectDay(cell)}
                      className={`w-full h-full flex flex-col items-center justify-center rounded transition-colors relative cursor-pointer ${
                        isSelected
                          ? 'bg-cyan-400/20 border border-cyan-400/60 text-cyan-200 font-semibold shadow-sm'
                          : isToday
                          ? 'text-cyan-400 font-bold bg-white/[0.04] border border-cyan-400/25'
                          : cell.isOutside
                          ? 'text-white/25 hover:text-white/50'
                          : 'text-white/80 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="text-[11px] font-mono tabular-nums leading-none font-medium">
                        {cell.day}
                      </span>
                      {hasEvents && (
                        <span
                          data-testid={`calendar-event-dot-${cell.dateKey}`}
                          className={`w-1 h-1 rounded-full absolute bottom-0.5 ${
                            isSelected ? 'bg-cyan-300' : 'bg-cyan-400'
                          }`}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {/* -----------------------------------------------------------------------
            RIGHT CARD: SELECTED DAY AGENDA
            ----------------------------------------------------------------------- */}
        <div
          data-testid="calendar-card-agenda"
          className="bg-white/[0.04] border border-white/15 rounded-xl px-2.5 py-1.5 min-h-0 h-full flex flex-col justify-between overflow-hidden relative w-full"
        >
          {/* Agenda Header */}
          <div className="shrink-0 flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10">
            {isAddingEvent ? (
              <>
                <div className="flex items-center gap-1.5 min-w-0 mr-1">
                  <span
                    data-testid="calendar-selected-date-label"
                    className="text-[10.5px] font-bold text-white/90 truncate"
                  >
                    {formattedSelectedDate}
                  </span>
                  {isEmojiPickerOpen && (
                    <span className="text-[8px] font-mono text-cyan-400 bg-cyan-500/15 border border-cyan-400/30 px-1 py-0.2 rounded shrink-0">
                      Emoji
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isEmojiPickerOpen && (
                    /* Single-line whitespace-nowrap segmented toggle */
                    <div className="flex items-center rounded-lg bg-black/40 border border-white/10 p-0.5 whitespace-nowrap">
                      <button
                        type="button"
                        data-testid="time-mode-allday"
                        onClick={() => setIsAllDay(true)}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-medium transition-colors cursor-pointer ${
                          isAllDay
                            ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                            : 'text-white/40 hover:text-white/70'
                        }`}
                      >
                        All day
                      </button>
                      <button
                        type="button"
                        data-testid="time-mode-settime"
                        onClick={() => setIsAllDay(false)}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-medium transition-colors cursor-pointer ${
                          !isAllDay
                            ? 'bg-cyan-500/20 text-cyan-300 font-semibold'
                            : 'text-white/40 hover:text-white/70'
                        }`}
                      >
                        Set time
                      </button>
                    </div>
                  )}

                  {/* Crisp X close button */}
                  <button
                    type="button"
                    data-testid="calendar-add-event-btn"
                    aria-label={isEmojiPickerOpen ? 'Close emoji picker' : 'Close form'}
                    onClick={() => {
                      if (isEmojiPickerOpen) {
                        setIsEmojiPickerOpen(false)
                        setCustomEmojiInput('')
                      } else {
                        handleCloseAddForm()
                      }
                    }}
                    className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <X size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    data-testid="calendar-selected-date-label"
                    className="text-[10.5px] font-bold text-white/90 truncate"
                  >
                    {formattedSelectedDate}
                  </span>
                  {isTodaySelected && (
                    <span className="text-[8px] font-mono text-cyan-400 bg-cyan-500/15 border border-cyan-400/30 px-1 py-0.2 rounded">
                      Today
                    </span>
                  )}
                  {dayEvents.length > 0 && (
                    <span
                      data-testid="calendar-event-count-badge"
                      className="text-[8.5px] font-mono text-white/40 bg-white/[0.06] px-1.5 py-0.2 rounded border border-white/5"
                    >
                      {dayEvents.length}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="calendar-add-event-btn"
                  aria-label="Add event"
                  onClick={() => {
                    setIsAddingEvent(true)
                    setNewTitle('')
                    setSelectedEmoji('📅')
                    setIsEmojiPickerOpen(false)
                    setCustomEmojiInput('')
                    setIsAllDay(true)
                  }}
                  className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Plus size={14} strokeWidth={2} shapeRendering="geometricPrecision" />
                </button>
              </>
            )}
          </div>

          {/* Agenda Content: Inline Add Form vs Event List */}
          {isAddingEvent ? (
            isEmojiPickerOpen ? (
              /* =========================================================================
                  IN-CARD EMOJI PICKER VIEW (Search/Custom input + 64 Curated Emojis)
                  ========================================================================= */
              <div
                data-testid="calendar-emoji-picker"
                className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden"
              >
                {/* Search / Custom Emoji Input Row */}
                <div className="h-[26px] shrink-0 flex items-center gap-1.5 mb-1.5 w-full">
                  <input
                    ref={customEmojiInputRef}
                    type="text"
                    data-testid="calendar-custom-emoji-input"
                    value={customEmojiInput}
                    onChange={(e) => {
                      const val = e.target.value
                      setCustomEmojiInput(val)
                      const grapheme = extractFirstGrapheme(val)
                      if (grapheme) {
                        setSelectedEmoji(grapheme)
                        setCustomEmojiInput('')
                        setIsEmojiPickerOpen(false)
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const grapheme = extractFirstGrapheme(customEmojiInput)
                        if (grapheme) {
                          setSelectedEmoji(grapheme)
                          setCustomEmojiInput('')
                          setIsEmojiPickerOpen(false)
                        }
                      }
                      if (e.key === 'Escape') {
                        setIsEmojiPickerOpen(false)
                        setCustomEmojiInput('')
                      }
                    }}
                    placeholder="Type or paste any emoji (Win + .)..."
                    className="flex-1 min-w-0 h-[26px] bg-black/50 border border-white/15 focus:border-cyan-400/50 rounded-md px-2 text-[11px] text-white placeholder-white/30 focus:outline-none select-text transition-colors"
                  />
                  <button
                    type="button"
                    data-testid="calendar-emoji-back-btn"
                    onClick={() => {
                      setIsEmojiPickerOpen(false)
                      setCustomEmojiInput('')
                    }}
                    className="h-[26px] px-2 text-[11px] font-medium text-white/60 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 rounded-md transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    <ChevronLeft size={12} strokeWidth={2} shapeRendering="geometricPrecision" />
                    <span>Back</span>
                  </button>
                </div>

                {/* Curated 64-Emoji Grid */}
                <div className="flex-1 min-h-0 overflow-y-auto milu-clipboard-deck-scroll border border-white/5 rounded-lg bg-black/20 p-1">
                  <div className="grid grid-cols-8 gap-1">
                    {CURATED_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        data-testid={`emoji-option-${em}`}
                        onClick={() => {
                          setSelectedEmoji(em)
                          setIsEmojiPickerOpen(false)
                          setCustomEmojiInput('')
                        }}
                        className={`h-6 rounded flex items-center justify-center text-[13px] cursor-pointer transition-colors ${
                          selectedEmoji === em
                            ? 'bg-cyan-500/25 border border-cyan-400/50'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* =========================================================================
                  INLINE QUICK-ADD FORM (full card width, flex flex-col justify-between)
                  ========================================================================= */
              <div
                data-testid="calendar-add-form"
                className="flex-1 min-h-0 flex flex-col justify-between"
              >
                {/* Row 1 — Title Input with Compact Emoji Trigger */}
                <div className="relative flex items-center gap-1.5 w-full h-[26px] shrink-0">
                  <button
                    type="button"
                    data-testid="calendar-emoji-trigger-btn"
                    onClick={() => setIsEmojiPickerOpen(true)}
                    title="Choose emoji"
                    className="w-[26px] h-[26px] rounded-lg bg-black/50 border border-white/15 hover:border-cyan-400/50 flex items-center justify-center text-[13px] shrink-0 cursor-pointer transition-colors"
                  >
                    {selectedEmoji}
                  </button>

                  <input
                    ref={titleInputRef}
                    type="text"
                    data-testid="calendar-event-title-input"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddEvent()
                      if (e.key === 'Escape') {
                        if (activeTimePopover) setActiveTimePopover(null)
                        else handleCloseAddForm()
                      }
                    }}
                    placeholder="Event title (Enter to save)..."
                    autoFocus
                    className="flex-1 min-w-0 h-[26px] bg-black/50 border border-white/15 focus:border-cyan-400/50 rounded-lg px-2 text-[11.5px] text-white placeholder-white/30 focus:outline-none select-text transition-colors"
                  />
                </div>

                {/* Row 2 — When Set time is active: In-Card Scrollable Time Picker */}
                {!isAllDay ? (
                  <div
                    data-testid="custom-time-picker"
                    className="relative w-full h-[26px] px-2 rounded-lg border border-white/15 bg-white/[0.04] flex items-center justify-between shrink-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <Clock
                        size={14}
                        strokeWidth={2}
                        shapeRendering="geometricPrecision"
                        className="text-cyan-400 shrink-0"
                      />

                      <div className="relative flex items-center gap-0.5 font-mono">
                        {/* Hour Button */}
                        <button
                          type="button"
                          data-testid="time-hour-btn"
                          onClick={() => setActiveTimePopover((p) => (p === 'hour' ? null : 'hour'))}
                          onWheel={handleHourWheel}
                          title="Hour (click to pick, or scroll wheel)"
                          className={`px-1.5 py-0.5 rounded text-[12px] font-semibold tabular-nums cursor-pointer transition-colors ${
                            activeTimePopover === 'hour'
                              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/40'
                              : 'text-white hover:bg-white/10'
                          }`}
                        >
                          {timeHour}
                        </button>

                        <span className="text-[12px] font-bold text-white/50 select-none pb-0.5">:</span>

                        {/* Minute Button */}
                        <button
                          type="button"
                          data-testid="time-minute-btn"
                          onClick={() => setActiveTimePopover((p) => (p === 'minute' ? null : 'minute'))}
                          onWheel={handleMinuteWheel}
                          title="Minute (click to pick, or scroll wheel)"
                          className={`px-1.5 py-0.5 rounded text-[12px] font-semibold tabular-nums cursor-pointer transition-colors ${
                            activeTimePopover === 'minute'
                              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/40'
                              : 'text-white hover:bg-white/10'
                          }`}
                        >
                          {timeMinute}
                        </button>

                        {/* In-Card Scrollable Hour Popover */}
                        {activeTimePopover === 'hour' && (
                          <div
                            ref={hourListRef}
                            data-testid="time-popover-hours"
                            className="absolute bottom-full mb-1 left-0 z-30 w-12 max-h-[72px] overflow-y-auto milu-clipboard-deck-scroll bg-[#151619] border border-white/20 rounded-lg shadow-2xl p-0.5 space-y-0.5"
                          >
                            {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(
                              (h) => {
                                const isSelected = h === timeHour
                                return (
                                  <button
                                    key={h}
                                    ref={isSelected ? selectedHourRef : null}
                                    type="button"
                                    data-testid={`time-option-hour-${h}`}
                                    onClick={() => {
                                      setTimeHour(h)
                                      setActiveTimePopover(null)
                                    }}
                                    className={`w-full h-5 flex items-center justify-center rounded text-[10.5px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-cyan-500/25 text-cyan-300 font-bold border border-cyan-400/40'
                                        : 'text-white/70 hover:bg-white/10 hover:text-white'
                                    }`}
                                  >
                                    {h}
                                  </button>
                                )
                              }
                            )}
                          </div>
                        )}

                        {/* In-Card Scrollable Minute Popover */}
                        {activeTimePopover === 'minute' && (
                          <div
                            ref={minuteListRef}
                            data-testid="time-popover-minutes"
                            className="absolute bottom-full mb-1 left-6 z-30 w-12 max-h-[72px] overflow-y-auto milu-clipboard-deck-scroll bg-[#151619] border border-white/20 rounded-lg shadow-2xl p-0.5 space-y-0.5"
                          >
                            {minuteOptions.map((m) => {
                              const isSelected = m === timeMinute
                              return (
                                <button
                                  key={m}
                                  ref={isSelected ? selectedMinuteRef : null}
                                  type="button"
                                  data-testid={`time-option-minute-${m}`}
                                  onClick={() => {
                                    setTimeMinute(m)
                                    setActiveTimePopover(null)
                                  }}
                                  className={`w-full h-5 flex items-center justify-center rounded text-[10.5px] font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-cyan-500/25 text-cyan-300 font-bold border border-cyan-400/40'
                                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                                  }`}
                                >
                                  {m}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="time-toggle-ampm"
                      onClick={() => setTimeAmPm((p) => (p === 'AM' ? 'PM' : 'AM'))}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 transition-colors cursor-pointer uppercase select-none"
                    >
                      {timeAmPm}
                    </button>
                  </div>
                ) : (
                  <div className="w-full h-[26px] px-1.5 rounded-lg border border-white/10 bg-white/[0.02] flex items-center gap-1 text-white/45 shrink-0 min-w-0">
                    <Clock
                      size={13}
                      strokeWidth={2}
                      shapeRendering="geometricPrecision"
                      className="text-white/30 shrink-0"
                    />
                    <span className="text-[11px] tracking-tight text-white/45 truncate select-none">
                      All-day · Set time for chime alert
                    </span>
                  </div>
                )}

                {/* Row 3 — Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/10 shrink-0">
                  <button
                    type="button"
                    onClick={handleCloseAddForm}
                    className="h-[24px] px-3 text-[11px] font-medium text-white/50 hover:text-white/80 rounded-md hover:bg-white/[0.06] transition-colors cursor-pointer flex items-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="calendar-save-event-btn"
                    onClick={handleAddEvent}
                    className="h-[24px] px-3 text-[11px] font-medium bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 hover:bg-cyan-500/30 rounded-md transition-colors cursor-pointer flex items-center shadow-sm"
                  >
                    Save
                  </button>
                </div>
              </div>
            )
          ) : (
            /* =========================================================================
                EVENT LIST / EMPTY STATE
                ========================================================================= */
            <div className="flex-1 min-h-0 flex flex-col justify-between py-0.5">
              {dayEvents.length > 0 ? (
                <div
                  data-testid="calendar-event-list"
                  className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5"
                >
                  {dayEvents.map((evt) => (
                    <div
                      key={evt.id}
                      data-testid={`calendar-event-item-${evt.id}`}
                      className="group flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span
                          data-testid={`calendar-event-emoji-${evt.id}`}
                          className="text-[14px] leading-none shrink-0 select-none"
                        >
                          {evt.emoji || '📅'}
                        </span>
                        <span
                          className={`text-[8px] font-mono px-1 py-0.2 rounded shrink-0 ${
                            evt.time
                              ? 'text-cyan-400/90 bg-cyan-500/10 border border-cyan-400/20'
                              : 'text-white/40 bg-white/[0.05] border border-white/10 uppercase'
                          }`}
                        >
                          {evt.time || 'All day'}
                        </span>
                        <span className="text-[9.5px] text-white/85 truncate font-medium">
                          {evt.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid={`calendar-delete-event-${evt.id}`}
                        onClick={() => handleDeleteEvent(evt.id)}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-white/30 hover:text-rose-400 transition-all cursor-pointer shrink-0"
                        aria-label="Delete event"
                      >
                        <Trash2 size={12} strokeWidth={2} shapeRendering="geometricPrecision" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  data-testid="calendar-empty-state"
                  className="flex-1 min-h-0 flex flex-col items-center justify-center text-center p-2 text-white/40"
                >
                  <Calendar size={16} strokeWidth={2} shapeRendering="geometricPrecision" className="text-white/30 mb-1" />
                  <span className="text-[9.5px] text-white/50 mb-1.5">No events scheduled</span>
                  <button
                    type="button"
                    data-testid="calendar-empty-add-btn"
                    onClick={() => setIsAddingEvent(true)}
                    className="text-[9px] font-semibold text-cyan-300 bg-cyan-500/15 border border-cyan-400/30 hover:bg-cyan-500/25 px-2 py-0.5 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus size={12} strokeWidth={2} shapeRendering="geometricPrecision" />
                    <span>Add event</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
