#include <windows.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Windows.Media.Control.h>
#include <winrt/Windows.Storage.Streams.h>
#include <winrt/Windows.Security.Cryptography.h>

#include <iostream>
#include <string>
#include <sstream>
#include <mutex>
#include <thread>
#include <atomic>
#include <algorithm>

using namespace winrt;
using namespace Windows::Foundation;
using namespace Windows::Media::Control;
using namespace Windows::Storage::Streams;
using namespace Windows::Security::Cryptography;

static std::mutex g_syncLock;
static std::mutex g_outputLock;
static std::atomic<bool> g_isRunning{ true };

static GlobalSystemMediaTransportControlsSessionManager g_sessionManager{ nullptr };
static GlobalSystemMediaTransportControlsSession g_currentSession{ nullptr };

static event_token g_sessionChangedToken{};
static event_token g_mediaPropsChangedToken{};
static event_token g_playbackInfoChangedToken{};
static event_token g_timelinePropsChangedToken{};

static std::wstring g_cachedTrackKey = L"";
static std::string g_cachedArtworkDataUrl = "";

// Forward declarations
void EmitEmptyState();
void FetchAndEmitState();
void UpdateCurrentSession(GlobalSystemMediaTransportControlsSession newSession);
void UnsubscribeCurrentSession();
std::string EscapeJson(const std::wstring& s);
std::string EscapeJson(const std::string& s);

// Convert wide string to UTF-8
std::string WideToUtf8(const std::wstring& wstr)
{
    if (wstr.empty()) return "";
    int sizeNeeded = WideCharToMultiByte(CP_UTF8, 0, &wstr[0], (int)wstr.size(), NULL, 0, NULL, NULL);
    std::string strTo(sizeNeeded, 0);
    WideCharToMultiByte(CP_UTF8, 0, &wstr[0], (int)wstr.size(), &strTo[0], sizeNeeded, NULL, NULL);
    return strTo;
}

std::string EscapeJson(const std::wstring& ws)
{
    std::string s = WideToUtf8(ws);
    return EscapeJson(s);
}

std::string EscapeJson(const std::string& s)
{
    std::ostringstream o;
    for (char c : s)
    {
        switch (c)
        {
        case '"':  o << "\\\""; break;
        case '\\': o << "\\\\"; break;
        case '\b': o << "\\b";  break;
        case '\f': o << "\\f";  break;
        case '\n': o << "\\n";  break;
        case '\r': o << "\\r";  break;
        case '\t': o << "\\t";  break;
        default:
            if ('\x00' <= c && c <= '\x1f')
            {
                o << "\\u" << std::hex << std::setw(4) << std::setfill('0') << (int)c;
            }
            else
            {
                o << c;
            }
        }
    }
    return o.str();
}

void EmitJson(bool hasMedia,
              const std::wstring& sourceApp,
              const std::wstring& title,
              const std::wstring& artist,
              const std::wstring& album,
              const std::string& status,
              double duration,
              double position,
              bool canPlay,
              bool canPause,
              bool canNext,
              bool canPrev,
              bool canSeek,
              const std::string& artwork)
{
    std::ostringstream ss;
    ss << "{";
    ss << "\"hasMedia\":" << (hasMedia ? "true" : "false") << ",";
    ss << "\"sourceApp\":\"" << EscapeJson(sourceApp) << "\",";
    ss << "\"title\":\"" << EscapeJson(title) << "\",";
    ss << "\"artist\":\"" << EscapeJson(artist) << "\",";
    ss << "\"album\":\"" << EscapeJson(album) << "\",";
    ss << "\"status\":\"" << EscapeJson(status) << "\",";
    ss << "\"duration\":" << duration << ",";
    ss << "\"position\":" << position << ",";
    ss << "\"canPlay\":" << (canPlay ? "true" : "false") << ",";
    ss << "\"canPause\":" << (canPause ? "true" : "false") << ",";
    ss << "\"canNext\":" << (canNext ? "true" : "false") << ",";
    ss << "\"canPrev\":" << (canPrev ? "true" : "false") << ",";
    ss << "\"canSeek\":" << (canSeek ? "true" : "false") << ",";
    if (!artwork.empty())
    {
        ss << "\"artwork\":\"" << artwork << "\"";
    }
    else
    {
        ss << "\"artwork\":null";
    }
    ss << "}";

    std::lock_guard<std::mutex> lock(g_outputLock);
    std::cout << ss.str() << "\n";
    std::cout.flush();
}

void EmitEmptyState()
{
    EmitJson(false, L"", L"", L"", L"", "none", 0.0, 0.0, false, false, false, false, false, "");
}

