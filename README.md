<div align="center">

# 🏝️ Milu

### Your productivity, one island away.

A fast, local-first, customizable productivity companion for Windows —<br/>
a living, breathing notch at the top of your screen.

<br/>

![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D4?style=for-the-badge&logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-34-47848F?style=for-the-badge&logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Tailwind](https://img.shields.io/badge/Tailwind-CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-22C55E?style=for-the-badge)

![Local First](https://img.shields.io/badge/local--first-yes-8B5CF6?style=flat-square)
![Telemetry](https://img.shields.io/badge/telemetry-none-EF4444?style=flat-square)
![Accounts](https://img.shields.io/badge/accounts-not%20required-F59E0B?style=flat-square)
![Offline Converter](https://img.shields.io/badge/file%20converter-offline-3B82F6?style=flat-square)

<br/>

[**About**](#-about) •
[**Why Milu**](#-why-i-built-milu) •
[**Features**](#-features) •
[**Modules**](#-modular-productivity-dock) •
[**Architecture**](#%EF%B8%8F-architecture) •
[**Get Started**](#-getting-started) •
[**Roadmap**](#-roadmap)

</div>

---

## ✨ About

**Milu** is a Windows desktop productivity companion inspired by dynamic hardware islands. Built with **Electron, React, Tailwind CSS, and Framer Motion**, it lives at the top of your screen as a compact, animated notch that reacts to what your system is doing.

> **Hover** over it or press <kbd>Alt</kbd> + <kbd>M</kbd> to expand it into a modular workspace packed with productivity tools, system info, media controls, and more.

Lightweight. Customizable. Local-first. Everyday utilities, one small interactive companion.

---

## 💡 Why I Built Milu

The inspiration behind Milu came from a project called **[Nusa](https://nusalabs.app/)**, whose dynamic-island-inspired interface I genuinely liked.

While exploring it, though, I kept wishing for more customization, additional features, richer animations, and greater control over the experience. Some of the functionality I wanted was also locked behind paid plans or subscriptions.

So I decided to build my own take on the concept — something that captures the visual appeal while taking a different direction in functionality: more expressive animations, an interactive desktop companion, useful built-in modules, and as few limitations as possible.

> 🛠️ **Built from scratch.** Milu was written entirely from the ground up without using any code from Nusa. Since Nusa is not an open-source project, there was no code to borrow — every line here is independently written.

**Milu is my independent interpretation of the idea:** inspired by the visual concept, built with its own identity, functionality, and direction.

---

## 🌟 Features

### 🏝️ Adaptive Island

A compact, animated notch that adapts to what's happening on your desktop.

| Feature | Description |
|---|---|
| 🖤 **Obsidian Notch** | Custom SVG silhouette with subtle ambient glow and optional aurora gradients |
| 🖱️ **Smart Interaction** | Hover-to-expand, click-through hit-testing while idle, auto-suppression during fullscreen activity and screen snipping |
| ⌨️ **Global Hotkey** | Toggle from anywhere with `Alt + M` — fully customizable with shortcut recording |
| 🙈 **Capture Exclusion** | Option to keep Milu out of screen captures |
| 📌 **Context-Aware Pills** | Relevant info and notifications right inside the compact island |
| 📥 **Drag-and-Drop Chooser** | Drop files on the island to open the Quick File Shelf or File Converter |

### 👀 Expressive Desktop Companion

Milu isn't a static widget. Its companion eyes have autonomous animations and subtle reactions that make the island feel alive.

- 😌 Natural single, double, and slow blinking
- 👁️ Symmetrical eye movement with cursor-proximity tracking
- 😍 Expressive reactions — heart eyes, curious tilts, and winks
- 😴 Gradual sleep after 60 seconds of inactivity
- 👋 Calm wake-up animation with a gentle wave
- 🎧 Music-reactive animations: `musicGroove` and `musicHeadphones`

### 📡 Live Pills

| Pill | What it does |
|---|---|
| 👋 **Greetings** | Time-aware startup and wake greetings |
| 🎵 **Now Playing** | Live music info and playback status |
| 📝 **Synced Lyrics** | LRCLIB integration with optional romanization |
| 🔊 **Hardware HUD** | Volume, brightness, Bluetooth, and Wi-Fi feedback |
| 🍅 **Pomodoro** | Ambient progress ring and countdown badge |
| 🔔 **Notifications** | Previews with smart OTP detection |
| 📋 **Clipboard** | Quick clipboard activity notifications |

---

## 🧩 Modular Productivity Dock

**11 built-in modules**, each individually configurable under **Settings → Modules**. Modules are lazy-loaded to keep startup fast.

| | Module | Functionality | Default |
|:-:|---|---|:-:|
| 🎵 | **Music** | Windows SMTC integration, vinyl turntable UI, track metadata, playback controls, synced lyrics | ✅ On |
| 🍅 | **Pomodoro** | Focus and break timers, alerts, countdown badge, ambient progress ring | ✅ On |
| ✅ | **Tasks** | Local task management with priorities, due dates, inline editing, status filters | ✅ On |
| 💧 | **Water Tracker** | Daily hydration tracking, quick-add presets, configurable goals | ✅ On |
| 📁 | **Quick File Shelf** | Temporary file/folder staging, native Windows drag-out, copying, converter integration | ✅ On |
| 🔄 | **File Converter** | Offline conversion across documents, spreadsheets, presentations, images, and archives | ✅ On |
| 🔔 | **Notifications** | Windows 11 notification capture, toast previews, smart OTP detection | ✅ On |
| 📋 | **Clipboard** | Local text and image history with search, pinning, and auto-clear | ⚪ Optional |
| 📊 | **System Monitor** | Real-time CPU, RAM, disk, battery, network, and uptime | ⚪ Optional |
| 🌤️ | **Clock & Weather** | Live clock and local forecasts via Open-Meteo | ⚪ Optional |
| 📅 | **Calendar** | Local-first monthly calendar, daily agenda, upcoming event alerts | ⚪ Optional |

### 🔄 Offline File Converter

One of Milu's headline utilities — convert files without ever uploading them anywhere.

| Category | Supported Formats |
|---|---|
| 📄 **Documents** | DOCX · DOC · RTF · MD · HTML · TXT |
| 📊 **Presentations** | PPTX · PPT |
| 📈 **Spreadsheets** | XLSX · XLS · CSV · JSON |
| 🖼️ **Images** | PNG · JPG · WEBP · BMP · ICO · SVG · GIF |
| 📕 **PDF** | PDF generation and merging |
| 🗜️ **Archives** | ZIP creation, including MP4 files |

Also includes: optional Microsoft Office COM automation fallback on Windows, Quick File Shelf integration, and native Windows file handling.

---

## ⚙️ Settings & Windows Integration

A dedicated, frameless obsidian settings window.

<table>
<tr>
<td width="50%" valign="top">

**🎨 Customization**
- Accent and companion eye color presets
- Aurora and appearance modes
- Module visibility controls
- Companion behavior and animation settings
- Custom global hotkey recording
- Local storage information

</td>
<td width="50%" valign="top">

**🪟 Windows Integration**
- System tray menu
- Automatic startup registration
- Separate dev and production user data
- Native Windows helper executables
- Custom NSIS installer
- Clean uninstall support

</td>
</tr>
</table>

---

## 🏗️ Architecture

Milu uses Electron's multi-process architecture to keep the UI separate from privileged system operations.

```text
┌──────────────────────────────────────────────────────────┐
│  REACT RENDERER                                          │
│                                                          │
│   • React UI + Tailwind CSS                              │
│   • Framer Motion animations                             │
│   • Sandboxed — no direct Node.js access                 │
└────────────────────────────┬─────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────┐
│  PRELOAD BRIDGE                                          │
│                                                          │
│   • contextBridge                                        │
│   • Restricted window.api interface                      │
│   • Controlled, validated IPC communication              │
└────────────────────────────┬─────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────┐
│  ELECTRON MAIN                                           │
│                                                          │
│   • Window management                                    │
│   • Validated IPC handlers                               │
│   • System tray and global shortcuts                     │
│   • Windows native integrations                          │
│   • File processing and local persistence                │
└──────────────────────────────────────────────────────────┘
```

### 🔐 Security & Privacy

<table>
<tr>
<td width="50%" valign="top">

**🔒 Privacy**
- **Local-first storage** — settings, tasks, notes, and shelf state stay on your machine
- **No accounts** — no login or cloud required
- **Zero telemetry** — no analytics, no tracking
- **Offline processing** — file conversions never upload anything

</td>
<td width="50%" valign="top">

**🛡️ Hardening**
- **Isolation** — `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`
- **Restricted IPC** — narrow, validated preload API
- **Path protection** — session allowlists, UNC blocking, executable reveal-only
- **Input protection** — prototype-pollution guards, IPC payload size limits
- **External links** — strict HTTP/HTTPS validation

</td>
</tr>
</table>

> 🌐 **Optional online integrations** are limited to **LRCLIB** (lyrics) and **Open-Meteo** (weather).

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| 🖥️ Desktop Framework | Electron 34 |
| ⚛️ Frontend | React 18 |
| ⚡ Bundler | Vite 6 + electron-vite |
| 📜 Language | JavaScript (ES Modules) |
| 🎨 Styling | Tailwind CSS |
| 🎞️ Animations | Framer Motion |
| 🔣 Icons | Lucide React |
| 📕 PDF | pdf-lib, pdfjs-dist |
| 📄 Documents | docx, mammoth |
| 📊 Presentations | pptxgenjs |
| 📈 Spreadsheets | xlsx |
| 🗜️ Archiving | jszip |
| 🪟 Native Helpers | C# / .NET executables |
| 💾 Persistence | Electron userData + localStorage |
| 📦 Packaging | NSIS |

<details>
<summary><b>🪟 Native Windows Helpers</b></summary>

<br/>

| Helper | Purpose |
|---|---|
| `media-bridge.exe` | Windows System Media Transport Controls |
| `clipboard-helper.exe` | Clipboard integration |
| `hardware-hud-helper.exe` | Hardware HUD and Windows 11 notification integration |
| `fullscreen-detector.exe` | Fullscreen activity detection |

</details>

---

## 🗺️ Roadmap

| Phase | Description | Status |
|:-:|---|:-:|
| 1 | Electron, React, Tailwind, and security scaffolding | ✅ Done |
| 2 | Adaptive island, hit-testing, tray, and startup integration | ✅ Done |
| 3 | Companion animations, greetings, hardware HUD, and media pills | ✅ Done |
| 4 | Modular productivity dock | ✅ Done |
| 5 | Quick File Shelf and offline multi-format converter | ✅ Done |
| 6 | Global hotkey, startup optimization, and security hardening | ✅ Done |
| 7 | Windows NSIS installer packaging | ✅ Done |
| 8 | Visual screenshots, demo previews, and public release notes | 🔜 Upcoming |

---

## 🚀 Getting Started

### Prerequisites

- 🪟 Windows 10 / 11 (x64)
- 🟢 Node.js v20+ *(tested with v24.13.0)*
- 📦 npm v10+ *(tested with v11.6.2)*
- 🔧 Git

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/milanrawal9408/Milu.git
cd Milu

# 2. Install dependencies
npm install

# 3. Start development mode
npm run dev

# 4. Build the production bundle
npm run build

# 5. Generate the Windows installer
npm run build:win
```

The installer will be generated at:

```text
dist/Milu-Setup-0.1.0.exe
```

---

## 📸 Screenshots & Demo

> Visual previews and demos are coming as part of **Phase 8**. Stay tuned! 👀

---

## 📄 License

Released under the [MIT License](LICENSE).

---

<div align="center">

**Made with ❤️ and a lot of experimentation.**

<sub>Milu — Your productivity, one island away.</sub>

<br/>

[GitHub Repository](https://github.com/milanrawal9408/Milu) · [Inspired by Nusa](https://nusalabs.app/)

<sub><i>Milu is an independent project and is not affiliated with or endorsed by Nusa.</i></sub>

</div>
