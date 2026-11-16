@echo off
setlocal
echo [FullscreenDetector] Compiling Windows Fullscreen Detector...

set CSC=C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" (
    echo [ERROR] csc.exe not found at %CSC%
    exit /b 1
)

set OUT=..\..\resources\fullscreen-detector.exe
if not exist "..\..\resources" mkdir "..\..\resources"

"%CSC%" /nologo /optimize /target:exe /out:"%OUT%" Program.cs

if %ERRORLEVEL% EQU 0 (
    echo [FullscreenDetector] Successfully built %OUT%
) else (
    echo [ERROR] Build failed with exit code %ERRORLEVEL%
)
exit /b %ERRORLEVEL%
