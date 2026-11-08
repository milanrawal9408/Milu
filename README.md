# 🏝️ Milu — Windows Productivity Island

<p align="center">
  A beautiful, lightweight, and customizable productivity island for Windows.
</p>

<p align="center">
  <strong>Your productivity, one island away.</strong>
</p>

---

## ✨ About Milu

Milu is a Windows desktop productivity application inspired by modern dynamic desktop islands. It is designed to bring everyday productivity utilities, system indicators, and swift shortcuts into one compact, floating interface that lives unobtrusively on your desktop.

The island stays minimal by default, expands fluidly when engaged, and provides quick access to modular tools without disrupting your active workflow.

---

## 🎯 Vision

To craft a fluid, private, and aesthetic Windows productivity companion that harmonizes native desktop performance with delightful micro-interactions and complete user control.

---

## 🚀 Planned Features

| Feature | Description | Status |
|---|---|---|
| **Floating Island** | Minimalist, draggable, expandable desktop widget | Planned |
| **Adaptive Docking** | Snapping to top-center, screen edges, or floating freely | Planned |
| **Tasks & To-Do** | Fast, local-first task capturing with priority tagging | Planned |
| **Focus Timer** | Customizable Pomodoro & focus interval timer | Planned |
| **Quick Scratchpad** | Instant persistent notes and scratchpad | Planned |
| **Battery Companion** | Battery health, charging status, and playful indicators | Planned |
| **Universal Clipboard** | Private, local clipboard history with quick-paste | Planned |
| **Notification Center** | Aggregated reminders and session notifications | Planned |
| **System Monitor** | Real-time lightweight CPU, RAM, and hardware metrics | Planned |
| **Personalization** | Accent colors, mica/acrylic glass effects, and hotkeys | Planned |

---

## 🛠️ Technology Stack

* **Shell & Core:** [Electron](https://www.electronjs.org/) (Multi-process architecture: Main, Preload, Renderer)
* **Frontend Library:** [React 18](https://react.dev/)
* **Bundler & Tooling:** [Vite](https://vitejs.dev/) with [electron-vite](https://electron-vite.org/)
* **Language:** JavaScript (ES Modules)
* **Styling Engine:** [Tailwind CSS](https://tailwindcss.com/)
* **Motion & Animation:** [Framer Motion](https://www.framer.com/motion/)
* **Iconography:** [Lucide React](https://lucide.dev/)
* **Local Persistence:** [SQLite](https://www.sqlite.org/) (Planned for integration in Phase 2)

---

## 🏗️ Architecture Overview

Milu strictly enforces Electron's recommended security and separation-of-concerns principles:

```
┌────────────────────────────────────────────────────────┐
│              React Renderer (Chromium)                 │
│  - Sandboxed UI (Tailwind CSS + Framer Motion)         │
│  - contextIsolation: true, nodeIntegration: false      │
│  - Securely accesses bridge via window.api             │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│                 Preload Script Bridge                  │
│  - Restrictive contextBridge.exposeInMainWorld         │
│  - ipcRenderer is NOT exposed to the DOM               │
│  - Whitelisted, domain-specific request/reply pairs    │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│               Main Process (Node.js)                   │
│  - App lifecycle, frameless BrowserWindow management    │
│  - Windows system integration & global hotkeys         │
│  - Local SQLite database layer (Phase 2)               │
└────────────────────────────────────────────────────────┘
```

---

## 🔒 Privacy Principles

Milu is architected from the ground up as a **local-first** application:

* **100% Local Storage:** Application data and user configurations reside exclusively on your machine.
* **No Mandatory Accounts:** No sign-up, login, or cloud accounts required.
* **Zero Telemetry:** No user activity tracking, behavioral analytics, or third-party ad networks.
* **Sandboxed Runtime:** Renderer process is completely sandboxed without direct operating system or filesystem privileges.

---

## 📸 Screenshots

*Demonstrations and preview captures will be added as visual features are integrated.*

---

## 📋 Development Roadmap

- [x] Phase 1, Step 1: Project Initialization & Secure Scaffolding
- [ ] Phase 1, Step 2: Adaptive Island Window & Drag Mechanics
- [ ] Phase 2: Local SQLite Persistence & Settings Store
- [ ] Phase 3: Tasks & To-Do Island Module
- [ ] Phase 4: Focus Timer & Auditory Chimes
- [ ] Phase 5: Quick Scratchpad & Notes Module
- [ ] Phase 6: Global Hotkeys & Windows Tray Integration
- [ ] Phase 7: Windows Packaging (.exe / NSIS / Portable) & Release

---

## 💻 Current Development Status

**Phase 1 — Project Initialization & Core Scaffolding**  
The underlying multi-process Electron, Vite, React, Tailwind CSS, and Framer Motion foundation is initialized with strict security primitives. Functional productivity modules and SQLite storage are slated for subsequent implementation phases.

---

## 🚀 Installation & Getting Started

### Prerequisites

* **Node.js:** `v20.x` or newer (Tested on `v24.13.0`)
* **npm:** `v10.x` or newer (Tested on `v11.6.2`)
* **Git:** Version control installed

### Setup Instructions

1. **Clone the repository:**
   ```bash
   git clone https://github.com/milanrawal9408/Milu.git
   cd Milu
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start in development mode:**
   ```bash
   npm run dev
   ```

4. **Build production bundle:**
   ```bash
   npm run build
   ```

5. **Package for Windows:**
   ```bash
   npm run build:win
   ```

---

## 📄 License

MIT License. See `LICENSE` for details.
