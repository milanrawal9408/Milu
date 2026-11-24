# Milu - Hardware HUD Helper Build Script (PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "[HardwareHudHelper] Compiling Windows Hardware HUD Helper..." -ForegroundColor Cyan

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    Write-Error "csc.exe not found at $csc"
    exit 1
}

$resourcesDir = Join-Path $PSScriptRoot "..\..\resources"
if (-not (Test-Path $resourcesDir)) {
    New-Item -ItemType Directory -Path $resourcesDir | Out-Null
}

$outExe = Join-Path $resourcesDir "hardware-hud-helper.exe"
$srcFile = Join-Path $PSScriptRoot "Program.cs"

$netDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319"
$winMetadata = "C:\Windows\System32\WinMetadata"

$args = @(
    "/nologo",
    "/optimize",
    "/target:exe",
    "/out:$outExe",
    "/r:$netDir\System.Runtime.dll",
    "/r:$netDir\System.Runtime.WindowsRuntime.dll",
    "/r:$netDir\System.Runtime.InteropServices.WindowsRuntime.dll",
    "/r:$netDir\System.Threading.Tasks.dll",
    "/r:$netDir\System.Management.dll",
    "/r:$netDir\System.Xml.dll",
    "/r:$netDir\System.Drawing.dll",
    "/r:$winMetadata\Windows.Devices.winmd",
    "/r:$winMetadata\Windows.Foundation.winmd",
    "/r:$winMetadata\Windows.Networking.winmd",
    "/r:$winMetadata\Windows.UI.winmd",
    $srcFile
)

& $csc $args

if ($LASTEXITCODE -eq 0) {
    $fileInfo = Get-Item $outExe
    Write-Host "[HardwareHudHelper] Successfully built: $($fileInfo.FullName) ($($fileInfo.Length) bytes)" -ForegroundColor Green
} else {
    Write-Error "Compilation failed with exit code $LASTEXITCODE"
}
