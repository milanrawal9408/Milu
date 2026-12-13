# Milu — Windows Media Bridge (GSMTC Native Helper)

The Media Bridge is a lightweight native helper executable that interfaces directly with the Windows Global System Media Transport Controls (GSMTC) subsystem (`Windows.Media.Control`).

## Architecture

- **Subsystem**: Interfaces with `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager` and `GlobalSystemMediaTransportControlsSession`.
- **Event-Driven**: Hooks `CurrentSessionChanged`, `MediaPropertiesChanged`, `PlaybackInfoChanged`, and `TimelinePropertiesChanged`.
- **Zero Polling**: Only queries OS state when media session events occur or when control commands are received.
- **I/O Protocol**:
  - `stdout`: Structured JSON Lines (`\n` delimited).
  - `stdin`: Plain text or JSON commands (`play`, `pause`, `toggle`, `next`, `prev`, `seek:<sec>`, `exit`).
  - `stderr`: Diagnostic logging and debug information (keeps `stdout` pure JSON).
- **Artwork Handling**: Reads `IRandomAccessStreamWithContentType` and encodes album art into base64 Data URLs (`data:image/png;base64,...`) with a 1.5MB size limit and caching.
- **Independence**: Runs as a standalone Win32 process without requiring Electron, Node.js, Developer Mode, or administrator privileges.

## Building

Prerequisites: Standard Windows 10/11 installation. The built-in Microsoft C# compiler (`csc.exe`) located in `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\` and Windows WinMetadata (`C:\Windows\System32\WinMetadata`) are used.

### Build with PowerShell
```powershell
.\build.ps1
```

### Build with Command Prompt
```cmd
build.bat
```

Output binary: `resources/media-bridge.exe`.
