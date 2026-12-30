#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod health;
mod providers;
mod telemetry;

use std::{path::PathBuf, time::Duration};
use tauri::{Emitter, Manager, State};
use telemetry::{SharedStore, TelemetryStore, TelemetryView};

#[tauri::command]
async fn get_telemetry(state: State<'_, SharedStore>) -> Result<TelemetryView, String> {
    Ok(state.lock().await.view())
}

#[tauri::command]
async fn refresh_telemetry(
    app: tauri::AppHandle,
    state: State<'_, SharedStore>,
) -> Result<TelemetryView, String> {
    providers::refresh_all(&app, &state).await
}

#[tauri::command]
async fn log_physique_event(
    app: tauri::AppHandle,
    state: State<'_, SharedStore>,
    kind: String,
) -> Result<TelemetryView, String> {
    let view = state.lock().await.log_physique_event(&kind)?;
    app.emit("telemetry-updated", &view)
        .map_err(|error| format!("Could not emit telemetry update: {error}"))?;
    Ok(view)
}

#[tauri::command]
async fn log_paper_reading(
    app: tauri::AppHandle,
    state: State<'_, SharedStore>,
) -> Result<TelemetryView, String> {
    let view = state.lock().await.log_paper_reading()?;
    app.emit("telemetry-updated", &view)
        .map_err(|error| format!("Could not emit telemetry update: {error}"))?;
    Ok(view)
}

#[tauri::command]
async fn finish_book(
    app: tauri::AppHandle,
    state: State<'_, SharedStore>,
    next_title: String,
) -> Result<TelemetryView, String> {
    let view = state.lock().await.finish_book(&next_title)?;
    app.emit("telemetry-updated", &view)
        .map_err(|error| format!("Could not emit telemetry update: {error}"))?;
    Ok(view)
}

fn telemetry_directory(app: &tauri::AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    if let Some(app_data) = std::env::var_os("APPDATA") {
        return Ok(PathBuf::from(app_data).join("Radar Stats"));
    }
    Ok(app.path().app_config_dir()?.join("Radar Stats"))
}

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

        #[repr(C)]
        struct PowerStatus {
            ac_line: u8,
            battery_flag: u8,
            battery_percent: u8,
            saver: u8,
            battery_life: u32,
            full_life: u32,
        }
        #[link(name = "kernel32")]
        unsafe extern "system" {
            fn GetSystemPowerStatus(status: *mut PowerStatus) -> i32;
        }
        let mut status = std::mem::MaybeUninit::<PowerStatus>::uninit();
        if GetSystemPowerStatus(status.as_mut_ptr()) != 0 && status.assume_init().saver != 0 {
            return false;
        }

        let foreground = GetForegroundWindow();
        if foreground.is_null() {
            return false;
        }
        let mut class_name = [0u16; 128];
        let length = GetClassNameW(foreground, class_name.as_mut_ptr(), class_name.len() as i32);
        let class_name = String::from_utf16_lossy(&class_name[..length.max(0) as usize]);
        matches!(
            class_name.as_str(),
            "Progman" | "WorkerW" | "SHELLDLL_DefView"
        )
    }

    #[cfg(not(target_os = "windows"))]
    true
}

#[cfg(target_os = "windows")]
#[tauri::command]
fn move_desktop_widget(
    window: tauri::WebviewWindow,
    grab_x: i32,
    grab_y: i32,
) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
    let bounds = as_wallpaper::state(hwnd)
        .ok_or("Desktop widget is not managed by the wallpaper plugin")?
        .rect;
    // Forwarded webview events use widget-relative coordinates. Read the
    // physical cursor position so moving the widget cannot feed back into it.
    let cursor = window
        .cursor_position()
        .map_err(|error| error.to_string())?;
    let target = as_wallpaper::Rect {
        x: (cursor.x.round() as i32).saturating_sub(grab_x),
        y: (cursor.y.round() as i32).saturating_sub(grab_y),
        ..bounds
    };
    if target == bounds {
        return Ok(());
    }
    // The wallpaper plugin reconciles the window against its stored placement.
    as_wallpaper::set_placement(hwnd, as_wallpaper::Placement::Rect(target))
        .map_err(|error| error.to_string())
}

