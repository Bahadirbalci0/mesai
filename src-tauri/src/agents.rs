//! Installed subagents ("Ajanlar" panel): every agent definition Claude Code can use on this
//! computer, with what it is for and how often it ran. Nothing is listed by name in the code:
//! definitions come from `.claude/agents` folders (the user's, each known project's, each enabled
//! plugin's), use counts and recent tasks from the Agent tool calls in the transcripts. An agent
//! that ran but has no definition file (Claude Code's own) still shows up, from its calls.
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    /// The name Claude Code calls it by (`plugin:name` for plugin agents).
    pub name: String,
    pub description: Option<String>,
    /// user | project | plugin | builtin (ran, no definition found)
    pub scope: String,
    /// Project or plugin name; empty for user and builtin agents.
    pub source: String,
    pub path: Option<String>,
    pub model: Option<String>,
    pub tools: Option<String>,
    pub uses: u32,
    pub last_used: Option<i64>,
    /// The latest task descriptions given to it (newest first, at most 3).
    pub recent_tasks: Vec<String>,
}

/// Front matter of an agent file: `key: value` lines between `---` fences. Tolerant: quoted
/// values, `|` / `>` blocks and indented continuation lines; anything else is ignored.
pub fn front_matter(text: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut lines = text.lines();
    if lines.next().map(str::trim) != Some("---") {
        return out;
    }
    let mut cur: Option<(String, String, bool)> = None; // key, value, block scalar
    let flush = |cur: &mut Option<(String, String, bool)>, out: &mut HashMap<String, String>| {
        if let Some((k, v, _)) = cur.take() {
            out.insert(k, unquote(v.trim()));
        }
    };
    for line in lines {
        if line.trim() == "---" {
            break;
        }
        let indented = line.starts_with(' ') || line.starts_with('\t');
        if indented || line.trim().is_empty() {
            if let Some((_, v, block)) = cur.as_mut() {
                if !v.is_empty() {
                    v.push(if *block { '\n' } else { ' ' });
                }
                v.push_str(line.trim());
            }
            continue;
        }
        flush(&mut cur, &mut out);
        if let Some((k, v)) = line.split_once(':') {
            let v = v.trim();
            let block = v == "|" || v == ">" || v == "|-" || v == ">-";
            let start = if block { String::new() } else { v.to_string() };
            cur = Some((k.trim().to_string(), start, block && v.starts_with('|')));
        }
    }
    flush(&mut cur, &mut out);
    out
}

fn unquote(v: &str) -> String {
    let b = v.as_bytes();
    if b.len() >= 2 && b[0] == b'"' && b[b.len() - 1] == b'"' {
        return v[1..v.len() - 1]
            .replace("\\n", "\n")
            .replace("\\\"", "\"")
            .replace("\\\\", "\\");
    }
    if b.len() >= 2 && b[0] == b'\'' && b[b.len() - 1] == b'\'' {
        return v[1..v.len() - 1].replace("''", "'");
    }
    v.to_string()
}

fn md_files(dir: &Path, out: &mut Vec<PathBuf>, depth: u8) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() && depth > 0 {
            md_files(&p, out, depth - 1);
        } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("md")) {
            out.push(p);
        }
    }
}

fn read_dir_agents(dir: &Path, scope: &str, source: &str, prefix: &str) -> Vec<AgentInfo> {
    let mut files = vec![];
    md_files(dir, &mut files, 2);
    files.sort();
    let mut out = vec![];
    for f in files {
        let Ok(text) = std::fs::read_to_string(&f) else {
            continue;
        };
        let fm = front_matter(&text);
        let stem = f.file_stem().map(|s| s.to_string_lossy().to_string());
        let Some(name) = fm.get("name").cloned().filter(|n| !n.is_empty()).or(stem) else {
            continue;
        };
        let nonempty = |k: &str| fm.get(k).cloned().filter(|v| !v.is_empty());
        out.push(AgentInfo {
            name: format!("{prefix}{name}"),
            description: nonempty("description"),
            scope: scope.into(),
            source: source.into(),
            path: Some(f.to_string_lossy().into()),
            model: nonempty("model"),
            tools: nonempty("tools"),
            uses: 0,
            last_used: None,
            recent_tasks: vec![],
        });
    }
    out
}

