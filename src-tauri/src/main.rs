#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_wallpaper::init())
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