fn size_widget(window: &tauri::WebviewWindow) -> Result<(), Box<dyn std::error::Error>> {
    let Some(monitor) = window.primary_monitor()? else {
        return Ok(());
    };
    let scale = monitor.scale_factor();
    let display = monitor.size().to_logical::<f64>(scale);
    let work_area = monitor.work_area().size.to_logical::<f64>(scale);
    let path = window
        .app_handle()
        .path()
        .app_config_dir()?
        .join("layout-size.txt");
    let saved = std::fs::read_to_string(&path)
        .ok()
        .and_then(|value| value.trim().parse::<f64>().ok())
        .filter(|width| width.is_finite() && *width >= 420.0);
    let preferred_width = saved.unwrap_or_else(|| {
        ((display.width * display.height).sqrt() / 4.0)
            .round()
            .max(420.0)
    });
    // The existing layout-size value is the preferred width, including on older installs.
    let width = preferred_width.min(work_area.width).min(work_area.height);
    let height = (width * 1.25).round().min(work_area.height);
    window.set_size(tauri::LogicalSize::new(width, height))?;
    if saved.is_none() {
        if let Some(parent) = path.parent() {
            if let Err(error) = std::fs::create_dir_all(parent)
                .and_then(|()| std::fs::write(&path, preferred_width.to_string()))
            {
                eprintln!("Could not save the widget size: {error}");
            }
        }
    }
    Ok(())
}

fn main() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_wallpaper::init());
    #[cfg(target_os = "windows")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        desktop_is_foreground,
        move_desktop_widget,
        get_telemetry,
        refresh_telemetry,
        log_physique_event,
        log_paper_reading,
        finish_book
    ]);
    #[cfg(not(target_os = "windows"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        desktop_is_foreground,
        get_telemetry,
        refresh_telemetry,
        log_physique_event,
        log_paper_reading,
        finish_book
    ]);
    builder
        .setup(|app| {
            let store = std::sync::Arc::new(tokio::sync::Mutex::new(
                TelemetryStore::open(&telemetry_directory(app.handle())?)
                    .map_err(std::io::Error::other)?,
            ));
            let listener = health::bind().map_err(std::io::Error::other)?;
            app.manage(store.clone());

            let window = app
                .get_webview_window("main")
                .expect("main widget window should exist");
            size_widget(&window)?;

            let health_app = app.handle().clone();
            let health_store = store.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) = health::serve(listener, health_app, health_store).await {
                    eprintln!("{error}");
                }
            });

            let poll_app = app.handle().clone();
            let poll_store = store.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) = providers::refresh_if_stale(&poll_app, &poll_store).await {
                    eprintln!("Background provider refresh failed: {error}");
                }
                let mut interval = tokio::time::interval(Duration::from_secs(8 * 60 * 60));
                interval.tick().await;
                loop {
                    interval.tick().await;
                    if let Err(error) = providers::refresh_all(&poll_app, &poll_store).await {
                        eprintln!("Background provider refresh failed: {error}");
                    }
                }
            });

            let clock_app = app.handle().clone();
            let clock_store = store.clone();
            tauri::async_runtime::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_secs(60));
                interval.tick().await;
                loop {
                    interval.tick().await;
                    let result = clock_store.lock().await.update_clock();
                    match result {
                        Ok(view) => {
                            if let Err(error) = clock_app.emit("telemetry-updated", &view) {
                                eprintln!("Could not emit clock telemetry update: {error}");
                            }
                        }
                        Err(error) => eprintln!("Could not update telemetry clock: {error}"),
                    }
                }
            });

            #[cfg(target_os = "windows")]
            {
                use tauri_plugin_wallpaper::{AttachOptions, WallpaperExt};
                app.wallpaper().attach_window_with(
                    &window,
                    AttachOptions {
                        forward_mouse_input: true,
                        forward_keyboard_input: true,
                        ..AttachOptions::default()
                    },
                )?;
            }

            window.show()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run Radar Stats widget");
}