/// Enabled plugins and their install folders (`installed_plugins.json`, `settings.json`).
fn enabled_plugins(claude: &Path) -> Vec<(String, PathBuf)> {
    let read = |p: PathBuf| -> Value {
        std::fs::read_to_string(p)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or(Value::Null)
    };
    let settings = read(claude.join("settings.json"));
    let enabled = settings.get("enabledPlugins").and_then(Value::as_object);
    let installed = read(claude.join("plugins").join("installed_plugins.json"));
    let Some(plugins) = installed.get("plugins").and_then(Value::as_object) else {
        return vec![];
    };
    let mut out = vec![];
    for (id, entries) in plugins {
        if enabled.is_some_and(|e| e.get(id).and_then(Value::as_bool) == Some(false)) {
            continue;
        }
        let name = id.split('@').next().unwrap_or(id).to_string();
        let path = entries
            .as_array()
            .and_then(|a| a.first())
            .or(Some(entries))
            .and_then(|e| e.get("installPath"))
            .and_then(Value::as_str);
        if let Some(p) = path {
            out.push((name, PathBuf::from(p)));
        }
    }
    out
}

#[derive(Default, Debug)]
pub struct Usage {
    pub uses: u32,
    pub last: i64,
    /// (ts, task description), any order
    pub tasks: Vec<(i64, String)>,
}

/// Agent tool calls in one transcript line: (subagent_type, description, ts).
pub fn calls_in_line(line: &str) -> Vec<(String, String, i64)> {
    if !line.contains("subagent_type") {
        return vec![];
    }
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return vec![];
    };
    let ts = v
        .get("timestamp")
        .and_then(Value::as_str)
        .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
        .map(|t| t.timestamp_millis())
        .unwrap_or(0);
    let Some(items) = v.pointer("/message/content").and_then(Value::as_array) else {
        return vec![];
    };
    let mut out = vec![];
    for it in items {
        if it.get("type").and_then(Value::as_str) != Some("tool_use") {
            continue;
        }
        let name = it.get("name").and_then(Value::as_str).unwrap_or("");
        if name != "Agent" && name != "Task" {
            continue;
        }
        let input = it.get("input");
        let Some(kind) = input
            .and_then(|i| i.get("subagent_type"))
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let desc = input
            .and_then(|i| i.get("description"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .chars()
            .take(80)
            .collect();
        out.push((kind.to_string(), desc, ts));
    }
    out
}

/// Agent calls in the transcripts changed since `since` (ms).
pub fn usage_from_transcripts(root: &Path, since: i64) -> HashMap<String, Usage> {
    let mut files = vec![];
    jsonl_files(root, &mut files, 4);
    let mut out: HashMap<String, Usage> = HashMap::new();
    for f in files {
        let fresh = std::fs::metadata(&f)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .is_some_and(|d| d.as_millis() as i64 >= since);
        if !fresh {
            continue;
        }
        let Ok(file) = std::fs::File::open(&f) else {
            continue;
        };
        for line in BufReader::new(file).lines().map_while(Result::ok) {
            for (kind, desc, ts) in calls_in_line(&line) {
                if ts < since {
                    continue;
                }
                let u = out.entry(kind).or_default();
                u.uses += 1;
                u.last = u.last.max(ts);
                if !desc.is_empty() {
                    u.tasks.push((ts, desc));
                }
            }
        }
    }
    out
}

fn jsonl_files(dir: &Path, out: &mut Vec<PathBuf>, depth: u8) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            if depth > 0 {
                jsonl_files(&p, out, depth - 1);
            }
        } else if p.extension().is_some_and(|x| x == "jsonl") {
            out.push(p);
        }
    }
}

