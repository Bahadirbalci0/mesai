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
    let msg = crate::hooks_ops::apply(&ing.db, install)?;
    crate::hooks_ops::note_user_choice(&ing.db, install)?;
    Ok(msg)
}

#[tauri::command]
pub fn hooks_set_auto(state: tauri::State<'_, AppState>, on: bool) -> Result<(), String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::hooks_ops::set_auto(&ing.db, on)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubagentRow {
    pub agent_id: String,
    pub agent_type: String,
    pub last_ts: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetail {
    pub session: Option<SessionRow>,
    pub events: Vec<AgentEvent>,
    /// input, output, cacheCreate, cacheRead, messages
    pub tokens: [i64; 5],
    pub subagents: Vec<SubagentRow>,
}

#[tauri::command]
pub fn session_detail(
    state: tauri::State<'_, AppState>,
    session_id: String,
) -> Result<SessionDetail, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    let db = &ing.db;
    let e = |x: rusqlite::Error| x.to_string();
    Ok(SessionDetail {
        session: db.session(&session_id).map_err(e)?,
        events: db.session_events(&session_id, 20).map_err(e)?,
        tokens: db.session_tokens(&session_id).map_err(e)?,
        subagents: db
            .session_subagents(&session_id)
            .map_err(e)?
            .into_iter()
            .map(|(agent_id, agent_type, last_ts)| SubagentRow {
                agent_id,
                agent_type,
                last_ts,
            })
            .collect(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomDetail {
    pub project: Option<ProjectRow>,
    pub today: Option<TokenRow>,
    pub top_tools: Vec<(String, i64)>,
    /// Last 7 days, oldest first: (day, total tokens)
    pub week: Vec<(String, i64)>,
}

#[tauri::command]
pub fn room_detail(
    state: tauri::State<'_, AppState>,
    project_id: String,
) -> Result<RoomDetail, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    let db = &ing.db;
    let e = |x: rusqlite::Error| x.to_string();
    let now = now_ms();
    let days: Vec<String> = (0..7)
        .rev()
        .map(|i| local_day(now - i * 86_400_000))
        .collect();
    let totals = db.daily_tokens(&project_id, &days).map_err(e)?;
    Ok(RoomDetail {
        project: db
            .projects()
            .map_err(e)?
            .into_iter()
            .find(|p| p.id == project_id),
        today: db
            .tokens(Some(&local_day(now)))
            .map_err(e)?
            .into_iter()
            .find(|t| t.project_id == project_id),
        top_tools: db.top_tools(&project_id, now - 7 * 86_400_000).map_err(e)?,
        week: days.into_iter().zip(totals).collect(),
    })
}

/// Token & usage panel (§8) over the last `days` local days (1, 7 or 30).
#[tauri::command]
pub fn usage_report(
    state: tauri::State<'_, AppState>,
    days: usize,
) -> Result<crate::usage::UsageReport, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::usage::report(&ing.db, days, chrono::Utc::now().timestamp_millis())
        .map_err(|e| e.to_string())
}

/// Context bin fill (§5.7.6) for the given sessions.
#[tauri::command]
pub fn context_fill(
    state: tauri::State<'_, AppState>,
    session_ids: Vec<String>,
) -> Result<Vec<crate::usage::ContextFill>, String> {
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    crate::usage::context_fill(&ing.db, &session_ids).map_err(|e| e.to_string())
}

/// Token savings hints for one session. Async: a long transcript must not block the window.
#[tauri::command(async)]
pub fn session_waste(
    state: tauri::State<'_, AppState>,
    session_id: String,
) -> Result<Option<crate::waste::WasteReport>, String> {
    let path = {
        let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
        ing.db
            .transcript_path(&session_id)
            .map_err(|e| e.to_string())?
    };
    path.map(|p| crate::waste::scan_cached(std::path::Path::new(&p)).map_err(|e| e.to_string()))
        .transpose()
}

/// Bring the session's terminal window to the front.
#[tauri::command(async)]
pub fn session_terminal(session_id: String) -> crate::terminal::Outcome {
    crate::terminal::show(&session_id)
}

/// Name other sessions use to message this one; None when it is closed or has no name.
#[tauri::command(async)]
pub fn session_name(session_id: String) -> Option<String> {
    crate::terminal::open_name(&session_id)
}

fn pref_key_ok(key: &str) -> bool {
    [
        "ui_", "notify_", "ctx_", "cost_", "gazette_", "wd_", "archive_", "privacy_", "room_",
    ]
    .iter()
    .any(|p| key.starts_with(p))
}

/// UI preferences shared by both windows (`ui_*`, `notify_*`, `ctx_*`, `cost_*` keys).
#[tauri::command]
pub fn pref_get(state: tauri::State<'_, AppState>, key: String) -> Result<Option<String>, String> {
    if !pref_key_ok(&key) {
        return Err("izin verilmeyen anahtar".into());
    }
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    Ok(ing.db.get_setting(&key))
}

#[tauri::command]
pub fn pref_set(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    if !pref_key_ok(&key) {
        return Err("izin verilmeyen anahtar".into());
    }
    let ing = state.ingestor.lock().map_err(|e| e.to_string())?;
    ing.db
        .set_setting(&key, &value)
        .map_err(|e| e.to_string())?;
    if key.starts_with("wd_") {
        let th = crate::watchdog::Thresholds::from_settings(|k| ing.db.get_setting(k));
        drop(ing); // never hold the ingestor while taking the watchdog lock
        if let Ok(mut wd) = state.hub.watchdog.lock() {
            wd.set_thresholds(th);
        }
    } else if key == crate::i18n::KEY {
        drop(ing);
        crate::i18n::set(Some(&value));
        crate::windows::relabel_tray(&app);
    }
    Ok(())
}

/// Start with Windows (login item, starts in the tray).
#[tauri::command]
pub fn autostart_get(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn autostart_set(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let m = app.autolaunch();
    if on { m.enable() } else { m.disable() }.map_err(|e| e.to_string())
}

/// Current phase + git boards of every visible room (§5.7.4–5.7.5).
#[tauri::command]
pub fn boards_get(state: tauri::State<'_, AppState>) -> Vec<crate::boards::Board> {
    state
        .boards
        .boards
        .lock()
        .map(|b| b.values().cloned().collect())
        .unwrap_or_default()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GazettePage {
    pub issue: Option<crate::gazette::Issue>,
    /// Every day with a stored issue, oldest first (archive arrows).
    pub days: Vec<String>,
}

fn gazette_page(state: &AppState, day: &str) -> GazettePage {
    match crate::db::Db::open(&state.db_path) {
        Ok(db) => GazettePage {
            issue: crate::gazette::load(&db, day),
            days: db.gazette_days().unwrap_or_default(),
        },
        Err(_) => GazettePage {
            issue: None,
            days: vec![],
        },
    }
}

/// "Şimdi bas": (re)print today's issue now.
#[tauri::command]
pub async fn gazette_print(state: tauri::State<'_, AppState>) -> Result<GazettePage, String> {
    let day = crate::db::local_day(now_ms());
    let path = state.db_path.clone();
    let d = day.clone();
    tauri::async_runtime::spawn_blocking(move || crate::gazette::print(&path, &d))
        .await
        .map_err(|e| e.to_string())?;
    Ok(gazette_page(&state, &day))
}

/// Stored issue of a day ("" = today). Opening the gazette counts for "Gazete Okuru".
#[tauri::command]
pub fn gazette_get(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    day: String,
) -> GazettePage {
    let now = now_ms();
    let today = crate::db::local_day(now);
    crate::achievements::with(&app, |a| a.gazette_opened(&today, now));
    let day = if day.is_empty() {
        crate::db::local_day(now_ms())
    } else {
        day
    };
    gazette_page(&state, &day)
}

/// XP, levels and badges (§5.7.10).
#[tauri::command]
pub fn achievements_get(
    st: tauri::State<'_, crate::achievements::AchState>,
) -> Option<crate::achievements::Snapshot> {
    st.0.lock().ok().map(|e| e.snapshot())
}

#[tauri::command]
pub fn achievements_reset(app: tauri::AppHandle) {
    crate::achievements::with(&app, |a| {
        a.reset();
        crate::achievements::Outcome {
            awards: vec![],
            xp_changed: true,
        }
    });
}

/// The cat was petted (counts for "Kedi Dostu").
#[tauri::command]
pub fn cat_pet(app: tauri::AppHandle) {
    crate::achievements::with(&app, |a| a.pet(now_ms()));
}

fn sounds_dir(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    app.path().app_data_dir().ok().map(|d| d.join("sounds"))
}

/// User sound packs (§5.7.11).
#[tauri::command]
pub fn sound_packs_list(app: tauri::AppHandle) -> Vec<crate::sounds::Pack> {
    sounds_dir(&app)
        .map(|d| crate::sounds::list(&d))
        .unwrap_or_default()
}

#[tauri::command]
pub fn sound_pack_add(
    app: tauri::AppHandle,
    name: String,
    files: Vec<crate::sounds::InFile>,
) -> Result<usize, String> {
    let dir =
        sounds_dir(&app).ok_or_else(|| crate::i18n::pick("veri klasörü yok", "no data folder"))?;
    crate::sounds::add(&dir, &name, &files)
}

/// "Ajanlar" panel: every installed subagent with what it does and how often it ran (30 days).
#[tauri::command]
pub async fn agents_list(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<crate::agents::AgentInfo>, String> {
    let db_path = state.db_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let claude = dirs::home_dir()
            .ok_or_else(|| crate::i18n::pick("ev klasörü bulunamadı", "home folder not found"))?
            .join(".claude");
        let projects: Vec<(String, String)> = crate::db::Db::open(&db_path)
            .and_then(|db| db.projects())
            .map(|ps| ps.into_iter().map(|p| (p.name, p.root)).collect())
            .unwrap_or_default();
        let since = now_ms() - 30 * 86_400_000;
        let usage = crate::transcript::projects_dir()
            .map(|r| crate::agents::usage_from_transcripts(&r, since))
            .unwrap_or_default();
        Ok(crate::agents::list(&claude, &projects, usage))
    })
    .await
    .map_err(|e| e.to_string())?
}
