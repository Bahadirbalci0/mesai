//! Incremental transcript watcher: notify events + a slow polling fallback.

use crate::events::AgentEvent;
use crate::ingest::Ingestor;
use notify::{RecursiveMode, Watcher};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

pub type Emit = Arc<dyn Fn(Vec<AgentEvent>) + Send + Sync>;

/// Spawn the watcher thread. Returns immediately.
pub fn spawn(root: PathBuf, ingestor: Arc<Mutex<Ingestor>>, emit: Emit) {
    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel::<PathBuf>();
        let tx2 = tx.clone();
        let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(ev) = res {
                for p in ev.paths {
                    if p.extension().and_then(|e| e.to_str()) == Some("jsonl") {
                        let _ = tx2.send(p);
                    }
                }
            }
        });
        let _watcher = match watcher {
            Ok(mut w) => {
                let _ = std::fs::create_dir_all(&root);
                if let Err(e) = w.watch(&root, RecursiveMode::Recursive) {
                    eprintln!("transcript watch failed: {e}");
                }
                Some(w)
            }
            Err(e) => {
                eprintln!("watcher unavailable, polling only: {e}");
                None
            }
        };

        let mut pending: HashSet<PathBuf> = HashSet::new();
        let mut last_poll = Instant::now();
        loop {
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(p) => {
                    pending.insert(p);
                    // small debounce: gather bursts
                    while let Ok(p) = rx.recv_timeout(Duration::from_millis(60)) {
                        pending.insert(p);
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
            if last_poll.elapsed() > Duration::from_secs(3) {
                last_poll = Instant::now();
                pending.extend(recently_modified(&root, Duration::from_secs(120)));
            }
            if pending.is_empty() {
                continue;
            }
            let mut out = Vec::new();
            if let Ok(mut ing) = ingestor.lock() {
                for p in pending.drain() {
                    if let Ok(evs) = ing.ingest_file(&p, 0) {
                        out.extend(evs);
                    }
                }
            }
            if !out.is_empty() {
                out.sort_by_key(|e| e.ts);
                emit(out);
            }
        }
        drop(tx);
    });
}

fn recently_modified(root: &Path, within: Duration) -> Vec<PathBuf> {
    let now = SystemTime::now();
    super::discover(root)
        .into_iter()
        .filter(|p| {
            std::fs::metadata(p)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|m| now.duration_since(m).ok())
                .is_some_and(|d| d <= within)
        })
        .collect()
}
