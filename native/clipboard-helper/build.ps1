# Milu - Windows CF_HDROP Clipboard Helper Build Script (PowerShell)
$ErrorActionPreference = "Stop"

Write-Host "[ClipboardHelper] Compiling Windows CF_HDROP Clipboard Helper..." -ForegroundColor Cyan

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    Write-Error "csc.exe not found at $csc"
    exit 1
}

$resourcesDir = Join-Path $PSScriptRoot "..\..\resources"
if (-not (Test-Path $resourcesDir)) {
    New-Item -ItemType Directory -Path $resourcesDir | Out-Null
}

$outExe = Join-Path $resourcesDir "clipboard-helper.exe"
$srcFile = Join-Path $PSScriptRoot "Program.cs"

$args = @(
    "/nologo",
    "/optimize",
    "/target:exe",
    "/out:$outExe",
    $srcFile
)

& $csc $args

if ($LASTEXITCODE -eq 0) {
    $fileInfo = Get-Item $outExe
    Write-Host "[ClipboardHelper] Successfully built: $($fileInfo.FullName) ($($fileInfo.Length) bytes)" -ForegroundColor Green
} else {
    Write-Error "Compilation failed with exit code $LASTEXITCODE"
}
