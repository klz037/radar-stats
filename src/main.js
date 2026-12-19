import { getCurrentWindow } from '@tauri-apps/api/window';

// The config requests the native effect. This call places the window behind
// normal windows and surfaces a platform error in the console when unsupported.
const widgetWindow = getCurrentWindow();
widgetWindow.setAlwaysOnBottom(true).catch((error) => {
  console.warn('Desktop-layer placement is unavailable:', error);
});