fire_and_forget ReadArtworkAsync(IRandomAccessStreamReference thumbRef, std::wstring currentTrackKey, std::string sourceApp, std::wstring title, std::wstring artist, std::wstring album, std::string status, double duration, double position, bool canPlay, bool canPause, bool canNext, bool canPrev, bool canSeek)
{
    std::string dataUrl = "";
    try
    {
        if (thumbRef)
        {
            auto stream = co_await thumbRef.OpenReadAsync();
            if (stream && stream.Size() > 0)
            {
                uint32_t size = static_cast<uint32_t>(std::min<uint64_t>(stream.Size(), 1500000ULL));
                std::wstring contentTypeW = stream.ContentType().c_str();
                std::string contentType = WideToUtf8(contentTypeW);
                if (contentType.empty()) contentType = "image/jpeg";

                DataReader reader(stream.GetInputStreamAt(0));
                co_await reader.LoadAsync(size);

                auto buffer = reader.ReadBuffer(size);
                auto base64Str = CryptographicBuffer::EncodeToBase64String(buffer);

                dataUrl = "data:" + contentType + ";base64," + WideToUtf8(base64Str.c_str());
            }
        }
    }
    catch (...)
    {
        dataUrl = "";
    }

    std::lock_guard<std::mutex> lock(g_syncLock);
    g_cachedTrackKey = currentTrackKey;
    g_cachedArtworkDataUrl = dataUrl;
    EmitJson(true, WideToUtf8(sourceApp.c_str()).empty() ? L"" : winrt::to_hstring(sourceApp).c_str(), title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, dataUrl);
}

fire_and_forget FetchAndEmitStateAsync()
{
    GlobalSystemMediaTransportControlsSession session{ nullptr };
    {
        std::lock_guard<std::mutex> lock(g_syncLock);
        session = g_currentSession;
    }

    if (!session)
    {
        EmitEmptyState();
        co_return;
    }

    try
    {
        std::wstring sourceApp = session.SourceAppUserModelId().c_str();
        auto playbackInfo = session.GetPlaybackInfo();
        auto timeline = session.GetTimelineProperties();

        std::string status = "none";
        bool canPlay = false, canPause = false, canNext = false, canPrev = false, canSeek = false;

        if (playbackInfo)
        {
            switch (playbackInfo.PlaybackStatus())
            {
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing: status = "playing"; break;
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused: status = "paused"; break;
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped: status = "stopped"; break;
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing: status = "changing"; break;
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed: status = "closed"; break;
            case GlobalSystemMediaTransportControlsSessionPlaybackStatus::Opened: status = "opened"; break;
            default: status = "none"; break;
            }

            auto controls = playbackInfo.Controls();
            if (controls)
            {
                canPlay = controls.IsPlayEnabled() || controls.IsPlayPauseToggleEnabled();
                canPause = controls.IsPauseEnabled() || controls.IsPlayPauseToggleEnabled();
                canNext = controls.IsNextEnabled();
                canPrev = controls.IsPreviousEnabled();
                canSeek = controls.IsPlaybackPositionEnabled();
            }
        }

        double duration = timeline ? timeline.EndTime().count() / 10000000.0 : 0.0;
        double position = timeline ? timeline.Position().count() / 10000000.0 : 0.0;
        if (duration < 0) duration = 0.0;
        if (position < 0) position = 0.0;

        auto props = co_await session.TryGetMediaPropertiesAsync();
        std::wstring title = props ? props.Title().c_str() : L"";
        std::wstring artist = props ? props.Artist().c_str() : L"";
        std::wstring album = props ? props.AlbumTitle().c_str() : L"";
        auto thumbRef = props ? props.Thumbnail() : nullptr;

        std::wstring trackKey = sourceApp + L"|" + title + L"|" + artist + L"|" + album;

        std::lock_guard<std::mutex> lock(g_syncLock);
        if (trackKey == g_cachedTrackKey && !g_cachedArtworkDataUrl.empty())
        {
            EmitJson(true, sourceApp, title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, g_cachedArtworkDataUrl);
        }
        else if (thumbRef)
        {
            ReadArtworkAsync(thumbRef, trackKey, WideToUtf8(sourceApp), title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek);
        }
        else
        {
            g_cachedTrackKey = trackKey;
            g_cachedArtworkDataUrl = "";
            EmitJson(true, sourceApp, title, artist, album, status, duration, position, canPlay, canPause, canNext, canPrev, canSeek, "");
        }
    }
    catch (const winrt::hresult_error& ex)
    {
        std::cerr << "[MediaBridge C++] Error fetching media state: " << WideToUtf8(ex.message().c_str()) << "\n";
        EmitEmptyState();
    }
    catch (...)
    {
        EmitEmptyState();
    }
}

void FetchAndEmitState()
{
    FetchAndEmitStateAsync();
}

void UnsubscribeCurrentSession()
{
    if (g_currentSession)
    {
        try
        {
            if (g_mediaPropsChangedToken.value != 0)
            {
                g_currentSession.MediaPropertiesChanged(g_mediaPropsChangedToken);
                g_mediaPropsChangedToken.value = 0;
            }
            if (g_playbackInfoChangedToken.value != 0)
            {
                g_currentSession.PlaybackInfoChanged(g_playbackInfoChangedToken);
                g_playbackInfoChangedToken.value = 0;
            }
            if (g_timelinePropsChangedToken.value != 0)
            {
                g_currentSession.TimelinePropertiesChanged(g_timelinePropsChangedToken);
                g_timelinePropsChangedToken.value = 0;
            }
        }
        catch (...) {}
        g_currentSession = nullptr;
    }
}

