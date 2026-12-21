#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
fn desktop_is_foreground() -> bool {
    #[cfg(target_os = "windows")]
    unsafe {
        use std::ffi::c_void;

        #[link(name = "user32")]
        unsafe extern "system" {
            fn GetForegroundWindow() -> *mut c_void;
            fn GetClassNameW(hwnd: *mut c_void, class_name: *mut u16, max_count: i32) -> i32;
        }

        let foreground = GetForegroundWindow();
        if foreground.is_null() {
            return false;
        }
        let mut class_name = [0u16; 128];
        let length = GetClassNameW(foreground, class_name.as_mut_ptr(), class_name.len() as i32);
        let class_name = String::from_utf16_lossy(&class_name[..length.max(0) as usize]);
        matches!(class_name.as_str(), "Progman" | "WorkerW" | "SHELLDLL_DefView")
    }

    #[cfg(not(target_os = "windows"))]
    true
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_wallpaper::init())
        .invoke_handler(tauri::generate_handler![desktop_is_foreground])
        .setup(|app| {
            use tauri::Manager;

            #[cfg(target_os = "windows")]
            {
                use tauri_plugin_wallpaper::WallpaperExt;

                let window = app
                    .get_webview_window("main")
                    .expect("main widget window should exist");
                app.wallpaper().attach_window(&window)?;
                window.show()?;
            }

            #[cfg(not(target_os = "windows"))]
            if let Some(window) = app.get_webview_window("main") {
                window.show()?;
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run Radar Stats widget");
}
