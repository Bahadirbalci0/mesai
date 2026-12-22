//! Hook install operations shared by the Tauri commands and the CLI.

use crate::db::Db;
use crate::hooks_installer::{self as hi, Preview};
use crate::i18n::{english, pick};
use serde::Serialize;
use std::path::PathBuf;

pub const APP_ID: &str = "com.bahadirbalci0.mesai";

pub fn db_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(APP_ID).join("ajan-ofisi.db"))
}

/// Token for the X-Ajan-Ofisi header; generated once and kept in the app DB.
pub fn ensure_token(db: &Db) -> String {
    let t = ensure_token_inner(db);
    #[cfg(not(windows))]
    hi::use_literal_token(&t);
    t
}

fn ensure_token_inner(db: &Db) -> String {
    if let Some(t) = db.get_setting("hook_token") {
        return t;
    }
    // a rebuilt or new database: keep the token Claude Code already sends, if there is one
    if let Some(t) = user_env_token().filter(|t| t.len() >= 32) {
        let _ = db.set_setting("hook_token", &t);
        return t;
    }
    let t = format!("{}{}", ulid::Ulid::generate(), ulid::Ulid::generate()).to_lowercase();
    let _ = db.set_setting("hook_token", &t);
    t
}

pub fn stored_port(db: &Db) -> Option<u16> {
    db.get_setting("hook_port").and_then(|p| p.parse().ok())
}

/// Value of the user environment variable as Windows stores it (not this process' copy).
pub fn user_env_token() -> Option<String> {
    #[cfg(windows)]
    {
        let out = std::process::Command::new("reg")
            .args(["query", "HKCU\\Environment", "/v", hi::TOKEN_ENV])
            .creation_flags_no_window()
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&out.stdout);
        text.lines()
            .find(|l| l.trim_start().starts_with(hi::TOKEN_ENV))
            .and_then(|l| l.split_whitespace().last())
            .map(str::to_string)
    }
    #[cfg(not(windows))]
    {
        std::env::var(hi::TOKEN_ENV).ok()
    }
}

pub fn set_user_env_token(token: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        let st = std::process::Command::new("setx")
            .args([hi::TOKEN_ENV, token])
            .creation_flags_no_window()
            .status()
            .map_err(|e| e.to_string())?;
        if !st.success() {
            return Err(pick("setx başarısız", "setx failed").into());
        }
    }
    #[cfg(not(windows))]
    let _ = token;
    Ok(())
}

trait NoWindow {
    fn creation_flags_no_window(&mut self) -> &mut Self;
}

impl NoWindow for std::process::Command {
    fn creation_flags_no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(0x0800_0000)
        }
        #[cfg(not(windows))]
        self
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HookStatus {
    pub settings_path: String,
    pub port: Option<u16>,
    pub installed_count: usize,
    pub expected_count: usize,
    pub installed_other_port: usize,
    pub token_env_ok: bool,
    pub last_hook_event_at: Option<i64>,
    pub auto: bool,
    pub auto_declined: bool,
    pub error: Option<String>,
}

