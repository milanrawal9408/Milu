import React, { useState, useEffect, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import { Plus, Trash2, Check, Pencil, Flag, Calendar, X } from 'lucide-react'
import {
  getTodayDateString,
  getTomorrowDateString,
  formatDueDate,
  isDueDateOverdue,
  parseLocalDateString
} from '../../utils/taskDates.js'

const DEFAULT_TODOS = [
  { id: '1', text: 'Review project milestones', completed: true },
  { id: '2', text: 'Drink a glass of water', completed: false },
  { id: '3', text: 'Plan afternoon focus sprint', completed: false }
]

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Completed' }
]

const PRIORITIES = [
  { id: 'high', label: 'High', dotClass: 'bg-rose-400/90', activeText: 'text-rose-300', flagClass: 'text-rose-400/90' },
  { id: 'medium', label: 'Medium', dotClass: 'bg-amber-400/85', activeText: 'text-amber-300', flagClass: 'text-amber-400/85' },
  { id: 'low', label: 'Low', dotClass: 'bg-[#9CA3AF]', activeText: 'text-[#D4D4D8]', flagClass: 'text-[#9CA3AF]' }
]

const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((p) => [p.id, p]))

const RING_RADIUS = 4.5
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export default function TodoModule() {
  const [todos, setTodos] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_todos')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) return parsed
      }
    } catch { }
    return DEFAULT_TODOS
  })
  const [inputValue, setInputValue] = useState('')
  const [filter, setFilter] = useState('all')

  // Inline edit state
  const [editingId, setEditingId] = useState(null)
  const [editingValue, setEditingValue] = useState('')
  const editCancelledRef = useRef(false)
  const editInputRef = useRef(null)

  // Contextual popover state: { taskId: string, type: 'priority' | 'dueDate' } | null
  const [activePopover, setActivePopover] = useState(null)

  const inputRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem('milu_todos', JSON.stringify(todos))
    } catch (e) {
      console.error('Failed to save todos:', e)
    }
  }, [todos])

  // Auto-focus inline edit input and place caret at end
  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus()
      const len = editInputRef.current.value.length
      try {
        editInputRef.current.setSelectionRange(len, len)
      } catch { }
    }
  }, [editingId])

  // Close contextual popover on Escape without collapsing Milu's expanded island
  useEffect(() => {
    if (!activePopover) return
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setActivePopover(null)
      }
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [activePopover])

  const updateTodos = (updater) => {
    setTodos((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      try {
        localStorage.setItem('milu_todos', JSON.stringify(next))
      } catch (e) {
        console.error('Failed to save todos:', e)
      }
      return next
    })
  }

  const toggleTodo = (id, e) => {
    e?.stopPropagation()
    if (editingId === id) return
    updateTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    )
  }

  const deleteTodo = (id, e) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (editingId === id) {
      editCancelledRef.current = true
      setEditingId(null)
      setEditingValue('')
    }
    if (activePopover?.taskId === id) {
      setActivePopover(null)
    }
    updateTodos((prev) => prev.filter((t) => t.id !== id))
  }

  // Inline editing handlers
  const startEditing = (todo, e) => {
    e?.preventDefault()
    e?.stopPropagation()
    setActivePopover(null)
    editCancelledRef.current = false
    setEditingId(todo.id)
    setEditingValue(todo.text)
  }

  const cancelEditing = (e) => {
    e?.preventDefault()
    e?.stopPropagation()
    editCancelledRef.current = true
    setEditingId(null)
    setEditingValue('')
  }

  const commitEditing = (e) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (editCancelledRef.current || !editingId) return

    const currentTask = todos.find((t) => t.id === editingId)
    const raw = editInputRef.current ? editInputRef.current.value : editingValue
    const trimmed = raw.trim()

    // Exit cleanly without persisting if empty/whitespace or unchanged
    if (!currentTask || !trimmed || trimmed === currentTask.text) {
      setEditingId(null)
      setEditingValue('')
      return
    }

    const targetId = editingId
    setEditingId(null)
    setEditingValue('')
    updateTodos((prev) =>
      prev.map((t) => (t.id === targetId ? { ...t, text: trimmed } : t))
    )
  }

  // Priority & Due Date handlers
  const openPopover = (taskId, type, e) => {
    e?.preventDefault()
    e?.stopPropagation()
    if (editingId) {
      commitEditing()
    }
    setActivePopover((prev) =>
      prev && prev.taskId === taskId && prev.type === type ? null : { taskId, type }
    )
  }

  const setTaskPriority = (taskId, priority, e) => {
    e?.preventDefault()
    e?.stopPropagation()
    const normalized = priority && PRIORITY_MAP[priority] ? priority : null
    updateTodos((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t
        if ((t.priority || null) === normalized) return t
        return { ...t, priority: normalized }
      })
    )
    setActivePopover(null)
  }

  const setTaskDueDate = (taskId, dateStr, e) => {
    e?.preventDefault()
    e?.stopPropagation()
    const normalized = dateStr && parseLocalDateString(dateStr) ? dateStr : null
    updateTodos((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t
        if ((t.dueDate || null) === normalized) return t
        return { ...t, dueDate: normalized }
      })
    )
    setActivePopover(null)
  }

  const handleAdd = (e) => {
    e?.preventDefault()
    e?.stopPropagation()
    const rawValue = inputRef.current ? inputRef.current.value : inputValue
    const trimmed = rawValue.trim()
    if (!trimmed) {
      inputRef.current?.focus()
      return
    }
    const newTodo = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: trimmed,
      completed: false
    }
    // Clear synchronously on the DOM input as well to prevent any double-submit in the same event tick
    if (inputRef.current) {
      inputRef.current.value = ''
    }
    setInputValue('')
    updateTodos((prev) => [newTodo, ...prev])
    if (filter === 'completed') {
      setFilter('all')
    }
    if (listRef.current) {
      listRef.current.scrollTop = 0
    }
    inputRef.current?.focus()
  }

  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
      handleAdd(e)
    }
  }

  const completedCount = useMemo(
    () => todos.filter((t) => t.completed).length,
    [todos]
  )
  const totalCount = todos.length
  const progressRatio = totalCount > 0 ? completedCount / totalCount : 0
  const ringDashOffset = Number((RING_CIRCUMFERENCE * (1 - progressRatio)).toFixed(2))
  const allCompleted = totalCount > 0 && completedCount === totalCount
  const hasInput = inputValue.trim().length > 0

  const filteredTodos = useMemo(() => {
    if (filter === 'active') return todos.filter((t) => !t.completed)
    if (filter === 'completed') return todos.filter((t) => t.completed)
    return todos
  }, [todos, filter])

  const popoverTask = activePopover
    ? todos.find((t) => t.id === activePopover.taskId) || null
    : null

  const todayStr = getTodayDateString()
  const tomorrowStr = getTomorrowDateString()

  let emptyTitle = 'No tasks yet'
  let emptySubtitle = 'Add one above to plan your day'
  if (totalCount > 0 && filter === 'active') {
    emptyTitle = 'All caught up'
    emptySubtitle = 'Everything on your list is complete'
  } else if (totalCount > 0 && filter === 'completed') {
    emptyTitle = 'No completed tasks'
    emptySubtitle = 'Completed items will appear here'
  }

  return (
    <div className="relative w-full h-full flex flex-col min-h-0 pt-0.5 pb-1 px-2 select-none text-white pointer-events-auto">
      {/* Header: Restrained TASKS title + sculptural progress ring + understated text filters */}
      <div className="w-full flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-[9.5px] font-semibold tracking-[0.18em] uppercase text-[#A1A1AA] leading-none">
            Tasks
          </span>

          {/* Subtle Completion Ring & Count */}
          <div
            className="flex items-center gap-1.5 shrink-0"
            title={`${completedCount} of ${totalCount} tasks completed`}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              className="-rotate-90 shrink-0"
              aria-hidden="true"
            >
              <circle
                cx="6"
                cy="6"
                r={RING_RADIUS}
                stroke="rgba(255, 255, 255, 0.22)"
                strokeWidth="1.5"
              />
              <motion.circle
                cx="6"
                cy="6"
                r={RING_RADIUS}
                stroke={allCompleted ? '#34d399' : '#38bdf8'}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                initial={false}
                animate={{
                  strokeDashoffset: ringDashOffset,
                  stroke: allCompleted ? '#34d399' : '#38bdf8'
                }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
            <span className="text-[10.5px] font-medium tabular-nums text-[#A1A1AA] leading-none">
              <span className={allCompleted ? 'text-emerald-300' : 'text-[#E5E7EB]'}>
                {completedCount}
              </span>
              /{totalCount}
            </span>
          </div>
        </div>

        {/* Minimal Borderless Text Filters */}
        <div
          role="tablist"
          aria-label="Filter tasks"
          className="flex items-center gap-3 shrink-0"
        >
          {FILTERS.map((f) => {
            const isActive = filter === f.id
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={(e) => {
                  e.stopPropagation()
                  setFilter(f.id)
                }}
                className={`relative py-0.5 text-[11px] font-medium transition-colors duration-150 pointer-events-auto cursor-pointer leading-none ${isActive ? 'text-[#E5E7EB]' : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
              >
                <span>{f.label}</span>
                {isActive && (
                  <motion.div
                    layoutId="tasksFilterUnderline"
                    className="absolute left-0 right-0 -bottom-[2px] h-[1.5px] rounded-full bg-cyan-400 pointer-events-none"
                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Primary Action: Recessed Elevated Task Input */}
      <form
        onSubmit={handleAdd}
        onClick={(e) => {
          e.stopPropagation()
          inputRef.current?.focus()
        }}
        className="w-full h-8 mt-2 shrink-0 flex items-center gap-2 rounded-[10px] bg-white/[0.07] hover:bg-white/[0.09] focus-within:bg-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ring-1 ring-white/[0.10] focus-within:ring-cyan-400/45 pl-3 pr-1.5 transition-all duration-150 pointer-events-auto cursor-text"
      >
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleInputKeyDown}
          onClick={(e) => e.stopPropagation()}
          placeholder="New task..."
          aria-label="New task"
          className="flex-1 h-full min-w-0 bg-transparent text-[12.5px] font-normal tracking-[-0.005em] text-[#E5E7EB] placeholder-[#9CA3AF] focus:outline-none pointer-events-auto select-text"
        />
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
          onClick={handleAdd}
          aria-disabled={!hasInput}
          title="Add task"
          aria-label="Add task"
          className={`w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0 transition-all duration-150 pointer-events-auto ${hasInput
            ? 'bg-cyan-400 text-black shadow-[0_1px_8px_rgba(56,189,248,0.28)] hover:bg-cyan-300 hover:scale-105 active:scale-95 cursor-pointer'
            : 'bg-white/[0.11] text-[#A1A1AA] hover:text-[#E5E7EB] hover:bg-white/[0.16] cursor-default'
            }`}
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.2] pointer-events-none" />
        </button>
      </form>

      {/* Borderless, Airy Scrollable Task List */}
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto mt-1.5 space-y-0.5 pr-0.5 scroll-smooth milu-tasks-scroll"
      >
        {filteredTodos.length === 0 ? (
          <motion.div
            key={`empty-${filter}`}
            initial={{ opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="h-full flex flex-col items-center justify-center text-center px-4"
          >
            <span className="text-[12px] font-medium text-[#D4D4D8] tracking-[-0.01em] leading-snug">
              {emptyTitle}
            </span>
            <span className="text-[10.5px] text-[#A1A1AA] mt-0.5 leading-snug">
              {emptySubtitle}
            </span>
          </motion.div>
        ) : (
          filteredTodos.map((todo) => {
            const isEditing = editingId === todo.id
            const priorityMeta = todo.priority ? PRIORITY_MAP[todo.priority] : null
            const dueLabel = todo.dueDate ? formatDueDate(todo.dueDate) : ''
            const overdue = isDueDateOverdue(todo.dueDate, todo.completed)
            const isToday = todo.dueDate === todayStr && !todo.completed
            const hasPopoverOpen = activePopover?.taskId === todo.id

            let dueColorClass = 'text-[#A1A1AA]'
            if (todo.completed) {
              dueColorClass = 'text-[#7A7A80]'
            } else if (overdue) {
              dueColorClass = 'text-rose-400'
            } else if (isToday) {
              dueColorClass = 'text-cyan-300'
            }

            return (
              <motion.div
                key={todo.id}
                initial={{ opacity: 0, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                role="checkbox"
                aria-checked={todo.completed}
                tabIndex={isEditing ? -1 : 0}
                onClick={(e) => toggleTodo(todo.id, e)}
                onKeyDown={(e) => {
                  if (isEditing) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    toggleTodo(todo.id, e)
                  }
                }}
                className={`relative flex items-center justify-between gap-2 px-2 py-[5px] min-h-[30px] rounded-[9px] group transition-colors duration-150 pointer-events-auto focus-visible:outline-none focus-visible:bg-white/[0.08] ${isEditing || hasPopoverOpen
                  ? 'bg-[#141518]'
                  : 'hover:bg-[#141518] active:bg-[#191a1f] cursor-pointer'
                  }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {/* Tactile Circular Checkbox */}
                  <span
                    onClick={(e) => {
                      if (isEditing) {
                        e.stopPropagation()
                      }
                    }}
                    className={`w-[15px] h-[15px] rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${todo.completed
                      ? 'bg-cyan-400/20 border-[1.5px] border-cyan-400/75 text-cyan-300'
                      : 'border-[1.5px] border-[#71717A] bg-transparent group-hover:border-[#D4D4D8] group-hover:bg-white/[0.06]'
                      }`}
                  >
                    {todo.completed && (
                      <motion.span
                        initial={{ scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                        className="flex items-center justify-center"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[2.8]" />
                      </motion.span>
                    )}
                  </span>

                  {/* Task Label or Inline Edit Input */}
                  {isEditing ? (
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editingValue}
                      onChange={(e) => setEditingValue(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onBlur={() => commitEditing()}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                          commitEditing(e)
                        } else if (e.key === 'Escape') {
                          cancelEditing(e)
                        }
                      }}
                      aria-label="Edit task name"
                      className="flex-1 min-w-0 bg-white/[0.08] ring-1 ring-cyan-400/50 rounded-md px-1.5 py-[1px] text-[13px] font-normal tracking-[-0.01em] text-[#E5E7EB] focus:outline-none select-text leading-snug"
                    />
                  ) : (
                    <span
                      title={todo.text}
                      className={`text-[13px] font-normal tracking-[-0.01em] truncate leading-snug transition-colors duration-200 ${todo.completed
                        ? 'line-through text-[#7A7A80] decoration-[#7A7A80]/70'
                        : 'text-[#E5E7EB] group-hover:text-white'
                        }`}
                    >
                      {todo.text}
                    </span>
                  )}
                </div>

                {/* Right Side: Inline Edit Controls OR Subtle Metadata + Hover-Revealed Contextual Actions */}
                {isEditing ? (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                      }}
                      onClick={commitEditing}
                      title="Save edit"
                      aria-label="Save edit"
                      className="p-1 rounded-md text-cyan-300 hover:bg-cyan-400/15 transition-colors pointer-events-auto cursor-pointer"
                    >
                      <Check className="w-3 h-3 stroke-[2.5] pointer-events-none" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                      }}
                      onClick={cancelEditing}
                      title="Cancel edit"
                      aria-label="Cancel edit"
                      className="p-1 rounded-md text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/10 transition-colors pointer-events-auto cursor-pointer"
                    >
                      <X className="w-3 h-3 pointer-events-none" />
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Subtle Metadata Indicators (flush-right at rest; fade cleanly when row actions appear) */}
                    {(priorityMeta || dueLabel) && (
                      <div
                        className={`flex items-center gap-1.5 shrink-0 transition-opacity duration-150 ${hasPopoverOpen
                          ? 'opacity-0'
                          : 'opacity-100 group-hover:opacity-0 group-focus-within:opacity-0'
                          }`}
                      >
                        {priorityMeta && (
                          <span
                            title={`${priorityMeta.label} priority`}
                            data-priority={todo.priority}
                            className={`w-[6px] h-[6px] rounded-full shrink-0 ${priorityMeta.dotClass} ${todo.completed ? 'opacity-50' : ''}`}
                          />
                        )}
                        {dueLabel && (
                          <span
                            title={`Due ${todo.dueDate}${overdue ? ' (Overdue)' : ''}`}
                            data-due-date={todo.dueDate}
                            data-overdue={overdue ? 'true' : 'false'}
                            className={`text-[10.5px] font-medium tabular-nums leading-none shrink-0 ${dueColorClass}`}
                          >
                            {dueLabel}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Contextual Secondary Actions (flush-right overlay on hover / focus-within / active popover) */}
                    <div
                      className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 pl-4 pr-0.5 py-0.5 rounded-r-[8px] bg-gradient-to-l from-[#141518] via-[#141518] to-transparent transition-opacity duration-150 ${hasPopoverOpen
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                        }`}
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => startEditing(todo, e)}
                        title="Edit task"
                        aria-label={`Edit ${todo.text}`}
                        className="p-1 rounded-md text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/10 transition-colors shrink-0 pointer-events-auto cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 pointer-events-none" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => openPopover(todo.id, 'priority', e)}
                        title="Set priority"
                        aria-label={`Set priority for ${todo.text}`}
                        className={`p-1 rounded-md hover:bg-white/10 transition-colors shrink-0 pointer-events-auto cursor-pointer ${priorityMeta ? priorityMeta.flagClass : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                          }`}
                      >
                        <Flag className="w-3 h-3 pointer-events-none" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => openPopover(todo.id, 'dueDate', e)}
                        title="Set due date"
                        aria-label={`Set due date for ${todo.text}`}
                        className={`p-1 rounded-md hover:bg-white/10 transition-colors shrink-0 pointer-events-auto cursor-pointer ${dueLabel
                          ? overdue
                            ? 'text-rose-400'
                            : 'text-cyan-300'
                          : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                          }`}
                      >
                        <Calendar className="w-3 h-3 pointer-events-none" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => deleteTodo(todo.id, e)}
                        title="Delete task"
                        aria-label={`Delete ${todo.text}`}
                        className="p-1 rounded-md text-[#9CA3AF] hover:text-rose-400 hover:bg-rose-500/15 transition-colors shrink-0 pointer-events-auto cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3 pointer-events-none" />
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            )
          })
        )}
      </div>

      {/* Contextual Floating Popover for Priority / Due Date (anchored at module root so it is never clipped by list scroll) */}
      {activePopover && popoverTask && (
        <>
          <div
            onClick={(e) => {
              e.stopPropagation()
              setActivePopover(null)
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute inset-0 z-30 pointer-events-auto"
          />

          <motion.div
            key={`${activePopover.taskId}-${activePopover.type}`}
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={activePopover.type === 'priority' ? 'Select task priority' : 'Select task due date'}
            className="absolute right-2 top-6 z-40 rounded-xl bg-[#14151A] border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.92)] px-2.5 py-2 pointer-events-auto"
          >
            {activePopover.type === 'priority' ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    Priority
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    aria-label="Close priority menu"
                    className="p-0.5 rounded text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
                  >
                    <X className="w-3 h-3 pointer-events-none" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {PRIORITIES.map((p) => {
                    const isSelected = popoverTask.priority === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={(e) => setTaskPriority(popoverTask.id, p.id, e)}
                        aria-pressed={isSelected}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${isSelected
                          ? `bg-white/[0.12] ${p.activeText} ring-1 ring-white/[0.16]`
                          : 'bg-white/[0.04] text-[#D4D4D8] hover:bg-white/[0.09]'
                          }`}
                      >
                        <span className={`w-[6px] h-[6px] rounded-full ${p.dotClass}`} />
                        <span>{p.label}</span>
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    onClick={(e) => setTaskPriority(popoverTask.id, null, e)}
                    aria-pressed={!popoverTask.priority}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${!popoverTask.priority
                      ? 'bg-white/[0.12] text-[#E5E7EB] ring-1 ring-white/[0.16]'
                      : 'bg-white/[0.04] text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-white/[0.09]'
                      }`}
                  >
                    None
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 min-w-[216px]">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    Due Date
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    aria-label="Close due date menu"
                    className="p-0.5 rounded text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
                  >
                    <X className="w-3 h-3 pointer-events-none" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => setTaskDueDate(popoverTask.id, todayStr, e)}
                    aria-pressed={popoverTask.dueDate === todayStr}
                    className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${popoverTask.dueDate === todayStr
                      ? 'bg-cyan-400/20 text-cyan-300 ring-1 ring-cyan-400/40'
                      : 'bg-white/[0.05] text-[#D4D4D8] hover:bg-white/[0.10]'
                      }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={(e) => setTaskDueDate(popoverTask.id, tomorrowStr, e)}
                    aria-pressed={popoverTask.dueDate === tomorrowStr}
                    className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${popoverTask.dueDate === tomorrowStr
                      ? 'bg-cyan-400/20 text-cyan-300 ring-1 ring-cyan-400/40'
                      : 'bg-white/[0.05] text-[#D4D4D8] hover:bg-white/[0.10]'
                      }`}
                  >
                    Tomorrow
                  </button>
                  {popoverTask.dueDate && (
                    <button
                      type="button"
                      onClick={(e) => setTaskDueDate(popoverTask.id, null, e)}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium bg-white/[0.04] text-[#9CA3AF] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    aria-label="Custom due date"
                    value={popoverTask.dueDate || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      setTaskDueDate(popoverTask.id, val || null, e)
                    }}
                    style={{ colorScheme: 'dark' }}
                    className="w-full bg-white/[0.06] border border-white/[0.12] focus:border-cyan-400/50 rounded-lg px-2 py-1 text-[11px] text-[#E5E7EB] focus:outline-none cursor-pointer"
                  />
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </div>
  )
}
