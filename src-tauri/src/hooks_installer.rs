//! Safe merge of our HTTP hooks into `~/.claude/settings.json` (§7).
//!
//! Rules: never write a broken file, always back up first, never touch other hooks or
//! settings, idempotent install, uninstall removes only our handlers.

use crate::hook_normalize::{HOOK_EVENTS, MATCHER_EVENTS};
use crate::i18n::pick;
use serde::Serialize;
use serde_json::{Map, Value, json};
use std::path::{Path, PathBuf};

pub const TOKEN_ENV: &str = "AJAN_OFISI_TOKEN";
pub const TOKEN_HEADER: &str = "X-Ajan-Ofisi";
pub const PORT_RANGE: std::ops::RangeInclusive<u16> = 47821..=47830;

#[derive(Debug, PartialEq)]
pub enum InstallError {
    Broken(String),
    NotObject,
}

impl std::fmt::Display for InstallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            InstallError::Broken(e) => write!(
                f,
                "{}: {e}",
                pick(
                    "settings.json bozuk, dokunulmadı",
                    "settings.json is broken and was left alone"
                )
            ),
            InstallError::NotObject => f.write_str(pick(
                "settings.json bir JSON nesnesi değil, dokunulmadı",
                "settings.json is not a JSON object and was left alone",
            )),
        }
    }
}

pub fn hook_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/hook")
}

/// Token written straight into the hook header. Windows passes it through a user environment
/// variable (set with `setx`); Linux and macOS have no equivalent that reaches every terminal, so
/// there the header carries the token itself (settings.json lives in the user's own home).
static LITERAL_TOKEN: std::sync::OnceLock<String> = std::sync::OnceLock::new();

pub fn use_literal_token(token: &str) {
    let _ = LITERAL_TOKEN.set(token.to_string());
}

pub fn handler(port: u16) -> Value {
    match LITERAL_TOKEN.get() {
        Some(t) => json!({
            "type": "http",
            "url": hook_url(port),
            "timeout": 2,
            "headers": { TOKEN_HEADER: t }
        }),
        None => json!({
            "type": "http",
            "url": hook_url(port),
            "timeout": 2,
            "headers": { TOKEN_HEADER: format!("${TOKEN_ENV}") },
            "allowedEnvVars": [TOKEN_ENV]
        }),
    }
}

/// Our handlers are recognised by their URL: `http://127.0.0.1:<port in range>/hook`.
pub fn is_ours(h: &Value) -> bool {
    let Some(url) = h.get("url").and_then(Value::as_str) else {
        return false;
    };
    let Some(rest) = url.strip_prefix("http://127.0.0.1:") else {
        return false;
    };
    let Some(port) = rest.strip_suffix("/hook") else {
        return false;
    };
    port.parse::<u16>().is_ok_and(|p| PORT_RANGE.contains(&p))
}

pub fn parse(text: &str) -> Result<Value, InstallError> {
    if text.trim().is_empty() {
        return Ok(Value::Object(Map::new()));
    }
    let v: Value = serde_json::from_str(text).map_err(|e| InstallError::Broken(e.to_string()))?;
    if !v.is_object() {
        return Err(InstallError::NotObject);
    }
    Ok(v)
}

/// Strip our handlers (and groups/arrays they leave empty). Returns how many were removed.
fn strip_ours(root: &mut Value) -> usize {
    let mut removed = 0;
    let Some(hooks) = root.get_mut("hooks").and_then(Value::as_object_mut) else {
        return 0;
    };
    let events: Vec<String> = hooks.keys().cloned().collect();
    for ev in events {
        let Some(groups) = hooks.get_mut(&ev).and_then(Value::as_array_mut) else {
            continue;
        };
        let before_groups = groups.len();
        let mut touched = false;
        for g in groups.iter_mut() {
            if let Some(hs) = g.get_mut("hooks").and_then(Value::as_array_mut) {
                let n = hs.len();
                hs.retain(|h| !is_ours(h));
                if hs.len() != n {
                    removed += n - hs.len();
                    touched = true;
                }
            }
        }
        if touched {
            groups.retain(|g| {
                g.get("hooks")
                    .and_then(Value::as_array)
                    .is_none_or(|a| !a.is_empty())
            });
        }
        if touched && groups.is_empty() && before_groups > 0 {
            hooks.remove(&ev);
        }
    }
    if hooks.is_empty() && removed > 0 {
        root.as_object_mut().unwrap().remove("hooks");
    }
    removed
}

