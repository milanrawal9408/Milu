using System;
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
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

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
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
    public static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
    public static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    public static uint GetWindowStyle(IntPtr hWnd) {
        if (IntPtr.Size == 8) {
            return (uint)GetWindowLongPtr64(hWnd, -16).ToInt64();
        }
        return (uint)GetWindowLong32(hWnd, -16);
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
    const uint WS_MAXIMIZE = 0x01000000;

    static bool lastState = false;
    static IntPtr myHwnd = IntPtr.Zero;
    static readonly object lockObj = new object();
    static WinEventDelegate procDelegate;
    static IntPtr hookForeground;
    static IntPtr hookMoveSize;

    public static void Main(string[] args) {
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

        // Watchdog timer (every 1 second) to guarantee stale states never trap Milu
        System.Threading.Timer timer = new System.Threading.Timer((state) => {
            Check();
        }, null, 1000, 1000);

        Check();

        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0)) {
            // Standard message loop
        }

        UnhookWinEvent(hookForeground);
        UnhookWinEvent(hookMoveSize);
        timer.Dispose();
    }

    private static void WinEventProc(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime) {
        Check();
    }

    public static void Check() {
        lock (lockObj) {
            try {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return;

                // Never treat Milu as an external fullscreen app
                if (myHwnd != IntPtr.Zero && fg == myHwnd) return;

                // Ignore desktop and shell windows
                StringBuilder sb = new StringBuilder(256);
                GetClassName(fg, sb, sb.Capacity);
                string cls = sb.ToString();
                if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "DV2ControlHost" || cls == "Windows.UI.Core.CoreWindow") {
                    EmitState(false);
                    return;
                }

                if (!IsWindowVisible(fg)) {
                    EmitState(false);
                    return;
                }

                RECT fgRect;
                if (!GetWindowRect(fg, out fgRect)) return;

                int fgW = fgRect.Right - fgRect.Left;
                int fgH = fgRect.Bottom - fgRect.Top;

                // Sanity check: must be a valid visible window
                if (fgW <= 100 || fgH <= 100) {
                    EmitState(false);
                    return;
                }

                IntPtr hMon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
                if (hMon == IntPtr.Zero) return;

                MONITORINFO mi = new MONITORINFO();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (!GetMonitorInfo(hMon, ref mi)) return;

                // If Milu is on a specific monitor, only evaluate if foreground window is on Milu's monitor
                if (myHwnd != IntPtr.Zero) {
                    IntPtr myMon = MonitorFromWindow(myHwnd, MONITOR_DEFAULTTONEAREST);
                    if (myMon != IntPtr.Zero && myMon != hMon) {
                        EmitState(false);
                        return;
                    }
                }

                int monW = mi.rcMonitor.Right - mi.rcMonitor.Left;
                int monH = mi.rcMonitor.Bottom - mi.rcMonitor.Top;

                // 1. Must cover the monitor dimensions fully
                bool coversMonitor = (fgRect.Left <= mi.rcMonitor.Left + 2 &&
                                      fgRect.Top <= mi.rcMonitor.Top + 2 &&
                                      fgRect.Right >= mi.rcMonitor.Right - 2 &&
                                      fgRect.Bottom >= mi.rcMonitor.Bottom - 2 &&
                                      fgW >= monW - 4 &&
                                      fgH >= monH - 4);

                if (!coversMonitor) {
                    EmitState(false);
                    return;
                }

                // 2. CRITICAL DISTINCTION: Is it merely an ordinary maximized window?
                // An ordinary maximized window stops at the taskbar if the taskbar is visible on this monitor
                int taskbarDifference = (mi.rcMonitor.Bottom - mi.rcWork.Bottom) +
                                        (mi.rcWork.Top - mi.rcMonitor.Top) +
                                        (mi.rcMonitor.Right - mi.rcWork.Right) +
                                        (mi.rcWork.Left - mi.rcMonitor.Left);

                if (taskbarDifference > 15) {
                    // Taskbar takes docked space on this monitor.
                    // If window is merely maximized, its bottom will be close to rcWork.Bottom, NOT rcMonitor.Bottom!
                    // In Windows, a maximized window has bottom = rcWork.Bottom + 8 (invisible resize border).
                    if (Math.Abs(fgRect.Bottom - mi.rcWork.Bottom) <= 12 && fgRect.Bottom < mi.rcMonitor.Bottom - 10) {
                        // This window is sitting above the taskbar -> it is MAXIMIZED, NOT FULLSCREEN!
                        EmitState(false);
                        return;
                    }
                } else {
                    // Taskbar is auto-hidden (rcWork == rcMonitor).
                    // In this case, check IsZoomed and WS_MAXIMIZE: an ordinary maximized window has WS_MAXIMIZE and IsZoomed == true.
                    // A true fullscreen window (F11, games, video players) uses borderless window positioning, not WS_MAXIMIZE.
                    uint style = GetWindowStyle(fg);
                    bool hasMaximizeStyle = (style & WS_MAXIMIZE) != 0;
                    if (IsZoomed(fg) && hasMaximizeStyle) {
                        // Ordinary maximized browser with auto-hide taskbar -> do NOT treat as fullscreen!
                        EmitState(false);
                        return;
                    }
                }

                // Genuine fullscreen window confirmed
                EmitState(true);
            } catch {
                // Fail-safe: do not crash
            }
        }
    }

    private static void EmitState(bool isFullScreen) {
        if (isFullScreen != lastState) {
            lastState = isFullScreen;
            Console.WriteLine(isFullScreen ? "1" : "0");
            Console.Out.Flush();
        }
    }
}
