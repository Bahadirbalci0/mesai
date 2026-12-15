//! Tray icon (§10), mini always-on-top window (§5.7.2), global shortcut, close-to-tray.
use crate::AppState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const MINI: &str = "mini";
const MINI_W: f64 = 360.0;
const MINI_H: f64 = 220.0;

fn setting(app: &AppHandle, key: &str) -> Option<String> {
    app.try_state::<AppState>()?
        .ingestor
        .lock()
        .ok()?
        .db
        .get_setting(key)
}

fn set_setting(app: &AppHandle, key: &str, value: &str) {
    if let Some(st) = app.try_state::<AppState>()
        && let Ok(g) = st.ingestor.lock()
    {
        let _ = g.db.set_setting(key, value);
    }
}

pub fn quiet_start() -> bool {
    std::env::var("AJAN_OFISI_QUIET").is_ok_and(|v| v == "1")
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
            let _ = w.hide();
        } else {
            show_main(app);
        }
    }
}

/// Open the mini window, or close it if it is open. Geometry is remembered in settings.
pub fn toggle_mini(app: &AppHandle) -> tauri::Result<bool> {
    if let Some(w) = app.get_webview_window(MINI) {
        w.close()?;
        set_setting(app, "ui_mini_open", "0");
        return Ok(false);
    }
    let geom: Option<[f64; 4]> = setting(app, "ui_mini_geom").and_then(|s| {
        let v: Vec<f64> = s.split(',').filter_map(|x| x.parse().ok()).collect();
        (v.len() == 4).then(|| [v[0], v[1], v[2], v[3]])
    });
    let mut b = WebviewWindowBuilder::new(app, MINI, WebviewUrl::App("index.html#mini".into()))
        .title("Ajan Ofisi — mini")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .transparent(true)
        .resizable(true)
        .min_inner_size(200.0, 120.0);
    b = match geom {
        Some([x, y, w, h]) => b.position(x, y).inner_size(w, h),
        None => b.inner_size(MINI_W, MINI_H),
    };
    let w = b.build()?;
    set_setting(app, "ui_mini_open", "1");
    let h = app.clone();
    let win = w.clone();
    w.on_window_event(move |ev| {
        if matches!(ev, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
            let sf = win.scale_factor().unwrap_or(1.0);
            if let (Ok(p), Ok(s)) = (win.outer_position(), win.inner_size()) {
                let p = p.to_logical::<f64>(sf);
                let s = s.to_logical::<f64>(sf);
                set_setting(
                    &h,
                    "ui_mini_geom",
                    &format!("{},{},{},{}", p.x, p.y, s.width, s.height),
                );
            }
        }
    });
    Ok(true)
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let show = MenuItem::with_id(handle, "toggle", "Göster / Gizle", true, None::<&str>)?;
    let mini = MenuItem::with_id(
        handle,
        "mini",
        "Mini pencere (Ctrl+Alt+O)",
        true,
        None::<&str>,
    )?;
    let waiting = MenuItem::with_id(handle, "waiting", "Onay bekleyenler", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(handle)?;
    let quit = MenuItem::with_id(handle, "quit", "Çıkış", true, None::<&str>)?;
    let menu = Menu::with_items(handle, &[&show, &mini, &waiting, &sep, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main-tray")
        .tooltip("Ajan Ofisi")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "toggle" => toggle_main(app),
            "mini" => {
                let _ = toggle_mini(app);
            }
            "waiting" => {
                show_main(app);
                let _ = app.emit("open-waiting", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = ev
            {
                toggle_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    // closing the main window hides it to the tray; "Çıkış" really quits
    if let Some(main) = app.get_webview_window("main") {
        let m = main.clone();
        main.on_window_event(move |ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = m.hide();
            }
        });
    }

    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::{
            Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
        };
        let sc = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyO);
        handle.plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, s, ev| {
                    if s == &sc && ev.state() == ShortcutState::Pressed {
                        let _ = toggle_mini(app);
                    }
                })
                .build(),
        )?;
        if let Err(e) = handle.global_shortcut().register(sc) {
            eprintln!("Ctrl+Alt+O kaydedilemedi: {e}");
        }
    }

    // AJAN_OFISI_QUIET=1: start in the tray only (development restarts must not pop windows
    // over the user's work). The main window is created hidden (tauri.conf.json).
    if !quiet_start() {
        if let Some(w) = handle.get_webview_window("main") {
            let _ = w.show();
        }
        if setting(handle, "ui_mini_open").as_deref() == Some("1") {
            let _ = toggle_mini(handle);
        }
    }
    Ok(())
}

// async: creating a window from a synchronous command deadlocks on Windows
#[tauri::command]
pub async fn mini_toggle(app: AppHandle) -> Result<bool, String> {
    toggle_mini(&app).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn main_show(app: AppHandle) {
    show_main(&app);
}

/// Exit for real (tray "Çıkış" equivalent), used by the UI.
#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}
