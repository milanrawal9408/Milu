# Milu – Windows Fullscreen Detector

Native Windows Win32 event-hook helper binary for detecting genuine full-screen applications.

## Purpose

- Monitors foreground window changes (`EVENT_SYSTEM_FOREGROUND`) and window resize/move completions (`EVENT_SYSTEM_MOVESIZEEND`).
- Distinguishes genuine fullscreen applications (games, F11 browser fullscreen, media players) from ordinary maximized desktop windows.
- Outputs `1` on stdout when an external fullscreen app covers the monitor Milu resides on, and `0` when exiting fullscreen or returning to normal windowed desktop apps.
- Features an autonomous 1-second watchdog to guarantee stale states never trap Milu.

## Building

### Option 1: Batch Script
```cmd
build.bat
```

### Option 2: PowerShell
```powershell
.\build.ps1
```

The resulting executable is placed in `resources/fullscreen-detector.exe`.
