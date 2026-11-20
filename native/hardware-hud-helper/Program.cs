using System;
using System.Collections.Generic;
using System.IO;
using System.Management;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.Devices.Enumeration;
using Windows.Devices.Radios;
using Windows.Networking.Connectivity;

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
                    } else if (cmd == "EXIT" || cmd == "QUIT") {
                        break;
                    }
                } catch {}
            }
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

        private static void WriteLine(string text) {
            lock (ConsoleLock) {
                Console.WriteLine(text);
            }
        }

        #endregion
    }
}
