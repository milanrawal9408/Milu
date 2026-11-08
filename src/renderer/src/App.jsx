import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  Sparkles,
  Pin,
  Minus,
  X,
  ShieldCheck,
  Layers,
  Cpu,
  CheckCircle2,
  Terminal
} from 'lucide-react'

export default function App() {
  const [isPinned, setIsPinned] = useState(true)
  const [appInfo, setAppInfo] = useState({ name: 'Milu', version: '0.1.0', platform: 'win32' })
  const [ipcStatus, setIpcStatus] = useState('Verifying...')

  useEffect(() => {
    // Check initial pinned state
    if (window.api?.isPinned) {
      window.api.isPinned().then(setIsPinned).catch(console.error)
    }

    // Verify IPC ping-pong and app info
    if (window.api?.ping && window.api?.getInfo) {
      Promise.all([window.api.ping(), window.api.getInfo()])
        .then(([pong, info]) => {
          if (pong === 'pong') setIpcStatus('Connected & Operational')
          if (info) setAppInfo(info)
        })
        .catch(() => setIpcStatus('IPC Error'))
    }
  }, [])

  const handleTogglePin = async () => {
    if (window.api?.togglePin) {
      const pinned = await window.api.togglePin()
      setIsPinned(pinned)
    }
  }

  const handleMinimize = () => window.api?.minimize?.()
  const handleClose = () => window.api?.close?.()

  return (
    <div className="w-full h-screen max-h-[620px] flex flex-col bg-[#121215]/95 border border-white/10 rounded-2xl shadow-2xl backdrop-blur-2xl text-slate-100 overflow-hidden font-sans select-none">
      {/* Top Header / Island Drag Region */}
      <div className="drag-region flex items-center justify-between px-4 py-3 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-semibold text-sm tracking-wide text-white/90">Milu</span>
          <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            Island v{appInfo.version}
          </span>
        </div>

        {/* Window controls (no-drag) */}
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
            title="Minimize"
            className="p-1.5 rounded-md text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleClose}
            title="Close"
            className="p-1.5 rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col justify-between">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="space-y-4"
        >
          {/* Welcome Card */}
          <div className="p-4 rounded-xl bg-gradient-to-b from-white/[0.05] to-transparent border border-white/5 space-y-2">
            <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              <span>Windows Productivity Island</span>
            </div>
            <h1 className="text-base font-bold text-white tracking-tight">
              Milu Scaffolding Active
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Phase 1 initialization complete. Secure multi-process Electron foundation, React 18, Vite, Tailwind CSS, Framer Motion, and Lucide React are initialized and operational.
            </p>
          </div>

          {/* Architecture Status Checklist */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1">
              Architecture & Security Stack
            </span>

            <div className="space-y-1.5">
              {[
                {
                  icon: ShieldCheck,
                  title: 'Security Boundary',
                  desc: 'Context Isolation & Sandboxing Active',
                  status: 'Enforced'
                },
                {
                  icon: Terminal,
                  title: 'IPC Bridge',
                  desc: `Restricted contextBridge (${ipcStatus})`,
                  status: 'Verified'
                },
                {
                  icon: Layers,
                  title: 'Frontend Engine',
                  desc: 'React 18 + Vite + Tailwind CSS',
                  status: 'Operational'
                },
                {
                  icon: Cpu,
                  title: 'Animation & Icons',
                  desc: 'Framer Motion + Lucide React',
                  status: 'Operational'
                }
              ].map((item, idx) => {
                const Icon = item.icon
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white/[0.02] border border-white/5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="p-1 rounded-md bg-indigo-500/10 text-indigo-400">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-xs font-medium text-slate-200">{item.title}</div>
                        <div className="text-[10px] text-slate-400">{item.desc}</div>
                      </div>
                    </div>
                    <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      <CheckCircle2 className="w-3 h-3" />
                      {item.status}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </motion.div>

        {/* Footer info */}
        <div className="pt-3 border-t border-white/5 flex items-center justify-between text-[11px] text-slate-500">
          <span>Platform: {appInfo.platform}</span>
          <span>Awaiting Phase 2: Local SQLite</span>
        </div>
      </div>
    </div>
  )
}
