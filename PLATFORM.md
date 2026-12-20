# Desktop shell and platform notes

This scaffold uses Tauri 2. It keeps the UI in a system webview and exposes native window controls directly. Tauri fits this widget because it can host a frameless transparent window and integrate with a desktop-layer plugin without shipping Electron's bundled Chromium runtime.

## Current development platform: Windows

The development host reports Windows version `10.0.26300` (registry product name: Windows 10 Enterprise). Its exact feature channel was not verified.

- The widget window is frameless and transparent, requests Acrylic and Blur native effects, and uses a CSS glass fallback.
- Acrylic and Blur are OS backdrop effects on supported Windows versions. Results can vary with Windows version, system settings, and graphics support. Tauri documents Acrylic for Windows 10/11 and Blur for Windows 7/10/11 22H1; Acrylic has documented resize/drag performance issues on some versions. Mica is supported on Windows 11, but it is system-tinted rather than a blurred view of the desktop.
- `tauri-plugin-wallpaper` attaches the window to the Windows desktop layer (WorkerW/Progman), between the wallpaper and desktop icons. This keeps it visible on the desktop and below normal windows. The plugin handles reattachment after Explorer restarts.
- Desktop attachment uses Windows shell internals, so Explorer or shell updates can change its behavior. It is enabled for Windows only in this app.
- Runtime checked on the development host: the widget appears over the wallpaper, below desktop icons, and behind ordinary application windows.
- Input forwarding is not enabled in this placeholder, so desktop icons cannot be used through the widget.

## Other operating systems

The wallpaper plugin supports desktop attachment on macOS and Linux X11, but this scaffold only enables attachment on Windows. macOS supports native visual effect materials through Tauri. Linux Tauri documents native window effects as unsupported, and Linux Wayland does not provide the X11 desktop-layer mechanism used by the plugin. On those builds, this scaffold shows a normal transparent window with CSS styling instead of claiming desktop-layer placement.

No radar, data sources, or stats are implemented in this placeholder.
