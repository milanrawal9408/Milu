@echo off
setlocal
echo [MediaBridge] Compiling Windows GSMTC Media Bridge...

set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" (
    echo [ERROR] csc.exe not found at %CSC%
    exit /b 1
)

set OUT=..\..\resources\media-bridge.exe
if not exist "..\..\resources" mkdir "..\..\resources"

"%CSC%" /nologo /optimize /target:exe /out:"%OUT%" ^
    /r:"C:\Windows\System32\WinMetadata\Windows.Media.winmd" ^
    /r:"C:\Windows\System32\WinMetadata\Windows.Foundation.winmd" ^
    /r:"C:\Windows\System32\WinMetadata\Windows.Storage.winmd" ^
    /r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll" ^
    /r:"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.InteropServices.WindowsRuntime.dll" ^
    Program.cs

if %ERRORLEVEL% EQU 0 (
    echo [MediaBridge] Successfully built %OUT%
) else (
    echo [ERROR] Build failed with exit code %ERRORLEVEL%
)
exit /b %ERRORLEVEL%
