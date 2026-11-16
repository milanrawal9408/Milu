import React, { useState, useEffect } from 'react'
import { CheckSquare, Square, Plus, Trash2, CheckCircle2 } from 'lucide-react'

const DEFAULT_TODOS = [
  { id: '1', text: 'Review project milestones', completed: true },
  { id: '2', text: 'Drink a glass of water', completed: false },
  { id: '3', text: 'Plan afternoon focus sprint', completed: false }
]

export default function TodoModule() {
  const [todos, setTodos] = useState(() => {
    try {
      const saved = localStorage.getItem('milu_todos')
      return saved ? JSON.parse(saved) : DEFAULT_TODOS
    } catch {
      return DEFAULT_TODOS
    }
  })
  const [inputValue, setInputValue] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem('milu_todos', JSON.stringify(todos))
    } catch (e) {
      console.error('Failed to save todos:', e)
    }
  }, [todos])

  const toggleTodo = (id, e) => {
    e.stopPropagation()
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    )
  }

  const deleteTodo = (id, e) => {
    e.stopPropagation()
    setTodos((prev) => prev.filter((t) => t.id !== id))
  }

  const handleAdd = (e) => {
    e?.preventDefault()
    e?.stopPropagation()
    const trimmed = inputValue.trim()
    if (!trimmed) return
    const newTodo = {
      id: Date.now().toString(),
      text: trimmed,
      completed: false
    }
    setTodos((prev) => [newTodo, ...prev])
    setInputValue('')
  }

  const completedCount = todos.filter((t) => t.completed).length
  const totalCount = todos.length

  return (
    <div className="w-full h-full flex flex-col min-h-0 justify-between px-1 select-none pointer-events-auto">
      {/* Top Header & Quick Add */}
      <div className="flex items-center justify-between gap-2">
        <form onSubmit={handleAdd} className="flex-1 flex items-center gap-1.5">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            placeholder="Add task & press Enter..."
            className="flex-1 bg-white/[0.06] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/50 transition-colors pointer-events-auto select-text"
          />
          <button
            type="submit"
            onClick={handleAdd}
            title="Add task"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 pointer-events-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>

        <span className="text-[10px] font-mono text-slate-400 shrink-0 bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
          {completedCount}/{totalCount} done
        </span>
      </div>

      {/* Task List (Scrollable, compact) */}
      <div className="flex-1 overflow-y-auto my-1 space-y-1 pr-1 custom-scrollbar max-h-[58px]">
        {todos.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[11px] text-slate-500">
            No tasks yet. Add one above!
          </div>
        ) : (
          todos.map((todo) => (
            <div
              key={todo.id}
              onClick={(e) => toggleTodo(todo.id, e)}
              className="flex items-center justify-between px-2 py-1 rounded-md bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 cursor-pointer group transition-colors pointer-events-auto"
            >
              <div className="flex items-center gap-2 truncate flex-1 mr-2">
                {todo.completed ? (
                  <CheckSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-500 shrink-0 group-hover:text-slate-300" />
                )}
                <span
                  className={`text-[11px] truncate ${
                    todo.completed
                      ? 'line-through text-slate-500'
                      : 'text-slate-200'
                  }`}
                >
                  {todo.text}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => deleteTodo(todo.id, e)}
                title="Delete task"
                className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400 rounded transition-opacity pointer-events-auto cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

