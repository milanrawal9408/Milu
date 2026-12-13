# 🏝️ Milu — Windows Productivity Island

<p align="center">
  A fast, local-first, customizable productivity island for Windows.
</p>

<p align="center">
  <strong>Your productivity, one island away.</strong>
</p>

---

## ✨ About Milu

Milu is a Windows desktop productivity companion inspired by dynamic hardware islands. Built with Electron, React, Tailwind CSS, and Framer Motion, it sits unobtrusively at the top of your screen as a compact animated notch, adapts to live system activity, and expands smoothly into a modular workspace when hovered or summoned with **`Alt+M`**.

---

## ✨ Implemented Features

### 🏝️ Adaptive Floating Island & Live Pills
- **Curved Obsidian Notch & Aurora Glow:** Custom SVG notch silhouette with subtle or gradient ambient aurora lighting, smart idle click-through hit-testing, hover-to-expand, fullscreen/snipping-tool auto-suppression, and capture-exclusion support.
- **Global Toggle Hotkey (`Alt+M`):** Summon or collapse Milu from anywhere on Windows, with live custom shortcut recording and toggle controls in Settings.
- **Expressive Companion Eyes:** Minimalist glowing eyes with autonomous idle micro-behaviors (single/double/slow blinks, symmetric glances, `heartEyes`, curious tilt, wink), gentle cursor-proximity tracking, 60-second inactivity gradual sleep + calm wake wave, and music-reactive animations (`musicGroove` & `musicHeadphones`) during playback.
- **Context-Aware Compact Pills:**
  - Time-of-day **Startup & Wake Greeting** (`Good Morning` / `Good Afternoon` / `Good Evening` / `Good Night`)
  - **Now Playing & Live Synced Lyrics** (`LRCLIB` integration with optional romanization)
  - **Windows Hardware HUD** feedback for volume, brightness, Bluetooth, and Wi-Fi
  - **Pomodoro Ambient Progress Ring** & final-countdown badge
  - **Notification Peek & OTP Alerts** and **Clipboard Toast**
- **Inline Notch Drop Chooser:** Dragging files over the closed notch expands an in-place chooser between **Quick File Shelf** and **File Converter** when both modules are active.

---

### 🧩 Modular Dock (11 Built-In Modules)

All dock modules are individually toggleable in **Settings → Modules** and lazy-loaded for fast cold start:

| Module | What It Does | Default |
|---|---|---|
| **Music** | Windows SMTC (`media-bridge.exe`) Now Playing vinyl turntable, track metadata, playback controls, and synced lyrics | Enabled |
| **Pomodoro** | Focus & break interval timer, sound/notification alerts, compact countdown badge, and bottom ambient progress ring | Enabled |
| **Tasks** | Local task list with priority levels, due dates, inline editing, and status filters | Enabled |
| **Water Tracker** | Daily hydration intake gauge with quick-add presets and configurable daily goal | Enabled |
| **Quick File Shelf** | Drag-and-drop temporary file & folder staging shelf with native Windows drag-out, copy, and one-click **Send to Converter** | Enabled |
| **Offline File Converter** | 100% offline converter for **PDF**, **Documents** (`docx`/`doc`/`rtf`/`md`/`html`/`txt`), **Slides** (`pptx`/`ppt`), **Spreadsheets** (`xlsx`/`xls`/`csv`/`json`), **Images** (`png`/`jpg`/`webp`/`bmp`/`ico`/`svg`/`gif`), PDF merging, `.zip` archiving (including `.mp4`), plus optional Windows MS Office COM fallback | Enabled |
| **Notifications** | Windows 11 notification capture, toast peeks, and smart OTP detection with one-click copy | Enabled |
| **Clipboard** | Opt-in local text & image clipboard history with search, pinning, and optional auto-clear on quit | Optional |
| **System Monitor** | Real-time CPU, RAM, disk, battery, network, and uptime metrics | Optional |
| **Clock & Weather** | Live clock and local weather forecast powered by Open-Meteo (no API key required) | Optional |
| **Calendar** | Local-first month calendar, daily agenda planner, and upcoming event alerts | Optional |

---

