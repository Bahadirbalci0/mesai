//! Hook install operations shared by the Tauri commands and the CLI.

use crate::db::Db;
use crate::hooks_installer::{self as hi, Preview};
use serde::Serialize;
use std::path::PathBuf;

pub const APP_ID: &str = "com.fatihmbnn.ajanofisi";

pub fn db_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(APP_ID).join("ajan-ofisi.db"))
}

/// Token for the X-Ajan-Ofisi header; generated once and kept in the app DB.
pub fn ensure_token(db: &Db) -> String {
    if let Some(t) = db.get_setting("hook_token") {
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
            return Err("setx başarısız".into());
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
        token_env_ok: user_env_token().as_deref() == Some(token.as_str()),
        last_hook_event_at: db
            .conn
            .query_row("SELECT MAX(ts) FROM events WHERE source='hook'", [], |r| {
                r.get(0)
            })
            .ok()
            .flatten(),
        error,
    }
}

pub fn preview(db: &Db, install: bool) -> Result<Preview, String> {
    let path = hi::settings_path().ok_or("ev klasörü bulunamadı")?;
    let port = if install {
        Some(stored_port(db).ok_or("hook sunucusu çalışmıyor")?)
    } else {
        None
    };
    hi::preview(&path, port)
}

pub fn apply(db: &Db, install: bool) -> Result<String, String> {
    let path = hi::settings_path().ok_or("ev klasörü bulunamadı")?;
    let port = if install {
        Some(stored_port(db).ok_or("hook sunucusu çalışmıyor")?)
    } else {
        None
    };
    if install {
        set_user_env_token(&ensure_token(db))?;
    }
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let backup = hi::apply(&path, port, &stamp)?;
    let b = backup
        .map(|b| format!(" Yedek: {}", b.display()))
        .unwrap_or_default();
    Ok(if install {
        format!("Hook'lar kuruldu.{b} Açık Claude Code oturumlarını yeniden başlatman gerekebilir.")
    } else {
        format!("Hook'lar kaldırıldı.{b}")
    })
}
