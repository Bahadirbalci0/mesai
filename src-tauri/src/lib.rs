pub mod achievements;
pub mod agents;
pub mod boards;
pub mod commands;
pub mod db;
pub mod dedup;
pub mod events;
pub mod gazette;
pub mod gitinfo;
pub mod history;
pub mod hook_normalize;
pub mod hook_server;
pub mod hooks_installer;
pub mod hooks_ops;
pub mod i18n;
pub mod ingest;
pub mod live;
pub mod progress;
pub mod projects;
pub mod sounds;
pub mod terminal;
pub mod transcript;
pub mod usage;
pub mod waste;
pub mod watchdog;
pub mod windows;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

pub struct AppState {
    pub ingestor: Arc<Mutex<ingest::Ingestor>>,
    pub backfill_done: Arc<AtomicBool>,
    /// For work that opens its own connection (gazette printing runs git).
    pub db_path: std::path::PathBuf,
    pub boards: Arc<boards::BoardsState>,
    /// Live hub (watchdog thresholds are reloaded from settings through it).
    pub hub: Arc<live::Hub>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // one Ajan Ofisi at a time: a second start (Start menu while it sits in the tray)
        // only shows the running one, so two processes never write the same database
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            windows::show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("ajan-ofisi.db");
            if let Some(bad) = db::repair_if_corrupt(&db_path) {
                eprintln!("veritabanı onarıldı; bozuk dosya: {}", bad.display());
            }
            let db = db::Db::open(&db_path)?;
            i18n::set(db.get_setting(i18n::KEY).as_deref());
            let mut hook_rx = None;
            let token = hooks_ops::ensure_token(&db);
            let preferred = hooks_ops::stored_port(&db);
            match hook_server::bind_first_free(preferred) {
                Some((listener, port)) => {
                    let _ = db.set_setting("hook_port", &port.to_string());
                    let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
                    let st = hook_server::ServerState {
                        token: Arc::new(token),
                        tx,
                    };
                    tauri::async_runtime::spawn(async move {
                        if let Err(e) = hook_server::serve(listener, st).await {
                            eprintln!("hook server stopped: {e}");
                        }
                    });
                    hook_rx = Some(rx);
                }
                None => eprintln!("no free port in 47821-47830; hooks disabled"),
            }
            if hook_rx.is_some()
                && let Some(r) = hooks_ops::on_startup(&db)
            {
                eprintln!("auto hook install: {r:?}");
            }
            // live event hub + stuck-agent watchdog, seeded with sessions that are still running
            let th = watchdog::Thresholds::from_settings(|k| db.get_setting(k));
            let mut wd = watchdog::Watchdog::new(th);
            let since = commands::now_ms() - commands::ACTIVE_WINDOW_MS;
            for s in db.active_sessions(since).unwrap_or_default() {
                wd.seed(&s.id, &s.project_id, &s.cwd, s.last_event_at);
            }
            let hub = live::Hub::new(app.handle().clone(), wd);
            for p in db.projects().unwrap_or_default() {
                hub.set_room_name(&p.id, &p.name);
            }
            hub.spawn_ticker();
            app.manage(achievements::AchState(Mutex::new(
                achievements::Engine::new(db::Db::open(&db_path)?),
            )));
            let boards_state = Arc::new(boards::BoardsState::default());
            if let Ok(mut g) = hub.boards.lock() {
                *g = Some(boards_state.clone());
            }
            boards::spawn(app.handle().clone(), db_path.clone(), boards_state.clone());
            let ingestor = Arc::new(Mutex::new(ingest::Ingestor::new(db)));
            if let Some(mut rx) = hook_rx.take() {
                let ing = ingestor.clone();
                let h = hub.clone();
                std::thread::spawn(move || {
                    while let Some((ts, v)) = rx.blocking_recv() {
                        let id = ulid::Ulid::generate().to_string();
                        let Some(e) = hook_normalize::normalize_hook(&v, ts, id) else {
                            continue;
                        };
                        let stored = ing
                            .lock()
                            .ok()
                            .and_then(|mut g| g.store_event(e).ok().flatten());
                        if let Some(e) = stored {
                            h.dispatch(vec![e]);
                        }
                    }
                });
            }
            let backfill_done = Arc::new(AtomicBool::new(false));
            gazette::spawn_scheduler(app.handle().clone(), db_path.clone(), backfill_done.clone());
            app.manage(AppState {
                ingestor: ingestor.clone(),
                backfill_done: backfill_done.clone(),
                db_path: db_path.clone(),
                boards: boards_state.clone(),
                hub: hub.clone(),
            });

            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![windows::AUTOSTART_ARG]),
            ))?;
            windows::setup(app)?;
            // every few minutes the write-ahead log goes into the main file (see Db::checkpoint)
            let ing_ck = ingestor.clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(300));
                    if let Ok(i) = ing_ck.lock() {
                        i.db.checkpoint();
                    }
                }
            });
            let handle = app.handle().clone();
            let hub2 = hub.clone();
            std::thread::spawn(move || {
                let Some(root) = transcript::projects_dir() else {
                    return;
                };
                let now = commands::now_ms();
                if let Ok(mut ing) = ingestor.lock() {
                    let _ = ing.db.prune_events(now - 30 * 24 * 3_600_000);
                    ing.backfill(&root, now - 24 * 3_600_000);
                }
                backfill_done.store(true, Ordering::SeqCst);
                let _ = handle.emit("data-ready", ());
                // XP and badges from everything before the app was installed (once)
                if let Some(st) = handle.try_state::<achievements::AchState>()
                    && history::rebuild_once(&st.0, &root)
                    && let Ok(e) = st.0.lock()
                {
                    let _ = handle.emit("xp-update", e.snapshot());
                }
                let h2 = hub2.clone();
                transcript::watcher::spawn(root, ingestor, Arc::new(move |evs| h2.dispatch(evs)));
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_debug_snapshot,
            commands::agents_list,
            commands::hooks_status,
            commands::hooks_preview,
            commands::hooks_apply,
            commands::hooks_set_auto,
            commands::session_detail,
            commands::room_detail,
            commands::usage_report,
            commands::context_fill,
            commands::session_waste,
            commands::session_terminal,
            commands::session_name,
            commands::boards_get,
            commands::gazette_print,
            commands::gazette_get,
            commands::achievements_get,
            commands::achievements_reset,
            commands::cat_pet,
            commands::sound_packs_list,
            commands::sound_pack_add,
            commands::pref_get,
            commands::pref_set,
            commands::autostart_get,
            commands::autostart_set,
            windows::mini_toggle,
            windows::main_show,
            windows::app_quit
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                // Own short-lived connection: never wait on the shared ingestor mutex here.
                eprintln!("exit: checking auto hook removal");
                let path = app
                    .path()
                    .app_data_dir()
                    .ok()
                    .map(|d| d.join("ajan-ofisi.db"));
                if let Some(db) = path.and_then(|p| db::Db::open(&p).ok()) {
                    if let Some(r) = hooks_ops::on_exit(&db) {
                        eprintln!("auto hook removal: {r:?}");
                    }
                    // leave the main file complete: the log is folded in before the app goes
                    db.checkpoint();
                }
            }
        });
}
