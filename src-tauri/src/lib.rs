pub mod commands;
pub mod db;
pub mod dedup;
pub mod events;
pub mod hook_normalize;
pub mod hook_server;
pub mod hooks_installer;
pub mod hooks_ops;
pub mod ingest;
pub mod projects;
pub mod transcript;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

pub struct AppState {
    pub ingestor: Arc<Mutex<ingest::Ingestor>>,
    pub backfill_done: Arc<AtomicBool>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db = db::Db::open(&data_dir.join("ajan-ofisi.db"))?;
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
            if hook_rx.is_some() {
                if let Some(r) = hooks_ops::on_startup(&db) {
                    eprintln!("auto hook install: {r:?}");
                }
            }
            let ingestor = Arc::new(Mutex::new(ingest::Ingestor::new(db)));
            if let Some(mut rx) = hook_rx.take() {
                let ing = ingestor.clone();
                let h = app.handle().clone();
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
                            let _ = h.emit("agent-events", vec![e]);
                        }
                    }
                });
            }
            let backfill_done = Arc::new(AtomicBool::new(false));
            app.manage(AppState {
                ingestor: ingestor.clone(),
                backfill_done: backfill_done.clone(),
            });

            let handle = app.handle().clone();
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
                let h2 = handle.clone();
                transcript::watcher::spawn(
                    root,
                    ingestor,
                    Arc::new(move |evs| {
                        let _ = h2.emit("agent-events", evs);
                    }),
                );
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_debug_snapshot,
            commands::hooks_status,
            commands::hooks_preview,
            commands::hooks_apply,
            commands::hooks_set_auto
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
                }
            }
        });
}
