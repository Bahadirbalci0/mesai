//! "Terminale git": bring the terminal window a Claude Code session runs in to the front.
//! Claude Code writes `~/.claude/sessions/<pid>.json` for every open session; the window is
//! found from that process. Nothing is typed into the terminal and no session is changed.

use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    /// The window is in front now.
    Shown,
    /// The session has no running process.
    Closed,
    /// It runs, but without a window we can find (background session, remote, other system).
    NoWindow,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Running {
    pub pid: u32,
    /// Creation time of the process; tells a reused pid apart.
    pub started: Option<u64>,
    updated: i64,
    /// The name other sessions address it by.
    pub name: Option<String>,
}

pub fn sessions_dir() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".claude").join("sessions"))
}

/// Session files that name this session, latest first. Unreadable files are ignored.
pub fn find(dir: &Path, session_id: &str) -> Vec<Running> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return vec![];
    };
    let mut out: Vec<Running> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| serde_json::from_str::<Value>(&std::fs::read_to_string(p).ok()?).ok())
        .filter(|v| v.get("sessionId").and_then(Value::as_str) == Some(session_id))
        .filter_map(|v| {
            Some(Running {
                pid: v.get("pid")?.as_u64()?.try_into().ok()?,
                started: v
                    .get("procStart")
                    .and_then(Value::as_str)
                    .and_then(|s| s.parse().ok()),
                updated: v.get("updatedAt").and_then(Value::as_i64).unwrap_or(0),
                name: v
                    .get("name")
                    .and_then(Value::as_str)
                    .filter(|n| !n.is_empty())
                    .map(Into::into),
            })
        })
        .collect();
    out.sort_by_key(|r| -r.updated);
    out
}

/// Name of the session while it is open.
pub fn open_name(session_id: &str) -> Option<String> {
    find(&sessions_dir()?, session_id)
        .into_iter()
        .find(os::is_running)?
        .name
}

pub fn show(session_id: &str) -> Outcome {
    let found = sessions_dir().map_or(vec![], |d| find(&d, session_id));
    let mut out = Outcome::Closed;
    for r in found {
        if !os::is_running(&r) {
            continue;
        }
        if os::window_of(r.pid).is_some_and(os::bring_to_front) {
            return Outcome::Shown;
        }
        out = Outcome::NoWindow;
    }
    out
}

#[cfg(not(windows))]
pub mod os {
    pub fn is_running(_: &super::Running) -> bool {
        true
    }
    pub fn window_of(_: u32) -> Option<()> {
        None
    }
    pub fn bring_to_front(_: ()) -> bool {
        false
    }
}