/// Merge our handler for every event. Existing handlers of ours (any port) are replaced
/// in place so re-installing is idempotent and port changes are picked up.
pub fn install(mut root: Value, port: u16) -> Value {
    let want = handler(port);
    let obj = root.as_object_mut().expect("parse() guarantees an object");
    let hooks = obj
        .entry("hooks")
        .or_insert_with(|| Value::Object(Map::new()));
    if !hooks.is_object() {
        *hooks = Value::Object(Map::new());
    }
    let hooks = hooks.as_object_mut().unwrap();
    for ev in HOOK_EVENTS {
        let groups = hooks
            .entry(ev.to_string())
            .or_insert_with(|| Value::Array(vec![]));
        if !groups.is_array() {
            continue; // unexpected shape: leave the user's value alone
        }
        let arr = groups.as_array_mut().unwrap();
        let mut found = false;
        for g in arr.iter_mut() {
            if let Some(hs) = g.get_mut("hooks").and_then(Value::as_array_mut) {
                for h in hs.iter_mut() {
                    if is_ours(h) {
                        if !found {
                            *h = want.clone();
                        }
                        found = true;
                    }
                }
            }
        }
        if !found {
            let mut group = Map::new();
            if MATCHER_EVENTS.contains(ev) {
                group.insert("matcher".into(), json!("*"));
            }
            group.insert("hooks".into(), json!([want.clone()]));
            arr.push(Value::Object(group));
        }
    }
    root
}

pub fn uninstall(mut root: Value) -> (Value, usize) {
    let n = strip_ours(&mut root);
    (root, n)
}

pub fn count_ours(root: &Value, port: Option<u16>) -> usize {
    let mut n = 0;
    if let Some(hooks) = root.get("hooks").and_then(Value::as_object) {
        for groups in hooks.values().filter_map(Value::as_array) {
            for g in groups {
                for h in g
                    .get("hooks")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    if is_ours(h)
                        && port.is_none_or(|p| {
                            h.get("url").and_then(Value::as_str) == Some(&hook_url(p))
                        })
                    {
                        n += 1;
                    }
                }
            }
        }
    }
    n
}

pub fn to_text(v: &Value) -> String {
    let mut s = serde_json::to_string_pretty(v).expect("serialisable");
    s.push('\n');
    s
}

/// Minimal line diff (LCS) for the preview. Lines prefixed with "+ ", "- " or "  ".
pub fn line_diff(a: &str, b: &str) -> String {
    let a: Vec<&str> = a.lines().collect();
    let b: Vec<&str> = b.lines().collect();
    let (n, m) = (a.len(), b.len());
    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if a[i] == b[j] {
                dp[i + 1][j + 1] + 1
            } else {
                dp[i + 1][j].max(dp[i][j + 1])
            };
        }
    }
    let (mut i, mut j) = (0, 0);
    let mut out = String::new();
    while i < n || j < m {
        if i < n && j < m && a[i] == b[j] {
            out.push_str(&format!("  {}\n", a[i]));
            i += 1;
            j += 1;
        } else if j < m && (i == n || dp[i][j + 1] >= dp[i + 1][j]) {
            out.push_str(&format!("+ {}\n", b[j]));
            j += 1;
        } else {
            out.push_str(&format!("- {}\n", a[i]));
            i += 1;
        }
    }
    out
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub path: String,
    pub exists: bool,
    pub before: String,
    pub after: String,
    pub diff: String,
    pub changed: bool,
}

pub fn settings_path() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".claude").join("settings.json"))
}

