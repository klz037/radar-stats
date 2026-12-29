# Desktop shell and platform notes

This scaffold uses Tauri 2. It keeps the UI in a system webview and exposes native window controls directly. Tauri fits this widget because it can host a frameless transparent window and integrate with a desktop-layer plugin without shipping Electron's bundled Chromium runtime.

## Current development platform: Windows

The development host reports Windows version `10.0.26300` (registry product name: Windows 10 Enterprise). Its exact feature channel was not verified.

- The widget window is frameless and transparent. A dark gradient backs the radar. The detail control panel uses local WebView blur with an opaque fallback for Reduce Transparency.
- `tauri-plugin-wallpaper` attaches the window to the Windows desktop layer (WorkerW/Progman), between the wallpaper and desktop icons. This keeps it visible on the desktop and below normal windows. The plugin handles reattachment after Explorer restarts.
- Desktop attachment uses Windows shell internals, so Explorer or shell updates can change its behavior. It is enabled for Windows only in this app.
- Runtime checked on the development host: the widget appears over the wallpaper, below desktop icons, and behind ordinary application windows.
- The desktop plugin forwards pointer and keyboard input to the widget.

## Other operating systems

The wallpaper plugin supports desktop attachment on macOS and Linux X11, but this scaffold only enables attachment on Windows. macOS supports native visual effect materials through Tauri. Linux Tauri documents native window effects as unsupported, and Linux Wayland does not provide the X11 desktop-layer mechanism used by the plugin. On those builds, this scaffold shows a normal transparent window with CSS styling instead of claiming desktop-layer placement.

The radar currently displays labeled sample data, including simulated history and activity.