### ⚙️ Settings, Startup & Packaging
- **Dedicated Settings Window:** Frameless obsidian settings UI with accent/eye color presets, aurora/appearance modes, module visibility switches, companion behavior toggles, hotkey recorder, and local storage summary.
- **Windows Integration:** System tray menu, automatic startup registration (`Launch on Windows Startup`), dev/production `userData` separation, and custom one-click NSIS installer (`dist/Milu-Setup-0.1.0.exe`) with clean uninstall cleanup.

---

## 🛠️ Technology Stack

* **Shell & Core:** [Electron 34](https://www.electronjs.org/) (Multi-process: Main, Preload, Sandboxed Renderer)
* **Frontend Library:** [React 18](https://react.dev/)
* **Bundler & Tooling:** [Vite 6](https://vitejs.dev/) with [electron-vite](https://electron-vite.org/)
* **Language:** JavaScript (ES Modules)
* **Styling Engine:** [Tailwind CSS](https://tailwindcss.com/)
* **Motion & Animation:** [Framer Motion](https://www.framer.com/motion/)
* **Iconography:** [Lucide React](https://lucide.dev/)
* **Offline Document/Media Tooling:** Pure-JS `pdf-lib`, `pdfjs-dist`, `docx`, `mammoth`, `pptxgenjs`, `xlsx`, `jszip`
* **Windows Native Helpers (`.exe` in `resources/`):** `media-bridge.exe` (SMTC), `clipboard-helper.exe`, `hardware-hud-helper.exe` (Win11 notifications & hardware HUD), `fullscreen-detector.exe`
* **Local Persistence:** JSON settings & module data in Electron `userData` (`settings.json`) and renderer `localStorage`

---

## 🏗️ Architecture & Security Overview

Milu enforces Electron security isolation and IPC validation across every process boundary:

```
┌──────────────────────────────────────────────────────────┐
│               React Renderer (Chromium)                  │
│  - Sandboxed UI (Tailwind CSS + Framer Motion)           │
│  - contextIsolation: true, nodeIntegration: false        │
│  - sandbox: true, communicates strictly via window.api   │
└────────────────────────────┬─────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────┐
│                  Preload Script Bridge                   │
│  - Narrow contextBridge.exposeInMainWorld('api', ...)    │
│  - No raw ipcRenderer or Node APIs exposed to the DOM    │
└────────────────────────────┬─────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────┐
│                Main Process (Node.js)                    │
│  - Frameless notch & settings BrowserWindow lifecycle    │
│  - Validated IPC handlers, path allowlists & UNC blocks  │
│  - Offline request-blocked session for HTML→PDF renders  │
│  - Windows tray, global hotkeys & native .NET helpers    │
└──────────────────────────────────────────────────────────┘
```

### Security & Privacy Safeguards
* **100% Local-First Data:** Notes, tasks, shelf state, clipboard history, settings, and offline file conversions stay on your machine.
* **No Accounts & Zero Telemetry:** No login required and no analytics/tracking; optional online lookups are limited to keyless **LRCLIB** (lyrics) and **Open-Meteo** (weather).
* **Strict IPC & Path Controls:** Prototype-pollution guards and size caps on settings IPC, session path allowlists + UNC blocking + executable reveal-only guards on File Shelf & Converter, `windowsHide: true` on `execFile` subprocesses, and strict `http:`/`https:` URL validation on external links.

---

## 📋 Development Roadmap

- [x] Phase 1: Electron + React + Tailwind + Framer Motion Security Scaffolding
- [x] Phase 2: Adaptive Island Notch, Hit-Testing, Tray & Windows Startup Integration
- [x] Phase 3: Expressive Companion Eyes, Greeting, Hardware HUD & Media/Lyrics Pill
- [x] Phase 4: Modular Dock (Music, Pomodoro, Tasks, Water, Calendar, Weather, System, Clipboard, Notifications)
- [x] Phase 5: Quick File Shelf, Inline Drop Chooser & Offline Multi-Format File Converter
- [x] Phase 6: Global Hotkey (`Alt+M`), Cold-Start Optimization & Security Hardening
- [x] Phase 7: Windows NSIS Installer Packaging (`Milu-Setup-0.1.0.exe`)
- [ ] Phase 8: Visual Screenshots / Demo Previews & Public Release Notes

---

## 🚀 Installation & Getting Started

### Prerequisites

* **OS:** Windows 10 / 11 (x64)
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

5. **Package Windows NSIS installer (`dist/Milu-Setup-0.1.0.exe`):**
   ```bash
   npm run build:win
   ```

---

## 📄 License

MIT License
