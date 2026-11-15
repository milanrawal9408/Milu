# Milu — C++/WinRT Windows Media Bridge

This directory contains the reference C++/WinRT native implementation of the Milu Windows GSMTC Media Bridge.

## Prerequisites for Compiling C++/WinRT
- Microsoft Visual Studio 2022 (v143 toolset) or Visual Studio Build Tools
- Windows 10 SDK (10.0.19041.0 or newer)
- C++/WinRT component (included with modern Windows SDKs or NuGet package `Microsoft.Windows.CppWinRT`)

## Compiling with CMake
```cmd
mkdir build
cd build
cmake .. -A x64
cmake --build . --config Release
```

The compiled `media-bridge.exe` will be generated in `resources/media-bridge.exe`.