fn read_text(path: &Path) -> std::io::Result<(bool, String)> {
    match std::fs::read_to_string(path) {
        Ok(t) => Ok((true, t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok((false, String::new())),
        Err(e) => Err(e),
    }
}

pub fn preview(path: &Path, port: Option<u16>) -> Result<Preview, String> {
    let (exists, before) = read_text(path).map_err(|e| e.to_string())?;
    let v = parse(&before).map_err(|e| e.to_string())?;
    let after_v = match port {
        Some(p) => install(v.clone(), p),
        None => uninstall(v.clone()).0,
    };
    let changed = after_v != v;
    let after = if changed {
        to_text(&after_v)
    } else {
        before.clone()
    };
    Ok(Preview {
        path: path.to_string_lossy().into(),
        exists,
        diff: line_diff(&before, &after),
        before,
        after,
        changed,
    })
}

/// Back up and write. Returns the backup path (None when the file did not exist).
pub fn apply(path: &Path, port: Option<u16>, stamp: &str) -> Result<Option<PathBuf>, String> {
    let p = preview(path, port)?;
    if !p.changed {
        return Ok(None);
    }
    // the new text must parse back to an object before we touch anything
    parse(&p.after).map_err(|e| e.to_string())?;
    let mut backup = None;
    if p.exists {
        let name = format!(
            "{}.ajan-ofisi-yedek-{stamp}",
            path.file_name().unwrap().to_string_lossy()
        );
        let b = path.with_file_name(name);
        std::fs::write(&b, &p.before)
            .map_err(|e| format!("{}: {e}", pick("yedek alınamadı", "backup failed")))?;
        backup = Some(b);
    } else if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.ajan-ofisi-tmp");
    std::fs::write(&tmp, &p.after).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(backup)
}

#[cfg(test)]
mod tests {
    use super::*;

    const OTHER: &str = r#"{
  "theme": "dark",
  "hooks": {
    "PreToolUse": [
      { "matcher": "Bash", "hooks": [ { "type": "command", "command": "echo hi" } ] }
    ]
  },
  "enabledPlugins": { "a": true }
}"#;

    #[test]
    fn empty_file_install_and_uninstall_roundtrip() {
        let v = parse("").unwrap();
        let i = install(v.clone(), 47821);
        assert_eq!(count_ours(&i, Some(47821)), HOOK_EVENTS.len());
        let (u, n) = uninstall(i);
        assert_eq!(n, HOOK_EVENTS.len());
        assert_eq!(u, v);
    }

    #[test]
    fn keeps_other_hooks_and_settings() {
        let v = parse(OTHER).unwrap();
        let i = install(v.clone(), 47821);
        assert_eq!(i["theme"], "dark");
        assert_eq!(
            i["hooks"]["PreToolUse"][0]["hooks"][0]["command"],
            "echo hi"
        );
        assert_eq!(i["hooks"]["PreToolUse"].as_array().unwrap().len(), 2);
        let (u, _) = uninstall(i);
        assert_eq!(u, v);
        // key order preserved
        assert_eq!(
            to_text(&u).lines().nth(1).unwrap().trim(),
            "\"theme\": \"dark\","
        );
    }

    #[test]
    fn install_twice_is_idempotent_and_port_change_updates() {
        let i1 = install(parse(OTHER).unwrap(), 47821);
        let i2 = install(i1.clone(), 47821);
        assert_eq!(i1, i2);
        let i3 = install(i2, 47825);
        assert_eq!(count_ours(&i3, Some(47825)), HOOK_EVENTS.len());
        assert_eq!(count_ours(&i3, Some(47821)), 0);
    }

    #[test]
    fn broken_json_is_refused() {
        assert!(matches!(parse("{ \"a\": "), Err(InstallError::Broken(_))));
        assert_eq!(parse("[1,2]"), Err(InstallError::NotObject));
    }

    #[test]
    fn handler_shape_matches_doc() {
        let h = handler(47821);
        assert_eq!(h["type"], "http");
        assert_eq!(h["timeout"], 2);
        assert_eq!(h["headers"]["X-Ajan-Ofisi"], "$AJAN_OFISI_TOKEN");
        assert!(h.get("onFailure").is_none());
        assert!(!is_ours(&json!({"url": "http://127.0.0.1:8080/hook"})));
        assert!(!is_ours(&json!({"url": "https://example.com/hook"})));
    }

    #[test]
    fn matcher_only_on_tool_events() {
        let i = install(parse("").unwrap(), 47821);
        assert_eq!(i["hooks"]["PreToolUse"][0]["matcher"], "*");
        assert!(i["hooks"]["Stop"][0].get("matcher").is_none());
        assert!(i["hooks"].get("Interrupt").is_none());
    }

    #[test]
    fn apply_on_disk_with_backup_and_restore() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(&p, OTHER).unwrap();
        let b = apply(&p, Some(47821), "t1").unwrap().unwrap();
        assert_eq!(std::fs::read_to_string(&b).unwrap(), OTHER);
        assert!(apply(&p, Some(47821), "t2").unwrap().is_none()); // no change, no backup
        apply(&p, None, "t3").unwrap();
        let after = parse(&std::fs::read_to_string(&p).unwrap()).unwrap();
        assert_eq!(after, parse(OTHER).unwrap());
    }

    #[test]
    fn apply_refuses_broken_file() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(&p, "{ bozuk").unwrap();
        assert!(apply(&p, Some(47821), "t").is_err());
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "{ bozuk");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn missing_file_is_created() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("sub").join("settings.json");
        assert!(apply(&p, Some(47821), "t").unwrap().is_none());
        assert_eq!(
            count_ours(&parse(&std::fs::read_to_string(&p).unwrap()).unwrap(), None),
            HOOK_EVENTS.len()
        );
    }

    #[test]
    fn diff_marks_lines() {
        let d = line_diff("a\nb\n", "a\nc\nb\n");
        assert_eq!(d, "  a\n+ c\n  b\n");
    }
}
