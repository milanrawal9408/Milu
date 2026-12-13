# Milu - Windows GSMTC Media Bridge Build Script (PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "[MediaBridge] Compiling Windows GSMTC Media Bridge..." -ForegroundColor Cyan

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    Write-Error "csc.exe not found at $csc"
    exit 1
}

$resourcesDir = Join-Path $PSScriptRoot "..\..\resources"
if (-not (Test-Path $resourcesDir)) {
    New-Item -ItemType Directory -Path $resourcesDir | Out-Null
}

$outExe = Join-Path $resourcesDir "media-bridge.exe"
$srcFile = Join-Path $PSScriptRoot "Program.cs"

$references = @(
    "/r:C:\Windows\System32\WinMetadata\Windows.Media.winmd",
    "/r:C:\Windows\System32\WinMetadata\Windows.Foundation.winmd",
    "/r:C:\Windows\System32\WinMetadata\Windows.Storage.winmd",
    "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.dll",
    "/r:C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.Runtime.InteropServices.WindowsRuntime.dll",
    "/r:System.Drawing.dll"
)

$args = @(
    "/nologo",
    "/optimize",
    "/target:exe",
    "/out:$outExe"
) + $references + @($srcFile)

& $csc $args

if ($LASTEXITCODE -eq 0) {
    $fileInfo = Get-Item $outExe
    Write-Host "[MediaBridge] Successfully built: $($fileInfo.FullName) ($($fileInfo.Length) bytes)" -ForegroundColor Green
} else {
    Write-Error "Compilation failed with exit code $LASTEXITCODE"
}
