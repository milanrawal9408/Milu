import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  CheckCircle2,
  Circle,
  Trash2,
  Plus,
  Pin,
  Minus,
  X,
  FileText,
  Clock,
  Sparkles,
  Play,
  Pause,
  RotateCcw
} from 'lucide-react'

export default function App() {
  const [activeTab, setActiveTab] = useState('tasks')
  const [isPinned, setIsPinned] = useState(true)

  // Tasks state
  const [tasks, setTasks] = useState([])
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState('normal')

  // Notes state
  const [notes, setNotes] = useState([])
  const [activeNote, setActiveNote] = useState({ id: null, title: '', content: '' })

  // Focus Timer state
  const [timerSeconds, setTimerSeconds] = useState(25 * 60)
  const [isTimerRunning, setIsTimerRunning] = useState(false)

  // Check initial pinned state
  useEffect(() => {
    if (window.api?.app) {
      window.api.app.isPinned().then(setIsPinned).catch(console.error)
    }
  }, [])

  // Load Tasks
  const loadTasks = async () => {
    if (!window.api?.tasks) return
    try {
      const data = await window.api.tasks.getTasks()
      setTasks(data || [])
    } catch (err) {
      console.error('Failed to load tasks:', err)
    }
  }

  // Load Notes
  const loadNotes = async () => {
    if (!window.api?.notes) return
    try {
      const data = await window.api.notes.getNotes()
      setNotes(data || [])
      if (data && data.length > 0 && !activeNote.id) {
        setActiveNote(data[0])
      }
    } catch (err) {
      console.error('Failed to load notes:', err)
    }
  }

  useEffect(() => {
    loadTasks()
    loadNotes()
  }, [])

  // Focus Timer effect
  useEffect(() => {
    let interval = null
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1)
      }, 1000)
    } else if (timerSeconds === 0) {
      setIsTimerRunning(false)
    }
    return () => clearInterval(interval)
  }, [isTimerRunning, timerSeconds])

  // Window Controls
  const handleMinimize = () => window.api?.app?.minimize()
  const handleClose = () => window.api?.app?.close()
  const handleTogglePin = async () => {
    if (window.api?.app) {
      const pinned = await window.api.app.togglePin()
      setIsPinned(pinned)
    }
  }

  // Task Actions
  const handleAddTask = async (e) => {
    e.preventDefault()
    if (!newTaskTitle.trim() || !window.api?.tasks) return
    try {
      await window.api.tasks.createTask({
        title: newTaskTitle.trim(),
        priority: newTaskPriority
      })
      setNewTaskTitle('')
      loadTasks()
    } catch (err) {
      console.error('Failed to add task:', err)
    }
  }

  const handleToggleTask = async (task) => {
    if (!window.api?.tasks) return
    try {
      await window.api.tasks.toggleTask({
        id: task.id,
        completed: !task.completed
      })
      loadTasks()
    } catch (err) {
      console.error('Failed to toggle task:', err)
    }
  }

  const handleDeleteTask = async (id) => {
    if (!window.api?.tasks) return
    try {
      await window.api.tasks.deleteTask(id)
      loadTasks()
    } catch (err) {
      console.error('Failed to delete task:', err)
    }
  }

  // Note Actions
  const handleSaveNote = async () => {
    if (!window.api?.notes) return
    try {
      const saved = await window.api.notes.saveNote(activeNote)
      setActiveNote(saved)
      loadNotes()
    } catch (err) {
      console.error('Failed to save note:', err)
    }
  }

  const handleNewNote = () => {
    setActiveNote({ id: null, title: 'Untitled Note', content: '' })
  }

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60)
    const remainingSecs = secs % 60
    return `${mins.toString().padStart(2, '0')}:${remainingSecs.toString().padStart(2, '0')}`
  }

  return (
    <div className="w-full h-screen max-h-[620px] flex flex-col bg-[#131316]/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-2xl text-slate-100 overflow-hidden">
      {/* Top Header / Island Drag Region */}
      <div className="drag-region flex items-center justify-between px-4 py-3 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-semibold text-sm tracking-wide text-white/90">Milu</span>
          <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            Island
          </span>
        </div>

        {/* Window action buttons (no-drag) */}
        <div className="no-drag flex items-center gap-1">
          <button
            onClick={handleTogglePin}
            title={isPinned ? 'Always on Top (Enabled)' : 'Always on Top (Disabled)'}
            className={`p-1.5 rounded-md transition-colors ${
              isPinned
                ? 'bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/30'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Pin className="w-3.5 h-3.5 rotate-45" />
          </button>
          <button
            onClick={handleMinimize}
            className="p-1.5 rounded-md text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 px-4 py-2 bg-white/[0.01] border-b border-white/5">
        {[
          { id: 'tasks', label: 'Tasks', icon: CheckCircle2 },
          { id: 'notes', label: 'Notes', icon: FileText },
          { id: 'timer', label: 'Focus', icon: Clock }
        ].map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                isActive
                  ? 'bg-white/10 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4">
        <AnimatePresence mode="wait">
          {activeTab === 'tasks' && (
            <motion.div
              key="tasks"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15 }}
              className="space-y-3"
            >
              {/* Task Add Form */}
              <form onSubmit={handleAddTask} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add a new task..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/60 transition-colors"
                />
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded-lg px-2 text-xs text-slate-300 focus:outline-none focus:border-indigo-500/60"
                >
                  <option value="normal" className="bg-[#18181b]">Normal</option>
                  <option value="high" className="bg-[#18181b]">High</option>
                  <option value="low" className="bg-[#18181b]">Low</option>
                </select>
                <button
                  type="submit"
                  className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              {/* Task List */}
              <div className="space-y-1.5 mt-2">
                {tasks.length === 0 ? (
                  <div className="text-center py-10 text-slate-500 text-xs">
                    No tasks yet. Create one to get started!
                  </div>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className="group flex items-center justify-between p-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 transition-all"
                    >
                      <div
                        onClick={() => handleToggleTask(task)}
                        className="flex items-center gap-2.5 cursor-pointer flex-1 mr-2"
                      >
                        {task.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-500 group-hover:text-slate-300 shrink-0" />
                        )}
                        <span
                          className={`text-xs ${
                            task.completed
                              ? 'line-through text-slate-500'
                              : 'text-slate-200'
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.priority === 'high' && (
                          <span className="text-[10px] px-1.5 py-0.2 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded">
                            urgent
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => handleDeleteTask(task.id)}
                        className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 p-1 rounded transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'notes' && (
            <motion.div
              key="notes"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15 }}
              className="space-y-3 h-full flex flex-col"
            >
              <div className="flex items-center justify-between">
                <input
                  type="text"
                  placeholder="Note Title"
                  value={activeNote.title}
                  onChange={(e) => setActiveNote({ ...activeNote, title: e.target.value })}
                  className="bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-white/20 pb-0.5"
                />
                <div className="flex gap-1.5">
                  <button
                    onClick={handleNewNote}
                    className="px-2 py-1 text-xs bg-white/5 hover:bg-white/10 rounded-md text-slate-300 transition-colors"
                  >
                    New
                  </button>
                  <button
                    onClick={handleSaveNote}
                    className="px-2.5 py-1 text-xs bg-indigo-600 hover:bg-indigo-500 rounded-md text-white font-medium transition-colors"
                  >
                    Save
                  </button>
                </div>
              </div>

              <textarea
                placeholder="Write your productivity thoughts, links or scratchpad..."
                value={activeNote.content}
                onChange={(e) => setActiveNote({ ...activeNote, content: e.target.value })}
                className="w-full flex-1 min-h-[300px] bg-white/[0.02] border border-white/5 rounded-xl p-3 text-xs text-slate-200 placeholder-slate-500 resize-none focus:outline-none focus:border-indigo-500/40"
              />
            </motion.div>
          )}

          {activeTab === 'timer' && (
            <motion.div
              key="timer"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col items-center justify-center py-8 space-y-6"
            >
              <div className="relative flex items-center justify-center">
                <div className="w-48 h-48 rounded-full border-4 border-white/5 flex flex-col items-center justify-center bg-white/[0.01]">
                  <span className="text-4xl font-mono font-bold tracking-tight text-white">
                    {formatTime(timerSeconds)}
                  </span>
                  <span className="text-xs uppercase tracking-wider text-slate-400 mt-1">
                    {isTimerRunning ? 'Focus Session' : 'Ready'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsTimerRunning(!isTimerRunning)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs transition-colors shadow-lg shadow-indigo-500/20"
                >
                  {isTimerRunning ? (
                    <>
                      <Pause className="w-4 h-4" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" /> Start Focus
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    setIsTimerRunning(false)
                    setTimerSeconds(25 * 60)
                  }}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

