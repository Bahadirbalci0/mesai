//! One path for every live event (hooks, transcript watcher, watchdog): watchdog bookkeeping,
//! Windows notifications, then broadcast to all windows (main + mini).
use crate::events::{AgentEvent, Kind};
use crate::i18n::pick;
use crate::watchdog::{Alert, Watchdog};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

pub struct Hub {
    app: AppHandle,
    pub watchdog: Mutex<Watchdog>,
    /// project id → room name, for notification text
    names: Mutex<std::collections::HashMap<String, String>>,
    /// Git boards re-read when a git tool finishes (§5.7.5).
    pub boards: Mutex<Option<Arc<crate::boards::BoardsState>>>,
}

pub fn notifications_on(app: &AppHandle, key: &str) -> bool {
    notifications_on_default(app, key, true)
}

/// A notification toggle ("1" / "0") with its default when never set.
pub fn notifications_on_default(app: &AppHandle, key: &str, default: bool) -> bool {
    use tauri::Manager;
    let Some(st) = app.try_state::<crate::AppState>() else {
        return default;
    };
    st.ingestor
        .lock()
        .ok()
        .and_then(|g| g.db.get_setting(key))
        .map(|v| v != "0")
        .unwrap_or(default)
}

impl Hub {
    pub fn new(app: AppHandle, wd: Watchdog) -> Arc<Hub> {
        Arc::new(Hub {
            app,
            watchdog: Mutex::new(wd),
            names: Mutex::new(Default::default()),
            boards: Mutex::new(None),
        })
    }

    pub fn set_room_name(&self, project_id: &str, name: &str) {
        if let Ok(mut n) = self.names.lock() {
            n.insert(project_id.to_string(), name.to_string());
        }
    }

    fn room(&self, e_project: &str, cwd: &str) -> String {
        self.names
            .lock()
            .ok()
            .and_then(|n| n.get(e_project).cloned())
            .unwrap_or_else(|| {
                cwd.rsplit(['\\', '/'])
                    .find(|s| !s.is_empty())
                    .unwrap_or(e_project)
                    .to_string()
            })
    }

    pub fn dispatch(&self, evs: Vec<AgentEvent>) {
        if evs.is_empty() {
            return;
        }
        let mut alerts = vec![];
        if let Ok(mut wd) = self.watchdog.lock() {
            for e in &evs {
                alerts.extend(wd.observe(e));
            }
        }
        crate::achievements::with(&self.app, |a| a.observe_events(&evs));
        if let Some(b) = self.boards.lock().ok().and_then(|g| g.clone()) {
            for e in &evs {
                let git = e
                    .tool
                    .as_ref()
                    .is_some_and(|t| t.category == crate::events::ToolCategory::Git);
                if git && matches!(e.kind, Kind::ToolOk | Kind::ToolFail) {
                    b.request_git(&e.project_id);
                }
            }
        }
        for e in &evs {
            if e.kind == Kind::PermissionWait && notifications_on(&self.app, "notify_permission") {
                let what = e
                    .tool
                    .as_ref()
                    .map(|t| {
                        format!(
                            " — {}",
                            if t.summary.is_empty() {
                                &t.name
                            } else {
                                &t.summary
                            }
                        )
                    })
                    .unwrap_or_default();
                self.notify(
                    &format!(
                        "✋ {}: {}",
                        self.room(&e.project_id, &e.cwd),
                        pick("onay bekliyor", "needs approval")
                    ),
                    &format!(
                        "{}{what}",
                        pick(
                            "Claude Code izin istiyor",
                            "Claude Code asks for permission"
                        )
                    ),
                );
            }
        }
        for e in &evs {
            if e.kind == Kind::SessionEnd
                && e.agent_id.is_none()
                && notifications_on_default(&self.app, "notify_session_end", false)
            {
                self.notify(
                    &format!(
                        "✅ {}: {}",
                        self.room(&e.project_id, &e.cwd),
                        pick("oturum bitti", "session ended")
                    ),
                    pick(
                        "Claude Code oturumu kapandı.",
                        "The Claude Code session closed.",
                    ),
                );
            }
        }
        let _ = self.app.emit("agent-events", evs);
        self.send_alerts(alerts);
    }

    pub fn send_alerts(&self, alerts: Vec<Alert>) {
        if alerts.is_empty() {
            return;
        }
        for a in &alerts {
            if a.kind == "errors" && notifications_on(&self.app, "notify_errors") {
                self.notify(
                    &format!(
                        "⚠️ {}: {}",
                        self.room(&a.project_id, ""),
                        pick("hata serisi", "error streak")
                    ),
                    &a.text,
                );
            }
        }
        let _ = self.app.emit("agent-alerts", alerts);
    }

    fn notify(&self, title: &str, body: &str) {
        let _ = self
            .app
            .notification()
            .builder()
            .title(title)
            .body(body)
            .show();
    }

    /// Watchdog clock: every 10 s.
    pub fn spawn_ticker(self: &Arc<Self>) {
        let hub = self.clone();
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(std::time::Duration::from_secs(10));
                let now = crate::commands::now_ms();
                let (alerts, ghosts) = match hub.watchdog.lock() {
                    Ok(mut wd) => wd.tick(now),
                    Err(_) => continue,
                };
                hub.send_alerts(alerts);
                if !ghosts.is_empty() {
                    let _ = hub.app.emit("agent-events", ghosts);
                }
            }
        });
    }
}