pub fn status(db: &Db) -> HookStatus {
    let path = hi::settings_path().unwrap_or_default();
    let port = stored_port(db);
    let (mut installed, mut other, mut error) = (0, 0, None);
    match std::fs::read_to_string(&path).map(|t| hi::parse(&t)) {
        Ok(Ok(v)) => {
            installed = port.map(|p| hi::count_ours(&v, Some(p))).unwrap_or(0);
            other = hi::count_ours(&v, None) - installed;
        }
        Ok(Err(e)) => error = Some(e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => error = Some(e.to_string()),
    }
    let token = ensure_token(db);
    HookStatus {
        settings_path: path.to_string_lossy().into(),
        port,
        installed_count: installed,
        expected_count: crate::hook_normalize::HOOK_EVENTS.len(),
        installed_other_port: other,
        // outside Windows the token sits in the hook header itself (see hooks_installer)
        token_env_ok: cfg!(not(windows)) || user_env_token().as_deref() == Some(token.as_str()),
        last_hook_event_at: db
            .conn
            .query_row("SELECT MAX(ts) FROM events WHERE source='hook'", [], |r| {
                r.get(0)
            })
            .ok()
            .flatten(),
        auto: auto_enabled(db),
        auto_declined: auto_declined(db),
        error,
    }
}

pub fn preview(db: &Db, install: bool) -> Result<Preview, String> {
    let path = hi::settings_path()
        .ok_or_else(|| pick("ev klasörü bulunamadı", "home folder not found"))?;
    let port =
        if install {
            Some(stored_port(db).ok_or_else(|| {
                pick("hook sunucusu çalışmıyor", "the hook server is not running")
            })?)
        } else {
            None
        };
    hi::preview(&path, port)
}

pub fn apply(db: &Db, install: bool) -> Result<String, String> {
    let path = hi::settings_path()
        .ok_or_else(|| pick("ev klasörü bulunamadı", "home folder not found"))?;
    let port =
        if install {
            Some(stored_port(db).ok_or_else(|| {
                pick("hook sunucusu çalışmıyor", "the hook server is not running")
            })?)
        } else {
            None
        };
    if install {
        let token = ensure_token(db);
        if user_env_token().as_deref() != Some(token.as_str()) {
            set_user_env_token(&token)?;
        }
    }
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let backup = hi::apply(&path, port, &stamp)?;
    if let Some(dir) = path.parent() {
        prune_backups(dir, BACKUPS_KEPT);
    }
    let b = backup
        .map(|b| format!(" {}: {}", pick("Yedek", "Backup"), b.display()))
        .unwrap_or_default();
    Ok(match (install, english()) {
        (true, false) => format!(
            "Hook'lar kuruldu.{b} Açık Claude Code oturumlarını yeniden başlatman gerekebilir."
        ),
        (true, true) => {
            format!("Hooks installed.{b} You may need to restart open Claude Code sessions.")
        }
        (false, false) => format!("Hook'lar kaldırıldı.{b}"),
        (false, true) => format!("Hooks removed.{b}"),
    })
}

/// "Remove hooks when the app closes, re-add on start". Turned on when the user approves the
/// installation (the preview says so); before that the app never touches settings.json.
/// Reason: on this Windows a connect to a closed loopback port takes ~2 s, so hooks left
/// behind while the app is closed would slow every Claude Code tool call.
pub const AUTO_KEY: &str = "auto_hooks";
pub const BACKUPS_KEPT: usize = 5;

pub fn auto_enabled(db: &Db) -> bool {
    db.get_setting(AUTO_KEY).as_deref() == Some("1")
}

pub fn set_auto(db: &Db, on: bool) -> Result<(), String> {
    db.set_setting(AUTO_KEY, if on { "1" } else { "0" })
        .map_err(|e| e.to_string())
}

/// The user switched the option off by hand: approving an installation must not undo that.
pub fn auto_declined(db: &Db) -> bool {
    db.get_setting(AUTO_KEY).as_deref() == Some("0")
}

/// After an installation or removal the user approved. A removal also ends the re-adding at
/// start-up, or the hooks would come back on their own.
pub fn note_user_choice(db: &Db, install: bool) -> Result<(), String> {
    if auto_declined(db) {
        return Ok(());
    }
    db.set_setting(AUTO_KEY, if install { "1" } else { "" })
        .map_err(|e| e.to_string())
}

/// Called after the hook server has bound its port.
pub fn on_startup(db: &Db) -> Option<Result<String, String>> {
    auto_enabled(db).then(|| apply(db, true))
}

/// Called when the app exits normally.
pub fn on_exit(db: &Db) -> Option<Result<String, String>> {
    auto_enabled(db).then(|| apply(db, false))
}

/// Keep the oldest (the settings as they were before Mesai) and the newest `keep` of our own
/// `settings.json.ajan-ofisi-yedek-*` backups.
pub fn prune_backups(dir: &std::path::Path, keep: usize) -> usize {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return 0;
    };
    let mut ours: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("settings.json.ajan-ofisi-yedek-"))
        })
        .collect();
    ours.sort(); // timestamp suffix sorts chronologically
    let n = ours.len().saturating_sub(keep + 1);
    for p in ours.iter().skip(1).take(n) {
        let _ = std::fs::remove_file(p);
    }
    n
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prune_keeps_first_and_newest_and_ignores_other_files() {
        let d = tempfile::tempdir().unwrap();
        for i in 0..8 {
            std::fs::write(
                d.path()
                    .join(format!("settings.json.ajan-ofisi-yedek-2026121{i}-000000")),
                "x",
            )
            .unwrap();
        }
        std::fs::write(d.path().join("settings.json"), "{}").unwrap();
        std::fs::write(d.path().join("settings.json.bak"), "{}").unwrap();
        assert_eq!(prune_backups(d.path(), 5), 2);
        assert_eq!(prune_backups(d.path(), 5), 0);
        let mut left: Vec<String> = std::fs::read_dir(d.path())
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into())
            .collect();
        left.sort();
        assert_eq!(left.len(), 8);
        assert!(left.contains(&"settings.json.ajan-ofisi-yedek-20261217-000000".to_string()));
        assert!(left.contains(&"settings.json.ajan-ofisi-yedek-20261210-000000".to_string()));
        assert!(!left.contains(&"settings.json.ajan-ofisi-yedek-20261211-000000".to_string()));
    }

    #[test]
    fn approving_the_installation_turns_auto_on() {
        let db = Db::open_in_memory().unwrap();
        assert!(!auto_enabled(&db), "nothing is written before the approval");
        note_user_choice(&db, true).unwrap();
        assert!(auto_enabled(&db));
        note_user_choice(&db, false).unwrap();
        assert!(!auto_enabled(&db), "removed hooks do not come back");
        note_user_choice(&db, true).unwrap();
        assert!(auto_enabled(&db));
        set_auto(&db, false).unwrap();
        note_user_choice(&db, true).unwrap();
        assert!(!auto_enabled(&db), "an explicit no is kept");
    }

    #[test]
    fn auto_flag_roundtrip() {
        let db = Db::open_in_memory().unwrap();
        assert!(!auto_enabled(&db));
        set_auto(&db, true).unwrap();
        assert!(auto_enabled(&db));
    }
}
