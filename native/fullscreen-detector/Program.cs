using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;

public class Program {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    public delegate void WinEventDelegate(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint dwFlags);

    [DllImport("user32.dll")]
    public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    [DllImport("user32.dll")]
    public static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr hmodWinEventProc, WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags);

    [DllImport("user32.dll")]
    public static extern bool UnhookWinEvent(IntPtr hWinEventHook);

    [DllImport("user32.dll")]
    public static extern bool GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
    public static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
    public static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    const int GWL_STYLE = -16;
    const int GWL_EXSTYLE = -20;

    public static uint GetWindowStyle(IntPtr hWnd) {
        if (IntPtr.Size == 8) {
            return (uint)GetWindowLongPtr64(hWnd, GWL_STYLE).ToInt64();
        }
        return (uint)GetWindowLong32(hWnd, GWL_STYLE);
    }

    public static uint GetWindowExStyle(IntPtr hWnd) {
        if (IntPtr.Size == 8) {
            return (uint)GetWindowLongPtr64(hWnd, GWL_EXSTYLE).ToInt64();
        }
        return (uint)GetWindowLong32(hWnd, GWL_EXSTYLE);
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MSG {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int ptX;
        public int ptY;
    }

    const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
    const uint EVENT_SYSTEM_MOVESIZEEND = 0x000B;
    const uint WINEVENT_OUTOFCONTEXT = 0x0000;
    const uint MONITOR_DEFAULTTONEAREST = 2;

    const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    const int DWMWA_CLOAKED = 14;

    const uint WS_CAPTION = 0x00C00000;
    const uint WS_THICKFRAME = 0x00040000;
    const uint WS_MAXIMIZE = 0x01000000;
    const uint WS_EX_TOOLWINDOW = 0x00000080;

    // Require genuine fullscreen to persist for 100ms before hiding Milu,
    // eliminating 1-frame false hides during Explorer/shell/maximize transitions.
    // Restoring to visible (false) is always immediate (0ms).
    const int ENTER_CONFIRM_MS = 100;

    static readonly HashSet<string> IgnoredShellClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "DV2ControlHost",
        "Windows.UI.Core.CoreWindow",
        "MultitaskingViewFrame",
        "TaskListThumbnailWnd",
        "NotifyIconOverflowWindow",
        "TopLevelWindowForOverflowXamlIsland",
        "XamlExplorerHostIslandWindow",
        "ForegroundStaging",
        "ImmersiveLauncher",
        "SearchHost",
        "Shell_InputSwitchTopLevelWindow"
    };

    static readonly HashSet<string> IgnoredProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "ScreenClippingHost",
        "SnippingTool",
        "ShellExperienceHost",
        "StartMenuExperienceHost",
        "SearchHost",
        "SearchApp",
        "LockApp"
    };

    static bool lastEmittedState = false;
    static bool pendingEnterFullscreen = false;
    static long pendingEnterSinceTick = 0;
    static IntPtr pendingHwnd = IntPtr.Zero;

    static IntPtr myHwnd = IntPtr.Zero;
    static readonly object lockObj = new object();
    static WinEventDelegate procDelegate;
    static IntPtr hookForeground;
    static IntPtr hookMoveSize;
    static System.Threading.Timer confirmTimer;

    private static void EnablePerMonitorDpiAwareness() {
        try {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) {
                SetProcessDPIAware();
            }
        } catch {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    public static void Main(string[] args) {
        EnablePerMonitorDpiAwareness();

        if (args.Length > 0) {
            long parsed;
            if (long.TryParse(args[0], out parsed)) {
                myHwnd = new IntPtr(parsed);
            }
        }

        procDelegate = new WinEventDelegate(WinEventProc);

        // Hook foreground window changes
        hookForeground = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, procDelegate, 0, 0, WINEVENT_OUTOFCONTEXT);
        // Hook window move and resize completions (e.g. F11 fullscreen toggle or window maximize/unmaximize)
        hookMoveSize = SetWinEventHook(EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZEEND, IntPtr.Zero, procDelegate, 0, 0, WINEVENT_OUTOFCONTEXT);

        // Dedicated one-shot timer for confirming fullscreen entry after ENTER_CONFIRM_MS
        confirmTimer = new System.Threading.Timer((state) => {
            Check();
        }, null, Timeout.Infinite, Timeout.Infinite);

        // Periodic check timer (every 150ms) catches programmatic F11/video fullscreen changes
        // (which do not emit EVENT_SYSTEM_FOREGROUND) and guarantees stale states never trap Milu
        System.Threading.Timer watchdogTimer = new System.Threading.Timer((state) => {
            Check();
        }, null, 150, 150);

        Check();

        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0)) {
            // Standard message loop
        }

        UnhookWinEvent(hookForeground);
        UnhookWinEvent(hookMoveSize);
        confirmTimer.Dispose();
        watchdogTimer.Dispose();
    }

    private static void WinEventProc(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime) {
        Check();
    }

    private static string GetProcessNameSafe(IntPtr hwnd) {
        try {
            uint pid = 0;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid == 0) return "unknown";
            using (Process p = Process.GetProcessById((int)pid)) {
                return p.ProcessName;
            }
        } catch {
            return "unknown";
        }
    }

    private static bool TryGetVisibleRect(IntPtr hwnd, out RECT rect) {
        int hr = DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(RECT)));
        if (hr == 0 && (rect.Right - rect.Left) > 0 && (rect.Bottom - rect.Top) > 0) {
            return true;
        }
        return GetWindowRect(hwnd, out rect);
    }

    private static bool IsWindowCloaked(IntPtr hwnd) {
        try {
            int cloaked = 0;
            int hr = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, sizeof(int));
            return hr == 0 && cloaked != 0;
        } catch {
            return false;
        }
    }

    private static bool EvaluateFullscreen(out IntPtr evaluatedHwnd, out string details) {
        evaluatedHwnd = IntPtr.Zero;
        details = "none";

        IntPtr fg = GetForegroundWindow();
        if (fg == IntPtr.Zero) {
            details = "reason=no-foreground";
            return false;
        }

        evaluatedHwnd = fg;

        // Never treat Milu itself as an external fullscreen app
        if (myHwnd != IntPtr.Zero && fg == myHwnd) {
            details = "reason=milu-foreground";
            return false;
        }

        StringBuilder sb = new StringBuilder(256);
        GetClassName(fg, sb, sb.Capacity);
        string cls = sb.ToString();

        if (IgnoredShellClasses.Contains(cls)) {
            details = "reason=shell-class;cls=" + cls;
            return false;
        }

        if (!IsWindowVisible(fg) || IsIconic(fg) || IsWindowCloaked(fg)) {
            details = "reason=not-visible-or-cloaked;cls=" + cls;
            return false;
        }

        uint exStyle = GetWindowExStyle(fg);
        if ((exStyle & WS_EX_TOOLWINDOW) != 0) {
            details = "reason=tool-window;cls=" + cls;
            return false;
        }

        RECT fgRect;
        if (!TryGetVisibleRect(fg, out fgRect)) {
            details = "reason=no-rect;cls=" + cls;
            return false;
        }

        int fgW = fgRect.Right - fgRect.Left;
        int fgH = fgRect.Bottom - fgRect.Top;

        if (fgW <= 100 || fgH <= 100) {
            details = "reason=too-small;cls=" + cls;
            return false;
        }

        IntPtr hMon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
        if (hMon == IntPtr.Zero) {
            details = "reason=no-monitor;cls=" + cls;
            return false;
        }

        MONITORINFO mi = new MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(hMon, ref mi)) {
            details = "reason=no-monitor-info;cls=" + cls;
            return false;
        }

        // Only evaluate foreground windows on Milu's current monitor
        if (myHwnd != IntPtr.Zero) {
            IntPtr myMon = MonitorFromWindow(myHwnd, MONITOR_DEFAULTTONEAREST);
            if (myMon != IntPtr.Zero && myMon != hMon) {
                details = "reason=other-monitor;cls=" + cls;
                return false;
            }
        }

        int monW = mi.rcMonitor.Right - mi.rcMonitor.Left;
        int monH = mi.rcMonitor.Bottom - mi.rcMonitor.Top;

        // 1. Visible DWM bounds must cover the entire physical monitor (including taskbar area)
        bool coversMonitor = (fgRect.Left <= mi.rcMonitor.Left + 2 &&
                              fgRect.Top <= mi.rcMonitor.Top + 2 &&
                              fgRect.Right >= mi.rcMonitor.Right - 2 &&
                              fgRect.Bottom >= mi.rcMonitor.Bottom - 2 &&
                              fgW >= monW - 4 &&
                              fgH >= monH - 4);

        if (!coversMonitor) {
            details = "reason=does-not-cover-monitor;cls=" + cls;
            return false;
        }

        // 2. Reject standard framed / normal maximized windows (e.g. Explorer, Browser, VS Code)
        //    even when the taskbar is auto-hidden, WITHOUT rejecting genuine borderless F11 /
        //    YouTube fullscreen windows (Chromium preserves WS_MAXIMIZE / IsZoomed() == true when
        //    entering F11 from a maximized window while stripping WS_CAPTION & WS_THICKFRAME).
        uint style = GetWindowStyle(fg);
        bool isZoomed = IsZoomed(fg);
        bool hasCaption = (style & WS_CAPTION) == WS_CAPTION;
        bool hasThickFrame = (style & WS_THICKFRAME) != 0;

        if (hasCaption && hasThickFrame) {
            details = "reason=framed-window;cls=" + cls;
            return false;
        }

        if (isZoomed && (hasCaption || hasThickFrame)) {
            details = "reason=maximized-framed-window;cls=" + cls;
            return false;
        }

        // Windows File Explorer (CabinetWClass) with standard window frame is never fullscreen
        // (true F11 Explorer removes caption and thickframe).
        if (string.Equals(cls, "CabinetWClass", StringComparison.OrdinalIgnoreCase) &&
            (hasCaption || hasThickFrame)) {
            details = "reason=explorer-standard-window;cls=" + cls;
            return false;
        }

        // 3. Exclude screenshot capture overlays (Snipping Tool / ScreenClippingHost) & shell hosts
        string proc = GetProcessNameSafe(fg);
        if (IgnoredProcesses.Contains(proc)) {
            details = "reason=ignored-process;proc=" + proc + ";cls=" + cls;
            return false;
        }
        details = string.Format(
            "cls={0};proc={1};zoomed={2};style=0x{3:X8};rect={4},{5},{6},{7};mon={8},{9},{10},{11};work={12},{13},{14},{15}",
            cls,
            proc,
            isZoomed ? "1" : "0",
            style,
            fgRect.Left, fgRect.Top, fgRect.Right, fgRect.Bottom,
            mi.rcMonitor.Left, mi.rcMonitor.Top, mi.rcMonitor.Right, mi.rcMonitor.Bottom,
            mi.rcWork.Left, mi.rcWork.Top, mi.rcWork.Right, mi.rcWork.Bottom
        );

        return true;
    }

    public static void Check() {
        lock (lockObj) {
            try {
                IntPtr fgHwnd;
                string details;
                bool isFullScreenNow = EvaluateFullscreen(out fgHwnd, out details);

                if (!isFullScreenNow) {
                    // Cancel any pending enter confirmation and restore immediately
                    pendingEnterFullscreen = false;
                    pendingHwnd = IntPtr.Zero;
                    if (confirmTimer != null) {
                        confirmTimer.Change(Timeout.Infinite, Timeout.Infinite);
                    }
                    EmitState(false, details);
                    return;
                }

                // Already confirmed & emitted fullscreen
                if (lastEmittedState) {
                    return;
                }

                long now = Environment.TickCount & Int32.MaxValue;
                if (!pendingEnterFullscreen || pendingHwnd != fgHwnd) {
                    pendingEnterFullscreen = true;
                    pendingHwnd = fgHwnd;
                    pendingEnterSinceTick = now;
                    if (confirmTimer != null) {
                        confirmTimer.Change(ENTER_CONFIRM_MS, Timeout.Infinite);
                    }
                    return;
                }

                long elapsed = (now >= pendingEnterSinceTick) ? (now - pendingEnterSinceTick) : ENTER_CONFIRM_MS;
                if (elapsed >= ENTER_CONFIRM_MS - 15) {
                    pendingEnterFullscreen = false;
                    if (confirmTimer != null) {
                        confirmTimer.Change(Timeout.Infinite, Timeout.Infinite);
                    }
                    EmitState(true, details);
                }
            } catch {
                // Fail-safe: do not crash
            }
        }
    }

    private static void EmitState(bool isFullScreen, string details) {
        if (isFullScreen != lastEmittedState) {
            lastEmittedState = isFullScreen;
            Console.WriteLine((isFullScreen ? "1|" : "0|") + (details ?? ""));
            Console.Out.Flush();
        }
    }
}
