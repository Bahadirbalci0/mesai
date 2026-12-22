//! Tray icon (§10), mini always-on-top window (§5.7.2), global shortcut, close-to-tray.
use crate::AppState;
use crate::i18n::pick;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

pub const MINI: &str = "mini";
// a 14×10 room is ~384×260 px at 1×; the mini window shows one whole room
const MINI_W: f64 = 420.0;
const MINI_H: f64 = 300.0;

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
        || std::env::args().any(|a| a == AUTOSTART_ARG)
}

/// Passed by the login item: start in the tray without showing a window.
pub const AUTOSTART_ARG: &str = "--autostart";

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        set_webview_visible(&w, true);
        let _ = w.emit("main-visibility", true);
    }
}

/// Hide the main window to the tray; the page stops drawing until it is shown again (§12).
fn hide_main(w: &tauri::WebviewWindow) {
    let _ = w.hide();
    set_webview_visible(w, false);
    let _ = w.emit("main-visibility", false);
}

/// Tell WebView2 itself whether it is visible. Hiding only the window keeps Chromium painting
/// and running timers at full rate; an invisible controller throttles them (idle CPU, §12).
pub fn set_webview_visible(w: &tauri::WebviewWindow, visible: bool) {
    #[cfg(windows)]
    let _ = w.with_webview(move |pw| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, ICoreWebView2_19,
        };
        use windows_core::Interface;
        let c = pw.controller();
        let _ = c.SetIsVisible(visible);
        // in the tray WebView2 may give memory back (§12 RAM budget)
        if let Ok(core) = c.CoreWebView2()
            && let Ok(w19) = core.cast::<ICoreWebView2_19>()
        {
            let _ = w19.SetMemoryUsageTargetLevel(if visible {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            });
        }
    });
    #[cfg(not(windows))]
    let _ = (w, visible);
}

fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
            hide_main(&w);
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
        .title("Mesai — mini")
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

fn tray_menu(handle: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let show = MenuItem::with_id(
        handle,
        "toggle",
        pick("Göster / Gizle", "Show / Hide"),
        true,
        None::<&str>,
    )?;
    let mini = MenuItem::with_id(
        handle,
        "mini",
        pick("Mini pencere (Ctrl+Alt+O)", "Mini window (Ctrl+Alt+O)"),
        true,
        None::<&str>,
    )?;
    let waiting = MenuItem::with_id(
        handle,
        "waiting",
        pick("Onay bekleyenler", "Waiting for approval"),
        true,
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(handle)?;
    let quit = MenuItem::with_id(handle, "quit", pick("Çıkış", "Quit"), true, None::<&str>)?;
    Menu::with_items(handle, &[&show, &mini, &waiting, &sep, &quit])
}

/// The language changed: rebuild the tray menu.
pub fn relabel_tray(app: &AppHandle) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("main-tray"), tray_menu(app)) {
        let _ = tray.set_menu(Some(menu));
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let menu = tray_menu(handle)?;
    let mut tray = TrayIconBuilder::with_id("main-tray")
        .tooltip("Mesai")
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
                hide_main(&m);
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
            let _ = w.emit("main-visibility", true);
        }
        if setting(handle, "ui_mini_open").as_deref() == Some("1") {
            let _ = toggle_mini(handle);
        }
    } else {
        if let Some(w) = handle.get_webview_window("main") {
            set_webview_visible(&w, false); // starts in the tray: no drawing until shown
        }
        if std::env::var("AJAN_OFISI_MINI").is_ok_and(|v| v == "1") {
            // measurement / QA: quiet start with only the mini window (§12 "mini açıkken")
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
