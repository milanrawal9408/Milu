using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace Milu.MediaBridge
{
    internal class Program
    {
        private static readonly object _syncLock = new object();
        private static readonly object _outputLock = new object();
        private static GlobalSystemMediaTransportControlsSessionManager _manager;
        private static GlobalSystemMediaTransportControlsSession _currentSession;

        private static object _tokenSessionChanged;
        private static object _tokenSessionsChanged;
        private static object _tokenMediaPropsChanged;
        private static object _tokenPlaybackInfoChanged;
        private static object _tokenTimelinePropsChanged;

        private static string _cachedTrackKey = "";
        private static string _cachedArtworkDataUrl = null;
        private static bool _artworkResolvedForCurrentTrack = false;
        private static readonly Dictionary<string, string> _genuineArtworkCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private static bool _isRunning = true;

        private static IAudioEndpointVolume _audioEndpointVolume;
        private static AudioNotificationClient _audioCallback;

        [STAThread]
        private static void Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.Error.WriteLine("[MediaBridge] Starting Milu Windows GSMTC Media Bridge...");

            try
            {
                InitializeAudioEndpoint();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Audio endpoint init error: " + ex.Message);
            }

            try
            {
                InitializeSessionManager();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Initialization error: " + ex.Message);
                EmitEmptyState();
            }

            // Dedicated background thread to read commands from stdin
            Thread stdinThread = new Thread(ReadCommandsFromStdin)
            {
                IsBackground = true,
                Name = "StdinCommandReader"
            };
            stdinThread.Start();

            // Keep main thread alive until shutdown requested
            while (_isRunning)
            {
                Thread.Sleep(500);
            }

            Cleanup();
            Console.Error.WriteLine("[MediaBridge] Stopped cleanly.");
        }

        private static bool IsSessionPlaying(GlobalSystemMediaTransportControlsSession session)
        {
            if (session == null) return false;
            try
            {
                var pb = session.GetPlaybackInfo();
                return pb != null && pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            }
            catch
            {
                return false;
            }
        }

        private static bool HasMedia(GlobalSystemMediaTransportControlsSession session)
        {
            if (session == null) return false;
            try
            {
                var pb = session.GetPlaybackInfo();
                if (pb == null) return false;
                if (pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing ||
                    pb.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused)
                {
                    return true;
                }
                var controls = pb.Controls;
                return controls != null && (controls.IsPlayEnabled || controls.IsPauseEnabled || controls.IsPlayPauseToggleEnabled);
            }
            catch
            {
                return false;
            }
        }

        private static GlobalSystemMediaTransportControlsSession FindBestActiveSession()
        {
            if (_manager == null) return null;

            GlobalSystemMediaTransportControlsSession candidate = null;
            try
            {
                candidate = _manager.GetCurrentSession();
            }
            catch { }

            // 1. If Windows reported candidate is actively playing, that is authoritative
            if (IsSessionPlaying(candidate))
            {
                return candidate;
            }

            // 2. If currently bound session is STILL actively playing, don't drop it for a non-playing candidate!
            if (IsSessionPlaying(_currentSession))
            {
                return _currentSession;
            }

            // 3. Search all registered system sessions for any session that IS playing
            try
            {
                var sessions = _manager.GetSessions();
                if (sessions != null)
                {
                    foreach (var s in sessions)
                    {
                        if (IsSessionPlaying(s))
                        {
                            return s;
                        }
                    }
                }
            }
            catch { }

            // 4. No session is actively playing. Check if candidate has media (e.g. paused)
            if (HasMedia(candidate))
            {
                return candidate;
            }

            // 5. If current session has media (e.g. user just paused the music), maintain paused state
            if (HasMedia(_currentSession))
            {
                return _currentSession;
            }

            // 6. Check if any session in GetSessions() has media
            try
            {
                var sessions = _manager.GetSessions();
                if (sessions != null)
                {
                    foreach (var s in sessions)
                    {
                        if (HasMedia(s))
                        {
                            return s;
                        }
                    }
                }
            }
            catch { }

            // 7. Fallback to candidate (even if empty)
            return candidate;
        }

        private static void InitializeSessionManager()
        {
            var op = GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            op.Completed = new AsyncOperationCompletedHandler<GlobalSystemMediaTransportControlsSessionManager>((info, status) =>
            {
                if (status == AsyncStatus.Completed)
                {
                    lock (_syncLock)
                    {
                        try
                        {
                            _manager = info.GetResults();
                            Console.Error.WriteLine("[MediaBridge] GSMTC SessionManager acquired successfully.");

                            // Hook CurrentSessionChanged
                            var sessionChangedHandler = new TypedEventHandler<GlobalSystemMediaTransportControlsSessionManager, CurrentSessionChangedEventArgs>(OnCurrentSessionChanged);
                            var addSessionChanged = _manager.GetType().GetMethod("add_CurrentSessionChanged");
                            if (addSessionChanged != null)
                            {
                                _tokenSessionChanged = addSessionChanged.Invoke(_manager, new object[] { sessionChangedHandler });
                                Console.Error.WriteLine("[MediaBridge] Subscribed to CurrentSessionChanged event.");
                            }

                            // Hook SessionsChanged
                            var sessionsChangedHandler = new TypedEventHandler<GlobalSystemMediaTransportControlsSessionManager, SessionsChangedEventArgs>(OnSessionsChanged);
                            var addSessionsChanged = _manager.GetType().GetMethod("add_SessionsChanged");
                            if (addSessionsChanged != null)
                            {
                                _tokenSessionsChanged = addSessionsChanged.Invoke(_manager, new object[] { sessionsChangedHandler });
                                Console.Error.WriteLine("[MediaBridge] Subscribed to SessionsChanged event.");
                            }

                            UpdateCurrentSession(FindBestActiveSession());
                        }
                        catch (Exception ex)
                        {
                            Console.Error.WriteLine("[MediaBridge] Error setting up session manager: " + ex.Message);
                            EmitEmptyState();
                        }
                    }
                }
                else
                {
                    Console.Error.WriteLine("[MediaBridge] SessionManager.RequestAsync failed with status: " + status + " (" + info.ErrorCode + ")");
                    EmitEmptyState();
                }
            });
        }

        private static void OnCurrentSessionChanged(GlobalSystemMediaTransportControlsSessionManager sender, CurrentSessionChangedEventArgs args)
        {
            lock (_syncLock)
            {
                try
                {
                    Console.Error.WriteLine("[MediaBridge] Event: CurrentSessionChanged.");
                    if (_manager != null)
                    {
                        UpdateCurrentSession(FindBestActiveSession());
                    }
                    else
                    {
                        EmitEmptyState();
                    }
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("[MediaBridge] Exception in OnCurrentSessionChanged: " + ex.Message);
                    EmitEmptyState();
                }
            }
        }

        private static void OnSessionsChanged(GlobalSystemMediaTransportControlsSessionManager sender, SessionsChangedEventArgs args)
        {
            lock (_syncLock)
            {
                try
                {
                    Console.Error.WriteLine("[MediaBridge] Event: SessionsChanged.");
                    if (_manager != null)
                    {
                        UpdateCurrentSession(FindBestActiveSession());
                    }
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("[MediaBridge] Exception in OnSessionsChanged: " + ex.Message);
                }
            }
        }

        private static void UpdateCurrentSession(GlobalSystemMediaTransportControlsSession newSession)
        {
            if (_currentSession != null && newSession != null)
            {
                string curId = _currentSession.SourceAppUserModelId ?? "";
                string newId = newSession.SourceAppUserModelId ?? "";
                if (curId == newId)
                {
                    // Same session app is already bound; keep existing subscriptions and artwork cache
                    FetchAndEmitState();
                    return;
                }
            }

            UnsubscribeCurrentSession();

            // Clear artwork cache immediately on any session switch
            _cachedTrackKey = "";
            _cachedArtworkDataUrl = null;
            _artworkResolvedForCurrentTrack = false;

            _currentSession = newSession;

            if (_currentSession == null)
            {
                Console.Error.WriteLine("[MediaBridge] No active media session detected.");
                EmitEmptyState();
                return;
            }

            try
            {
                Console.Error.WriteLine("[MediaBridge] Binding active session: " + _currentSession.SourceAppUserModelId);

                // Subscribe to MediaPropertiesChanged
                var mediaHandler = new TypedEventHandler<GlobalSystemMediaTransportControlsSession, MediaPropertiesChangedEventArgs>(OnMediaPropertiesChanged);
                var addMedia = _currentSession.GetType().GetMethod("add_MediaPropertiesChanged");
                if (addMedia != null)
                {
                    _tokenMediaPropsChanged = addMedia.Invoke(_currentSession, new object[] { mediaHandler });
                }

                // Subscribe to PlaybackInfoChanged
                var playbackHandler = new TypedEventHandler<GlobalSystemMediaTransportControlsSession, PlaybackInfoChangedEventArgs>(OnPlaybackInfoChanged);
                var addPlayback = _currentSession.GetType().GetMethod("add_PlaybackInfoChanged");
                if (addPlayback != null)
                {
                    _tokenPlaybackInfoChanged = addPlayback.Invoke(_currentSession, new object[] { playbackHandler });
                }

                // Subscribe to TimelinePropertiesChanged
                var timelineHandler = new TypedEventHandler<GlobalSystemMediaTransportControlsSession, TimelinePropertiesChangedEventArgs>(OnTimelinePropertiesChanged);
                var addTimeline = _currentSession.GetType().GetMethod("add_TimelinePropertiesChanged");
                if (addTimeline != null)
                {
                    _tokenTimelinePropsChanged = addTimeline.Invoke(_currentSession, new object[] { timelineHandler });
                }

                // Immediately read and emit current state
                FetchAndEmitState();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Error binding session events: " + ex.Message);
                EmitEmptyState();
            }
        }

        private static void UnsubscribeCurrentSession()
        {
            if (_currentSession != null)
            {
                try
                {
                    if (_tokenMediaPropsChanged != null)
                    {
                        var removeMethod = _currentSession.GetType().GetMethod("remove_MediaPropertiesChanged");
                        if (removeMethod != null) removeMethod.Invoke(_currentSession, new object[] { _tokenMediaPropsChanged });
                    }
                    if (_tokenPlaybackInfoChanged != null)
                    {
                        var removeMethod = _currentSession.GetType().GetMethod("remove_PlaybackInfoChanged");
                        if (removeMethod != null) removeMethod.Invoke(_currentSession, new object[] { _tokenPlaybackInfoChanged });
                    }
                    if (_tokenTimelinePropsChanged != null)
                    {
                        var removeMethod = _currentSession.GetType().GetMethod("remove_TimelinePropertiesChanged");
                        if (removeMethod != null) removeMethod.Invoke(_currentSession, new object[] { _tokenTimelinePropsChanged });
                    }
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("[MediaBridge] Error unsubscribing previous session: " + ex.Message);
                }
                finally
                {
                    _tokenMediaPropsChanged = null;
                    _tokenPlaybackInfoChanged = null;
                    _tokenTimelinePropsChanged = null;
                    _currentSession = null;
                }
            }
        }

        private static void OnMediaPropertiesChanged(GlobalSystemMediaTransportControlsSession sender, MediaPropertiesChangedEventArgs args)
        {
            lock (_syncLock)
            {
                Console.Error.WriteLine("[MediaBridge] Event: MediaPropertiesChanged.");
                _artworkResolvedForCurrentTrack = false;
                FetchAndEmitState();
            }
        }

        private static void OnPlaybackInfoChanged(GlobalSystemMediaTransportControlsSession sender, PlaybackInfoChangedEventArgs args)
        {
            lock (_syncLock)
            {
                Console.Error.WriteLine("[MediaBridge] Event: PlaybackInfoChanged.");
                if (_currentSession != null && !IsSessionPlaying(_currentSession))
                {
                    var bestSession = FindBestActiveSession();
                    if (bestSession != null && bestSession != _currentSession && IsSessionPlaying(bestSession))
                    {
                        UpdateCurrentSession(bestSession);
                        return;
                    }
                }
                FetchAndEmitState();
            }
        }

        private static void OnTimelinePropertiesChanged(GlobalSystemMediaTransportControlsSession sender, TimelinePropertiesChangedEventArgs args)
        {
            lock (_syncLock)
            {
                FetchAndEmitState();
            }
        }

        private static void FetchAndEmitState()
        {
            if (_currentSession == null)
            {
                EmitEmptyState();
                return;
            }

            try
            {
                string sourceApp = _currentSession.SourceAppUserModelId ?? "";
                var playbackInfo = _currentSession.GetPlaybackInfo();
                var timeline = _currentSession.GetTimelineProperties();

                string status = "none";
                bool canPlay = false;
                bool canPause = false;
                bool canNext = false;
                bool canPrev = false;
                bool canSeek = false;

                if (playbackInfo != null)
                {
                    status = playbackInfo.PlaybackStatus.ToString().ToLowerInvariant();
                    var controls = playbackInfo.Controls;
                    if (controls != null)
                    {
                        canPlay = controls.IsPlayEnabled || controls.IsPlayPauseToggleEnabled;
                        canPause = controls.IsPauseEnabled || controls.IsPlayPauseToggleEnabled;
                        canNext = controls.IsNextEnabled;
                        canPrev = controls.IsPreviousEnabled;
                        canSeek = controls.IsPlaybackPositionEnabled;
                    }
                }

                double duration = timeline != null ? timeline.EndTime.TotalSeconds : 0.0;
                double position = timeline != null ? timeline.Position.TotalSeconds : 0.0;
                if (duration < 0) duration = 0.0;
                if (position < 0) position = 0.0;

                // Async fetch media properties (title, artist, album, thumbnail)
                var propOp = _currentSession.TryGetMediaPropertiesAsync();
                propOp.Completed = new AsyncOperationCompletedHandler<GlobalSystemMediaTransportControlsSessionMediaProperties>((info, opStatus) =>
                {
                    lock (_syncLock)
                    {
                        string title = "";
                        string artist = "";
                        string album = "";
                        IRandomAccessStreamReference thumbRef = null;

                        if (opStatus == AsyncStatus.Completed)
                        {
                            try
                            {
                                var props = info.GetResults();
                                if (props != null)
                                {
                                    title = props.Title ?? "";
                                    artist = props.Artist ?? "";
                                    album = props.AlbumTitle ?? "";
                                    thumbRef = props.Thumbnail;
                                }
                            }
                            catch (Exception ex)
                            {
                                Console.Error.WriteLine("[MediaBridge] Error reading media properties: " + ex.Message);
                            }
                        }

                        // 3-Tier Fallback Priority:
                        // 1. Genuine media thumbnail supplied by GSMTC
                        // 2. Previously cached genuine artwork for the exact same media item, if valid
                        // 3. Milu's neutral music artwork placeholder (null)
                        string currentTrackKey = BuildMediaItemKey(sourceApp, title, artist, album);

                        // If track changed, reset per-track artwork state
                        if (currentTrackKey != _cachedTrackKey)
                        {
                            _cachedTrackKey = currentTrackKey;
                            _cachedArtworkDataUrl = null;
                            _artworkResolvedForCurrentTrack = false;
                        }

                        // If artwork was already resolved for this exact track and session, emit immediately without re-reading
                        if (_artworkResolvedForCurrentTrack)
                        {
                            EmitJson(true, sourceApp, title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, _cachedArtworkDataUrl);
                            return;
                        }

                        if (thumbRef != null)
                        {
                            // Asynchronously read thumbnail stream
                            ReadThumbnailStream(thumbRef, currentTrackKey, sourceApp, (dataUrl) =>
                            {
                                lock (_syncLock)
                                {
                                    if (!string.IsNullOrEmpty(dataUrl))
                                    {
                                        // Priority 1: Genuine media thumbnail supplied by GSMTC
                                        if (!string.IsNullOrWhiteSpace(title))
                                        {
                                            _genuineArtworkCache[currentTrackKey] = dataUrl;
                                        }
                                        _cachedArtworkDataUrl = dataUrl;
                                    }
                                    else
                                    {
                                        // GSMTC provided no thumbnail or generic application icon was rejected.
                                        // Priority 2: Check previously cached genuine artwork for the exact same media item, if valid.
                                        string cachedArt;
                                        if (!string.IsNullOrWhiteSpace(title) && _genuineArtworkCache.TryGetValue(currentTrackKey, out cachedArt) && !string.IsNullOrEmpty(cachedArt))
                                        {
                                            Console.Error.WriteLine("[MediaBridge] Priority 2: Reusing previously cached genuine artwork for: " + title);
                                            _cachedArtworkDataUrl = cachedArt;
                                        }
                                        else
                                        {
                                            // Priority 3: Milu's neutral music artwork placeholder (null)
                                            _cachedArtworkDataUrl = null;
                                        }
                                    }

                                    _cachedTrackKey = currentTrackKey;
                                    _artworkResolvedForCurrentTrack = true;
                                    EmitJson(true, sourceApp, title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, _cachedArtworkDataUrl);
                                }
                            });
                        }
                        else
                        {
                            // thumbRef is null
                            // Priority 2: Check previously cached genuine artwork for the exact same media item, if valid.
                            string cachedArt;
                            if (!string.IsNullOrWhiteSpace(title) && _genuineArtworkCache.TryGetValue(currentTrackKey, out cachedArt) && !string.IsNullOrEmpty(cachedArt))
                            {
                                Console.Error.WriteLine("[MediaBridge] Priority 2: Reusing previously cached genuine artwork for: " + title);
                                _cachedArtworkDataUrl = cachedArt;
                            }
                            else
                            {
                                // Priority 3: Milu's neutral music artwork placeholder (null)
                                _cachedArtworkDataUrl = null;
                            }

                            _cachedTrackKey = currentTrackKey;
                            _artworkResolvedForCurrentTrack = true;
                            EmitJson(true, sourceApp, title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, _cachedArtworkDataUrl);
                        }
                    }
                });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Error in FetchAndEmitState: " + ex.Message);
                EmitEmptyState();
            }
        }

        private static string BuildMediaItemKey(string sourceApp, string title, string artist, string album)
        {
            return (sourceApp ?? "").Trim() + "|" + (title ?? "").Trim() + "|" + (artist ?? "").Trim() + "|" + (album ?? "").Trim();
        }

        private static readonly Dictionary<string, ulong> _appIconDHashes = new Dictionary<string, ulong>(StringComparer.OrdinalIgnoreCase);

        private static ulong ComputeDHash(Bitmap bmp)
        {
            using (Bitmap resized = new Bitmap(bmp, new Size(9, 8)))
            {
                ulong hash = 0;
                int bit = 0;
                for (int y = 0; y < 8; y++)
                {
                    for (int x = 0; x < 8; x++)
                    {
                        Color c1 = resized.GetPixel(x, y);
                        Color c2 = resized.GetPixel(x + 1, y);
                        int l1 = (c1.R * 299 + c1.G * 587 + c1.B * 114) / 1000;
                        int l2 = (c2.R * 299 + c2.G * 587 + c2.B * 114) / 1000;
                        if (l1 > l2)
                        {
                            hash |= (1UL << bit);
                        }
                        bit++;
                    }
                }
                return hash;
            }
        }

        private static int HammingDistance(ulong h1, ulong h2)
        {
            ulong xor = h1 ^ h2;
            int count = 0;
            while (xor != 0)
            {
                count += (int)(xor & 1UL);
                xor >>= 1;
            }
            return count;
        }

        private static string ResolveBrowserExecutable(string sourceApp)
        {
            if (string.IsNullOrEmpty(sourceApp)) return null;
            string lower = sourceApp.ToLowerInvariant();
            if (lower.Contains("brave"))
            {
                string[] candidates = {
                    @"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
                    @"C:\Program Files (x86)\BraveSoftware\Brave-Browser\Application\brave.exe",
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) + @"\BraveSoftware\Brave-Browser\Application\brave.exe"
                };
                foreach (var c in candidates) if (File.Exists(c)) return c;
            }
            if (lower.Contains("chrome"))
            {
                string[] candidates = {
                    @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                    @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData) + @"\Google\Chrome\Application\chrome.exe"
                };
                foreach (var c in candidates) if (File.Exists(c)) return c;
            }
            if (lower.Contains("edge") || lower.Contains("msedge"))
            {
                string[] candidates = {
                    @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                    @"C:\Program Files\Microsoft\Edge\Application\msedge.exe"
                };
                foreach (var c in candidates) if (File.Exists(c)) return c;
            }
            if (lower.Contains("firefox"))
            {
                string[] candidates = {
                    @"C:\Program Files\Mozilla Firefox\firefox.exe",
                    @"C:\Program Files (x86)\Mozilla Firefox\firefox.exe"
                };
                foreach (var c in candidates) if (File.Exists(c)) return c;
            }
            return null;
        }

        private static bool IsApplicationLogo(byte[] thumbnailBytes, string sourceApp)
        {
            if (string.IsNullOrEmpty(sourceApp) || thumbnailBytes == null || thumbnailBytes.Length == 0)
                return false;

            try
            {
                using (var ms = new MemoryStream(thumbnailBytes))
                using (var bmp = new Bitmap(ms))
                {
                    // 1. Aspect Ratio Check:
                    // Application icons are strictly square (1:1 aspect ratio).
                    // Video thumbnails (YouTube, Netflix, Twitch, etc.) are rectangular (16:9, 4:3).
                    // If the thumbnail is rectangular, it is definitely genuine media artwork!
                    if (Math.Abs(bmp.Width - bmp.Height) > 2)
                    {
                        return false;
                    }

                    // 2. Alpha Transparency Check:
                    // Genuine album covers (Spotify, Apple Music, ID3 tags) are continuous, edge-to-edge opaque images.
                    // Generic application icons have transparent backgrounds / transparent padding.
                    bool hasAlpha = (bmp.PixelFormat & PixelFormat.Alpha) != 0 ||
                                    bmp.PixelFormat == PixelFormat.Format32bppArgb ||
                                    bmp.PixelFormat == PixelFormat.Format32bppPArgb;

                    if (!hasAlpha)
                    {
                        // Completely opaque format: standard album art cover, never an icon.
                        return false;
                    }

                    // Check corner pixels
                    Color cTL = bmp.GetPixel(0, 0);
                    Color cTR = bmp.GetPixel(bmp.Width - 1, 0);
                    Color cBL = bmp.GetPixel(0, bmp.Height - 1);
                    Color cBR = bmp.GetPixel(bmp.Width - 1, bmp.Height - 1);

                    // If all corners are opaque, this is standard edge-to-edge album cover art
                    if (cTL.A > 200 && cTR.A > 200 && cBL.A > 200 && cBR.A > 200)
                    {
                        return false;
                    }

                    // Sample transparency across a grid
                    int transparentSamples = 0;
                    int totalSamples = 0;
                    int stepX = Math.Max(1, bmp.Width / 16);
                    int stepY = Math.Max(1, bmp.Height / 16);
                    for (int y = 0; y < bmp.Height; y += stepY)
                    {
                        for (int x = 0; x < bmp.Width; x += stepX)
                        {
                            totalSamples++;
                            if (bmp.GetPixel(x, y).A < 30)
                            {
                                transparentSamples++;
                            }
                        }
                    }

                    double transRatio = totalSamples > 0 ? (double)transparentSamples / totalSamples : 0.0;
                    if (transRatio < 0.15)
                    {
                        // Less than 15% transparent: continuous artwork, not an icon glyph
                        return false;
                    }

                    // 3. Signature & Perceptual Hash Check
                    ulong thumbHash = ComputeDHash(bmp);

                    // A. Check against known Brave lion logo signatures
                    if (HammingDistance(thumbHash, 0x78B0F068D8B47C78UL) <= 14 ||
                        HammingDistance(thumbHash, 0x71F0F0E8E8D4F0F8UL) <= 14 ||
                        HammingDistance(thumbHash, 0x70B0F068D8B47C78UL) <= 14)
                    {
                        Console.Error.WriteLine("[MediaBridge] Detected and rejected Brave application logo signature.");
                        return true;
                    }

                    // B. Resolve application executable icon
                    string exePath = ResolveBrowserExecutable(sourceApp);
                    if (!string.IsNullOrEmpty(exePath))
                    {
                        ulong appIconHash;
                        if (!_appIconDHashes.TryGetValue(exePath, out appIconHash))
                        {
                            try
                            {
                                using (var ico = Icon.ExtractAssociatedIcon(exePath))
                                {
                                    if (ico != null)
                                    {
                                        using (var icoBmp = ico.ToBitmap())
                                        {
                                            appIconHash = ComputeDHash(icoBmp);
                                            _appIconDHashes[exePath] = appIconHash;
                                        }
                                    }
                                }
                            }
                            catch (Exception ex)
                            {
                                Console.Error.WriteLine("[MediaBridge] Icon extraction error for " + exePath + ": " + ex.Message);
                            }
                        }

                        if (_appIconDHashes.TryGetValue(exePath, out appIconHash))
                        {
                            int dist = HammingDistance(thumbHash, appIconHash);
                            if (dist <= 14)
                            {
                                Console.Error.WriteLine("[MediaBridge] Detected and rejected generic application icon matching " + Path.GetFileName(exePath) + " (distance: " + dist + ")");
                                return true;
                            }
                        }
                    }

                    // C. Browser transparent cutout check
                    string lower = sourceApp.ToLowerInvariant();
                    if ((lower.Contains("brave") || lower.Contains("chrome") || lower.Contains("msedge") || lower.Contains("firefox")) && transRatio >= 0.25)
                    {
                        Console.Error.WriteLine("[MediaBridge] Detected and rejected browser cutout icon (transparency: " + transRatio.ToString("F2") + " from " + sourceApp + ")");
                        return true;
                    }
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Error checking IsApplicationLogo: " + ex.Message);
            }

            return false;
        }

        private static void ReadThumbnailStream(IRandomAccessStreamReference thumbRef, string trackKey, string sourceApp, Action<string> onComplete)
        {
            try
            {
                var openOp = thumbRef.OpenReadAsync();
                openOp.Completed = new AsyncOperationCompletedHandler<IRandomAccessStreamWithContentType>((info, status) =>
                {
                    if (status == AsyncStatus.Completed)
                    {
                        try
                        {
                            var stream = info.GetResults();
                            if (stream == null || stream.Size == 0)
                            {
                                onComplete(null);
                                return;
                            }

                            // Enforce reasonable maximum artwork size limit (1.5 MB)
                            uint size = (uint)Math.Min((long)stream.Size, 1500000L);
                            string contentType = stream.ContentType ?? "image/jpeg";
                            if (string.IsNullOrEmpty(contentType)) contentType = "image/jpeg";

                            var reader = new DataReader(stream.GetInputStreamAt(0));
                            var loadOp = reader.LoadAsync(size);
                            loadOp.Completed = new AsyncOperationCompletedHandler<uint>((loadInfo, loadStatus) =>
                            {
                                if (loadStatus == AsyncStatus.Completed)
                                {
                                    try
                                    {
                                        byte[] bytes = new byte[size];
                                        reader.ReadBytes(bytes);

                                        // Reject generic browser application logos supplied as thumbnail
                                        if (IsApplicationLogo(bytes, sourceApp))
                                        {
                                            onComplete(null);
                                            return;
                                        }

                                        string b64 = Convert.ToBase64String(bytes);
                                        string dataUrl = "data:" + contentType + ";base64," + b64;
                                        onComplete(dataUrl);
                                    }
                                    catch
                                    {
                                        onComplete(null);
                                    }
                                }
                                else
                                {
                                    onComplete(null);
                                }
                            });
                        }
                        catch
                        {
                            onComplete(null);
                        }
                    }
                    else
                    {
                        onComplete(null);
                    }
                });
            }
            catch
            {
                onComplete(null);
            }
        }

        private static void EmitJson(bool hasMedia, string sourceApp, string title, string artist, string album, string status, double duration, double position, bool canPlay, bool canPause, bool canNext, bool canPrev, bool canSeek, string artwork)
        {
            bool isMuted = GetIsMuted();
            var sb = new StringBuilder(artwork != null ? artwork.Length + 512 : 512);
            sb.Append("{");
            sb.Append("\"hasMedia\":").Append(hasMedia ? "true" : "false").Append(",");
            sb.Append("\"sourceApp\":").Append(QuoteString(sourceApp)).Append(",");
            sb.Append("\"title\":").Append(QuoteString(title)).Append(",");
            sb.Append("\"artist\":").Append(QuoteString(artist)).Append(",");
            sb.Append("\"album\":").Append(QuoteString(album)).Append(",");
            sb.Append("\"status\":").Append(QuoteString(status)).Append(",");
            sb.Append("\"duration\":").Append(duration.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"position\":").Append(position.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture)).Append(",");
            sb.Append("\"canPlay\":").Append(canPlay ? "true" : "false").Append(",");
            sb.Append("\"canPause\":").Append(canPause ? "true" : "false").Append(",");
            sb.Append("\"canNext\":").Append(canNext ? "true" : "false").Append(",");
            sb.Append("\"canPrev\":").Append(canPrev ? "true" : "false").Append(",");
            sb.Append("\"canSeek\":").Append(canSeek ? "true" : "false").Append(",");
            sb.Append("\"artwork\":").Append(artwork != null ? QuoteString(artwork) : "null").Append(",");
            sb.Append("\"isMuted\":").Append(isMuted ? "true" : "false");
            sb.Append("}");

            string line = sb.ToString();
            lock (_outputLock)
            {
                Console.Out.WriteLine(line);
                Console.Out.Flush();
            }
        }

        private static void EmitEmptyState()
        {
            EmitJson(false, "", "", "", "", "none", 0.0, 0.0, false, false, false, false, false, null);
        }

        private static string QuoteString(string value)
        {
            if (value == null) return "null";
            var sb = new StringBuilder(value.Length + 16);
            sb.Append('"');
            foreach (char c in value)
            {
                switch (c)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    default:
                        if (c < 32)
                        {
                            sb.AppendFormat("\\u{0:x4}", (int)c);
                        }
                        else
                        {
                            sb.Append(c);
                        }
                        break;
                }
            }
            sb.Append('"');
            return sb.ToString();
        }

        private static void ReadCommandsFromStdin()
        {
            try
            {
                string line;
                while ((line = Console.ReadLine()) != null)
                {
                    line = line.Trim();
                    if (string.IsNullOrEmpty(line)) continue;

                    Console.Error.WriteLine("[MediaBridge] Received stdin command: " + line);
                    HandleCommand(line);
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Stdin reader terminated: " + ex.Message);
            }
            finally
            {
                _isRunning = false;
            }
        }

        private static void HandleCommand(string input)
        {
            string cmd = input.ToLowerInvariant();
            double seekPosition = -1;

            // Support both plain text commands ("play", "pause", "seek:45") and JSON {"command": "...", "position": ...}
            if (cmd.StartsWith("{") && cmd.EndsWith("}"))
            {
                // Simple JSON field extraction without external dependencies
                int cmdIdx = cmd.IndexOf("\"command\"");
                if (cmdIdx != -1)
                {
                    int colon = cmd.IndexOf(':', cmdIdx);
                    if (colon != -1)
                    {
                        int q1 = cmd.IndexOf('"', colon + 1);
                        if (q1 != -1)
                        {
                            int q2 = cmd.IndexOf('"', q1 + 1);
                            if (q2 != -1)
                            {
                                cmd = cmd.Substring(q1 + 1, q2 - q1 - 1).Trim().ToLowerInvariant();
                            }
                        }
                    }
                }

                int posIdx = input.IndexOf("\"position\"", StringComparison.OrdinalIgnoreCase);
                if (posIdx != -1)
                {
                    int colon = input.IndexOf(':', posIdx);
                    if (colon != -1)
                    {
                        int end = input.IndexOfAny(new char[] { ',', '}' }, colon + 1);
                        if (end == -1) end = input.Length - 1;
                        string valStr = input.Substring(colon + 1, end - colon - 1).Trim();
                        double.TryParse(valStr, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out seekPosition);
                    }
                }
            }
            else if (cmd.StartsWith("seek:") || cmd.StartsWith("seek "))
            {
                string[] parts = cmd.Split(new char[] { ':', ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length > 1)
                {
                    double.TryParse(parts[1].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out seekPosition);
                }
                cmd = "seek";
            }

            lock (_syncLock)
            {
                if (cmd == "exit" || cmd == "quit")
                {
                    _isRunning = false;
                    return;
                }

                if (_currentSession == null)
                {
                    Console.Error.WriteLine("[MediaBridge] Command rejected: No active media session.");
                    EmitEmptyState();
                    return;
                }

                try
                {
                    switch (cmd)
                    {
                        case "play":
                            var opPlay = _currentSession.TryPlayAsync();
                            break;
                        case "pause":
                            var opPause = _currentSession.TryPauseAsync();
                            break;
                        case "toggle":
                        case "playpause":
                            var opToggle = _currentSession.TryTogglePlayPauseAsync();
                            break;
                        case "next":
                        case "skipnext":
                            var opNext = _currentSession.TrySkipNextAsync();
                            break;
                        case "prev":
                        case "previous":
                        case "skipprevious":
                            var opPrev = _currentSession.TrySkipPreviousAsync();
                            break;
                        case "seek":
                            if (seekPosition >= 0)
                            {
                                long ticks = (long)(seekPosition * 10000000L); // 100ns units
                                var opSeek = _currentSession.TryChangePlaybackPositionAsync(ticks);
                            }
                            break;
                        case "get_state":
                        case "status":
                            FetchAndEmitState();
                            return;
                        default:
                            Console.Error.WriteLine("[MediaBridge] Unknown command: " + cmd);
                            return;
                    }

                    // Schedule a state update shortly after command execution
                    ThreadPool.QueueUserWorkItem((_) =>
                    {
                        Thread.Sleep(120);
                        lock (_syncLock)
                        {
                            FetchAndEmitState();
                        }
                    });
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("[MediaBridge] Command execution failed: " + ex.Message);
                }
            }
        }

        internal static void OnAudioEndpointChanged()
        {
            lock (_syncLock)
            {
                FetchAndEmitState();
            }
        }

        private static void InitializeAudioEndpoint()
        {
            try
            {
                var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumerator();
                IMMDevice dev;
                int hr = enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 1 /* eMultimedia */, out dev);
                if (hr == 0 && dev != null)
                {
                    Guid iid = typeof(IAudioEndpointVolume).GUID;
                    object epvObj;
                    hr = dev.Activate(ref iid, 1 /* CLSCTX_INPROC_SERVER */, IntPtr.Zero, out epvObj);
                    if (hr == 0 && epvObj != null)
                    {
                        _audioEndpointVolume = (IAudioEndpointVolume)epvObj;
                        _audioCallback = new AudioNotificationClient();
                        _audioEndpointVolume.RegisterControlChangeNotify(_audioCallback);
                        Console.Error.WriteLine("[MediaBridge] Audio endpoint volume & mute monitoring active.");
                    }
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Could not initialize audio endpoint: " + ex.Message);
            }
        }

        private static bool GetIsMuted()
        {
            if (_audioEndpointVolume == null)
            {
                InitializeAudioEndpoint();
            }

            if (_audioEndpointVolume != null)
            {
                try
                {
                    bool isMuted;
                    int hr = _audioEndpointVolume.GetMute(out isMuted);
                    if (hr == 0)
                    {
                        float volume;
                        int hrVol = _audioEndpointVolume.GetMasterVolumeLevelScalar(out volume);
                        if (hrVol == 0 && volume < 0.001f)
                        {
                            return true;
                        }
                        return isMuted;
                    }
                }
                catch
                {
                    _audioEndpointVolume = null;
                }
            }

            return false;
        }

        private static void Cleanup()
        {
            lock (_syncLock)
            {
                UnsubscribeCurrentSession();
                if (_manager != null && _tokenSessionChanged != null)
                {
                    try
                    {
                        var removeMethod = _manager.GetType().GetMethod("remove_CurrentSessionChanged");
                        if (removeMethod != null) removeMethod.Invoke(_manager, new object[] { _tokenSessionChanged });
                    }
                    catch { }
                    _tokenSessionChanged = null;
                }

                if (_manager != null && _tokenSessionsChanged != null)
                {
                    try
                    {
                        var removeMethod = _manager.GetType().GetMethod("remove_SessionsChanged");
                        if (removeMethod != null) removeMethod.Invoke(_manager, new object[] { _tokenSessionsChanged });
                    }
                    catch { }
                    _tokenSessionsChanged = null;
                }

                if (_manager != null)
                {
                    _manager = null;
                }

                if (_audioEndpointVolume != null && _audioCallback != null)
                {
                    try
                    {
                        _audioEndpointVolume.UnregisterControlChangeNotify(_audioCallback);
                    }
                    catch { }
                    _audioEndpointVolume = null;
                    _audioCallback = null;
                }
            }
        }
    }

    [ComImport]
    [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumerator
    {
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        int NotImpl1();
        [PreserveSig]
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig]
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [Guid("6578E567-FCB0-4507-B453-653256475781"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolumeCallback
    {
        [PreserveSig]
        int OnNotify(IntPtr pNotify);
    }

    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
        [PreserveSig] int UnregisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
        [PreserveSig] int GetChannelCount(out int pnChannelCount);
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

    internal class AudioNotificationClient : IAudioEndpointVolumeCallback
    {
        public int OnNotify(IntPtr pNotify)
        {
            try
            {
                Program.OnAudioEndpointChanged();
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[MediaBridge] Error in audio callback OnNotify: " + ex.Message);
            }
            return 0; // S_OK
        }
    }
}
