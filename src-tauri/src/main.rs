#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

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
fn move_desktop_widget(window: tauri::WebviewWindow, dx: f64, dy: f64) -> Result<(), String> {
    use std::ffi::c_void;

    #[repr(C)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }
    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }
    type Hwnd = *mut c_void;
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetWindowRect(window: Hwnd, rect: *mut Rect) -> i32;
        fn GetParent(window: Hwnd) -> Hwnd;
        fn ScreenToClient(window: Hwnd, point: *mut Point) -> i32;
        fn SetWindowPos(
            window: Hwnd,
            after: Hwnd,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            flags: u32,
        ) -> i32;
    }

    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    // Desktop-layer windows are child windows. Move in their parent's coordinates.
    unsafe {
        let mut bounds = std::mem::MaybeUninit::<Rect>::uninit();
        if GetWindowRect(hwnd, bounds.as_mut_ptr()) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let bounds = bounds.assume_init();
        let mut point = Point {
            x: bounds.left.saturating_add((dx * scale).round() as i32),
            y: bounds.top.saturating_add((dy * scale).round() as i32),
        };
        let parent = GetParent(hwnd);
        if !parent.is_null() && ScreenToClient(parent, &mut point) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        const KEEP_SIZE_ORDER_AND_FOCUS: u32 = 0x0001 | 0x0004 | 0x0010;
        if SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            point.x,
            point.y,
            0,
            0,
            KEEP_SIZE_ORDER_AND_FOCUS,
        ) == 0
        {
            return Err(std::io::Error::last_os_error().to_string());
        }
    }
    Ok(())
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
        .filter(|side| side.is_finite() && *side >= 420.0);
    let side = saved.unwrap_or_else(|| {
        ((display.width * display.height).sqrt() / 4.0)
            .round()
            .max(420.0)
    });
    let fitted = side.min(work_area.width).min(work_area.height);
    window.set_size(tauri::LogicalSize::new(fitted, fitted))?;
    if saved.is_none() {
        if let Some(parent) = path.parent() {
            if let Err(error) = std::fs::create_dir_all(parent)
                .and_then(|()| std::fs::write(&path, side.to_string()))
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
        move_desktop_widget
    ]);
    #[cfg(not(target_os = "windows"))]
    let builder = builder.invoke_handler(tauri::generate_handler![desktop_is_foreground]);
    builder
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .expect("main widget window should exist");
            size_widget(&window)?;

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
