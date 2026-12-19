# Desktop shell and platform notes

This scaffold uses Tauri 2. It keeps the UI in a small system webview and exposes native window controls directly. Its window API supports a frameless transparent window and an explicit `alwaysOnBottom` setting, which Electron does not expose as a standard cross-platform BrowserWindow setting.

## Current development platform: Windows

The development host reports Windows version `10.0.26300` (registry product name: Windows 10 Enterprise). Its exact feature channel was not verified.

- The widget window is frameless and transparent, requests Acrylic and Blur native effects, and uses a CSS glass fallback.
- Acrylic/Blur are OS backdrop effects on supported Windows versions. They can vary with Windows version, system settings, and graphics support. Tauri documents Acrylic for Windows 10/11 and Blur for Windows 7/10/11 22H1; Acrylic has documented resize/drag performance issues on some versions. Mica is supported on Windows 11, but it is a system-tinted material rather than a blurred view of the desktop.
- `alwaysOnBottom` asks the window manager to keep the window below ordinary windows. Desktop-shell surfaces, virtual desktop changes, and other always-on-top/bottom windows can affect stacking; it does not attach the widget as an Explorer-owned desktop child or guarantee its position relative to desktop icons.
- “Desktop layer” here means behind regular application windows; it does not promise drawing above or interaction with desktop icons.

## Other operating systems

- macOS supports transparent frameless windows and native visual effect materials. Tauri exposes Liquid Glass effects on macOS 26+, with older materials available on earlier releases. Window stacking and Spaces behavior are managed by AppKit; the Windows-style always-bottom behavior is not a universal guarantee.
- Linux Tauri documents native window effects as unsupported. Transparency depends on the compositor, and stacking behavior depends on the window manager/compositor. A CSS translucent panel remains as a fallback.

No radar, data sources, or stats are implemented in this placeholder.
