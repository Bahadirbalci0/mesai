//! Tauri invoke commands.

use crate::AppState;
use crate::db::{ProjectRow, SessionRow, TokenRow, local_day};
use crate::events::AgentEvent;
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugSnapshot {
    pub projects: Vec<ProjectRow>,
    pub active_sessions: Vec<SessionRow>,
    pub recent_events: Vec<AgentEvent>,
    pub today_tokens: Vec<TokenRow>,
    pub today: String,
    pub backfill_done: bool,
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Sessions count as active for 30 min after their last event (ghost cleanup threshold, §5.7.3).
pub const ACTIVE_WINDOW_MS: i64 = 30 * 60_000;

#[tauri::command]
pub fn get_debug_snapshot(state: tauri::State<'_, AppState>) -> Result<DebugSnapshot, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    let now = now_ms();
    let today = local_day(now);
    Ok(DebugSnapshot {
        projects: ing.db.projects().map_err(|e| e.to_string())?,
        active_sessions: ing
            .db
            .active_sessions(now - ACTIVE_WINDOW_MS)
            .map_err(|e| e.to_string())?,
        recent_events: ing.db.recent_events(50).map_err(|e| e.to_string())?,
        today_tokens: ing.db.tokens(Some(&today)).map_err(|e| e.to_string())?,
        today,
        backfill_done: state
            .backfill_done
            .load(std::sync::atomic::Ordering::SeqCst),
    })
}

#[tauri::command]
pub fn hooks_status(
    state: tauri::State<'_, AppState>,
) -> Result<crate::hooks_ops::HookStatus, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    Ok(crate::hooks_ops::status(&ing.db))
}

#[tauri::command]
pub fn hooks_preview(
    state: tauri::State<'_, AppState>,
    install: bool,
) -> Result<crate::hooks_installer::Preview, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::hooks_ops::preview(&ing.db, install)
}

/// Writes ~/.claude/settings.json. The UI only calls this after the user saw the preview.
#[tauri::command]
pub fn hooks_apply(state: tauri::State<'_, AppState>, install: bool) -> Result<String, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::hooks_ops::apply(&ing.db, install)
}

#[tauri::command]
pub fn hooks_set_auto(state: tauri::State<'_, AppState>, on: bool) -> Result<(), String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::hooks_ops::set_auto(&ing.db, on)
}