#[cfg(windows)]
pub mod os {
    use std::collections::HashMap;
    use std::sync::Mutex;
    use windows_sys::Win32::Foundation::{
        CloseHandle, FILETIME, HWND, INVALID_HANDLE_VALUE, LPARAM,
    };
    use windows_sys::Win32::System::Console::{AttachConsole, FreeConsole, GetConsoleWindow};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GA_ROOTOWNER, GW_OWNER, GetAncestor, GetWindow, GetWindowTextLengthW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, SW_RESTORE, SetForegroundWindow,
        ShowWindow,
    };

    /// A process can be attached to one console at a time.
    static CONSOLE: Mutex<()> = Mutex::new(());
    const MAX_DEPTH: usize = 12;

    fn created(pid: u32) -> Option<u64> {
        // SAFETY: the handle is checked and closed; the out pointers live through the call.
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h.is_null() {
                return None;
            }
            let mut t: [FILETIME; 4] = std::mem::zeroed();
            let [c, e, k, u] = &mut t;
            let ok = GetProcessTimes(h, c, e, k, u) != 0;
            CloseHandle(h);
            // a non-zero exit time: the process ended, someone still holds a handle to it
            (ok && t[1].dwLowDateTime == 0 && t[1].dwHighDateTime == 0)
                .then(|| (t[0].dwHighDateTime as u64) << 32 | t[0].dwLowDateTime as u64)
        }
    }

    pub fn is_running(r: &super::Running) -> bool {
        created(r.pid).is_some_and(|c| r.started.is_none_or(|s| s == c))
    }

    /// The window that hosts the console of `pid`: a classic console window, or the terminal
    /// that owns the hidden pseudo console window (Windows Terminal).
    pub fn console_window(pid: u32) -> Option<isize> {
        let _g = CONSOLE.lock().ok()?;
        // SAFETY: plain Win32 calls; the console is released before returning.
        unsafe {
            if AttachConsole(pid) == 0 {
                return None;
            }
            let w = GetConsoleWindow();
            let root = if w.is_null() {
                w
            } else {
                GetAncestor(w, GA_ROOTOWNER)
            };
            FreeConsole();
            (!root.is_null() && IsWindowVisible(root) != 0).then_some(root as isize)
        }
    }

    /// pid → (parent pid, lower-case exe name)
    fn processes() -> HashMap<u32, (u32, String)> {
        let mut out = HashMap::new();
        // SAFETY: dwSize is set as the API requires; the snapshot handle is closed.
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut e: PROCESSENTRY32W = std::mem::zeroed();
            e.dwSize = size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(snap, &mut e) != 0;
            while more {
                let n = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(0);
                let name = String::from_utf16_lossy(&e.szExeFile[..n]).to_lowercase();
                out.insert(e.th32ProcessID, (e.th32ParentProcessID, name));
                more = Process32NextW(snap, &mut e) != 0;
            }
            CloseHandle(snap);
        }
        out
    }

    unsafe extern "system" fn collect(w: HWND, out: LPARAM) -> i32 {
        // SAFETY: `out` is the vector passed by `windows`, alive for the whole enumeration.
        unsafe {
            if IsWindowVisible(w) != 0
                && GetWindow(w, GW_OWNER).is_null()
                && GetWindowTextLengthW(w) > 0
            {
                let mut pid = 0;
                GetWindowThreadProcessId(w, &mut pid);
                (*(out as *mut Vec<(u32, isize)>)).push((pid, w as isize));
            }
        }
        1
    }

    /// Visible top-level windows, front to back.
    fn windows() -> Vec<(u32, isize)> {
        let mut out: Vec<(u32, isize)> = vec![];
        // SAFETY: see `collect`.
        unsafe { EnumWindows(Some(collect), &mut out as *mut _ as LPARAM) };
        out
    }

    /// First window of the process or its parents (VS Code and other embedded terminals).
    pub fn parent_window(pid: u32) -> Option<isize> {
        let procs = processes();
        let wins = windows();
        let mut pid = pid;
        for _ in 0..MAX_DEPTH {
            let (parent, name) = procs.get(&pid)?;
            if name == "explorer.exe" {
                return None; // the desktop, not a terminal
            }
            if let Some((_, w)) = wins.iter().find(|(p, _)| *p == pid) {
                return Some(*w);
            }
            // a parent younger than its child is an unrelated process that got a reused pid
            if created(*parent)? > created(pid)? {
                return None;
            }
            pid = *parent;
        }
        None
    }

    pub fn window_of(pid: u32) -> Option<isize> {
        console_window(pid).or_else(|| parent_window(pid))
    }

    pub fn bring_to_front(w: isize) -> bool {
        let w = w as HWND;
        // SAFETY: a stale window handle only makes these calls fail.
        unsafe {
            if IsIconic(w) != 0 {
                ShowWindow(w, SW_RESTORE);
            }
            SetForegroundWindow(w) != 0
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_session_and_ignores_garbage() {
        let d = tempfile::tempdir().unwrap();
        let w = |n: &str, t: &str| std::fs::write(d.path().join(n), t).unwrap();
        w(
            "1.json",
            r#"{"pid":1,"sessionId":"a","procStart":"77","updatedAt":5}"#,
        );
        w(
            "2.json",
            r#"{"pid":2,"sessionId":"a","updatedAt":9,"name":"arka uç"}"#,
        );
        w("3.json", r#"{"pid":3,"sessionId":"b"}"#);
        w("4.json", "{bozuk");
        w("5.json", r#"{"sessionId":"a","pid":"x"}"#);
        w("1.key", r#"{"pid":9,"sessionId":"a"}"#);
        let f = find(d.path(), "a");
        assert_eq!(f.iter().map(|r| r.pid).collect::<Vec<_>>(), [2, 1]);
        assert_eq!(f[1].started, Some(77));
        assert_eq!((f[0].name.as_deref(), &f[1].name), (Some("arka uç"), &None));
        assert!(find(&d.path().join("yok"), "a").is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn a_reused_pid_is_not_the_session() {
        let pid = std::process::id();
        let r = |started| Running {
            pid,
            started,
            updated: 0,
            name: None,
        };
        assert!(os::is_running(&r(None)));
        assert!(!os::is_running(&r(Some(1))));
    }
}