/// Every agent: definitions (user, projects, plugins) merged with their use in the transcripts.
pub fn list(
    claude: &Path,
    projects: &[(String, String)],
    usage: HashMap<String, Usage>,
) -> Vec<AgentInfo> {
    let mut defs = read_dir_agents(&claude.join("agents"), "user", "", "");
    for (name, root) in projects {
        if root.is_empty() {
            continue;
        }
        defs.extend(read_dir_agents(
            &Path::new(root).join(".claude").join("agents"),
            "project",
            name,
            "",
        ));
    }
    for (plugin, dir) in enabled_plugins(claude) {
        defs.extend(read_dir_agents(
            &dir.join("agents"),
            "plugin",
            &plugin,
            &format!("{plugin}:"),
        ));
    }
    // the same file can be reached twice (a project inside another): keep the first
    let mut seen = std::collections::HashSet::new();
    defs.retain(|d| seen.insert((d.name.clone(), d.path.clone())));

    let mut usage = usage;
    for d in defs.iter_mut() {
        // plugin agents may be called with or without their plugin prefix
        let short = d.name.split_once(':').map(|(_, n)| n.to_string());
        let u = usage
            .remove(&d.name)
            .or_else(|| short.and_then(|s| usage.remove(&s)));
        if let Some(u) = u {
            apply(d, u);
        }
    }
    for (name, u) in usage {
        let mut d = AgentInfo {
            name,
            description: None,
            scope: "builtin".into(),
            source: String::new(),
            path: None,
            model: None,
            tools: None,
            uses: 0,
            last_used: None,
            recent_tasks: vec![],
        };
        apply(&mut d, u);
        defs.push(d);
    }
    let order = |s: &str| match s {
        "project" => 0,
        "user" => 1,
        "plugin" => 2,
        _ => 3,
    };
    defs.sort_by(|a, b| {
        order(&a.scope)
            .cmp(&order(&b.scope))
            .then(a.source.cmp(&b.source))
            .then(b.uses.cmp(&a.uses))
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    defs
}

fn apply(d: &mut AgentInfo, mut u: Usage) {
    d.uses = u.uses;
    d.last_used = (u.last > 0).then_some(u.last);
    u.tasks.sort_by_key(|t| std::cmp::Reverse(t.0));
    for (_, t) in u.tasks {
        if !d.recent_tasks.contains(&t) {
            d.recent_tasks.push(t);
        }
        if d.recent_tasks.len() == 3 {
            break;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Dry run on this computer: `cargo test real_agents -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_agents() {
        let claude = dirs::home_dir().unwrap().join(".claude");
        let here = std::env::current_dir()
            .unwrap()
            .parent()
            .unwrap()
            .to_path_buf();
        let since = chrono::Utc::now().timestamp_millis() - 30 * 86_400_000;
        let usage = usage_from_transcripts(&claude.join("projects"), since);
        let l = list(
            &claude,
            &[("ajan-ofisi".into(), here.to_string_lossy().into())],
            usage,
        );
        for a in &l {
            println!(
                "{:<10} {:<12} {:<28} uses={:<3} desc={} tasks={:?}",
                a.scope,
                a.source,
                a.name,
                a.uses,
                a.description
                    .as_deref()
                    .map(|d| d.chars().take(50).collect::<String>())
                    .unwrap_or_default(),
                a.recent_tasks
                    .iter()
                    .map(|t| t.chars().take(25).collect::<String>())
                    .collect::<Vec<_>>()
            );
        }
    }

    #[test]
    fn front_matter_is_tolerant() {
        let fm = front_matter(
            "---\nname: visual-qa\ndescription: \"Görsel kontrol.\\nİkinci satır\"\nmodel: sonnet\ntools:\n  Read, Bash\nbroken line\n---\nbody",
        );
        assert_eq!(fm["name"], "visual-qa");
        assert_eq!(fm["description"], "Görsel kontrol.\nİkinci satır");
        assert_eq!(fm["model"], "sonnet");
        assert_eq!(fm["tools"], "Read, Bash");
        let block = front_matter("---\ndescription: |\n  bir\n  iki\nname: x\n---");
        assert_eq!(block["description"], "bir\niki");
        assert!(front_matter("no front matter").is_empty());
    }

    #[test]
    fn agent_calls_are_read_from_transcript_lines() {
        let line = r#"{"timestamp":"2026-12-16T10:00:00Z","message":{"content":[{"type":"tool_use","name":"Agent","input":{"subagent_type":"visual-qa","description":"Check lobby","prompt":"..."}},{"type":"tool_use","name":"Read","input":{}}]}}"#;
        let c = calls_in_line(line);
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].0, "visual-qa");
        assert_eq!(c[0].1, "Check lobby");
        assert!(c[0].2 > 0);
        assert!(calls_in_line("{not json subagent_type").is_empty());
        assert!(calls_in_line(r#"{"message":{"content":"x"}}"#).is_empty());
    }

    #[test]
    fn definitions_merge_with_use_and_unknown_agents_still_show() {
        let dir = std::env::temp_dir().join(format!("ajan-agents-{}", ulid::Ulid::generate()));
        let proj = dir.join("proj");
        std::fs::create_dir_all(proj.join(".claude").join("agents")).unwrap();
        std::fs::write(
            proj.join(".claude").join("agents").join("data-qa.md"),
            "---\nname: data-qa\ndescription: Veri doğrulama.\n---\n",
        )
        .unwrap();
        let claude = dir.join(".claude");
        std::fs::create_dir_all(&claude).unwrap();
        let mut usage = HashMap::new();
        usage.insert(
            "data-qa".to_string(),
            Usage {
                uses: 2,
                last: 5,
                tasks: vec![(1, "eski".into()), (5, "yeni".into())],
            },
        );
        usage.insert(
            "Explore".to_string(),
            Usage {
                uses: 1,
                last: 3,
                tasks: vec![(3, "ara".into())],
            },
        );
        let l = list(
            &claude,
            &[("proj".into(), proj.to_string_lossy().into())],
            usage,
        );
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].name, "data-qa");
        assert_eq!(l[0].scope, "project");
        assert_eq!(l[0].source, "proj");
        assert_eq!(l[0].description.as_deref(), Some("Veri doğrulama."));
        assert_eq!(l[0].uses, 2);
        assert_eq!(l[0].recent_tasks, vec!["yeni", "eski"]);
        assert_eq!(l[1].name, "Explore");
        assert_eq!(l[1].scope, "builtin");
        assert!(l[1].description.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
