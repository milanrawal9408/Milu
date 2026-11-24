using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Management;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using Windows.Devices.Enumeration;
using Windows.Devices.Radios;
using Windows.Networking.Connectivity;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

#region COM Interfaces for CoreAudio

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IMMDeviceCollection ppDevices);
    [PreserveSig]
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    [PreserveSig]
    int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
    [PreserveSig]
    int RegisterEndpointNotificationCallback(IMMNotificationClient pClient);
    [PreserveSig]
    int UnregisterEndpointNotificationCallback(IMMNotificationClient pClient);
}

[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
    int GetCount(out uint pcDevices);
    int Item(uint nDevice, out IMMDevice ppDevice);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    [PreserveSig]
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    [PreserveSig]
    int OpenPropertyStore(int stgmAccess, out IPropertyStore ppProperties);
    [PreserveSig]
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
    [PreserveSig]
    int GetState(out uint pdwState);
}

[Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
    int GetCount(out uint cProps);
    int GetAt(uint iProp, out PROPERTYKEY pkey);
    [PreserveSig]
    int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
    int SetValue(ref PROPERTYKEY key, ref PROPVARIANT propvar);
    int Commit();
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
struct PROPERTYKEY {
    public Guid fmtid;
    public uint pid;
}

[StructLayout(LayoutKind.Explicit)]
struct PROPVARIANT {
    [FieldOffset(0)] public short vt;
    [FieldOffset(8)] public IntPtr pwszVal;
}

[Guid("7991EEC9-7E89-4D85-8390-6C703CEC60C0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMNotificationClient {
    void OnDeviceStateChanged([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId, uint dwNewState);
    void OnDeviceAdded([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId);
    void OnDeviceRemoved([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId);
    void OnDefaultDeviceChanged(int flow, int role, [MarshalAs(UnmanagedType.LPWStr)] string pwstrDefaultDeviceId);
    void OnPropertyValueChanged([MarshalAs(UnmanagedType.LPWStr)] string pwstrDeviceId, PROPERTYKEY key);
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
    [PreserveSig] int UnregisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
    [PreserveSig] int GetChannelCount(out uint pnChannelCount);
    [PreserveSig] int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
    [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    [PreserveSig] int GetMasterVolumeLevel(out float pfLevelDB);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
    [PreserveSig] int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
    [PreserveSig] int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
    [PreserveSig] int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    [PreserveSig] int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
}

[Guid("657804FA-D6AD-4496-8A60-352752AF4F89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolumeCallback {
    [PreserveSig]
    int OnNotify(IntPtr pNotify);
}

[StructLayout(LayoutKind.Sequential)]
struct AUDIO_VOLUME_NOTIFICATION_DATA {
    public Guid guidEventContext;
    public int bMuted;
    public float fMasterVolume;
    public uint nChannels;
}

#endregion

#region SQLite P/Invoke Declarations (winsqlite3.dll)

internal static class WinSqlite3 {
    public const int SQLITE_OK = 0;
    public const int SQLITE_ROW = 100;
    public const int SQLITE_DONE = 101;
    public const int SQLITE_OPEN_READONLY = 0x00000001;

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_open_v2")]
    public static extern int sqlite3_open_v2(byte[] filename, out IntPtr ppDb, int flags, byte[] zVfs);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_close")]
    public static extern int sqlite3_close(IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_prepare_v2")]
    public static extern int sqlite3_prepare_v2(IntPtr db, byte[] zSql, int nByte, out IntPtr ppStmt, IntPtr pzTail);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_step")]
    public static extern int sqlite3_step(IntPtr stmt);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_column_int64")]
    public static extern long sqlite3_column_int64(IntPtr stmt, int iCol);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_column_text")]
    public static extern IntPtr sqlite3_column_text(IntPtr stmt, int iCol);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_column_blob")]
    public static extern IntPtr sqlite3_column_blob(IntPtr stmt, int iCol);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_column_bytes")]
    public static extern int sqlite3_column_bytes(IntPtr stmt, int iCol);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_finalize")]
    public static extern int sqlite3_finalize(IntPtr stmt);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.StdCall, EntryPoint = "sqlite3_busy_timeout")]
    public static extern int sqlite3_busy_timeout(IntPtr db, int ms);

    public static byte[] Utf8Bytes(string s) {
        if (s == null) return null;
        byte[] bytes = Encoding.UTF8.GetBytes(s);
        byte[] nullTerminated = new byte[bytes.Length + 1];
        Array.Copy(bytes, nullTerminated, bytes.Length);
        return nullTerminated;
    }

    public static string ReadUtf8Text(IntPtr stmt, int col) {
        IntPtr ptr = sqlite3_column_text(stmt, col);
        if (ptr == IntPtr.Zero) return null;
        int len = sqlite3_column_bytes(stmt, col);
        if (len <= 0) return string.Empty;
        byte[] buf = new byte[len];
        Marshal.Copy(ptr, buf, 0, len);
        return Encoding.UTF8.GetString(buf);
    }

    public static byte[] ReadBlob(IntPtr stmt, int col) {
        IntPtr ptr = sqlite3_column_blob(stmt, col);
        if (ptr == IntPtr.Zero) return null;
        int len = sqlite3_column_bytes(stmt, col);
        if (len <= 0) return new byte[0];
        byte[] buf = new byte[len];
        Marshal.Copy(ptr, buf, 0, len);
        return buf;
    }
}

#endregion

#region Shell & GDI P/Invoke Declarations for Real App Icon Extraction

[ComImport]
[Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItemImageFactory {
    [PreserveSig]
    int GetImage(SIZE size, int flags, out IntPtr phbm);
}

[StructLayout(LayoutKind.Sequential)]
struct SIZE {
    public int cx;
    public int cy;
    public SIZE(int x, int y) { cx = x; cy = y; }
}

[StructLayout(LayoutKind.Sequential)]
struct BITMAP {
    public int bmType;
    public int bmWidth;
    public int bmHeight;
    public int bmWidthBytes;
    public ushort bmPlanes;
    public ushort bmBitsPixel;
    public IntPtr bmBits;
}

[StructLayout(LayoutKind.Sequential)]
struct BITMAPINFOHEADER {
    public uint biSize;
    public int biWidth;
    public int biHeight;
    public ushort biPlanes;
    public ushort biBitCount;
    public uint biCompression;
    public uint biSizeImage;
    public int biXPelsPerMeter;
    public int biYPelsPerMeter;
    public uint biClrUsed;
    public uint biClrImportant;
}

#endregion

#region Notification Activation COM & Win32 Declarations

[StructLayout(LayoutKind.Sequential)]
struct NOTIFICATION_USER_INPUT_DATA {
    [MarshalAs(UnmanagedType.LPWStr)]
    public string Key;
    [MarshalAs(UnmanagedType.LPWStr)]
    public string Value;
}

[ComImport]
[Guid("53E31837-6600-4A81-9395-75CFFE746F94")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface INotificationActivationCallback {
    void Activate(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In, MarshalAs(UnmanagedType.LPWStr)] string invokedArgs,
        [In, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 3)] NOTIFICATION_USER_INPUT_DATA[] data,
        [In] uint count
    );
}

enum ACTIVATEOPTIONS {
    AO_NONE = 0x00000000,
    AO_DESIGNMODE = 0x00000001,
    AO_NOERRORUI = 0x00000002,
    AO_NOSPLASHSCREEN = 0x00000004
}

[ComImport]
[Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IApplicationActivationManager {
    [PreserveSig]
    int ActivateApplication(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In, MarshalAs(UnmanagedType.LPWStr)] string arguments,
        [In] ACTIVATEOPTIONS options,
        [Out] out uint processId
    );
    [PreserveSig]
    int ActivateForFile(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In] IntPtr itemArray,
        [In, MarshalAs(UnmanagedType.LPWStr)] string verb,
        [Out] out uint processId
    );
    [PreserveSig]
    int ActivateForProtocol(
        [In, MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [In, MarshalAs(UnmanagedType.LPWStr)] string itemUrl,
        [In] ACTIVATEOPTIONS options,
        [Out] out uint processId
    );
}

[ComImport]
[Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
class ApplicationActivationManager {
}

#endregion

namespace Milu.HardwareHud {
    class Program : IAudioEndpointVolumeCallback, IMMNotificationClient {
        private static readonly object ConsoleLock = new object();
        private static Program _instance;
        private IMMDeviceEnumerator _deviceEnumerator;
        private IAudioEndpointVolume _endpointVolume;
        private IMMDevice _defaultDevice;

        private int _lastVolumeLevel = -1;
        private bool _lastMuted = false;
        private long _lastDeviceSwitchTicks = 0;
        private static long GetCurrentTicks() {
            return DateTime.UtcNow.Ticks / 10000; // Milliseconds
        }

        private bool _wifiEnabled = false;
        private bool _wifiConnected = false;
        private string _wifiSsid = "";
        private bool _bluetoothEnabled = false;

        private int _brightnessLevel = 100;
        private bool _brightnessSupported = false;
        private ManagementEventWatcher _brightnessWatcher;
        private ManagementObject _cachedBrightnessMethods;

        private bool _lastBluetoothRadio = false;
        private bool _lastWifiRadio = false;
        private bool _initialTogglesRecorded = false;

        class AudioDeviceInfo {
            public string Name;
            public string Mac;
        }

        class BluetoothDeviceRecord {
            public string Mac;
            public string FriendlyName;
            public string CanonicalName;
            public string Category;
            public int? BatteryPercent;
            public string ContainerId;
            public bool IsConnected;
            public bool LastEmittedConnected;
            public long ConnectTransitionTicks;
            public bool PendingCoalesce;
            public bool PendingNonGenericName;
            public bool HasScheduledBatteryRetry;
            public long BatteryRetryTicks;
        }

        class GroupLock {
            public bool LastConnected;
            public long LastTicks;
        }

        // Per-Group / Canonical State Lock (3000ms) to prevent duplicate state emissions
        private readonly Dictionary<string, GroupLock> _groupLocks = new Dictionary<string, GroupLock>(StringComparer.OrdinalIgnoreCase);

        // Connected audio endpoint cache to track connect/disconnect diffs
        private readonly Dictionary<string, AudioDeviceInfo> _connectedAudioDevices = new Dictionary<string, AudioDeviceInfo>(StringComparer.OrdinalIgnoreCase);

        // Windows Push Notification Database Watcher state
        private readonly ManualResetEvent _notifExitEvent = new ManualResetEvent(false);
        private readonly AutoResetEvent _dbChangedEvent = new AutoResetEvent(false);
        private FileSystemWatcher _wpnWatcher;
        private long _lastSeenToastId = -1;
        private readonly Dictionary<string, long> _recentNotifications = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        private readonly object _notifLock = new object();

        private DateTime _lastDbWrite = DateTime.MinValue;
        private long _lastDbLen = -1;
        private DateTime _lastWalWrite = DateTime.MinValue;
        private long _lastWalLen = -1;

        // Shell & GDI DllImports for Real App Icon extraction
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern int SHCreateItemFromParsingName(
            string pszPath,
            IntPtr pbc,
            ref Guid riid,
            [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv
        );

        [DllImport("gdi32.dll")]
        static extern int GetObject(IntPtr hgdiobj, int cbBuffer, out BITMAP lpvObject);

        [DllImport("gdi32.dll")]
        static extern int GetDIBits(IntPtr hdc, IntPtr hbmp, uint uStartScan, uint cScanLines, [Out] byte[] lpvBits, ref BITMAPINFOHEADER lpbi, uint uUsage);

        [DllImport("gdi32.dll")]
        static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        static extern bool DeleteObject(IntPtr hObject);

        [DllImport("ole32.dll", PreserveSig = false)]
        static extern void CoAllowSetForegroundWindow([MarshalAs(UnmanagedType.IUnknown)] object pUnk, IntPtr lpvReserved);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        static extern bool AllowSetForegroundWindow(int dwProcessId);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        static extern bool SetForegroundWindow(IntPtr hWnd);

        private static readonly ConcurrentDictionary<string, string> _iconCache = 
            new ConcurrentDictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // WinRT Bluetooth Watchers and state
        private DeviceWatcher _classicBtWatcher;
        private DeviceWatcher _bleBtWatcher;
        private DeviceWatcher _pnpBatteryWatcher;
        private readonly Dictionary<string, string> _pnpDevIdToContainerId = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private long _lastPeriodicBatteryCheckTicks = 0;
        private bool _classicEnumCompleted = false;
        private bool _bleEnumCompleted = false;
        private readonly object _btLock = new object();
        private readonly Dictionary<string, BluetoothDeviceRecord> _btRecords = new Dictionary<string, BluetoothDeviceRecord>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, string> _idToMac = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // Persistent MAC -> best non-generic friendly name map
        private readonly Dictionary<string, string> _macToFriendlyName = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // Per-MAC cooldown tracking to prevent duplicate emissions within 1500ms
        private readonly Dictionary<string, long> _macCooldowns = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);

        // Registry LastConnected timestamps to catch reconnections
        private readonly Dictionary<string, long> _lastBtConnTimestamps = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);

        private static readonly HashSet<string> GenericBluetoothNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            "bluetooth device",
            "bluetooth le device",
            "unknown device",
            "generic bluetooth radio",
            "microsoft bluetooth enumerator",
            "microsoft bluetooth le enumerator"
        };

        public static bool IsGenericBluetoothName(string name) {
            if (string.IsNullOrWhiteSpace(name)) return true;
            return GenericBluetoothNames.Contains(name.Trim());
        }

        private static readonly System.Text.RegularExpressions.Regex MacColonRegex =
            new System.Text.RegularExpressions.Regex(@"([0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2}[:-][0-9a-fA-F]{2})");

        private static readonly System.Text.RegularExpressions.Regex MacHexRegex =
            new System.Text.RegularExpressions.Regex(@"(?i)(?:Dev_|_)?([0-9a-fA-F]{12})");

        public static string ExtractBluetoothMac(string idOrPath) {
            if (string.IsNullOrEmpty(idOrPath)) return null;
            var mColons = MacColonRegex.Match(idOrPath);
            if (mColons.Success) {
                return mColons.Value.Replace(":", "").Replace("-", "").ToLowerInvariant();
            }
            var mHex = MacHexRegex.Match(idOrPath);
            if (mHex.Success) {
                return mHex.Groups[1].Value.ToLowerInvariant();
            }
            return null;
        }

        private static string ExtractCategoryString(object obj) {
            if (obj == null) return null;
            if (obj is string) return (string)obj;
            if (obj is string[]) {
                string[] arr = (string[])obj;
                if (arr.Length > 0) return arr[0];
            }
            return obj.ToString();
        }

        private static int? ParseBatteryPercent(object obj) {
            if (obj == null) return null;
            try {
                int val = Convert.ToInt32(obj);
                if (val >= 0 && val <= 100) return val;
            } catch {}
            return null;
        }

        private static readonly System.Text.RegularExpressions.Regex WrapperParenRegex =
            new System.Text.RegularExpressions.Regex(@"^(?:Headset|Headphones|Speakers?)\s*\((.+)\)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        private static readonly System.Text.RegularExpressions.Regex LePrefixRegex =
            new System.Text.RegularExpressions.Regex(@"^LE[_-](.+)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        private static readonly System.Text.RegularExpressions.Regex AudioSuffixRegex =
            new System.Text.RegularExpressions.Regex(@"\s+(?:Hands-Free(?:\s+AG(?:\s+Audio)?)?|Stereo|Audio|AG|Avrcp(?:\s+Transport)?)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        public static string NormalizeDeviceName(string name) {
            if (string.IsNullOrWhiteSpace(name)) return "";
            string s = name.Trim();

            var mParen = WrapperParenRegex.Match(s);
            if (mParen.Success && !string.IsNullOrWhiteSpace(mParen.Groups[1].Value)) {
                s = mParen.Groups[1].Value.Trim();
            }

            var mLe = LePrefixRegex.Match(s);
            if (mLe.Success && !string.IsNullOrWhiteSpace(mLe.Groups[1].Value)) {
                s = mLe.Groups[1].Value.Trim();
            }

            s = AudioSuffixRegex.Replace(s, "").Trim();

            if (string.IsNullOrEmpty(s)) {
                return name.Trim();
            }
            return s;
        }

        public static string DetectCategory(string aepCategory, string name) {
            string cat = (aepCategory ?? "").ToLowerInvariant();
            string n = (name ?? "").ToLowerInvariant();

            // 1. Phone
            if (cat.Contains("phone") || cat.Contains("cellular") || cat.Contains("mobile") ||
                n.Contains("phone") || n.Contains("iphone") || n.Contains("pixel") || n.Contains("galaxy") ||
                n.Contains("oneplus") || n.Contains("xiaomi") || n.Contains("redmi")) {
                return "phone";
            }

            // 2. Earbuds (Prioritized over headphones/headset so "Headset (TWS)" or "TWS" resolves to earbuds)
            if (cat.Contains("earbud") || n.Contains("earbud") || n.Contains("buds") || n.Contains("airpod") ||
                n.Contains("airdopes") || n.Contains("pods") || n.Contains("tws") || n.Contains("earphones") ||
                n.Contains("in-ear") || n.Contains("dot") || n.Contains("enco") || n.Contains("freebuds") ||
                n.Contains("wf-") || n.Contains("linkbuds")) {
                return "earbuds";
            }

            // 3. Headphones / Headset
            if (cat.Contains("headset") || cat.Contains("headphone") ||
                n.Contains("headset") || n.Contains("headphone") || n.Contains("tune") || n.Contains("wh-") ||
                n.Contains("q20") || n.Contains("q30") || n.Contains("q35") || n.Contains("anc") ||
                n.Contains("over-ear") || n.Contains("on-ear")) {
                return "headphones";
            }

            // 4. Speaker
            if (cat.Contains("speaker") || n.Contains("speaker") || n.Contains("flip") || n.Contains("charge") || n.Contains("soundlink") || n.Contains("boom") || n.Contains("emberton")) {
                return "speaker";
            }

            // 5. Mouse
            if (cat.Contains("mouse") || n.Contains("mouse") || n.Contains("trackball")) {
                return "mouse";
            }

            // 6. Keyboard
            if (cat.Contains("keyboard") || n.Contains("keyboard")) {
                return "keyboard";
            }

            // 7. Gamepad / Controller
            if (cat.Contains("gamepad") || cat.Contains("controller") || n.Contains("gamepad") || n.Contains("controller") || n.Contains("xbox")) {
                return "gamepad";
            }

            return "device";
        }

        private string GetNonGenericName(BluetoothDeviceRecord rec) {
            if (rec == null) return null;
            if (!string.IsNullOrEmpty(rec.FriendlyName) && !IsGenericBluetoothName(rec.FriendlyName)) {
                return rec.FriendlyName;
            }
            if (!string.IsNullOrEmpty(rec.Mac)) {
                string cached;
                if (_macToFriendlyName.TryGetValue(rec.Mac, out cached) && !IsGenericBluetoothName(cached)) {
                    return cached;
                }
            }
            return null;
        }

        private static int? ReadRegistryBattery(string mac) {
            if (string.IsNullOrEmpty(mac)) return null;
            string cleanMac = mac.Replace(":", "").Replace("-", "").ToLowerInvariant();
            try {
                using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\" + cleanMac)) {
                    if (key != null) {
                        object val = key.GetValue("BatteryLevel") ?? key.GetValue("BatteryPercent") ?? key.GetValue("BatteryPercentage");
                        if (val != null) {
                            return ParseBatteryPercent(val);
                        }
                    }
                }
            } catch {}
            try {
                using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\" + mac)) {
                    if (key != null) {
                        object val = key.GetValue("BatteryLevel") ?? key.GetValue("BatteryPercent") ?? key.GetValue("BatteryPercentage");
                        if (val != null) {
                            return ParseBatteryPercent(val);
                        }
                    }
                }
            } catch {}
            return null;
        }

        private static long _lastPnpBatteryScanTicks = 0;
        private static readonly object _pnpScanLock = new object();
        private static readonly Dictionary<string, int?> _recentPnpBattery = new Dictionary<string, int?>(StringComparer.OrdinalIgnoreCase);

        public static void ClearPnpBatteryCache(string mac) {
            if (string.IsNullOrEmpty(mac)) return;
            lock (_pnpScanLock) {
                _recentPnpBattery.Remove(mac.ToLowerInvariant().Replace(":", "").Replace("-", ""));
            }
        }

        public static int? QueryBluetoothBatteryPercent(string mac, string containerId) {
            string normalizedMac = (mac ?? "").ToLowerInvariant().Replace(":", "").Replace("-", "");
            string normalizedContainer = (containerId ?? "").Trim().ToLowerInvariant();
            string cacheKey = !string.IsNullOrEmpty(normalizedMac) ? normalizedMac : normalizedContainer;
            long now = GetCurrentTicks();

            bool canPerformPnpScan = false;
            lock (_pnpScanLock) {
                if (now - _lastPnpBatteryScanTicks >= 1500) {
                    canPerformPnpScan = true;
                    _lastPnpBatteryScanTicks = now;
                } else if (!string.IsNullOrEmpty(cacheKey) && _recentPnpBattery.ContainsKey(cacheKey)) {
                    return _recentPnpBattery[cacheKey];
                }
            }

            if (!canPerformPnpScan) {
                // Throttled: PnP battery scans are strictly capped to at most once per 1500ms
                return ReadRegistryBattery(mac);
            }

            string[] pnpProps = new string[] {
                "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2",
                "System.Devices.ContainerId",
                "System.Devices.DeviceInstanceId"
            };

            int? foundBattery = null;

            // 1. Query child PnP nodes by ContainerId if known
            if (!string.IsNullOrEmpty(containerId)) {
                try {
                    string aqs = "System.Devices.ContainerId:=\x22" + containerId + "\x22";
                    var op = DeviceInformation.FindAllAsync(aqs, pnpProps, DeviceInformationKind.Device);
                    using (var done = new ManualResetEvent(false)) {
                        op.Completed = (info, status) => { done.Set(); };
                        if (op.Status == Windows.Foundation.AsyncStatus.Started) {
                            done.WaitOne(200);
                        }
                    }
                    if (op.Status == Windows.Foundation.AsyncStatus.Completed) {
                        var coll = op.GetResults();
                        if (coll != null) {
                            foreach (var dev in coll) {
                                object bObj;
                                if (dev.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out bObj)) {
                                    int? batt = ParseBatteryPercent(bObj);
                                    if (batt.HasValue) {
                                        foundBattery = batt;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                } catch {}
            }

            // 2. Query child PnP nodes by MAC in DeviceInstanceId
            if (!foundBattery.HasValue && !string.IsNullOrEmpty(normalizedMac)) {
                try {
                    string aqs = "System.Devices.DeviceInstanceId:~~\"" + normalizedMac + "\"";
                    var op = DeviceInformation.FindAllAsync(aqs, pnpProps, DeviceInformationKind.Device);
                    using (var done = new ManualResetEvent(false)) {
                        op.Completed = (info, status) => { done.Set(); };
                        if (op.Status == Windows.Foundation.AsyncStatus.Started) {
                            done.WaitOne(200);
                        }
                    }
                    if (op.Status == Windows.Foundation.AsyncStatus.Completed) {
                        var coll = op.GetResults();
                        if (coll != null) {
                            foreach (var dev in coll) {
                                object bObj;
                                if (dev.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out bObj)) {
                                    int? batt = ParseBatteryPercent(bObj);
                                    if (batt.HasValue) {
                                        foundBattery = batt;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                } catch {}
            }

            // 3. Fall back to registry battery
            if (!foundBattery.HasValue) {
                foundBattery = ReadRegistryBattery(mac);
            }

            lock (_pnpScanLock) {
                if (!string.IsNullOrEmpty(cacheKey)) {
                    _recentPnpBattery[cacheKey] = foundBattery;
                }
            }

            return foundBattery;
        }

        [MTAThread]
        static void Main(string[] args) {
            Console.OutputEncoding = Encoding.UTF8;
            _instance = new Program();
            _instance.Run();
        }

        public void Run() {
            try {
                AppDomain.CurrentDomain.ProcessExit += (s, e) => { CleanupNotificationWatcher(); };
            } catch {}

            InitAudio();
            InitBrightness();
            UpdateConnectivity(true);
            InitBluetoothWatcher();
            CheckBluetoothDevices(true);

            // Print initial state
            EmitInitState();

            // Hook network change events
            try {
                NetworkChange.NetworkAddressChanged += (s, e) => {
                    Task.Run(() => {
                        UpdateConnectivity(false);
                    });
                };
            } catch {}

            // Start dedicated background MTA thread for Windows Push Notification database watcher
            try {
                Thread notifThread = new Thread(InitNotificationWatcher) { IsBackground = true };
                notifThread.SetApartmentState(ApartmentState.MTA);
                notifThread.Start();
            } catch {}

            // Dedicated background thread for Windows Snipping Tool capture/recording overlay detection
            try {
                Thread snippingThread = new Thread(SnippingWatcherLoop) { IsBackground = true };
                snippingThread.Start();
            } catch {}

            // Background polling thread for radios, brightness, and bluetooth devices
            Thread pollThread = new Thread(PollLoop) { IsBackground = true };
            pollThread.Start();

            // Main thread handles stdin commands
            ReadCommands();
        }

        #region Audio Initialization & Callbacks

        private void InitAudio() {
            try {
                Type enumeratorType = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"));
                _deviceEnumerator = (IMMDeviceEnumerator)Activator.CreateInstance(enumeratorType);
                _deviceEnumerator.RegisterEndpointNotificationCallback(this);

                RefreshAudioEndpoint();
                ScanInitialAudioEndpoints();
            } catch {
                // Audio endpoint init failed
            }
        }

        private void ScanInitialAudioEndpoints() {
            try {
                if (_deviceEnumerator == null) return;
                IMMDeviceCollection coll;
                // eRender = 0, DEVICE_STATE_ACTIVE = 1
                if (_deviceEnumerator.EnumAudioEndpoints(0, 1, out coll) == 0 && coll != null) {
                    uint count;
                    if (coll.GetCount(out count) == 0) {
                        for (uint i = 0; i < count; i++) {
                            IMMDevice dev;
                            if (coll.Item(i, out dev) == 0 && dev != null) {
                                string devId;
                                if (dev.GetId(out devId) == 0 && !string.IsNullOrEmpty(devId)) {
                                    AudioDeviceInfo info = ResolveAudioDeviceInfo(devId);
                                    if (info != null) {
                                        _connectedAudioDevices[devId] = info;
                                        if (!string.IsNullOrEmpty(info.Mac) && !IsGenericBluetoothName(info.Name)) {
                                            _macToFriendlyName[info.Mac] = info.Name;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } catch {}
        }

        private void RefreshAudioEndpoint() {
            try {
                if (_endpointVolume != null) {
                    try { _endpointVolume.UnregisterControlChangeNotify(this); } catch {}
                    _endpointVolume = null;
                }
                _defaultDevice = null;

                if (_deviceEnumerator == null) return;

                IMMDevice dev;
                int hr = _deviceEnumerator.GetDefaultAudioEndpoint(0, 1, out dev); // eRender=0, eMultimedia=1
                if (hr == 0 && dev != null) {
                    _defaultDevice = dev;
                    Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
                    object epvObj;
                    dev.Activate(ref iid, 1, IntPtr.Zero, out epvObj);
                    _endpointVolume = (IAudioEndpointVolume)epvObj;

                    _endpointVolume.RegisterControlChangeNotify(this);

                    float scalar;
                    _endpointVolume.GetMasterVolumeLevelScalar(out scalar);
                    bool muted;
                    _endpointVolume.GetMute(out muted);

                    _lastVolumeLevel = (int)Math.Round(scalar * 100);
                    _lastMuted = muted;
                }
            } catch {}
        }

        public int OnNotify(IntPtr pNotify) {
            if (pNotify != IntPtr.Zero) {
                try {
                    // Suppress automatic volume notifications triggered by audio endpoint switching
                    if (GetCurrentTicks() - _lastDeviceSwitchTicks < 1500) {
                        return 0;
                    }

                    AUDIO_VOLUME_NOTIFICATION_DATA data = (AUDIO_VOLUME_NOTIFICATION_DATA)Marshal.PtrToStructure(pNotify, typeof(AUDIO_VOLUME_NOTIFICATION_DATA));
                    int level = (int)Math.Round(data.fMasterVolume * 100);
                    bool muted = data.bMuted != 0;

                    if (level != _lastVolumeLevel || muted != _lastMuted) {
                        _lastVolumeLevel = level;
                        _lastMuted = muted;
                        EmitVolumeChanged(level, muted);
                    }
                } catch {}
            }
            return 0;
        }

        public void OnDefaultDeviceChanged(int flow, int role, string pwstrDefaultDeviceId) {
            if (flow == 0) { // eRender
                Task.Run(() => {
                    _lastDeviceSwitchTicks = GetCurrentTicks();
                    RefreshAudioEndpoint();
                    // DO NOT emit volume changed on default device switch!
                });
            }
        }

        public void OnDeviceStateChanged(string pwstrDeviceId, uint dwNewState) {
            Task.Run(() => {
                if (string.IsNullOrEmpty(pwstrDeviceId)) return;

                if (dwNewState == 1) { // DEVICE_STATE_ACTIVE
                    AudioDeviceInfo info = ResolveAudioDeviceInfo(pwstrDeviceId);
                    if (info != null && !string.IsNullOrEmpty(info.Name)) {
                        _connectedAudioDevices[pwstrDeviceId] = info;
                        EmitBluetoothDevice(info.Mac, info.Name, true, "Connected");
                    }
                } else { // DEVICE_STATE_DISABLED (2), DEVICE_STATE_NOTPRESENT (4), DEVICE_STATE_UNPLUGGED (8)
                    AudioDeviceInfo info;
                    if (_connectedAudioDevices.TryGetValue(pwstrDeviceId, out info)) {
                        _connectedAudioDevices.Remove(pwstrDeviceId);
                        EmitBluetoothDevice(info.Mac, info.Name, false, "Disconnected");
                    }
                }
            });
        }

        public void OnDeviceAdded(string pwstrDeviceId) {
            Task.Run(() => {
                if (string.IsNullOrEmpty(pwstrDeviceId)) return;
                AudioDeviceInfo info = ResolveAudioDeviceInfo(pwstrDeviceId);
                if (info != null && !string.IsNullOrEmpty(info.Name)) {
                    _connectedAudioDevices[pwstrDeviceId] = info;
                    EmitBluetoothDevice(info.Mac, info.Name, true, "Connected");
                }
            });
        }

        public void OnDeviceRemoved(string pwstrDeviceId) {
            Task.Run(() => {
                if (string.IsNullOrEmpty(pwstrDeviceId)) return;
                AudioDeviceInfo info;
                if (_connectedAudioDevices.TryGetValue(pwstrDeviceId, out info)) {
                    _connectedAudioDevices.Remove(pwstrDeviceId);
                    EmitBluetoothDevice(info.Mac, info.Name, false, "Disconnected");
                }
            });
        }

        public void OnPropertyValueChanged(string pwstrDeviceId, PROPERTYKEY key) {}

        private AudioDeviceInfo ResolveAudioDeviceInfo(string pwstrDeviceId) {
            try {
                if (_deviceEnumerator == null || string.IsNullOrEmpty(pwstrDeviceId)) return null;
                IMMDevice dev;
                if (_deviceEnumerator.GetDevice(pwstrDeviceId, out dev) == 0 && dev != null) {
                    string name = GetDeviceFriendlyName(dev);
                    string mac = ExtractBluetoothMac(pwstrDeviceId);
                    if (string.IsNullOrEmpty(mac)) {
                        string inst = GetDeviceInstanceId(dev);
                        if (!string.IsNullOrEmpty(inst)) {
                            mac = ExtractBluetoothMac(inst);
                        }
                    }
                    if (!string.IsNullOrEmpty(name)) {
                        return new AudioDeviceInfo { Name = name, Mac = mac };
                    }
                }
            } catch {}
            return null;
        }

        private string GetDeviceInstanceId(IMMDevice dev) {
            try {
                IPropertyStore store;
                if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
                    PROPERTYKEY PKEY_Device_InstanceId = new PROPERTYKEY {
                        fmtid = new Guid("78C34FC8-104A-4ACA-9EA4-524D52996E57"),
                        pid = 256
                    };
                    PROPVARIANT pv;
                    if (store.GetValue(ref PKEY_Device_InstanceId, out pv) == 0 && pv.pwszVal != IntPtr.Zero) {
                        return Marshal.PtrToStringUni(pv.pwszVal);
                    }
                }
            } catch {}
            return null;
        }

        private string GetDeviceFriendlyName(IMMDevice dev) {
            try {
                IPropertyStore store;
                if (dev.OpenPropertyStore(0, out store) == 0 && store != null) {
                    PROPERTYKEY PKEY_Device_FriendlyName = new PROPERTYKEY {
                        fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"),
                        pid = 14
                    };
                    PROPVARIANT pv;
                    if (store.GetValue(ref PKEY_Device_FriendlyName, out pv) == 0 && pv.pwszVal != IntPtr.Zero) {
                        return Marshal.PtrToStringUni(pv.pwszVal);
                    }
                }
            } catch {}
            return null;
        }

        public void SetVolume(int level) {
            level = Math.Max(0, Math.Min(100, level));
            try {
                if (_endpointVolume != null) {
                    Guid ctx = Guid.NewGuid();
                    _endpointVolume.SetMasterVolumeLevelScalar((float)level / 100f, ref ctx);
                    _lastVolumeLevel = level;
                    EmitVolumeChanged(level, _lastMuted);
                }
            } catch {}
        }

        public void ToggleMute() {
            try {
                if (_endpointVolume != null) {
                    bool newMute = !_lastMuted;
                    Guid ctx = Guid.NewGuid();
                    _endpointVolume.SetMute(newMute, ref ctx);
                    _lastMuted = newMute;
                    EmitVolumeChanged(_lastVolumeLevel, newMute);
                }
            } catch {}
        }

        #endregion

        #region Brightness Control

        private void InitBrightness() {
            try {
                using (var searcher = new ManagementObjectSearcher(@"root\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) {
                    foreach (ManagementObject obj in searcher.Get()) {
                        _brightnessLevel = Convert.ToInt32(obj["CurrentBrightness"]);
                        _brightnessSupported = true;
                        break;
                    }
                }
            } catch {
                _brightnessSupported = false;
                _brightnessLevel = 100;
            }

            if (_brightnessSupported) {
                CacheBrightnessMethods();
                StartBrightnessWatcher();
            }
        }

        private void CacheBrightnessMethods() {
            try {
                if (_cachedBrightnessMethods != null) {
                    try { _cachedBrightnessMethods.Dispose(); } catch {}
                    _cachedBrightnessMethods = null;
                }
                using (var searcher = new ManagementObjectSearcher(@"root\wmi", "SELECT * FROM WmiMonitorBrightnessMethods")) {
                    foreach (ManagementObject obj in searcher.Get()) {
                        _cachedBrightnessMethods = obj;
                        break;
                    }
                }
            } catch {
                _cachedBrightnessMethods = null;
            }
        }

        private void StartBrightnessWatcher() {
            try {
                var query = new WqlEventQuery("SELECT * FROM WmiMonitorBrightnessEvent");
                _brightnessWatcher = new ManagementEventWatcher(new ManagementScope(@"root\wmi"), query);
                _brightnessWatcher.EventArrived += (s, e) => {
                    Task.Run(() => {
                        try {
                            object bObj = e.NewEvent["Brightness"];
                            if (bObj != null) {
                                int b = Convert.ToInt32(bObj);
                                if (b != _brightnessLevel) {
                                    _brightnessLevel = b;
                                    EmitBrightnessChanged(_brightnessLevel, true);
                                }
                            }
                        } catch {}
                    });
                };
                _brightnessWatcher.Start();
            } catch {}
        }

        public void SetBrightness(int level) {
            level = Math.Max(0, Math.Min(100, level));
            _brightnessLevel = level;
            if (_brightnessSupported) {
                try {
                    if (_cachedBrightnessMethods == null) {
                        CacheBrightnessMethods();
                    }
                    if (_cachedBrightnessMethods != null) {
                        _cachedBrightnessMethods.InvokeMethod("WmiSetBrightness", new object[] { 1, (byte)level });
                    }
                } catch {
                    try {
                        CacheBrightnessMethods();
                        if (_cachedBrightnessMethods != null) {
                            _cachedBrightnessMethods.InvokeMethod("WmiSetBrightness", new object[] { 1, (byte)level });
                        }
                    } catch {
                        _brightnessSupported = false;
                    }
                }
            }
            EmitBrightnessChanged(_brightnessLevel, _brightnessSupported);
        }

        #endregion

        #region Connectivity & Bluetooth Radios

        private void UpdateConnectivity(bool forceEmit) {
            bool newWifiEnabled = false;
            bool newWifiConnected = false;
            string newSsid = "";
            bool newBtEnabled = false;

            // 1. Wi-Fi Adapter & Status
            try {
                foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
                    if (ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) {
                        newWifiEnabled = true;
                        if (ni.OperationalStatus == OperationalStatus.Up) {
                            newWifiConnected = true;
                        }
                    }
                }
            } catch {}

            // 2. Wi-Fi SSID from WinRT
            try {
                var profile = NetworkInformation.GetInternetConnectionProfile();
                if (profile != null) {
                    if (profile.WlanConnectionProfileDetails != null) {
                        string s = profile.WlanConnectionProfileDetails.GetConnectedSsid();
                        if (!string.IsNullOrEmpty(s)) newSsid = s;
                    }
                    if (string.IsNullOrEmpty(newSsid) && newWifiConnected) {
                        newSsid = profile.ProfileName ?? "Wi-Fi";
                    }
                }
            } catch {}

            // 3. Bluetooth & Wi-Fi Radio state from WinRT
            try {
                var op = Radio.GetRadiosAsync();
                while (op.Status == Windows.Foundation.AsyncStatus.Started) {
                    Thread.Sleep(5);
                }
                var radios = op.GetResults();
                foreach (var r in radios) {
                    if (r.Kind == RadioKind.Bluetooth) {
                        if (r.State == RadioState.On) {
                            newBtEnabled = true;
                        }
                    } else if (r.Kind == RadioKind.WiFi) {
                        newWifiEnabled = (r.State == RadioState.On);
                    }
                }
            } catch {}

            if (forceEmit ||
                newWifiEnabled != _wifiEnabled ||
                newWifiConnected != _wifiConnected ||
                newSsid != _wifiSsid ||
                newBtEnabled != _bluetoothEnabled) {
                _wifiEnabled = newWifiEnabled;
                _wifiConnected = newWifiConnected;
                _wifiSsid = newSsid;
                _bluetoothEnabled = newBtEnabled;
                EmitConnectivityChanged();
            }

            // System toggles detection (Bluetooth and Wi-Fi ONLY)
            UpdateSystemToggles(newBtEnabled, newWifiEnabled, newSsid);
        }

        private void UpdateSystemToggles(bool bt, bool wifi, string wifiSsid) {
            if (!_initialTogglesRecorded) {
                _lastBluetoothRadio = bt;
                _lastWifiRadio = wifi;
                _initialTogglesRecorded = true;
                return;
            }

            if (bt != _lastBluetoothRadio) {
                _lastBluetoothRadio = bt;
                EmitSystemToggle("bluetooth", bt, bt ? "Bluetooth Turned On" : "Bluetooth Turned Off", "");
            }

            if (wifi != _lastWifiRadio) {
                _lastWifiRadio = wifi;
                string sub = (wifi && !string.IsNullOrEmpty(wifiSsid) && wifiSsid != "Wi-Fi") ? wifiSsid : "";
                EmitSystemToggle("wifi", wifi, wifi ? "Wi-Fi Turned On" : "Wi-Fi Turned Off", sub);
            }
        }

        private void InitBluetoothWatcher() {
            try {
                string[] btRequestedProps = new string[] {
                    "System.Devices.Aep.IsConnected",
                    "System.Devices.Aep.DeviceAddress",
                    "System.Devices.Aep.Category",
                    "System.ItemNameDisplay",
                    "System.Devices.ContainerId",
                    "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2"
                };

                // 1. Classic Bluetooth AEP Watcher
                string classicAqs = "System.Devices.Aep.ProtocolId:=\x22{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\x22";
                _classicBtWatcher = DeviceInformation.CreateWatcher(
                    classicAqs,
                    btRequestedProps,
                    DeviceInformationKind.AssociationEndpoint
                );
                _classicBtWatcher.Added += (DeviceWatcher s, DeviceInformation info) => {
                    Task.Run(() => OnBtDeviceAdded(info, _classicEnumCompleted));
                };
                _classicBtWatcher.Updated += (DeviceWatcher s, DeviceInformationUpdate update) => {
                    Task.Run(() => OnBtDeviceUpdated(update));
                };
                _classicBtWatcher.Removed += (DeviceWatcher s, DeviceInformationUpdate update) => {
                    Task.Run(() => OnBtDeviceRemoved(update));
                };
                _classicBtWatcher.EnumerationCompleted += (DeviceWatcher s, object e) => {
                    _classicEnumCompleted = true;
                };
                _classicBtWatcher.Start();

                // 2. Bluetooth LE AEP Watcher
                string bleAqs = "System.Devices.Aep.ProtocolId:=\x22{bb7bb05e-5972-42b5-94fc-76eaa7084d49}\x22";
                _bleBtWatcher = DeviceInformation.CreateWatcher(
                    bleAqs,
                    btRequestedProps,
                    DeviceInformationKind.AssociationEndpoint
                );
                _bleBtWatcher.Added += (DeviceWatcher s, DeviceInformation info) => {
                    Task.Run(() => OnBtDeviceAdded(info, _bleEnumCompleted));
                };
                _bleBtWatcher.Updated += (DeviceWatcher s, DeviceInformationUpdate update) => {
                    Task.Run(() => OnBtDeviceUpdated(update));
                };
                _bleBtWatcher.Removed += (DeviceWatcher s, DeviceInformationUpdate update) => {
                    Task.Run(() => OnBtDeviceRemoved(update));
                };
                _bleBtWatcher.EnumerationCompleted += (DeviceWatcher s, object e) => {
                    _bleEnumCompleted = true;
                };
                _bleBtWatcher.Start();

                // 3. PnP Device Battery Watcher (Live PnP child node battery updates)
                string[] pnpBatteryProps = new string[] {
                    "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2",
                    "System.Devices.ContainerId",
                    "System.Devices.DeviceInstanceId"
                };
                _pnpBatteryWatcher = DeviceInformation.CreateWatcher(
                    "",
                    pnpBatteryProps,
                    DeviceInformationKind.Device
                );
                _pnpBatteryWatcher.Added += (DeviceWatcher s, DeviceInformation info) => {
                    Task.Run(() => OnPnpBatteryDeviceAdded(info));
                };
                _pnpBatteryWatcher.Updated += (DeviceWatcher s, DeviceInformationUpdate update) => {
                    Task.Run(() => OnPnpBatteryDeviceUpdated(update));
                };
                _pnpBatteryWatcher.Start();
            } catch {}
        }

        private void OnPnpBatteryDeviceAdded(DeviceInformation info) {
            if (info == null) return;
            try {
                string containerId = null;
                object cObj;
                if (info.Properties.TryGetValue("System.Devices.ContainerId", out cObj) && cObj != null) {
                    containerId = cObj.ToString().Trim();
                    _pnpDevIdToContainerId[info.Id] = containerId;
                }

                object bObj;
                if (info.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out bObj) && bObj != null) {
                    int? batt = ParseBatteryPercent(bObj);
                    if (batt.HasValue) {
                        string devInstanceId = null;
                        object instObj;
                        if (info.Properties.TryGetValue("System.Devices.DeviceInstanceId", out instObj) && instObj != null) {
                            devInstanceId = instObj.ToString();
                        }
                        string mac = ExtractBluetoothMac(devInstanceId ?? info.Id);
                        CheckAndEmitLiveBatteryUpdate(mac, containerId, batt.Value);
                    }
                }
            } catch {}
        }

        private void OnPnpBatteryDeviceUpdated(DeviceInformationUpdate update) {
            if (update == null) return;
            try {
                object bObj;
                if (update.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out bObj) && bObj != null) {
                    int? batt = ParseBatteryPercent(bObj);
                    if (batt.HasValue) {
                        string containerId = null;
                        object cObj;
                        if (update.Properties.TryGetValue("System.Devices.ContainerId", out cObj) && cObj != null) {
                            containerId = cObj.ToString().Trim();
                            _pnpDevIdToContainerId[update.Id] = containerId;
                        } else {
                            _pnpDevIdToContainerId.TryGetValue(update.Id, out containerId);
                        }

                        string devInstanceId = null;
                        object instObj;
                        if (update.Properties.TryGetValue("System.Devices.DeviceInstanceId", out instObj) && instObj != null) {
                            devInstanceId = instObj.ToString();
                        }
                        string mac = ExtractBluetoothMac(devInstanceId ?? update.Id);
                        CheckAndEmitLiveBatteryUpdate(mac, containerId, batt.Value);
                    }
                }
            } catch {}
        }

        private void CheckAndEmitLiveBatteryUpdate(string mac, string containerId, int newBattery) {
            string normMac = !string.IsNullOrEmpty(mac) ? mac.ToLowerInvariant().Replace(":", "").Replace("-", "") : null;
            string normCid = !string.IsNullOrEmpty(containerId) ? containerId.Trim().ToLowerInvariant() : null;

            List<BluetoothDeviceRecord> matchedRecords = new List<BluetoothDeviceRecord>();

            lock (_btLock) {
                foreach (var kvp in _btRecords) {
                    BluetoothDeviceRecord rec = kvp.Value;
                    if (!rec.IsConnected) continue;

                    bool matches = false;
                    if (!string.IsNullOrEmpty(normCid) && !string.IsNullOrEmpty(rec.ContainerId) &&
                        string.Equals(rec.ContainerId.Trim(), normCid, StringComparison.OrdinalIgnoreCase)) {
                        matches = true;
                    } else if (!string.IsNullOrEmpty(normMac) && !string.IsNullOrEmpty(rec.Mac) &&
                        string.Equals(rec.Mac.ToLowerInvariant().Replace(":", "").Replace("-", ""), normMac, StringComparison.OrdinalIgnoreCase)) {
                        matches = true;
                    }

                    if (matches) {
                        if (!rec.BatteryPercent.HasValue || rec.BatteryPercent.Value != newBattery) {
                            rec.BatteryPercent = newBattery;
                            matchedRecords.Add(rec);
                        }
                    }
                }
            }

            foreach (var rec in matchedRecords) {
                string emitName = GetNonGenericName(rec) ?? rec.FriendlyName;
                EmitBluetoothBatteryUpdate(rec.Mac, newBattery, rec.ContainerId, emitName);
            }
        }

        private void OnBtDeviceAdded(DeviceInformation info, bool enumCompleted) {
            if (info == null) return;
            try {
                string mac = null;
                object addrObj;
                if (info.Properties.TryGetValue("System.Devices.Aep.DeviceAddress", out addrObj) && addrObj != null) {
                    mac = ExtractBluetoothMac(addrObj.ToString());
                }
                if (string.IsNullOrEmpty(mac)) {
                    mac = ExtractBluetoothMac(info.Id);
                }
                if (string.IsNullOrEmpty(mac)) return;

                bool isConnected = false;
                object connObj;
                if (info.Properties.TryGetValue("System.Devices.Aep.IsConnected", out connObj) && connObj is bool) {
                    isConnected = (bool)connObj;
                }

                string name = info.Name;
                object nameObj;
                if (info.Properties.TryGetValue("System.ItemNameDisplay", out nameObj) && nameObj != null) {
                    string s = nameObj.ToString().Trim();
                    if (!string.IsNullOrEmpty(s)) name = s;
                }

                string catStr = null;
                object catObj;
                if (info.Properties.TryGetValue("System.Devices.Aep.Category", out catObj)) {
                    catStr = ExtractCategoryString(catObj);
                }

                string containerId = null;
                object containerObj;
                if (info.Properties.TryGetValue("System.Devices.ContainerId", out containerObj) && containerObj != null) {
                    containerId = containerObj.ToString().Trim();
                }

                int? batt = null;
                object battObj;
                if (info.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out battObj)) {
                    batt = ParseBatteryPercent(battObj);
                }

                lock (_btLock) {
                    _idToMac[info.Id] = mac;

                    BluetoothDeviceRecord rec;
                    if (!_btRecords.TryGetValue(mac, out rec)) {
                        rec = new BluetoothDeviceRecord { Mac = mac };
                        _btRecords[mac] = rec;
                    }

                    if (!string.IsNullOrEmpty(containerId)) {
                        rec.ContainerId = containerId;
                    }

                    if (!string.IsNullOrEmpty(name) && !IsGenericBluetoothName(name)) {
                        rec.FriendlyName = name;
                        rec.CanonicalName = NormalizeDeviceName(name);
                        _macToFriendlyName[mac] = name;
                    } else if (string.IsNullOrEmpty(rec.FriendlyName) && _macToFriendlyName.ContainsKey(mac)) {
                        rec.FriendlyName = _macToFriendlyName[mac];
                        rec.CanonicalName = NormalizeDeviceName(rec.FriendlyName);
                    } else if (string.IsNullOrEmpty(rec.FriendlyName)) {
                        rec.FriendlyName = name;
                        rec.CanonicalName = NormalizeDeviceName(name);
                    }

                    string detectedCat = DetectCategory(catStr, rec.FriendlyName);
                    if (detectedCat != "device" || string.IsNullOrEmpty(rec.Category)) {
                        rec.Category = detectedCat;
                    }

                    if (batt.HasValue) {
                        rec.BatteryPercent = batt;
                    }

                    rec.IsConnected = isConnected;

                    if (isConnected) {
                        if (!enumCompleted) {
                            rec.LastEmittedConnected = true;
                        } else {
                            rec.ConnectTransitionTicks = GetCurrentTicks();
                            rec.PendingCoalesce = true;
                            rec.PendingNonGenericName = false;
                            rec.BatteryPercent = null;
                        }
                    }
                }
            } catch {}
        }

        private void OnBtDeviceUpdated(DeviceInformationUpdate update) {
            if (update == null) return;
            try {
                string mac = null;
                lock (_btLock) {
                    _idToMac.TryGetValue(update.Id, out mac);
                }
                if (string.IsNullOrEmpty(mac)) {
                    object addrObj;
                    if (update.Properties.TryGetValue("System.Devices.Aep.DeviceAddress", out addrObj) && addrObj != null) {
                        mac = ExtractBluetoothMac(addrObj.ToString());
                    }
                }
                if (string.IsNullOrEmpty(mac)) {
                    mac = ExtractBluetoothMac(update.Id);
                }
                if (string.IsNullOrEmpty(mac)) return;

                lock (_btLock) {
                    _idToMac[update.Id] = mac;

                    BluetoothDeviceRecord rec;
                    if (!_btRecords.TryGetValue(mac, out rec)) {
                        rec = new BluetoothDeviceRecord { Mac = mac };
                        _btRecords[mac] = rec;
                    }

                    // Container ID
                    object containerObj;
                    if (update.Properties.TryGetValue("System.Devices.ContainerId", out containerObj) && containerObj != null) {
                        rec.ContainerId = containerObj.ToString().Trim();
                    }

                    // 1. Update Name
                    object nameObj;
                    if (update.Properties.TryGetValue("System.ItemNameDisplay", out nameObj) && nameObj != null) {
                        string s = nameObj.ToString().Trim();
                        if (!string.IsNullOrEmpty(s) && !IsGenericBluetoothName(s)) {
                            rec.FriendlyName = s;
                            rec.CanonicalName = NormalizeDeviceName(s);
                            _macToFriendlyName[mac] = s;
                        }
                    }

                    // 2. Update Category
                    object catObj;
                    if (update.Properties.TryGetValue("System.Devices.Aep.Category", out catObj)) {
                        string catStr = ExtractCategoryString(catObj);
                        string detectedCat = DetectCategory(catStr, rec.FriendlyName);
                        if (detectedCat != "device" || string.IsNullOrEmpty(rec.Category)) {
                            rec.Category = detectedCat;
                        }
                    }

                    // 3. Update Battery
                    object battObj;
                    if (update.Properties.TryGetValue("{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2", out battObj)) {
                        int? b = ParseBatteryPercent(battObj);
                        if (b.HasValue) {
                            rec.BatteryPercent = b;
                        }
                    }

                    // 4. Update Connection State
                    object connObj;
                    if (update.Properties.TryGetValue("System.Devices.Aep.IsConnected", out connObj) && connObj is bool) {
                        bool nextConn = (bool)connObj;
                        if (nextConn && !rec.IsConnected) {
                            rec.IsConnected = true;
                            rec.ConnectTransitionTicks = GetCurrentTicks();
                            rec.PendingCoalesce = true;
                            rec.PendingNonGenericName = false;
                            rec.HasScheduledBatteryRetry = false;
                            rec.BatteryPercent = null;
                        } else if (!nextConn && rec.IsConnected) {
                            rec.IsConnected = false;
                            rec.PendingCoalesce = false;
                            rec.PendingNonGenericName = false;
                            rec.HasScheduledBatteryRetry = false;
                            rec.BatteryPercent = null;
                            ClearPnpBatteryCache(rec.Mac);
                            if (rec.LastEmittedConnected) {
                                rec.LastEmittedConnected = false;
                                string emitName = GetNonGenericName(rec);
                                if (!string.IsNullOrEmpty(emitName)) {
                                    EmitBluetoothDevice(rec.Mac, emitName, false, "Disconnected", rec.Category, null, rec.ContainerId);
                                }
                            }
                        }
                    }

                    // If pending non-generic name, check if real friendly name is now available
                    if (rec.IsConnected && rec.PendingNonGenericName) {
                        string emitName = GetNonGenericName(rec);
                        if (!string.IsNullOrEmpty(emitName)) {
                            rec.PendingNonGenericName = false;
                            rec.LastEmittedConnected = true;

                            int? freshBatt = QueryBluetoothBatteryPercent(rec.Mac, rec.ContainerId);
                            if (freshBatt.HasValue) {
                                rec.BatteryPercent = freshBatt.Value;
                                rec.HasScheduledBatteryRetry = false;
                            } else {
                                rec.BatteryPercent = null;
                                rec.HasScheduledBatteryRetry = true;
                                rec.BatteryRetryTicks = GetCurrentTicks() + 750;
                            }

                            EmitBluetoothDevice(rec.Mac, emitName, true, "Connected", rec.Category, rec.BatteryPercent, rec.ContainerId);
                        }
                    }
                }
            } catch {}
        }

        private void OnBtDeviceRemoved(DeviceInformationUpdate update) {
            if (update == null) return;
            try {
                string mac = null;
                lock (_btLock) {
                    _idToMac.TryGetValue(update.Id, out mac);
                }
                if (string.IsNullOrEmpty(mac)) {
                    mac = ExtractBluetoothMac(update.Id);
                }
                if (string.IsNullOrEmpty(mac)) return;

                lock (_btLock) {
                    BluetoothDeviceRecord rec;
                    if (_btRecords.TryGetValue(mac, out rec)) {
                        if (rec.IsConnected && rec.LastEmittedConnected) {
                            rec.IsConnected = false;
                            rec.PendingCoalesce = false;
                            rec.PendingNonGenericName = false;
                            rec.HasScheduledBatteryRetry = false;
                            rec.BatteryPercent = null;
                            rec.LastEmittedConnected = false;
                            ClearPnpBatteryCache(rec.Mac);
                            string emitName = GetNonGenericName(rec);
                            if (!string.IsNullOrEmpty(emitName)) {
                                EmitBluetoothDevice(rec.Mac, emitName, false, "Disconnected", rec.Category, null, rec.ContainerId);
                            }
                        }
                    }
                }
            } catch {}
        }

        private void ProcessPendingBluetoothCoalescing() {
            long now = GetCurrentTicks();
            List<BluetoothDeviceRecord> readyRecords = null;
            List<BluetoothDeviceRecord> toUpdateBattery = null;

            lock (_btLock) {
                foreach (var kvp in _btRecords) {
                    BluetoothDeviceRecord rec = kvp.Value;

                    // 1. Initial 450ms coalescing window check
                    if (rec.IsConnected && rec.PendingCoalesce) {
                        if (now - rec.ConnectTransitionTicks >= 450) {
                            rec.PendingCoalesce = false;
                            string emitName = GetNonGenericName(rec);
                            if (!string.IsNullOrEmpty(emitName)) {
                                rec.PendingNonGenericName = false;
                                rec.LastEmittedConnected = true;

                                // Always query fresh live battery on connection transition
                                int? freshBatt = QueryBluetoothBatteryPercent(rec.Mac, rec.ContainerId);
                                if (freshBatt.HasValue) {
                                    rec.BatteryPercent = freshBatt.Value;
                                    rec.HasScheduledBatteryRetry = false;
                                } else {
                                    rec.BatteryPercent = null;
                                    rec.HasScheduledBatteryRetry = true;
                                    rec.BatteryRetryTicks = now + 750;
                                }

                                if (readyRecords == null) readyRecords = new List<BluetoothDeviceRecord>();
                                readyRecords.Add(rec);
                            } else {
                                rec.PendingNonGenericName = true;
                            }
                        }
                    }

                    // 2. Delayed +750ms battery re-check
                    if (rec.IsConnected && rec.HasScheduledBatteryRetry && now >= rec.BatteryRetryTicks) {
                        rec.HasScheduledBatteryRetry = false;
                        int? newBatt = QueryBluetoothBatteryPercent(rec.Mac, rec.ContainerId);
                        if (newBatt.HasValue) {
                            rec.BatteryPercent = newBatt;
                            if (toUpdateBattery == null) toUpdateBattery = new List<BluetoothDeviceRecord>();
                            toUpdateBattery.Add(rec);
                        }
                    }
                }
            }

            // Coalesce ready records by ContainerId or Canonical Base Name
            if (readyRecords != null && readyRecords.Count > 0) {
                Dictionary<string, BluetoothDeviceRecord> coalescedMap = new Dictionary<string, BluetoothDeviceRecord>(StringComparer.OrdinalIgnoreCase);
                foreach (var rec in readyRecords) {
                    string norm = NormalizeDeviceName(GetNonGenericName(rec) ?? rec.FriendlyName);
                    string gKey;
                    if (!string.IsNullOrEmpty(rec.ContainerId) && !rec.ContainerId.Contains("00000000-0000-0000-0000-000000000000")) {
                        gKey = "cid:" + rec.ContainerId.Trim().ToLowerInvariant();
                    } else if (!string.IsNullOrEmpty(norm) && !IsGenericBluetoothName(norm)) {
                        gKey = "name:" + norm.ToLowerInvariant();
                    } else {
                        gKey = "mac:" + (rec.Mac ?? "").ToLowerInvariant();
                    }

                    BluetoothDeviceRecord existing;
                    if (coalescedMap.TryGetValue(gKey, out existing)) {
                        // Merge: preserve battery percent if known
                        if (!existing.BatteryPercent.HasValue && rec.BatteryPercent.HasValue) {
                            existing.BatteryPercent = rec.BatteryPercent;
                        }
                        // Prioritize earbuds category over headphones
                        if (rec.Category == "earbuds" && existing.Category != "earbuds") {
                            existing.Category = "earbuds";
                        }
                        // Use shorter/cleaner normalized friendly name
                        string existingClean = NormalizeDeviceName(GetNonGenericName(existing) ?? existing.FriendlyName);
                        if (!string.IsNullOrEmpty(norm) && (string.IsNullOrEmpty(existingClean) || norm.Length < existingClean.Length)) {
                            existing.FriendlyName = norm;
                            existing.CanonicalName = norm;
                        }
                    } else {
                        coalescedMap[gKey] = rec;
                    }
                }

                foreach (var kvp in coalescedMap) {
                    BluetoothDeviceRecord rec = kvp.Value;
                    string emitName = GetNonGenericName(rec);
                    if (!string.IsNullOrEmpty(emitName)) {
                        EmitBluetoothDevice(rec.Mac, emitName, true, "Connected", rec.Category, rec.BatteryPercent, rec.ContainerId);
                    }
                }
            }

            if (toUpdateBattery != null) {
                foreach (var rec in toUpdateBattery) {
                    EmitBluetoothBatteryUpdate(rec.Mac, rec.BatteryPercent.Value);
                }
            }
        }

        private void CheckBluetoothDevices(bool isInitial) {
            try {
                using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices")) {
                    if (key != null) {
                        foreach (string subkeyName in key.GetSubKeyNames()) {
                            using (var devKey = key.OpenSubKey(subkeyName)) {
                                if (devKey == null) continue;
                                object lastConnObj = devKey.GetValue("LastConnected");
                                if (lastConnObj is long) {
                                    long fileTime = (long)lastConnObj;
                                    if (fileTime > 0) {
                                        long prevTime = 0;
                                        bool hadPrev = _lastBtConnTimestamps.TryGetValue(subkeyName, out prevTime);

                                        if (isInitial) {
                                            _lastBtConnTimestamps[subkeyName] = fileTime;
                                        } else if (fileTime > prevTime) {
                                            DateTime lastConn = DateTime.FromFileTime(fileTime);
                                            // Connected within last 8 seconds and timestamp is newer
                                            if ((DateTime.Now - lastConn).TotalSeconds < 8) {
                                                _lastBtConnTimestamps[subkeyName] = fileTime;
                                                string deviceName = "";
                                                object nameObj = devKey.GetValue("Name");
                                                if (nameObj is byte[]) {
                                                    byte[] nameBytes = (byte[])nameObj;
                                                    deviceName = Encoding.UTF8.GetString(nameBytes).TrimEnd('\0');
                                                }
                                                if (string.IsNullOrEmpty(deviceName)) {
                                                    object friendlyObj = devKey.GetValue("FriendlyName");
                                                    if (friendlyObj is byte[]) {
                                                        deviceName = Encoding.UTF8.GetString((byte[])friendlyObj).TrimEnd('\0');
                                                    }
                                                }
                                                if (!string.IsNullOrEmpty(deviceName)) {
                                                    string mac = subkeyName.ToLowerInvariant();
                                                    string cat = DetectCategory(null, deviceName);
                                                    object codObj = devKey.GetValue("COD");
                                                    if (codObj != null) {
                                                        try {
                                                            uint cod = Convert.ToUInt32(codObj);
                                                            if (((cod >> 8) & 0x1F) == 2) {
                                                                cat = "phone";
                                                            }
                                                        } catch {}
                                                    }
                                                    int? batt = null;
                                                    object battObj = devKey.GetValue("BatteryLevel") ?? devKey.GetValue("BatteryPercent") ?? devKey.GetValue("BatteryPercentage");
                                                    if (battObj != null) {
                                                        batt = ParseBatteryPercent(battObj);
                                                    }
                                                    EmitBluetoothDevice(mac, deviceName, true, "Connected", cat, batt);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } catch {}
        }

        #endregion

        #region Polling Loop & Stdin Commands

        private void PollLoop() {
            while (true) {
                try {
                    Thread.Sleep(50);
                    UpdateConnectivity(false);
                    CheckBluetoothDevices(false);
                    ProcessPendingBluetoothCoalescing();

                    // Dynamic live refresh: check active connected devices for battery changes every 4 seconds
                    long now = GetCurrentTicks();
                    if (now - _lastPeriodicBatteryCheckTicks >= 4000) {
                        _lastPeriodicBatteryCheckTicks = now;
                        CheckConnectedDevicesBattery();
                    }

                    // Check brightness if supported and watcher not active
                    if (_brightnessSupported && _brightnessWatcher == null) {
                        try {
                            using (var searcher = new ManagementObjectSearcher(@"root\wmi", "SELECT CurrentBrightness FROM WmiMonitorBrightness")) {
                                foreach (ManagementObject obj in searcher.Get()) {
                                    int b = Convert.ToInt32(obj["CurrentBrightness"]);
                                    if (b != _brightnessLevel) {
                                        _brightnessLevel = b;
                                        EmitBrightnessChanged(_brightnessLevel, true);
                                    }
                                    break;
                                }
                            }
                        } catch {}
                    }
                } catch {}
            }
        }

        private void CheckConnectedDevicesBattery() {
            List<BluetoothDeviceRecord> toUpdate = null;
            lock (_btLock) {
                foreach (var kvp in _btRecords) {
                    BluetoothDeviceRecord rec = kvp.Value;
                    if (!rec.IsConnected) continue;

                    int? current = QueryBluetoothBatteryPercent(rec.Mac, rec.ContainerId);
                    if (current.HasValue) {
                        if (!rec.BatteryPercent.HasValue || rec.BatteryPercent.Value != current.Value) {
                            rec.BatteryPercent = current.Value;
                            if (toUpdate == null) toUpdate = new List<BluetoothDeviceRecord>();
                            toUpdate.Add(rec);
                        }
                    }
                }
            }

            if (toUpdate != null) {
                foreach (var rec in toUpdate) {
                    string emitName = GetNonGenericName(rec) ?? rec.FriendlyName;
                    EmitBluetoothBatteryUpdate(rec.Mac, rec.BatteryPercent.Value, rec.ContainerId, emitName);
                }
            }
        }

        private void ReadCommands() {
            string line;
            while ((line = Console.ReadLine()) != null) {
                try {
                    line = line.Trim();
                    if (string.IsNullOrEmpty(line)) continue;

                    string[] parts = line.Split(new char[] { ' ' }, 2);
                    string cmd = parts[0].ToUpperInvariant();

                    if (cmd == "SET_VOLUME" && parts.Length > 1) {
                        int level;
                        if (int.TryParse(parts[1], out level)) {
                            SetVolume(level);
                        }
                    } else if (cmd == "TOGGLE_MUTE") {
                        ToggleMute();
                    } else if (cmd == "SET_BRIGHTNESS" && parts.Length > 1) {
                        int level;
                        if (int.TryParse(parts[1], out level)) {
                            SetBrightness(level);
                        }
                    } else if (cmd == "GET_STATE") {
                        EmitInitState();
                    } else if (cmd == "EMIT_NOTIFICATION" && parts.Length > 1) {
                        EmitManualNotification(parts[1]);
                    } else if (cmd == "ACTIVATE_NOTIFICATION" && parts.Length > 1) {
                        string b64Payload = parts[1].Trim();
                        Thread actThread = new Thread(() => {
                            ExecuteNotificationActivationFromBase64(b64Payload);
                        });
                        actThread.SetApartmentState(ApartmentState.STA);
                        actThread.IsBackground = true;
                        actThread.Start();
                    } else if (cmd == "CLEAR_ALL_NOTIFICATIONS") {
                        string b64Payload = parts.Length > 1 ? parts[1].Trim() : "";
                        Thread clearThread = new Thread(() => {
                            ExecuteClearAllNotificationsFromBase64(b64Payload);
                        });
                        clearThread.SetApartmentState(ApartmentState.MTA);
                        clearThread.IsBackground = true;
                        clearThread.Start();
                    } else if (cmd == "DISMISS_NOTIFICATION" && parts.Length > 1) {
                        string b64Payload = parts[1].Trim();
                        Thread dismThread = new Thread(() => {
                            ExecuteDismissNotificationFromBase64(b64Payload);
                        });
                        dismThread.SetApartmentState(ApartmentState.MTA);
                        dismThread.IsBackground = true;
                        dismThread.Start();
                    } else if (cmd == "EXIT" || cmd == "QUIT") {
                        CleanupNotificationWatcher();
                        break;
                    }
                } catch {}
            }
        }

        #endregion

        #region Windows 11 Notification Database Watcher (wpndatabase.db)

        private void InitNotificationWatcher() {
            string wpnDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Windows\Notifications");
            string dbPath = Path.Combine(wpnDir, "wpndatabase.db");
            string walPath = Path.Combine(wpnDir, "wpndatabase.db-wal");
            string shmPath = Path.Combine(wpnDir, "wpndatabase.db-shm");
            string snapDir = Path.Combine(Path.GetTempPath(), "milu-wpn-snap");

            try {
                if (Directory.Exists(wpnDir)) {
                    _wpnWatcher = new FileSystemWatcher(wpnDir, "wpndatabase.db*") {
                        NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName,
                        EnableRaisingEvents = true
                    };
                    FileSystemEventHandler onChange = (s, e) => {
                        try { _dbChangedEvent.Set(); } catch {}
                    };
                    _wpnWatcher.Changed += onChange;
                    _wpnWatcher.Created += onChange;
                    _wpnWatcher.Deleted += onChange;
                }
            } catch {}

            // Baseline existing Notification.Id so old historical toasts are not emitted on startup
            try {
                ScanWpnDatabase(dbPath, walPath, shmPath, snapDir, true);
            } catch {}

            // Event-driven check with 400ms periodic fallback
            WaitHandle[] waitHandles = new WaitHandle[] { _notifExitEvent, _dbChangedEvent };
            long lastPeriodicCheckTicks = GetCurrentTicks();

            while (true) {
                try {
                    int index = WaitHandle.WaitAny(waitHandles, 400);
                    if (index == 0) {
                        // _notifExitEvent was signaled
                        break;
                    }

                    long now = GetCurrentTicks();
                    bool fileChanged = HasDatabaseFilesChanged(dbPath, walPath);
                    bool periodicCheck = (now - lastPeriodicCheckTicks >= 1500);

                    if (fileChanged || periodicCheck) {
                        lastPeriodicCheckTicks = now;
                        ScanWpnDatabase(dbPath, walPath, shmPath, snapDir, false);
                    }
                } catch {
                    Thread.Sleep(500);
                }
            }

            CleanupNotificationWatcher();
        }

        private bool HasDatabaseFilesChanged(string dbFile, string walFile) {
            bool changed = false;
            try {
                if (File.Exists(dbFile)) {
                    var fi = new FileInfo(dbFile);
                    if (fi.LastWriteTimeUtc != _lastDbWrite || fi.Length != _lastDbLen) {
                        _lastDbWrite = fi.LastWriteTimeUtc;
                        _lastDbLen = fi.Length;
                        changed = true;
                    }
                }
                if (File.Exists(walFile)) {
                    var fi = new FileInfo(walFile);
                    if (fi.LastWriteTimeUtc != _lastWalWrite || fi.Length != _lastWalLen) {
                        _lastWalWrite = fi.LastWriteTimeUtc;
                        _lastWalLen = fi.Length;
                        changed = true;
                    }
                }
            } catch {}
            return changed;
        }

        private static bool SafeCopyFile(string src, string dst) {
            try {
                if (!File.Exists(src)) {
                    if (File.Exists(dst)) {
                        try { File.Delete(dst); } catch {}
                    }
                    return false;
                }
                using (var inStream = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var outStream = new FileStream(dst, FileMode.Create, FileAccess.Write, FileShare.ReadWrite)) {
                    inStream.CopyTo(outStream);
                }
                return true;
            } catch {
                return false;
            }
        }

        private void ScanWpnDatabase(string dbPath, string walPath, string shmPath, string snapDir, bool isBaseline) {
            if (!File.Exists(dbPath)) return;

            try {
                if (!Directory.Exists(snapDir)) {
                    Directory.CreateDirectory(snapDir);
                }

                string snapDb = Path.Combine(snapDir, "wpndatabase.db");
                string snapWal = Path.Combine(snapDir, "wpndatabase.db-wal");
                string snapShm = Path.Combine(snapDir, "wpndatabase.db-shm");

                // Copy files safely using FileShare.ReadWrite | FileShare.Delete so WpnUserService is never locked
                SafeCopyFile(dbPath, snapDb);
                SafeCopyFile(walPath, snapWal);
                SafeCopyFile(shmPath, snapShm);

                if (!File.Exists(snapDb)) return;

                IntPtr db;
                byte[] snapDbBytes = WinSqlite3.Utf8Bytes(snapDb);
                if (WinSqlite3.sqlite3_open_v2(snapDbBytes, out db, WinSqlite3.SQLITE_OPEN_READONLY, null) != WinSqlite3.SQLITE_OK) {
                    if (db != IntPtr.Zero) WinSqlite3.sqlite3_close(db);
                    return;
                }

                WinSqlite3.sqlite3_busy_timeout(db, 1000);

                try {
                    if (isBaseline || _lastSeenToastId < 0) {
                        // Find the highest existing toast ID on startup
                        string baselineSql = "SELECT n.Id FROM Notification n WHERE LOWER(n.Type) = 'toast' ORDER BY n.Id DESC LIMIT 1;";
                        IntPtr bStmt;
                        if (WinSqlite3.sqlite3_prepare_v2(db, WinSqlite3.Utf8Bytes(baselineSql), -1, out bStmt, IntPtr.Zero) == WinSqlite3.SQLITE_OK) {
                            try {
                                if (WinSqlite3.sqlite3_step(bStmt) == WinSqlite3.SQLITE_ROW) {
                                    _lastSeenToastId = WinSqlite3.sqlite3_column_int64(bStmt, 0);
                                } else {
                                    _lastSeenToastId = 0;
                                }
                            } finally {
                                WinSqlite3.sqlite3_finalize(bStmt);
                            }
                        }
                        return;
                    }

                    // Query new toast rows since last seen ID with correlated subquery for AssetIconUri
                    string querySql = "SELECT n.Id, n.Type, n.HandlerId, h.PrimaryId, n.Payload, n.ArrivalTime, " +
                                     "(SELECT AssetValue FROM HandlerAssets WHERE HandlerId = n.HandlerId AND AssetKey IN ('IconUri', 'Square44x44Logo') LIMIT 1) AS AssetIconUri, " +
                                     "n.Tag, n.\"Group\" " +
                                     "FROM Notification n " +
                                     "LEFT JOIN NotificationHandler h ON n.HandlerId = h.RecordId " +
                                     "WHERE n.Id > " + _lastSeenToastId + " AND LOWER(n.Type) = 'toast' " +
                                     "ORDER BY n.Id ASC;";

                    IntPtr qStmt;
                    if (WinSqlite3.sqlite3_prepare_v2(db, WinSqlite3.Utf8Bytes(querySql), -1, out qStmt, IntPtr.Zero) == WinSqlite3.SQLITE_OK) {
                        try {
                            while (WinSqlite3.sqlite3_step(qStmt) == WinSqlite3.SQLITE_ROW) {
                                long id = WinSqlite3.sqlite3_column_int64(qStmt, 0);
                                if (id > _lastSeenToastId) {
                                    _lastSeenToastId = id;
                                }

                                string primaryId = WinSqlite3.ReadUtf8Text(qStmt, 3);
                                byte[] payloadBytes = WinSqlite3.ReadBlob(qStmt, 4);
                                long arrivalTime = WinSqlite3.sqlite3_column_int64(qStmt, 5);
                                string assetIconUri = WinSqlite3.ReadUtf8Text(qStmt, 6);
                                string tag = WinSqlite3.ReadUtf8Text(qStmt, 7) ?? "";
                                string group = WinSqlite3.ReadUtf8Text(qStmt, 8) ?? "";

                                string appName = DeriveCleanAppName(primaryId);
                                string xml = (payloadBytes != null && payloadBytes.Length > 0) ? Encoding.UTF8.GetString(payloadBytes) : "";
                                string title, body;
                                ExtractToastTexts(xml, appName, out title, out body);

                                string avatarDataUrl = null;
                                bool avatarCircular = false;
                                ExtractToastImages(xml, primaryId, out avatarDataUrl, out avatarCircular);

                                string launchArgs = "";
                                string activationType = "foreground";
                                ExtractToastActivation(xml, out launchArgs, out activationType);

                                if (string.IsNullOrEmpty(title) && string.IsNullOrEmpty(body)) {
                                    continue;
                                }

                                long unixMs;
                                if (arrivalTime > 116444736000000000L) {
                                    unixMs = (arrivalTime - 116444736000000000L) / 10000L;
                                } else {
                                    unixMs = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                                }

                                string iconDataUrl = ResolveAppIconDataUrl(primaryId, assetIconUri);
                                string notifId = "wpn-" + id;
                                EmitNotification(notifId, appName, primaryId, iconDataUrl, avatarDataUrl, avatarCircular, title, body, unixMs, launchArgs, activationType, id, tag, group);
                            }
                        } finally {
                            WinSqlite3.sqlite3_finalize(qStmt);
                        }
                    }
                } finally {
                    WinSqlite3.sqlite3_close(db);
                }
            } catch {}
        }

        private static string DeriveCleanAppName(string primaryId) {
            if (string.IsNullOrWhiteSpace(primaryId)) return "Notification";
            string lower = primaryId.ToLowerInvariant();

            if (lower.Contains("whatsapp")) return "WhatsApp";
            if (lower.Contains("discord")) return "Discord";
            if (lower.Contains("chrome")) return "Google Chrome";
            if (lower.Contains("msedge") || (lower.Contains("edge") && !lower.Contains("knowledge"))) return "Microsoft Edge";
            if (lower.Contains("telegram")) return "Telegram";
            if (lower.Contains("powershell")) return "Windows PowerShell";
            if (lower.Contains("code") || lower.Contains("vscode")) return "Visual Studio Code";
            if (lower.Contains("spotify")) return "Spotify";
            if (lower.Contains("slack")) return "Slack";
            if (lower.Contains("teams")) return "Microsoft Teams";
            if (lower.Contains("outlook")) return "Microsoft Outlook";
            if (lower.Contains("thunderbird")) return "Mozilla Thunderbird";
            if (lower.Contains("firefox")) return "Mozilla Firefox";
            if (lower.Contains("windows.terminal") || lower.Contains("windowsterminal")) return "Windows Terminal";

            // If it's a file path e.g. "C:\...\something.exe"
            try {
                if (primaryId.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || primaryId.Contains("\\") || primaryId.Contains("/")) {
                    string fileName = Path.GetFileNameWithoutExtension(primaryId);
                    if (!string.IsNullOrEmpty(fileName)) {
                        return fileName;
                    }
                }
            } catch {}

            // If it's a package family name e.g. "Microsoft.Windows.Something_8wekyb3d8bbwe!App"
            try {
                string clean = primaryId;
                int bang = clean.IndexOf('!');
                if (bang >= 0 && bang < clean.Length - 1) {
                    clean = clean.Substring(bang + 1);
                }
                int underscore = clean.IndexOf('_');
                if (underscore > 0) {
                    clean = clean.Substring(0, underscore);
                }
                string[] dots = clean.Split('.');
                string candidate = dots[dots.Length - 1];
                if (candidate.Length > 2) {
                    return candidate;
                }
            } catch {}

            return primaryId.Trim();
        }

        private static void ExtractToastTexts(string xml, string appName, out string title, out string body) {
            title = "";
            body = "";
            if (string.IsNullOrEmpty(xml)) return;

            List<string> textNodes = new List<string>();
            try {
                XmlDocument doc = new XmlDocument();
                doc.LoadXml(xml);

                XmlNodeList nodes = doc.SelectNodes("//binding//text");
                if (nodes != null) {
                    foreach (XmlNode node in nodes) {
                        string val = (node.InnerText ?? "").Trim();
                        if (!string.IsNullOrEmpty(val)) {
                            textNodes.Add(val);
                        }
                    }
                }
            } catch {
                // Fallback: regex extraction of <text ...>content</text>
                try {
                    var matches = System.Text.RegularExpressions.Regex.Matches(xml, @"<text[^>]*>(.*?)</text>", System.Text.RegularExpressions.RegexOptions.Singleline | System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    foreach (System.Text.RegularExpressions.Match m in matches) {
                        string val = System.Text.RegularExpressions.Regex.Replace(m.Groups[1].Value, @"<[^>]+>", "").Trim();
                        val = val.Replace("&amp;", "&").Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", "\"").Replace("&apos;", "'");
                        if (!string.IsNullOrEmpty(val)) {
                            textNodes.Add(val);
                        }
                    }
                } catch {}
            }

            if (textNodes.Count == 0) return;

            // If the first text node is identical to the appName and there are more text nodes, skip it
            int startIndex = 0;
            if (textNodes.Count >= 2 && !string.IsNullOrEmpty(appName) && string.Equals(textNodes[0], appName, StringComparison.OrdinalIgnoreCase)) {
                startIndex = 1;
            }

            title = textNodes[startIndex];
            if (textNodes.Count > startIndex + 1) {
                List<string> bodyParts = new List<string>();
                for (int i = startIndex + 1; i < textNodes.Count; i++) {
                    bodyParts.Add(textNodes[i]);
                }
                body = string.Join(" ", bodyParts.ToArray());
            }
        }

        private static void ExtractToastActivation(string xml, out string launchArgs, out string activationType) {
            launchArgs = "";
            activationType = "foreground";
            if (string.IsNullOrEmpty(xml)) return;

            try {
                XmlDocument doc = new XmlDocument();
                doc.LoadXml(xml);
                var toastNode = doc.SelectSingleNode("//toast");
                if (toastNode != null && toastNode.Attributes != null) {
                    var launchAttr = toastNode.Attributes["launch"];
                    if (launchAttr != null && !string.IsNullOrEmpty(launchAttr.Value)) {
                        launchArgs = launchAttr.Value;
                    }
                    var actAttr = toastNode.Attributes["activationType"];
                    if (actAttr != null && !string.IsNullOrEmpty(actAttr.Value)) {
                        activationType = actAttr.Value;
                    }
                }
            } catch {
                try {
                    var mLaunch = System.Text.RegularExpressions.Regex.Match(xml, @"<toast\b[^>]*\blaunch=[""']([^""']*)[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    if (mLaunch.Success) {
                        launchArgs = mLaunch.Groups[1].Value.Replace("&amp;", "&").Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", "\"").Replace("&apos;", "'");
                    }
                    var mAct = System.Text.RegularExpressions.Regex.Match(xml, @"<toast\b[^>]*\bactivationType=[""']([^""']*)[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    if (mAct.Success) {
                        activationType = mAct.Groups[1].Value;
                    }
                } catch {}
            }

            if (string.IsNullOrEmpty(activationType)) {
                activationType = "foreground";
            }
        }

        private static void ExtractToastImages(string xml, string primaryId, out string avatarDataUrl, out bool avatarCircular) {
            avatarDataUrl = null;
            avatarCircular = false;
            if (string.IsNullOrEmpty(xml)) return;

            string targetSrc = null;
            string baseUri = null;

            try {
                XmlDocument doc = new XmlDocument();
                doc.LoadXml(xml);

                // Extract baseUri attribute from <toast>, <visual>, or <binding> if present
                var toastNode = doc.SelectSingleNode("//toast");
                if (toastNode != null && toastNode.Attributes != null && toastNode.Attributes["baseUri"] != null) {
                    baseUri = toastNode.Attributes["baseUri"].Value;
                }
                if (string.IsNullOrEmpty(baseUri)) {
                    var visualNode = doc.SelectSingleNode("//visual");
                    if (visualNode != null && visualNode.Attributes != null && visualNode.Attributes["baseUri"] != null) {
                        baseUri = visualNode.Attributes["baseUri"].Value;
                    }
                }
                if (string.IsNullOrEmpty(baseUri)) {
                    var bindingNode = doc.SelectSingleNode("//binding");
                    if (bindingNode != null && bindingNode.Attributes != null && bindingNode.Attributes["baseUri"] != null) {
                        baseUri = bindingNode.Attributes["baseUri"].Value;
                    }
                }

                XmlNodeList imgNodes = doc.SelectNodes("//binding//image");
                if (imgNodes != null) {
                    // Priority 1: placement="appLogoOverride"
                    foreach (XmlNode img in imgNodes) {
                        if (img.Attributes != null) {
                            var placement = img.Attributes["placement"];
                            if (placement != null && string.Equals(placement.Value, "appLogoOverride", StringComparison.OrdinalIgnoreCase)) {
                                var srcAttr = img.Attributes["src"];
                                if (srcAttr != null && !string.IsNullOrEmpty(srcAttr.Value)) {
                                    targetSrc = srcAttr.Value;
                                    var hintCrop = img.Attributes["hint-crop"];
                                    if (hintCrop != null && string.Equals(hintCrop.Value, "circle", StringComparison.OrdinalIgnoreCase)) {
                                        avatarCircular = true;
                                    }
                                    break;
                                }
                            }
                        }
                    }

                    // Priority 2: fallback to any image with hint-crop="circle"
                    if (string.IsNullOrEmpty(targetSrc)) {
                        foreach (XmlNode img in imgNodes) {
                            if (img.Attributes != null) {
                                var hintCrop = img.Attributes["hint-crop"];
                                if (hintCrop != null && string.Equals(hintCrop.Value, "circle", StringComparison.OrdinalIgnoreCase)) {
                                    var srcAttr = img.Attributes["src"];
                                    if (srcAttr != null && !string.IsNullOrEmpty(srcAttr.Value)) {
                                        targetSrc = srcAttr.Value;
                                        avatarCircular = true;
                                        break;
                                    }
                                }
                            }
                        }
                    }

                    // Priority 3: first non-hero image inside binding
                    if (string.IsNullOrEmpty(targetSrc)) {
                        foreach (XmlNode img in imgNodes) {
                            if (img.Attributes != null) {
                                var placement = img.Attributes["placement"];
                                if (placement != null && string.Equals(placement.Value, "hero", StringComparison.OrdinalIgnoreCase)) {
                                    continue;
                                }
                                var srcAttr = img.Attributes["src"];
                                if (srcAttr != null && !string.IsNullOrEmpty(srcAttr.Value)) {
                                    targetSrc = srcAttr.Value;
                                    break;
                                }
                            }
                        }
                    }
                }
            } catch {
                // Regex fallback if XML document parsing fails
                try {
                    var mBase = System.Text.RegularExpressions.Regex.Match(xml, @"\bbaseUri=[""']([^""']+)[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    if (mBase.Success) {
                        baseUri = mBase.Groups[1].Value;
                    }

                    // Priority 1: placement="appLogoOverride"
                    var mLogo = System.Text.RegularExpressions.Regex.Match(xml, @"<image\b[^>]*placement=[""']appLogoOverride[""'][^>]*src=[""']([^""']+)[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    if (!mLogo.Success) {
                        mLogo = System.Text.RegularExpressions.Regex.Match(xml, @"<image\b[^>]*src=[""']([^""']+)[""'][^>]*placement=[""']appLogoOverride[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    }
                    if (mLogo.Success) {
                        targetSrc = mLogo.Groups[1].Value;
                        if (System.Text.RegularExpressions.Regex.IsMatch(mLogo.Value, @"hint-crop=[""']circle[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) {
                            avatarCircular = true;
                        }
                    } else {
                        // Priority 2: hint-crop="circle"
                        var mCrop = System.Text.RegularExpressions.Regex.Match(xml, @"<image\b[^>]*hint-crop=[""']circle[""'][^>]*src=[""']([^""']+)[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                        if (!mCrop.Success) {
                            mCrop = System.Text.RegularExpressions.Regex.Match(xml, @"<image\b[^>]*src=[""']([^""']+)[""'][^>]*hint-crop=[""']circle[""']", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                        }
                        if (mCrop.Success) {
                            targetSrc = mCrop.Groups[1].Value;
                            avatarCircular = true;
                        }
                    }
                } catch {}
            }

            if (string.IsNullOrEmpty(targetSrc)) return;

            // Combine relative targetSrc with baseUri if not absolute
            if (!string.IsNullOrEmpty(baseUri) &&
                !targetSrc.StartsWith("http://", StringComparison.OrdinalIgnoreCase) &&
                !targetSrc.StartsWith("https://", StringComparison.OrdinalIgnoreCase) &&
                !targetSrc.StartsWith("file://", StringComparison.OrdinalIgnoreCase) &&
                !targetSrc.StartsWith("ms-appdata:", StringComparison.OrdinalIgnoreCase) &&
                !(targetSrc.Length > 2 && targetSrc[1] == ':')) {
                string trimmedBase = baseUri.TrimEnd('/', '\\');
                string trimmedSrc = targetSrc.TrimStart('/', '\\');
                targetSrc = trimmedBase + "/" + trimmedSrc;
            }

            string localPath = ResolveToastImagePath(targetSrc, primaryId);
            if (!string.IsNullOrEmpty(localPath)) {
                avatarDataUrl = ConvertImageFileToDataUrl(localPath);
            }
        }

        public static string ResolveToastImagePath(string rawSrc, string primaryId) {
            if (string.IsNullOrWhiteSpace(rawSrc)) return null;
            rawSrc = rawSrc.Trim();

            // 1. Handle HTTP / HTTPS remote URLs (e.g. WhatsApp CDN avatar URLs)
            if (rawSrc.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                rawSrc.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
                
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string wpnidmDir = Path.Combine(localAppData, "Microsoft", "Windows", "Notifications", "wpnidm");

                // A. Check if the URL filename / token matches a file already in wpnidm
                try {
                    if (Directory.Exists(wpnidmDir)) {
                        string urlPath = rawSrc;
                        int qIdx = urlPath.IndexOf('?');
                        if (qIdx >= 0) urlPath = urlPath.Substring(0, qIdx);
                        string fileName = Path.GetFileName(urlPath);
                        if (!string.IsNullOrEmpty(fileName)) {
                            string directWpn = Path.Combine(wpnidmDir, fileName);
                            if (File.Exists(directWpn)) return directWpn;
                        }
                    }
                } catch {}

                // B. Fast download from remote URL (2500ms timeout) and cache in temp
                try {
                    string tempDir = Path.GetTempPath();
                    uint uHash = 0;
                    for (int i = 0; i < rawSrc.Length; i++) {
                        uHash = (uHash * 31) + (uint)rawSrc[i];
                    }
                    string cachedFile = Path.Combine(tempDir, "milu_toast_avatar_" + uHash.ToString("x8") + ".img");
                    if (File.Exists(cachedFile) && (new FileInfo(cachedFile)).Length > 0) {
                        return cachedFile;
                    }

                    var request = (HttpWebRequest)WebRequest.Create(rawSrc);
                    request.UserAgent = "Mozilla/5.0";
                    request.Timeout = 2500;
                    request.ReadWriteTimeout = 2500;
                    using (var response = (HttpWebResponse)request.GetResponse())
                    using (var respStream = response.GetResponseStream())
                    using (var fs = new FileStream(cachedFile, FileMode.Create, FileAccess.Write, FileShare.ReadWrite)) {
                        byte[] buffer = new byte[8192];
                        int r;
                        while ((r = respStream.Read(buffer, 0, buffer.Length)) > 0) {
                            fs.Write(buffer, 0, r);
                        }
                    }
                    if (File.Exists(cachedFile) && (new FileInfo(cachedFile)).Length > 0) {
                        return cachedFile;
                    }
                } catch {}

                // C. Fallback: check most recently written image in wpnidm folder (within 15 mins)
                try {
                    if (Directory.Exists(wpnidmDir)) {
                        var di = new DirectoryInfo(wpnidmDir);
                        FileInfo latest = null;
                        foreach (var fi in di.GetFiles()) {
                            if (latest == null || fi.LastWriteTimeUtc > latest.LastWriteTimeUtc) {
                                latest = fi;
                            }
                        }
                        if (latest != null && (DateTime.UtcNow - latest.LastWriteTimeUtc).TotalMinutes < 15) {
                            return latest.FullName;
                        }
                    }
                } catch {}

                return null;
            }

            // Strip cache-busting query strings e.g. "?v=...", "?t=..."
            int queryIdx = rawSrc.IndexOf('?');
            if (queryIdx >= 0) {
                rawSrc = rawSrc.Substring(0, queryIdx).Trim();
            }
            if (string.IsNullOrEmpty(rawSrc)) return null;

            // 2. Strip file:/// or file:// and URL-decode
            if (rawSrc.StartsWith("file:///", StringComparison.OrdinalIgnoreCase)) {
                rawSrc = rawSrc.Substring(8);
            } else if (rawSrc.StartsWith("file://", StringComparison.OrdinalIgnoreCase)) {
                rawSrc = rawSrc.Substring(7);
            }
            try {
                rawSrc = Uri.UnescapeDataString(rawSrc);
            } catch {}

            string pkgFamily = "";
            if (!string.IsNullOrEmpty(primaryId)) {
                int bangIdx = primaryId.IndexOf('!');
                pkgFamily = bangIdx > 0 ? primaryId.Substring(0, bangIdx).Trim() : primaryId.Trim();
            }

            // 3. Handle UWP/MSIX ms-appdata: URIs (e.g. ms-appdata:///local/..., ms-appdata:///localcache/...)
            if (rawSrc.StartsWith("ms-appdata:", StringComparison.OrdinalIgnoreCase)) {
                string sub = rawSrc.Substring(11).TrimStart('/', '\\');

                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string pkgRoot = null;

                // Check standard package folder
                if (!string.IsNullOrEmpty(pkgFamily)) {
                    string directPkg = Path.Combine(localAppData, "Packages", pkgFamily);
                    if (Directory.Exists(directPkg)) {
                        pkgRoot = directPkg;
                    }
                }

                // If not found or if app is WhatsApp, try scanning Packages for *WhatsAppDesktop*
                if (string.IsNullOrEmpty(pkgRoot) && !string.IsNullOrEmpty(primaryId) && primaryId.IndexOf("whatsapp", StringComparison.OrdinalIgnoreCase) >= 0) {
                    try {
                        string packagesDir = Path.Combine(localAppData, "Packages");
                        if (Directory.Exists(packagesDir)) {
                            foreach (string dir in Directory.GetDirectories(packagesDir, "*WhatsAppDesktop*")) {
                                pkgRoot = dir;
                                break;
                            }
                        }
                    } catch {}
                }

                // If still not found, check if package family matches any directory in Packages
                if (string.IsNullOrEmpty(pkgRoot) && !string.IsNullOrEmpty(pkgFamily)) {
                    try {
                        string packagesDir = Path.Combine(localAppData, "Packages");
                        if (Directory.Exists(packagesDir)) {
                            foreach (string dir in Directory.GetDirectories(packagesDir, "*" + pkgFamily + "*")) {
                                pkgRoot = dir;
                                break;
                            }
                        }
                    } catch {}
                }

                if (!string.IsNullOrEmpty(pkgRoot)) {
                    string normalizedSub = sub.Replace('/', '\\');
                    string lowerSub = normalizedSub.ToLowerInvariant();
                    if (lowerSub.StartsWith("local\\")) {
                        rawSrc = Path.Combine(pkgRoot, "LocalState", normalizedSub.Substring(6));
                    } else if (lowerSub.StartsWith("localcache\\")) {
                        rawSrc = Path.Combine(pkgRoot, "LocalCache", normalizedSub.Substring(11));
                    } else if (lowerSub.StartsWith("temp\\") || lowerSub.StartsWith("tempstate\\")) {
                        int prefixLen = lowerSub.StartsWith("tempstate\\") ? 10 : 5;
                        rawSrc = Path.Combine(pkgRoot, "TempState", normalizedSub.Substring(prefixLen));
                    } else if (lowerSub.StartsWith("roaming\\")) {
                        rawSrc = Path.Combine(pkgRoot, "RoamingState", normalizedSub.Substring(8));
                    } else {
                        rawSrc = Path.Combine(pkgRoot, "LocalState", normalizedSub);
                    }
                }
            }

            rawSrc = rawSrc.Replace('/', '\\');

            // Strip leading slash before drive letter e.g. "\C:\..." -> "C:\..."
            if (rawSrc.Length >= 3 && rawSrc[0] == '\\' && char.IsLetter(rawSrc[1]) && rawSrc[2] == ':') {
                rawSrc = rawSrc.Substring(1);
            }

            // Expand environment variables and Known Folder GUIDs
            try {
                rawSrc = Environment.ExpandEnvironmentVariables(rawSrc);
                rawSrc = ExpandKnownFolderGuids(rawSrc);
            } catch {}

            // Check if file exists directly on disk
            try {
                if (File.Exists(rawSrc)) {
                    return rawSrc;
                }
            } catch {}

            // 4. MSIX Virtualized Path Resolution
            // If rawSrc does not exist on disk, check MSIX virtualized paths:
            // %LOCALAPPDATA%\Packages\<PackageFamilyName>\LocalCache\Local\<rel>
            // %LOCALAPPDATA%\Packages\<PackageFamilyName>\LocalCache\Roaming\<rel>
            // %LOCALAPPDATA%\Packages\<PackageFamilyName>\LocalState\<rel>
            if (!string.IsNullOrEmpty(pkgFamily)) {
                try {
                    string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    string appDataRoaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);

                    if (!string.IsNullOrEmpty(localAppData) && rawSrc.StartsWith(localAppData, StringComparison.OrdinalIgnoreCase)) {
                        string rel = rawSrc.Substring(localAppData.Length).TrimStart('\\', '/');
                        string virtLocal = Path.Combine(localAppData, "Packages", pkgFamily, "LocalCache", "Local", rel);
                        if (File.Exists(virtLocal)) return virtLocal;

                        string virtState = Path.Combine(localAppData, "Packages", pkgFamily, "LocalState", rel);
                        if (File.Exists(virtState)) return virtState;
                    }

                    if (!string.IsNullOrEmpty(appDataRoaming) && rawSrc.StartsWith(appDataRoaming, StringComparison.OrdinalIgnoreCase)) {
                        string rel = rawSrc.Substring(appDataRoaming.Length).TrimStart('\\', '/');
                        string virtRoaming = Path.Combine(localAppData, "Packages", pkgFamily, "LocalCache", "Roaming", rel);
                        if (File.Exists(virtRoaming)) return virtRoaming;
                    }
                } catch {}
            }

            // 5. Fallback: Check if file was cached in Windows Push Notifications wpnidm folder
            try {
                string fileName = Path.GetFileName(rawSrc);
                if (!string.IsNullOrEmpty(fileName)) {
                    string wpnidmPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "Microsoft", "Windows", "Notifications", "wpnidm", fileName);
                    if (File.Exists(wpnidmPath)) {
                        return wpnidmPath;
                    }
                }
            } catch {}

            return null;
        }

        public static string ConvertImageFileToDataUrl(string filePath) {
            if (string.IsNullOrEmpty(filePath)) return null;
            try {
                FileInfo fi = new FileInfo(filePath);
                if (!fi.Exists || fi.Length == 0 || fi.Length > 10000000) return null; // Cap input at 10MB (never reject 48KB-2MB valid images)

                // Read file bytes with FileShare.ReadWrite | FileShare.Delete
                byte[] rawBytes = null;
                using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                    rawBytes = new byte[(int)fs.Length];
                    int read = 0;
                    while (read < rawBytes.Length) {
                        int r = fs.Read(rawBytes, read, rawBytes.Length - read);
                        if (r <= 0) break;
                        read += r;
                    }
                }
                return ConvertImageBytesToDataUrl(rawBytes);
            } catch {
                return null;
            }
        }

        public static string ConvertImageBytesToDataUrl(byte[] rawBytes) {
            if (rawBytes == null || rawBytes.Length < 12) return null;
            try {
                // Rely strictly on magic bytes — works identically for extensionless, .tmp, .cache, and normal files
                // 1. Check for WebP magic bytes: RIFF....WEBP
                if (rawBytes[0] == 'R' && rawBytes[1] == 'I' && rawBytes[2] == 'F' && rawBytes[3] == 'F' &&
                    rawBytes[8] == 'W' && rawBytes[9] == 'E' && rawBytes[10] == 'B' && rawBytes[11] == 'P') {
                    // Allow WebP up to 120 KB without rejection; Chromium natively decodes and renders WebP
                    if (rawBytes.Length <= 122880) {
                        return "data:image/webp;base64," + Convert.ToBase64String(rawBytes);
                    }
                    return null;
                }

                // 2. For PNG / JPEG / BMP / GIF: always resize to 64x64 via high quality bicubic interpolation
                try {
                    using (MemoryStream msIn = new MemoryStream(rawBytes))
                    using (Image orig = Image.FromStream(msIn, true, true)) {
                        int side = Math.Min(orig.Width, orig.Height);
                        if (side <= 0) return null;
                        int x = (orig.Width - side) / 2;
                        int y = (orig.Height - side) / 2;

                        int targetSize = 64;
                        using (Bitmap targetBmp = new Bitmap(targetSize, targetSize, PixelFormat.Format32bppArgb)) {
                            using (Graphics g = Graphics.FromImage(targetBmp)) {
                                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                                g.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighQuality;
                                g.Clear(Color.Transparent);

                                g.DrawImage(orig, new Rectangle(0, 0, targetSize, targetSize), new Rectangle(x, y, side, side), GraphicsUnit.Pixel);
                            }

                            using (MemoryStream msOut = new MemoryStream()) {
                                targetBmp.Save(msOut, ImageFormat.Png);
                                byte[] bytes = msOut.ToArray();
                                if (bytes.Length > 16384) {
                                    msOut.SetLength(0);
                                    targetBmp.Save(msOut, ImageFormat.Jpeg);
                                    bytes = msOut.ToArray();
                                    return "data:image/jpeg;base64," + Convert.ToBase64String(bytes);
                                }
                                return "data:image/png;base64," + Convert.ToBase64String(bytes);
                            }
                        }
                    }
                } catch {
                    // Fallback to raw bytes if System.Drawing throws but file is within 120 KB
                    if (rawBytes.Length <= 122880) {
                        if (rawBytes[0] == 0x89 && rawBytes[1] == 0x50 && rawBytes[2] == 0x4E && rawBytes[3] == 0x47) {
                            return "data:image/png;base64," + Convert.ToBase64String(rawBytes);
                        }
                        if (rawBytes[0] == 0xFF && rawBytes[1] == 0xD8 && rawBytes[2] == 0xFF) {
                            return "data:image/jpeg;base64," + Convert.ToBase64String(rawBytes);
                        }
                        if (rawBytes[0] == 'G' && rawBytes[1] == 'I' && rawBytes[2] == 'F') {
                            return "data:image/gif;base64," + Convert.ToBase64String(rawBytes);
                        }
                    }
                }
            } catch {
                return null;
            }
            return null;
        }

        #region App Icon Resolution Helpers (32-bit Transparent PNG, 48x48 max)

        public static string ExpandKnownFolderGuids(string path) {
            if (string.IsNullOrEmpty(path)) return path;
            if (path.StartsWith("{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}", StringComparison.OrdinalIgnoreCase)) {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), path.Substring(40).TrimStart('\\'));
            }
            if (path.StartsWith("{6D809377-6AF0-444B-8957-A3773F02200E}", StringComparison.OrdinalIgnoreCase)) {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), path.Substring(40).TrimStart('\\'));
            }
            if (path.StartsWith("{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}", StringComparison.OrdinalIgnoreCase)) {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), path.Substring(40).TrimStart('\\'));
            }
            if (path.StartsWith("{F38BF404-1D43-42F2-9305-67DE0B28FC23}", StringComparison.OrdinalIgnoreCase)) {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), path.Substring(40).TrimStart('\\'));
            }
            return Environment.ExpandEnvironmentVariables(path);
        }

        private static Bitmap HBitmapToTransparentBitmap(IntPtr hBitmap) {
            if (hBitmap == IntPtr.Zero) return null;
            BITMAP bm;
            if (GetObject(hBitmap, Marshal.SizeOf(typeof(BITMAP)), out bm) == 0) return null;

            int width = bm.bmWidth;
            int height = bm.bmHeight;
            if (width <= 0 || height <= 0) return null;

            BITMAPINFOHEADER bmi = new BITMAPINFOHEADER();
            bmi.biSize = (uint)Marshal.SizeOf(typeof(BITMAPINFOHEADER));
            bmi.biWidth = width;
            bmi.biHeight = -height; // Top-down DIB
            bmi.biPlanes = 1;
            bmi.biBitCount = 32;
            bmi.biCompression = 0; // BI_RGB

            byte[] rawPixels = new byte[width * height * 4];
            IntPtr hdc = CreateCompatibleDC(IntPtr.Zero);
            try {
                int lines = GetDIBits(hdc, hBitmap, 0, (uint)height, rawPixels, ref bmi, 0);
                if (lines == 0) return null;
            } finally {
                DeleteDC(hdc);
            }

            bool hasAlpha = false;
            for (int i = 3; i < rawPixels.Length; i += 4) {
                if (rawPixels[i] > 0) {
                    hasAlpha = true;
                    break;
                }
            }

            Bitmap bmp = new Bitmap(width, height, PixelFormat.Format32bppArgb);
            BitmapData bmpData = bmp.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            try {
                if (hasAlpha) {
                    Marshal.Copy(rawPixels, 0, bmpData.Scan0, rawPixels.Length);
                } else {
                    for (int i = 3; i < rawPixels.Length; i += 4) {
                        rawPixels[i] = 255;
                    }
                    Marshal.Copy(rawPixels, 0, bmpData.Scan0, rawPixels.Length);
                }
            } finally {
                bmp.UnlockBits(bmpData);
            }

            return bmp;
        }

        private static string BitmapToPngDataUrl(Bitmap sourceBmp, int targetWidth, int targetHeight) {
            if (sourceBmp == null) return null;

            Bitmap resized = sourceBmp;
            bool mustDispose = false;

            if (sourceBmp.Width > targetWidth || sourceBmp.Height > targetHeight) {
                resized = new Bitmap(targetWidth, targetHeight, PixelFormat.Format32bppArgb);
                mustDispose = true;
                using (Graphics g = Graphics.FromImage(resized)) {
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                    g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                    g.Clear(Color.Transparent);
                    g.DrawImage(sourceBmp, 0, 0, targetWidth, targetHeight);
                }
            }

            try {
                using (MemoryStream ms = new MemoryStream()) {
                    resized.Save(ms, ImageFormat.Png);
                    byte[] bytes = ms.ToArray();
                    return "data:image/png;base64," + Convert.ToBase64String(bytes);
                }
            } finally {
                if (mustDispose && resized != null) {
                    resized.Dispose();
                }
            }
        }

        private static string TryExtractFromShell(string primaryId) {
            if (string.IsNullOrWhiteSpace(primaryId)) return null;

            string shellPath = primaryId.StartsWith("shell:AppsFolder\\", StringComparison.OrdinalIgnoreCase)
                ? primaryId
                : "shell:AppsFolder\\" + primaryId;

            string result = null;
            Thread staThread = new Thread(() => {
                try {
                    Guid iid = new Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B");
                    IShellItemImageFactory factory;
                    int hr = SHCreateItemFromParsingName(shellPath, IntPtr.Zero, ref iid, out factory);
                    if ((hr != 0 || factory == null) && !primaryId.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) {
                        string expanded = ExpandKnownFolderGuids(primaryId);
                        hr = SHCreateItemFromParsingName(expanded, IntPtr.Zero, ref iid, out factory);
                    }
                    if (hr != 0 || factory == null) return;

                    IntPtr hBitmap;
                    hr = factory.GetImage(new SIZE(48, 48), 0x01 | 0x04, out hBitmap);
                    if (hr != 0 || hBitmap == IntPtr.Zero) return;

                    try {
                        using (Bitmap bmp = HBitmapToTransparentBitmap(hBitmap)) {
                            if (bmp != null) {
                                result = BitmapToPngDataUrl(bmp, 48, 48);
                            }
                        }
                    } finally {
                        DeleteObject(hBitmap);
                    }
                } catch {}
            });
            staThread.SetApartmentState(ApartmentState.STA);
            staThread.IsBackground = true;
            staThread.Start();
            if (staThread.Join(2000)) {
                return result;
            }
            return null;
        }

        private static string TryExtractFromHandlerAsset(string assetUri) {
            if (string.IsNullOrWhiteSpace(assetUri)) return null;
            try {
                string path = assetUri;
                if (path.StartsWith("file:///", StringComparison.OrdinalIgnoreCase)) {
                    path = path.Substring(8).Replace('/', '\\');
                }
                path = Environment.ExpandEnvironmentVariables(path);
                if (File.Exists(path)) {
                    using (Image img = Image.FromFile(path))
                    using (Bitmap bmp = new Bitmap(img)) {
                        return BitmapToPngDataUrl(bmp, 48, 48);
                    }
                }
            } catch {}
            return null;
        }

        private static string TryExtractFromAssociatedExe(string primaryId) {
            if (string.IsNullOrWhiteSpace(primaryId)) return null;
            try {
                string expanded = ExpandKnownFolderGuids(primaryId);
                if (File.Exists(expanded) && (expanded.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || expanded.EndsWith(".ico", StringComparison.OrdinalIgnoreCase))) {
                    using (Icon ico = Icon.ExtractAssociatedIcon(expanded)) {
                        if (ico != null) {
                            using (Bitmap bmp = ico.ToBitmap()) {
                                return BitmapToPngDataUrl(bmp, 48, 48);
                            }
                        }
                    }
                }
            } catch {}
            return null;
        }

        public static string ResolveAppIconDataUrl(string primaryId, string handlerAssetIconUri) {
            if (string.IsNullOrWhiteSpace(primaryId)) return null;
            string key = primaryId.Trim();

            string cached;
            if (_iconCache.TryGetValue(key, out cached)) {
                return string.IsNullOrEmpty(cached) ? null : cached;
            }

            string dataUrl = null;

            // Source 1: Win32 Shell IShellItemImageFactory
            try {
                dataUrl = TryExtractFromShell(key);
            } catch {}

            // Source 2: HandlerAssets IconUri from wpndatabase.db
            if (string.IsNullOrEmpty(dataUrl) && !string.IsNullOrEmpty(handlerAssetIconUri)) {
                try {
                    dataUrl = TryExtractFromHandlerAsset(handlerAssetIconUri);
                } catch {}
            }

            // Source 3: Direct .exe path with Known Folder GUID expansion
            if (string.IsNullOrEmpty(dataUrl)) {
                try {
                    dataUrl = TryExtractFromAssociatedExe(key);
                } catch {}
            }

            _iconCache[key] = dataUrl ?? "";
            return dataUrl;
        }

        #endregion

        private void EmitNotification(string id, string appName, string primaryId, string iconDataUrl, string title, string body, long unixMs) {
            EmitNotification(id, appName, primaryId, iconDataUrl, null, false, title, body, unixMs, "", "foreground", 0, "", "");
        }

        private void EmitNotification(string id, string appName, string primaryId, string iconDataUrl, string avatarDataUrl, bool avatarCircular, string title, string body, long unixMs) {
            EmitNotification(id, appName, primaryId, iconDataUrl, avatarDataUrl, avatarCircular, title, body, unixMs, "", "foreground", 0, "", "");
        }

        private void EmitNotification(string id, string appName, string primaryId, string iconDataUrl, string avatarDataUrl, bool avatarCircular, string title, string body, long unixMs, string launchArgs, string activationType) {
            EmitNotification(id, appName, primaryId, iconDataUrl, avatarDataUrl, avatarCircular, title, body, unixMs, launchArgs, activationType, 0, "", "");
        }

        private void EmitNotification(string id, string appName, string primaryId, string iconDataUrl, string avatarDataUrl, bool avatarCircular, string title, string body, long unixMs, string launchArgs, string activationType, long wpnId, string tag, string group) {
            appName = (appName ?? "").Trim();
            primaryId = (primaryId ?? "").Trim();
            title = (title ?? "").Trim();
            body = (body ?? "").Trim();
            launchArgs = (launchArgs ?? "").Trim();
            activationType = (activationType ?? "foreground").Trim();
            tag = (tag ?? "").Trim();
            group = (group ?? "").Trim();

            if (string.IsNullOrEmpty(appName)) appName = "Notification";

            // Deduplicate identical (appName + title + body) within 4000ms
            string dedupKey = (appName + "|" + title + "|" + body).ToLowerInvariant();
            long now = GetCurrentTicks();

            lock (_notifLock) {
                long lastTime;
                if (_recentNotifications.TryGetValue(dedupKey, out lastTime)) {
                    if (now - lastTime < 4000) {
                        return;
                    }
                }
                _recentNotifications[dedupKey] = now;

                // Prune old entries (> 20000ms)
                List<string> oldKeys = null;
                foreach (var kvp in _recentNotifications) {
                    if (now - kvp.Value > 20000) {
                        if (oldKeys == null) oldKeys = new List<string>();
                        oldKeys.Add(kvp.Key);
                    }
                }
                if (oldKeys != null) {
                    foreach (var k in oldKeys) _recentNotifications.Remove(k);
                }
            }

            if (string.IsNullOrEmpty(id)) {
                id = "notif_" + now + "_" + Guid.NewGuid().ToString("N").Substring(0, 8);
            }
            if (unixMs <= 0) {
                unixMs = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
            }

            string json = "{\"type\":\"notification\"," +
                "\"id\":\"" + EscapeJson(id) + "\"," +
                "\"wpnId\":" + wpnId + "," +
                "\"tag\":\"" + EscapeJson(tag) + "\"," +
                "\"group\":\"" + EscapeJson(group) + "\"," +
                "\"appName\":\"" + EscapeJson(appName) + "\"," +
                "\"primaryId\":\"" + EscapeJson(primaryId) + "\"," +
                "\"launchArgs\":\"" + EscapeJson(launchArgs) + "\"," +
                "\"activationType\":\"" + EscapeJson(activationType) + "\"," +
                (iconDataUrl != null ? "\"iconDataUrl\":\"" + EscapeJson(iconDataUrl) + "\"," : "\"iconDataUrl\":null,") +
                (avatarDataUrl != null ? "\"avatarDataUrl\":\"" + EscapeJson(avatarDataUrl) + "\"," : "\"avatarDataUrl\":null,") +
                "\"avatarCircular\":" + (avatarCircular ? "true" : "false") + "," +
                "\"title\":\"" + EscapeJson(title) + "\"," +
                "\"body\":\"" + EscapeJson(body) + "\"," +
                "\"timestamp\":" + unixMs + "}";
            WriteLine(json);
        }

        private void EmitManualNotification(string raw) {
            try {
                raw = (raw ?? "").Trim();
                if (raw.StartsWith("{") && raw.EndsWith("}")) {
                    string app = ExtractJsonField(raw, "appName") ?? "Notification";
                    string title = ExtractJsonField(raw, "title") ?? "";
                    string body = ExtractJsonField(raw, "body") ?? "";
                    string pId = ExtractJsonField(raw, "primaryId") ?? "";
                    string launch = ExtractJsonField(raw, "launchArgs") ?? "";
                    string actType = ExtractJsonField(raw, "activationType") ?? "foreground";
                    string tag = ExtractJsonField(raw, "tag") ?? "";
                    string group = ExtractJsonField(raw, "group") ?? "";
                    long wpnId = 0;
                    string wpnIdStr = ExtractJsonField(raw, "wpnId");
                    if (!string.IsNullOrEmpty(wpnIdStr)) long.TryParse(wpnIdStr, out wpnId);
                    string icon = ExtractJsonField(raw, "iconDataUrl");
                    if (string.IsNullOrEmpty(icon) && !string.IsNullOrEmpty(pId)) {
                        icon = ResolveAppIconDataUrl(pId, null);
                    }
                    string avatar = ExtractJsonField(raw, "avatarDataUrl");
                    bool avatarCirc = (ExtractJsonField(raw, "avatarCircular") ?? "").Equals("true", StringComparison.OrdinalIgnoreCase);
                    EmitNotification(null, app, pId, icon, avatar, avatarCirc, title, body, 0, launch, actType, wpnId, tag, group);
                    return;
                }

                // Support pipe format: appName|title|body or appName|title|body|primaryId
                string[] parts = raw.Split(new char[] { '|' }, 4);
                string a = parts.Length > 0 ? parts[0] : "Notification";
                string t = parts.Length > 1 ? parts[1] : "";
                string b = parts.Length > 2 ? parts[2] : "";
                string p = parts.Length > 3 ? parts[3] : "";
                string iconUrl = !string.IsNullOrEmpty(p) ? ResolveAppIconDataUrl(p, null) : null;
                EmitNotification(null, a, p, iconUrl, null, false, t, b, 0, "", "foreground", 0, "", "");
            } catch {}
        }

        private static string ExtractJsonField(string json, string field) {
            try {
                string pattern = "\"" + field + "\"\\s*:\\s*\"((?:\\\\\"|[^\"])*)\"";
                var m = System.Text.RegularExpressions.Regex.Match(json, pattern);
                if (m.Success) {
                    string rawVal = m.Groups[1].Value;
                    return rawVal.Replace("\\\"", "\"").Replace("\\\\", "\\").Replace("\\/", "/");
                }

                // Also match unquoted values e.g. true, false, numbers
                string unquotedPattern = "\"" + field + "\"\\s*:\\s*([^,}\\]\\s]+)";
                var m2 = System.Text.RegularExpressions.Regex.Match(json, unquotedPattern);
                if (m2.Success) return m2.Groups[1].Value;
            } catch {}
            return null;
        }

        private static List<string> ExtractJsonStringArray(string json, string field) {
            var list = new List<string>();
            if (string.IsNullOrEmpty(json)) return list;
            try {
                string pattern = "\"" + field + "\"\\s*:\\s*\\[([^\\]]*)\\]";
                var m = System.Text.RegularExpressions.Regex.Match(json, pattern);
                if (m.Success) {
                    string inner = m.Groups[1].Value;
                    var itemMatches = System.Text.RegularExpressions.Regex.Matches(inner, "\"((?:\\\\\"|[^\"])*)\"");
                    foreach (System.Text.RegularExpressions.Match item in itemMatches) {
                        string val = item.Groups[1].Value.Replace("\\\"", "\"").Replace("\\\\", "\\").Replace("\\/", "/").Trim();
                        if (!string.IsNullOrEmpty(val)) {
                            list.Add(val);
                        }
                    }
                }
            } catch {}
            return list;
        }

        #region Notification Activation Handlers

        private static void EmitActivationResult(bool ok, string tier, string primaryId, uint pid = 0) {
            string json = "{\"type\":\"notification_activate_result\"," +
                "\"ok\":" + (ok ? "true" : "false") + "," +
                "\"tier\":\"" + EscapeJson(tier ?? "") + "\"," +
                "\"primaryId\":\"" + EscapeJson(primaryId ?? "") + "\"" +
                (pid != 0 ? ",\"pid\":" + pid : "") +
                "}";
            WriteLine(json);
        }

        private static void ExecuteNotificationActivationFromBase64(string b64) {
            try {
                if (string.IsNullOrEmpty(b64)) {
                    EmitActivationResult(false, "empty_payload", "");
                    return;
                }
                byte[] bytes = Convert.FromBase64String(b64);
                string json = Encoding.UTF8.GetString(bytes);

                string primaryId = ExtractJsonField(json, "primaryId") ?? "";
                string launchArgs = ExtractJsonField(json, "launchArgs") ?? "";
                string activationType = ExtractJsonField(json, "activationType") ?? "foreground";
                string appName = ExtractJsonField(json, "appName") ?? "";

                ExecuteNotificationActivation(primaryId, launchArgs, activationType, appName);
            } catch (Exception ex) {
                EmitActivationResult(false, "error: " + ex.Message, "");
            }
        }

        private static void ExecuteNotificationActivation(string primaryId, string launchArgs, string activationType, string appName) {
            primaryId = (primaryId ?? "").Trim();
            launchArgs = (launchArgs ?? "").Trim();
            activationType = (activationType ?? "foreground").Trim();
            appName = (appName ?? "").Trim();

            // Tier 1: Protocol Activation
            if (activationType.Equals("protocol", StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrEmpty(launchArgs) && (launchArgs.StartsWith("ms-", StringComparison.OrdinalIgnoreCase) || launchArgs.Contains("://")))) {
                try {
                    string uriStr = launchArgs;
                    bool isDangerous = false;
                    string lowerUri = uriStr.ToLowerInvariant();
                    if (lowerUri.StartsWith("file:") || lowerUri.StartsWith("javascript:") || lowerUri.StartsWith("vbscript:") ||
                        lowerUri.StartsWith("data:") || lowerUri.StartsWith("shell:") || lowerUri.StartsWith("cmd:") ||
                        lowerUri.EndsWith(".exe") || lowerUri.EndsWith(".bat") || lowerUri.EndsWith(".cmd") ||
                        lowerUri.EndsWith(".ps1") || lowerUri.EndsWith(".vbs") || lowerUri.EndsWith(".js") ||
                        lowerUri.EndsWith(".scr") || lowerUri.EndsWith(".pif") || lowerUri.EndsWith(".reg")) {
                        isDangerous = true;
                    }

                    if (!isDangerous && uriStr.Length > 0) {
                        ProcessStartInfo psi = new ProcessStartInfo(uriStr) {
                            UseShellExecute = true
                        };
                        Process.Start(psi);
                        EmitActivationResult(true, "protocol", primaryId);
                        return;
                    }
                } catch {}
            }

            // Tier 2: COM INotificationActivationCallback
            if (!string.IsNullOrEmpty(primaryId)) {
                try {
                    string clsidStr = null;
                    using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Classes\AppUserModelId\" + primaryId)) {
                        if (key != null) clsidStr = key.GetValue("CustomActivator") as string;
                    }
                    if (string.IsNullOrEmpty(clsidStr)) {
                        using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"Software\Classes\AppUserModelId\" + primaryId)) {
                            if (key != null) clsidStr = key.GetValue("CustomActivator") as string;
                        }
                    }
                    if (!string.IsNullOrEmpty(clsidStr)) {
                        Guid clsidGuid;
                        if (Guid.TryParse(clsidStr, out clsidGuid)) {
                            Type comType = Type.GetTypeFromCLSID(clsidGuid);
                            if (comType != null) {
                                object activatorObj = Activator.CreateInstance(comType);
                                if (activatorObj != null) {
                                    try { CoAllowSetForegroundWindow(activatorObj, IntPtr.Zero); } catch {}
                                    INotificationActivationCallback callback = activatorObj as INotificationActivationCallback;
                                    if (callback != null) {
                                        callback.Activate(primaryId, launchArgs ?? "", null, 0);
                                        EmitActivationResult(true, "com_activator", primaryId);
                                        return;
                                    }
                                }
                            }
                        }
                    }
                } catch {}
            }

            // Tier 3: Shell IApplicationActivationManager
            if (!string.IsNullOrEmpty(primaryId)) {
                try {
                    IApplicationActivationManager appManager = (IApplicationActivationManager)new ApplicationActivationManager();
                    try { AllowSetForegroundWindow(-1); } catch {}
                    uint pid = 0;
                    int hr = appManager.ActivateApplication(primaryId, launchArgs ?? "", ACTIVATEOPTIONS.AO_NONE, out pid);
                    if (hr == 0) {
                        if (pid != 0) {
                            try { AllowSetForegroundWindow((int)pid); } catch {}
                        }
                        EmitActivationResult(true, "app_activation_manager", primaryId, pid);
                        return;
                    }
                } catch {}
            }

            // Tier 4: Process Window Focus & shell:AppsFolder Fallback
            try {
                List<string> candidates = new List<string>();
                if (!string.IsNullOrEmpty(appName)) {
                    candidates.Add(appName.Replace(" ", ""));
                    candidates.Add(appName);
                }
                if (!string.IsNullOrEmpty(primaryId)) {
                    if (primaryId.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) {
                        candidates.Add(Path.GetFileNameWithoutExtension(primaryId));
                    }
                    int bang = primaryId.IndexOf('!');
                    if (bang > 0) {
                        string pkg = primaryId.Substring(0, bang);
                        int dot = pkg.IndexOf('.');
                        int under = pkg.IndexOf('_');
                        if (dot >= 0 && under > dot) {
                            candidates.Add(pkg.Substring(dot + 1, under - dot - 1));
                        }
                    }
                }

                string pLower = (primaryId ?? "").ToLowerInvariant();
                string aLower = (appName ?? "").ToLowerInvariant();
                if (pLower.Contains("code") || aLower.Contains("code")) { candidates.Add("Code"); candidates.Add("Code - Insiders"); }
                if (pLower.Contains("whatsapp") || aLower.Contains("whatsapp")) { candidates.Add("WhatsApp"); }
                if (pLower.Contains("chrome") || aLower.Contains("chrome")) { candidates.Add("chrome"); }
                if (pLower.Contains("brave") || aLower.Contains("brave")) { candidates.Add("brave"); }
                if (pLower.Contains("edge") || aLower.Contains("edge")) { candidates.Add("msedge"); }
                if (pLower.Contains("discord") || aLower.Contains("discord")) { candidates.Add("Discord"); }
                if (pLower.Contains("spotify") || aLower.Contains("spotify")) { candidates.Add("Spotify"); }
                if (pLower.Contains("telegram") || aLower.Contains("telegram")) { candidates.Add("Telegram"); }
                if (pLower.Contains("slack") || aLower.Contains("slack")) { candidates.Add("slack"); }
                if (pLower.Contains("terminal") || aLower.Contains("terminal")) { candidates.Add("WindowsTerminal"); candidates.Add("wt"); }

                bool focused = false;
                foreach (string c in candidates) {
                    if (string.IsNullOrEmpty(c)) continue;
                    try {
                        Process[] procs = Process.GetProcessesByName(c);
                        foreach (var p in procs) {
                            if (p.MainWindowHandle != IntPtr.Zero) {
                                try { AllowSetForegroundWindow(p.Id); } catch {}
                                ShowWindow(p.MainWindowHandle, 9 /* SW_RESTORE */);
                                SetForegroundWindow(p.MainWindowHandle);
                                focused = true;
                                break;
                            }
                        }
                        if (focused) break;
                    } catch {}
                }

                if (focused) {
                    EmitActivationResult(true, "process_focus", primaryId);
                    return;
                }

                if (!string.IsNullOrEmpty(primaryId)) {
                    if (File.Exists(primaryId)) {
                        Process.Start(new ProcessStartInfo(primaryId) { UseShellExecute = true });
                        EmitActivationResult(true, "exe_launch", primaryId);
                        return;
                    } else {
                        Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + primaryId) { UseShellExecute = true });
                        EmitActivationResult(true, "apps_folder", primaryId);
                        return;
                    }
                }
            } catch (Exception ex) {
                EmitActivationResult(false, "error: " + ex.Message, primaryId);
                return;
            }

            EmitActivationResult(false, "none", primaryId);
        }

        #endregion

        #region Notification Dismiss & Clear Handlers

        private static void EmitClearResult(bool ok, string tier, int clearedCount, int skippedCount) {
            string json = "{\"type\":\"notifications_clear_result\"," +
                          "\"ok\":" + (ok ? "true" : "false") + "," +
                          "\"tier\":\"" + EscapeJson(tier ?? "") + "\"," +
                          "\"clearedCount\":" + clearedCount + "," +
                          "\"skippedCount\":" + skippedCount + "}";
            WriteLine(json);
        }

        private static void EmitDismissResult(bool ok, string tier, string primaryId, string tag = "", string group = "", long wpnId = 0) {
            string json = "{\"type\":\"notification_dismiss_result\"," +
                          "\"ok\":" + (ok ? "true" : "false") + "," +
                          "\"tier\":\"" + EscapeJson(tier ?? "") + "\"," +
                          "\"primaryId\":\"" + EscapeJson(primaryId ?? "") + "\"," +
                          "\"tag\":\"" + EscapeJson(tag ?? "") + "\"," +
                          "\"group\":\"" + EscapeJson(group ?? "") + "\"," +
                          "\"wpnId\":" + wpnId + "}";
            WriteLine(json);
        }

        private static void ExecuteClearAllNotificationsFromBase64(string b64) {
            try {
                List<string> primaryIds = new List<string>();
                if (!string.IsNullOrEmpty(b64)) {
                    byte[] bytes = Convert.FromBase64String(b64);
                    string json = Encoding.UTF8.GetString(bytes);
                    primaryIds = ExtractJsonStringArray(json, "primaryIds");
                }
                ExecuteClearAllNotifications(primaryIds);
            } catch (Exception ex) {
                EmitClearResult(false, "error: " + ex.Message, 0, 0);
            }
        }

        private static void ExecuteClearAllNotifications(List<string> primaryIds) {
            try {
                // Tier 1: UserNotificationListener (Packaged MSIX apps)
                try {
                    var listener = UserNotificationListener.Current;
                    if (listener != null) {
                        var status = listener.GetAccessStatus();
                        if (status == UserNotificationListenerAccessStatus.Allowed) {
                            listener.ClearNotifications();
                            EmitClearResult(true, "user_notification_listener", 0, 0);
                            return;
                        }
                    }
                } catch {}

                // Tier 2: Unpackaged WinRT ToastNotificationManager.History
                var history = ToastNotificationManager.History;
                var appIdsToClear = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                if (primaryIds != null) {
                    foreach (var pid in primaryIds) {
                        if (!string.IsNullOrWhiteSpace(pid)) appIdsToClear.Add(pid.Trim());
                    }
                }

                // Read distinct PrimaryIds with active toasts in read-only snapshot
                try {
                    string snapDb = Path.Combine(Path.GetTempPath(), "milu-wpn-snap", "wpndatabase.db");
                    if (File.Exists(snapDb)) {
                        IntPtr db;
                        byte[] snapDbBytes = WinSqlite3.Utf8Bytes(snapDb);
                        if (WinSqlite3.sqlite3_open_v2(snapDbBytes, out db, WinSqlite3.SQLITE_OPEN_READONLY, null) == WinSqlite3.SQLITE_OK) {
                            try {
                                string query = "SELECT DISTINCT h.PrimaryId FROM Notification n JOIN NotificationHandler h ON n.HandlerId = h.RecordId WHERE LOWER(n.Type) = 'toast';";
                                IntPtr stmt;
                                byte[] queryBytes = WinSqlite3.Utf8Bytes(query);
                                if (WinSqlite3.sqlite3_prepare_v2(db, queryBytes, queryBytes.Length, out stmt, IntPtr.Zero) == WinSqlite3.SQLITE_OK) {
                                    try {
                                        while (WinSqlite3.sqlite3_step(stmt) == WinSqlite3.SQLITE_ROW) {
                                            string pId = WinSqlite3.ReadUtf8Text(stmt, 0);
                                            if (!string.IsNullOrWhiteSpace(pId)) {
                                                appIdsToClear.Add(pId.Trim());
                                            }
                                        }
                                    } finally {
                                        WinSqlite3.sqlite3_finalize(stmt);
                                    }
                                }
                            } finally {
                                WinSqlite3.sqlite3_close(db);
                            }
                        }
                    }
                } catch {}

                // Scan HKCU Notification Settings subkeys
                try {
                    using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings")) {
                        if (key != null) {
                            foreach (var subkey in key.GetSubKeyNames()) {
                                if (!string.IsNullOrWhiteSpace(subkey)) {
                                    appIdsToClear.Add(subkey.Trim());
                                }
                            }
                        }
                    }
                } catch {}

                int cleared = 0;
                int skipped = 0;

                foreach (var appId in appIdsToClear) {
                    try {
                        history.Clear(appId);
                        cleared++;
                    } catch {
                        skipped++;
                    }
                }

                try {
                    history.Clear();
                } catch {}

                EmitClearResult(true, "toast_history", cleared, skipped);
            } catch (Exception ex) {
                EmitClearResult(false, "error: " + ex.Message, 0, 0);
            }
        }

        private static void ExecuteDismissNotificationFromBase64(string b64) {
            try {
                if (string.IsNullOrEmpty(b64)) {
                    EmitDismissResult(false, "empty_payload", "");
                    return;
                }
                byte[] bytes = Convert.FromBase64String(b64);
                string json = Encoding.UTF8.GetString(bytes);

                string primaryId = ExtractJsonField(json, "primaryId") ?? "";
                string tag = ExtractJsonField(json, "tag") ?? "";
                string group = ExtractJsonField(json, "group") ?? "";
                long wpnId = 0;
                string wpnIdStr = ExtractJsonField(json, "wpnId");
                if (!string.IsNullOrEmpty(wpnIdStr)) long.TryParse(wpnIdStr, out wpnId);

                ExecuteDismissNotification(primaryId, tag, group, wpnId);
            } catch (Exception ex) {
                EmitDismissResult(false, "error: " + ex.Message, "");
            }
        }

        private static void ExecuteDismissNotification(string primaryId, string tag, string group, long wpnId) {
            primaryId = (primaryId ?? "").Trim();
            tag = (tag ?? "").Trim();
            group = (group ?? "").Trim();

            // Tier 1: UserNotificationListener (Packaged MSIX apps)
            try {
                if (wpnId > 0) {
                    var listener = UserNotificationListener.Current;
                    if (listener != null && listener.GetAccessStatus() == UserNotificationListenerAccessStatus.Allowed) {
                        listener.RemoveNotification((uint)wpnId);
                        EmitDismissResult(true, "user_notification_listener", primaryId, tag, group, wpnId);
                        return;
                    }
                }
            } catch {}

            // Tier 2: Unpackaged WinRT ToastNotificationManager.History
            try {
                var history = ToastNotificationManager.History;
                if (history != null) {
                    if (!string.IsNullOrEmpty(tag)) {
                        if (!string.IsNullOrEmpty(primaryId)) {
                            if (!string.IsNullOrEmpty(group)) {
                                history.Remove(tag, group, primaryId);
                            } else {
                                history.Remove(tag, "", primaryId);
                            }
                        } else {
                            if (!string.IsNullOrEmpty(group)) {
                                history.Remove(tag, group);
                            } else {
                                history.Remove(tag);
                            }
                        }
                        EmitDismissResult(true, "toast_history_tag", primaryId, tag, group, wpnId);
                        return;
                    } else if (!string.IsNullOrEmpty(primaryId)) {
                        history.Clear(primaryId);
                        EmitDismissResult(true, "toast_history_app", primaryId, tag, group, wpnId);
                        return;
                    }
                }
            } catch (Exception ex) {
                EmitDismissResult(false, "toast_history_failed: " + ex.Message, primaryId, tag, group, wpnId);
                return;
            }

            EmitDismissResult(false, "no_identifier", primaryId, tag, group, wpnId);
        }

        #endregion

        private void CleanupNotificationWatcher() {
            try {
                _notifExitEvent.Set();
            } catch {}
            try {
                if (_wpnWatcher != null) {
                    _wpnWatcher.EnableRaisingEvents = false;
                    _wpnWatcher.Dispose();
                    _wpnWatcher = null;
                }
            } catch {}
            try {
                string snapDir = Path.Combine(Path.GetTempPath(), "milu-wpn-snap");
                if (Directory.Exists(snapDir)) {
                    Directory.Delete(snapDir, true);
                }
            } catch {}
        }

        #endregion

        #region JSON Emission Helpers

        private void EmitInitState() {
            string json = "{\"type\":\"init\"," +
                "\"volume\":{\"level\":" + (_lastVolumeLevel >= 0 ? _lastVolumeLevel : 50) + ",\"isMuted\":" + (_lastMuted ? "true" : "false") + "}," +
                "\"brightness\":{\"level\":" + _brightnessLevel + ",\"supported\":" + (_brightnessSupported ? "true" : "false") + "}," +
                "\"connectivity\":{\"wifiEnabled\":" + (_wifiEnabled ? "true" : "false") + ",\"wifiConnected\":" + (_wifiConnected ? "true" : "false") + ",\"wifiSsid\":\"" + EscapeJson(_wifiSsid) + "\",\"bluetoothEnabled\":" + (_bluetoothEnabled ? "true" : "false") + "}" +
                "}";
            WriteLine(json);
        }

        private void EmitVolumeChanged(int level, bool isMuted) {
            string json = "{\"type\":\"volume\",\"level\":" + level + ",\"isMuted\":" + (isMuted ? "true" : "false") + "}";
            WriteLine(json);
        }

        private void EmitBrightnessChanged(int level, bool supported) {
            string json = "{\"type\":\"brightness\",\"level\":" + level + ",\"supported\":" + (supported ? "true" : "false") + "}";
            WriteLine(json);
        }

        private void EmitConnectivityChanged() {
            string json = "{\"type\":\"connectivity\"," +
                "\"wifiEnabled\":" + (_wifiEnabled ? "true" : "false") + "," +
                "\"wifiConnected\":" + (_wifiConnected ? "true" : "false") + "," +
                "\"wifiSsid\":\"" + EscapeJson(_wifiSsid) + "\"," +
                "\"bluetoothEnabled\":" + (_bluetoothEnabled ? "true" : "false") +
                "}";
            WriteLine(json);
        }

        private void EmitBluetoothDevice(string mac, string name, bool connected, string status, string category = null, int? batteryPercent = null, string containerId = null) {
            name = (name ?? "").Trim();
            mac = (mac ?? "").Trim().ToLowerInvariant();

            if (!string.IsNullOrEmpty(mac)) {
                string cachedName;
                if (!IsGenericBluetoothName(name)) {
                    _macToFriendlyName[mac] = name;
                } else if (_macToFriendlyName.TryGetValue(mac, out cachedName) && !IsGenericBluetoothName(cachedName)) {
                    name = cachedName;
                }
            }

            string normName = NormalizeDeviceName(name);
            if (string.IsNullOrEmpty(normName)) {
                normName = name;
            }

            // Suppress generic placeholder names completely
            if (IsGenericBluetoothName(normName)) {
                return;
            }

            long now = GetCurrentTicks();
            string canonicalLower = normName.ToLowerInvariant();
            string containerLower = (!string.IsNullOrEmpty(containerId) && !containerId.Contains("00000000-0000-0000-0000-000000000000"))
                ? containerId.Trim().ToLowerInvariant()
                : null;
            string macLower = !string.IsNullOrEmpty(mac) ? mac.Trim().ToLowerInvariant() : null;

            // Per-Group State Lock (3000ms): prevent duplicate emissions of the exact same state (connected->connected or disconnected->disconnected)
            lock (_btLock) {
                bool isDuplicate = false;
                GroupLock gl;

                if (!string.IsNullOrEmpty(canonicalLower) && _groupLocks.TryGetValue("name:" + canonicalLower, out gl)) {
                    if (gl.LastConnected == connected && (now - gl.LastTicks < 3000)) {
                        isDuplicate = true;
                    }
                }
                if (!isDuplicate && !string.IsNullOrEmpty(containerLower) && _groupLocks.TryGetValue("cid:" + containerLower, out gl)) {
                    if (gl.LastConnected == connected && (now - gl.LastTicks < 3000)) {
                        isDuplicate = true;
                    }
                }
                if (!isDuplicate && !string.IsNullOrEmpty(macLower) && _groupLocks.TryGetValue("mac:" + macLower, out gl)) {
                    if (gl.LastConnected == connected && (now - gl.LastTicks < 3000)) {
                        isDuplicate = true;
                    }
                }

                if (isDuplicate) {
                    return;
                }

                GroupLock newLock = new GroupLock { LastConnected = connected, LastTicks = now };
                if (!string.IsNullOrEmpty(canonicalLower)) {
                    _groupLocks["name:" + canonicalLower] = newLock;
                }
                if (!string.IsNullOrEmpty(containerLower)) {
                    _groupLocks["cid:" + containerLower] = newLock;
                }
                if (!string.IsNullOrEmpty(macLower)) {
                    _groupLocks["mac:" + macLower] = newLock;
                }
            }

            if (string.IsNullOrEmpty(category) || category == "device") {
                category = DetectCategory(null, normName);
            }

            if (connected) {
                if (!batteryPercent.HasValue) {
                    batteryPercent = QueryBluetoothBatteryPercent(mac, containerId);
                }
            } else {
                batteryPercent = null;
            }

            string json = "{\"type\":\"bluetooth_device\"," +
                "\"mac\":\"" + EscapeJson(mac) + "\"," +
                "\"name\":\"" + EscapeJson(normName) + "\"," +
                "\"category\":\"" + EscapeJson(category ?? "device") + "\"," +
                "\"connected\":" + (connected ? "true" : "false") + "," +
                "\"status\":\"" + EscapeJson(status) + "\"," +
                "\"batteryPercent\":" + (batteryPercent.HasValue ? batteryPercent.Value.ToString() : "null") +
                (!string.IsNullOrEmpty(containerId) ? ",\"containerId\":\"" + EscapeJson(containerId) + "\"" : "") +
                "}";
            WriteLine(json);
        }

        private void EmitBluetoothBatteryUpdate(string mac, int batteryPercent, string containerId = null, string name = null) {
            mac = (mac ?? "").Trim().ToLowerInvariant();
            string normName = !string.IsNullOrEmpty(name) ? NormalizeDeviceName(name) : "";
            string json = "{\"type\":\"bluetooth_device\"," +
                "\"mac\":\"" + EscapeJson(mac) + "\"," +
                (!string.IsNullOrEmpty(normName) ? "\"name\":\"" + EscapeJson(normName) + "\"," : "") +
                (!string.IsNullOrEmpty(containerId) ? "\"containerId\":\"" + EscapeJson(containerId) + "\"," : "") +
                "\"batteryPercent\":" + batteryPercent + "," +
                "\"batteryUpdate\":true" +
                "}";
            WriteLine(json);
        }

        private void EmitSystemToggle(string kind, bool enabled, string title, string subtitle) {
            string json = "{\"type\":\"system_toggle\"," +
                "\"kind\":\"" + EscapeJson(kind) + "\"," +
                "\"enabled\":" + (enabled ? "true" : "false") + "," +
                "\"title\":\"" + EscapeJson(title) + "\"," +
                "\"subtitle\":\"" + EscapeJson(subtitle) + "\"" +
                "}";
            WriteLine(json);
        }

        private static string EscapeJson(string str) {
            if (string.IsNullOrEmpty(str)) return "";
            return str.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
        }

        #region Snipping Tool Detection

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", CharSet = CharSet.Unicode)]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongW", CharSet = CharSet.Unicode)]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        private static IntPtr GetWindowLong(IntPtr hWnd, int nIndex) {
            if (IntPtr.Size == 8)
                return GetWindowLongPtr64(hWnd, nIndex);
            else
                return new IntPtr(GetWindowLong32(hWnd, nIndex));
        }

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        private bool _lastSnippingState = false;
        private readonly Dictionary<uint, Tuple<string, long>> _processNameCache = new Dictionary<uint, Tuple<string, long>>();
        private readonly object _processNameCacheLock = new object();

        private string GetProcessNameCached(uint pid) {
            if (pid == 0) return "";
            long now = GetCurrentTicks();
            lock (_processNameCacheLock) {
                Tuple<string, long> item;
                if (_processNameCache.TryGetValue(pid, out item)) {
                    if (now - item.Item2 < 3000) {
                        return item.Item1;
                    }
                }
            }
            string name = "";
            try {
                using (var p = Process.GetProcessById((int)pid)) {
                    name = p.ProcessName ?? "";
                }
            } catch {
                name = "";
            }
            lock (_processNameCacheLock) {
                _processNameCache[pid] = Tuple.Create(name, now);
            }
            return name;
        }

        private bool CheckSnippingOverlayActive() {
            bool isSnippingActive = false;
            int screenW = GetSystemMetrics(0);
            int screenH = GetSystemMetrics(1);
            if (screenW <= 0) screenW = 1920;
            if (screenH <= 0) screenH = 1080;

            EnumWindows((hWnd, lParam) => {
                try {
                    if (!IsWindowVisible(hWnd)) return true;

                    RECT rect;
                    if (!GetWindowRect(hWnd, out rect)) return true;
                    int w = rect.Right - rect.Left;
                    int h = rect.Bottom - rect.Top;
                    if (w < 50 || h < 20) return true;

                    uint pid;
                    GetWindowThreadProcessId(hWnd, out pid);
                    if (pid == 0) return true;

                    string procName = GetProcessNameCached(pid);
                    if (string.IsNullOrEmpty(procName)) return true;

                    // 1. ScreenClippingHost.exe (Windows 10/11 dedicated overlay host)
                    if (procName.Equals("ScreenClippingHost", StringComparison.OrdinalIgnoreCase)) {
                        isSnippingActive = true;
                        return false;
                    }

                    // 2. Window title match for active snipping overlays
                    StringBuilder sb = new StringBuilder(256);
                    GetWindowText(hWnd, sb, 256);
                    string title = sb.ToString();
                    if (!string.IsNullOrEmpty(title)) {
                        if (title.IndexOf("Screen Snipping", StringComparison.OrdinalIgnoreCase) >= 0 ||
                            title.IndexOf("Snipping Tool Overlay", StringComparison.OrdinalIgnoreCase) >= 0) {
                            isSnippingActive = true;
                            return false;
                        }
                    }

                    // 3. SnippingTool.exe without WS_THICKFRAME (top bar or full capture canvas)
                    if (procName.Equals("SnippingTool", StringComparison.OrdinalIgnoreCase)) {
                        long style = GetWindowLong(hWnd, -16).ToInt64(); // GWL_STYLE
                        long exStyle = GetWindowLong(hWnd, -20).ToInt64(); // GWL_EXSTYLE
                        const long WS_THICKFRAME = 0x00040000L;
                        const long WS_EX_TOPMOST = 0x00000008L;

                        if ((style & WS_THICKFRAME) == 0) {
                            if ((w >= screenW * 0.85 && h >= screenH * 0.85) ||
                                ((exStyle & WS_EX_TOPMOST) != 0 && h <= 140 && rect.Top <= 60)) {
                                isSnippingActive = true;
                                return false;
                            }
                        }
                    }
                } catch {}

                return true;
            }, IntPtr.Zero);

            return isSnippingActive;
        }

        private void SnippingWatcherLoop() {
            while (true) {
                try {
                    bool active = CheckSnippingOverlayActive();
                    if (active != _lastSnippingState) {
                        _lastSnippingState = active;
                        WriteLine("{\"type\":\"snipping_state\",\"active\":" + (active ? "true" : "false") + "}");
                    }
                } catch {}
                Thread.Sleep(120);
            }
        }

        #endregion

        private static void WriteLine(string text) {
            lock (ConsoleLock) {
                Console.WriteLine(text);
            }
        }

        #endregion
    }
}
