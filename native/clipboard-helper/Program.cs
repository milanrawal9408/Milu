using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public class Program {
    [StructLayout(LayoutKind.Sequential)]
    struct POINT {
        public int x;
        public int y;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct DROPFILES {
        public uint pFiles;
        public POINT pt;
        public int fNC;
        public int fWide;
    }

    const uint CF_HDROP = 15;
    const uint GMEM_MOVEABLE = 0x0002;
    const uint GMEM_ZEROINIT = 0x0040;
    const uint GHND = GMEM_MOVEABLE | GMEM_ZEROINIT;
    const uint DROPEFFECT_COPY = 1;
    static readonly IntPtr HWND_MESSAGE = new IntPtr(-3);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateWindowEx(
        uint dwExStyle,
        string lpClassName,
        string lpWindowName,
        uint dwStyle,
        int x,
        int y,
        int nWidth,
        int nHeight,
        IntPtr hWndParent,
        IntPtr hMenu,
        IntPtr hInstance,
        IntPtr lpParam
    );

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool DestroyWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool OpenClipboard(IntPtr hWndNewOwner);

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool CloseClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    static extern bool EmptyClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern uint RegisterClipboardFormat(string lpszFormat);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr GlobalAlloc(uint uFlags, UIntPtr dwBytes);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr GlobalLock(IntPtr hMem);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GlobalUnlock(IntPtr hMem);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr GlobalFree(IntPtr hMem);

    static IntPtr AllocGlobalBytes(byte[] data) {
        IntPtr hGlobal = GlobalAlloc(GHND, (UIntPtr)data.Length);
        if (hGlobal == IntPtr.Zero) return IntPtr.Zero;

        IntPtr ptr = GlobalLock(hGlobal);
        if (ptr == IntPtr.Zero) {
            GlobalFree(hGlobal);
            return IntPtr.Zero;
        }

        try {
            Marshal.Copy(data, 0, ptr, data.Length);
        } finally {
            GlobalUnlock(hGlobal);
        }
        return hGlobal;
    }

    static byte[] BuildDropFilesPayload(List<string> paths) {
        int headerSize = Marshal.SizeOf(typeof(DROPFILES)); // 20 bytes
        StringBuilder sb = new StringBuilder();
        foreach (string p in paths) {
            sb.Append(p);
            sb.Append('\0');
        }
        sb.Append('\0'); // Double-null terminator

        byte[] pathBytes = Encoding.Unicode.GetBytes(sb.ToString());
        byte[] payload = new byte[headerSize + pathBytes.Length];

        DROPFILES df = new DROPFILES {
            pFiles = (uint)headerSize,
            pt = new POINT { x = 0, y = 0 },
            fNC = 0,
            fWide = 1
        };

        IntPtr headerPtr = Marshal.AllocHGlobal(headerSize);
        try {
            Marshal.StructureToPtr(df, headerPtr, false);
            Marshal.Copy(headerPtr, payload, 0, headerSize);
        } finally {
            Marshal.FreeHGlobal(headerPtr);
        }

        Buffer.BlockCopy(pathBytes, 0, payload, headerSize, pathBytes.Length);
        return payload;
    }

    static string EscapeJson(string s) {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
    }

    [STAThread]
    public static int Main(string[] args) {
        Console.InputEncoding = Encoding.UTF8;
        Console.OutputEncoding = Encoding.UTF8;

        IntPtr ownerHwnd = IntPtr.Zero;

        try {
            List<string> rawPaths = new List<string>();

            if (args != null && args.Length > 0) {
                rawPaths.AddRange(args);
            } else {
                string stdinText = Console.In.ReadToEnd();
                if (!string.IsNullOrEmpty(stdinText)) {
                    string[] lines = stdinText.Split(new[] { "\r\n", "\n" }, StringSplitOptions.RemoveEmptyEntries);
                    rawPaths.AddRange(lines);
                }
            }

            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            List<string> validPaths = new List<string>();

            foreach (string raw in rawPaths) {
                string p = (raw ?? "").Trim();
                if (string.IsNullOrEmpty(p) || p.IndexOf('\0') >= 0) continue;
                if (!Path.IsPathRooted(p)) continue;

                string full;
                try {
                    full = Path.GetFullPath(p);
                } catch {
                    continue;
                }

                if (!File.Exists(full) && !Directory.Exists(full)) continue;
                if (seen.Add(full)) {
                    validPaths.Add(full);
                }
            }

            if (validPaths.Count == 0) {
                Console.WriteLine("{\"ok\":false,\"code\":\"NOT_FOUND\",\"error\":\"No valid existing files or folders provided\"}");
                return 2;
            }

            // Create a message-only window so OpenClipboard + EmptyClipboard has a valid owner HWND
            // (passing IntPtr.Zero to OpenClipboard causes SetClipboardData to fail after EmptyClipboard).
            ownerHwnd = CreateWindowEx(0, "STATIC", "MiluClipboardOwner", 0, 0, 0, 0, 0, HWND_MESSAGE, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);

            bool opened = false;
            for (int attempt = 0; attempt < 8; attempt++) {
                if (OpenClipboard(ownerHwnd)) {
                    opened = true;
                    break;
                }
                Thread.Sleep(25);
            }

            if (!opened) {
                int err = Marshal.GetLastWin32Error();
                Console.WriteLine("{\"ok\":false,\"code\":\"CLIPBOARD_BUSY\",\"error\":\"Unable to open Windows clipboard (win32=" + err + ")\"}");
                return 3;
            }

            IntPtr hDrop = IntPtr.Zero;
            IntPtr hEffect = IntPtr.Zero;

            try {
                if (!EmptyClipboard()) {
                    int err = Marshal.GetLastWin32Error();
                    Console.WriteLine("{\"ok\":false,\"code\":\"EMPTY_FAILED\",\"error\":\"Failed to clear clipboard (win32=" + err + ")\"}");
                    return 4;
                }

                byte[] dropBytes = BuildDropFilesPayload(validPaths);
                hDrop = AllocGlobalBytes(dropBytes);
                if (hDrop == IntPtr.Zero) {
                    Console.WriteLine("{\"ok\":false,\"code\":\"ALLOC_FAILED\",\"error\":\"Failed to allocate CF_HDROP buffer\"}");
                    return 5;
                }

                if (SetClipboardData(CF_HDROP, hDrop) == IntPtr.Zero) {
                    int err = Marshal.GetLastWin32Error();
                    GlobalFree(hDrop);
                    hDrop = IntPtr.Zero;
                    Console.WriteLine("{\"ok\":false,\"code\":\"SET_HDROP_FAILED\",\"error\":\"Failed to write CF_HDROP to clipboard (win32=" + err + ")\"}");
                    return 6;
                }
                // Ownership transferred to Windows clipboard
                hDrop = IntPtr.Zero;

                uint preferredEffectFormat = RegisterClipboardFormat("Preferred DropEffect");
                if (preferredEffectFormat != 0) {
                    byte[] effectBytes = BitConverter.GetBytes(DROPEFFECT_COPY);
                    hEffect = AllocGlobalBytes(effectBytes);
                    if (hEffect != IntPtr.Zero) {
                        if (SetClipboardData(preferredEffectFormat, hEffect) == IntPtr.Zero) {
                            GlobalFree(hEffect);
                        }
                        hEffect = IntPtr.Zero;
                    }
                }
            } finally {
                if (hDrop != IntPtr.Zero) GlobalFree(hDrop);
                if (hEffect != IntPtr.Zero) GlobalFree(hEffect);
                CloseClipboard();
            }

            Console.WriteLine("{\"ok\":true,\"count\":" + validPaths.Count + "}");
            return 0;
        } catch (Exception ex) {
            Console.WriteLine("{\"ok\":false,\"code\":\"EXCEPTION\",\"error\":\"" + EscapeJson(ex.Message) + "\"}");
            return 1;
        } finally {
            if (ownerHwnd != IntPtr.Zero) {
                DestroyWindow(ownerHwnd);
            }
        }
    }
}