void UpdateCurrentSession(GlobalSystemMediaTransportControlsSession newSession)
{
    UnsubscribeCurrentSession();
    g_currentSession = newSession;

    if (!g_currentSession)
    {
        std::cerr << "[MediaBridge C++] No active media session.\n";
        g_cachedTrackKey = L"";
        g_cachedArtworkDataUrl = "";
        EmitEmptyState();
        return;
    }

    try
    {
        std::cerr << "[MediaBridge C++] Binding session: " << WideToUtf8(g_currentSession.SourceAppUserModelId().c_str()) << "\n";

        g_mediaPropsChangedToken = g_currentSession.MediaPropertiesChanged([](auto const&, auto const&) {
            FetchAndEmitState();
        });

        g_playbackInfoChangedToken = g_currentSession.PlaybackInfoChanged([](auto const&, auto const&) {
            FetchAndEmitState();
        });

        g_timelinePropsChangedToken = g_currentSession.TimelinePropertiesChanged([](auto const&, auto const&) {
            FetchAndEmitState();
        });

        FetchAndEmitState();
    }
    catch (const winrt::hresult_error& ex)
    {
        std::cerr << "[MediaBridge C++] Error attaching session events: " << WideToUtf8(ex.message().c_str()) << "\n";
        EmitEmptyState();
    }
}

fire_and_forget InitializeAsync()
{
    try
    {
        auto manager = co_await GlobalSystemMediaTransportControlsSessionManager::RequestAsync();
        std::lock_guard<std::mutex> lock(g_syncLock);
        g_sessionManager = manager;
        std::cerr << "[MediaBridge C++] GSMTC SessionManager acquired.\n";

        g_sessionChangedToken = g_sessionManager.CurrentSessionChanged([](auto const& sender, auto const&) {
            std::lock_guard<std::mutex> lock(g_syncLock);
            UpdateCurrentSession(sender.GetCurrentSession());
        });

        UpdateCurrentSession(g_sessionManager.GetCurrentSession());
    }
    catch (const winrt::hresult_error& ex)
    {
        std::cerr << "[MediaBridge C++] Failed to acquire SessionManager: " << WideToUtf8(ex.message().c_str()) << "\n";
        EmitEmptyState();
    }
}

void HandleCommand(std::string cmd)
{
    std::transform(cmd.begin(), cmd.end(), cmd.begin(), ::tolower);
    double seekPosition = -1.0;

    if (cmd.rfind("seek:", 0) == 0 || cmd.rfind("seek ", 0) == 0)
    {
        try
        {
            seekPosition = std::stod(cmd.substr(5));
        }
        catch (...) {}
        cmd = "seek";
    }

    std::lock_guard<std::mutex> lock(g_syncLock);
    if (cmd == "exit" || cmd == "quit")
    {
        g_isRunning = false;
        return;
    }

    if (!g_currentSession)
    {
        std::cerr << "[MediaBridge C++] Rejected command (no active session): " << cmd << "\n";
        EmitEmptyState();
        return;
    }

    try
    {
        if (cmd == "play") g_currentSession.TryPlayAsync();
        else if (cmd == "pause") g_currentSession.TryPauseAsync();
        else if (cmd == "toggle" || cmd == "playpause") g_currentSession.TryTogglePlayPauseAsync();
        else if (cmd == "next" || cmd == "skipnext") g_currentSession.TrySkipNextAsync();
        else if (cmd == "prev" || cmd == "previous") g_currentSession.TrySkipPreviousAsync();
        else if (cmd == "seek" && seekPosition >= 0)
        {
            int64_t ticks = static_cast<int64_t>(seekPosition * 10000000.0);
            g_currentSession.TryChangePlaybackPositionAsync(ticks);
        }
        else if (cmd == "get_state" || cmd == "status")
        {
            FetchAndEmitState();
            return;
        }

        std::thread([]() {
            Sleep(120);
            FetchAndEmitState();
        }).detach();
    }
    catch (const winrt::hresult_error& ex)
    {
        std::cerr << "[MediaBridge C++] Command execution error: " << WideToUtf8(ex.message().c_str()) << "\n";
    }
}

int main()
{
    winrt::init_apartment(winrt::apartment_type::single_threaded);
    std::cerr << "[MediaBridge C++] Starting native C++/WinRT helper...\n";

    InitializeAsync();

    std::thread stdinThread([]() {
        std::string line;
        while (std::getline(std::cin, line))
        {
            if (!line.empty())
            {
                HandleCommand(line);
            }
        }
        g_isRunning = false;
    });
    stdinThread.detach();

    while (g_isRunning)
    {
        Sleep(500);
    }

    {
        std::lock_guard<std::mutex> lock(g_syncLock);
        UnsubscribeCurrentSession();
        if (g_sessionManager && g_sessionChangedToken.value != 0)
        {
            g_sessionManager.CurrentSessionChanged(g_sessionChangedToken);
        }
    }

    std::cerr << "[MediaBridge C++] Exiting cleanly.\n";
    winrt::uninit_apartment();
    return 0;
}
