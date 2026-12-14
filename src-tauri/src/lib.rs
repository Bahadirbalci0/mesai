pub mod commands;
pub mod db;
pub mod dedup;
pub mod events;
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
            let ingestor = Arc::new(Mutex::new(ingest::Ingestor::new(db)));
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
        .invoke_handler(tauri::generate_handler![commands::get_debug_snapshot])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
