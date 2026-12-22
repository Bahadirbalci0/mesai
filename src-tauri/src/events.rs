//! Common event model (§4) and tool categorisation. Pure functions only.

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    Hook,
    Transcript,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    SessionStart,
    SessionEnd,
    Prompt,
    ToolStart,
    ToolOk,
    ToolFail,
    PermissionWait,
    Notification,
    SubagentStart,
    SubagentStop,
    TaskCreated,
    TaskDone,
    CompactStart,
    CompactEnd,
    Idle,
    ApiError,
    Interrupt,
}

impl Kind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Kind::SessionStart => "session_start",
            Kind::SessionEnd => "session_end",
            Kind::Prompt => "prompt",
            Kind::ToolStart => "tool_start",
            Kind::ToolOk => "tool_ok",
            Kind::ToolFail => "tool_fail",
            Kind::PermissionWait => "permission_wait",
            Kind::Notification => "notification",
            Kind::SubagentStart => "subagent_start",
            Kind::SubagentStop => "subagent_stop",
            Kind::TaskCreated => "task_created",
            Kind::TaskDone => "task_done",
            Kind::CompactStart => "compact_start",
            Kind::CompactEnd => "compact_end",
            Kind::Idle => "idle",
            Kind::ApiError => "api_error",
            Kind::Interrupt => "interrupt",
        }
    }

    pub fn parse(s: &str) -> Option<Kind> {
        serde_json::from_value(Value::String(s.to_string())).ok()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToolCategory {
    Read,
    Search,
    Edit,
    Shell,
    Test,
    Git,
    Install,
    Web,
    Mcp,
    Agent,
    Skill,
    Task,
    Other,
}

impl ToolCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            ToolCategory::Read => "read",
            ToolCategory::Search => "search",
            ToolCategory::Edit => "edit",
            ToolCategory::Shell => "shell",
            ToolCategory::Test => "test",
            ToolCategory::Git => "git",
            ToolCategory::Install => "install",
            ToolCategory::Web => "web",
            ToolCategory::Mcp => "mcp",
            ToolCategory::Agent => "agent",
            ToolCategory::Skill => "skill",
            ToolCategory::Task => "task",
            ToolCategory::Other => "other",
        }
    }

    pub fn parse(s: &str) -> ToolCategory {
        serde_json::from_value(Value::String(s.to_string())).unwrap_or(ToolCategory::Other)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolInfo {
    pub name: String,
    pub category: ToolCategory,
    pub summary: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentEvent {
    pub id: String,
    pub ts: i64,
    pub source: Source,
    pub kind: Kind,
    pub session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent_type: Option<String>,
    pub project_id: String,
    pub cwd: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool: Option<ToolInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// Internal: used for hook/transcript dedup.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_use_id: Option<String>,
}

/// Truncate to `max` chars (not bytes), single line.
pub fn short_text(s: &str, max: usize) -> String {
    let flat: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= max {
        flat
    } else {
        let mut out: String = flat.chars().take(max.saturating_sub(1)).collect();
        out.push('…');
        out
    }
}

fn file_name(p: &str) -> String {
    p.rsplit(['/', '\\'])
        .find(|s| !s.is_empty())
        .unwrap_or(p)
        .to_string()
}

fn skill_from_path(p: &str) -> Option<String> {
    let norm = p.replace('\\', "/");
    let lower = norm.to_lowercase();
    if !lower.ends_with("/skill.md") {
        return None;
    }
    let parts: Vec<&str> = norm.split('/').collect();
    let n = parts.len();
    if n >= 3 && parts[n - 3].eq_ignore_ascii_case("skills") {
        Some(parts[n - 2].to_string())
    } else {
        None
    }
}

fn contains_word(hay: &str, word: &str) -> bool {
    hay.split(|c: char| !(c.is_alphanumeric() || c == '-' || c == '_'))
        .any(|w| w == word)
}

/// Classify a shell command (§4).
/// Command segments before any heredoc body, split at `&&`, `||`, `;`, `|` and newlines.
fn segments(c: &str) -> impl Iterator<Item = Vec<&str>> {
    let head = c.split("<<").next().unwrap_or("");
    head.split(['\n', ';', '|', '&'])
        .map(|s| {
            s.split_whitespace()
                // env assignments and wrappers in front of the program
                .skip_while(|w| w.contains('=') || ["npx", "exec", "time", "env"].contains(w))
                .collect::<Vec<_>>()
        })
        .filter(|w| !w.is_empty())
}

/// Does this segment run a test runner (not merely mention one)?
fn is_test_run(w: &[&str]) -> bool {
    let at = |i: usize| w.get(i).copied().unwrap_or("");
    let runner = |x: &str| {
        ["vitest", "jest", "pytest", "mocha", "ava"].contains(&x)
            || x == "test"
            || x.starts_with("test:")
    };
    match at(0) {
        "vitest" | "jest" | "pytest" | "mocha" => true,
        "playwright" => at(1) == "test",
        "cargo" => ["test", "nextest"].contains(&at(1)),
        "go" | "dotnet" | "mvn" | "gradle" | "./gradlew" | "deno" => at(1) == "test",
        "python" | "python3" | "py" => at(1) == "-m" && at(2) == "pytest",
        "npm" | "pnpm" | "yarn" | "bun" => {
            let i = if at(1) == "run" || at(1) == "exec" {
                2
            } else {
                1
            };
            runner(at(i)) || (at(i) == "playwright" && at(i + 1) == "test")
        }
        _ => false,
    }
}

pub fn classify_command(cmd: &str) -> ToolCategory {
    let c = cmd.to_lowercase();
    if segments(&c).any(|seg| is_test_run(&seg)) {
        return ToolCategory::Test;
    }
    // first command segment (skip `cd x &&`)
    let first = c
        .split("&&")
        .flat_map(|s| s.split(';'))
        .map(str::trim)
        .find(|s| !s.starts_with("cd ") && !s.is_empty())
        .unwrap_or("");
    if first.starts_with("git ") || first == "git" || first.starts_with("gh ") {
        return ToolCategory::Git;
    }
    let pm = ["npm", "pnpm", "pip", "cargo", "yarn", "bun"];
    if pm.iter().any(|w| contains_word(&c, w))
        && (contains_word(&c, "install") || contains_word(&c, "add"))
    {
        return ToolCategory::Install;
    }
    ToolCategory::Shell
}

fn str_field<'a>(input: &'a Value, key: &str) -> Option<&'a str> {
    input.get(key).and_then(Value::as_str)
}

/// Map a tool call to category + short summary. Unknown tools → Other.
pub fn categorize(name: &str, input: &Value) -> ToolInfo {
    let (category, summary) = match name {
        "Read" | "NotebookRead" => {
            let p = str_field(input, "file_path")
                .or_else(|| str_field(input, "notebook_path"))
                .unwrap_or("");
            match skill_from_path(p) {
                Some(skill) => (ToolCategory::Skill, skill),
                None => (ToolCategory::Read, file_name(p)),
            }
        }
        "Grep" | "Glob" => (
            ToolCategory::Search,
            short_text(str_field(input, "pattern").unwrap_or(""), 40),
        ),
        "Edit" | "Write" | "NotebookEdit" | "MultiEdit" => {
            let p = str_field(input, "file_path")
                .or_else(|| str_field(input, "notebook_path"))
                .unwrap_or("");
            (ToolCategory::Edit, file_name(p))
        }
        "Bash" | "PowerShell" => {
            let cmd = str_field(input, "command").unwrap_or("");
            (classify_command(cmd), short_text(cmd, 40))
        }
        "Skill" => (
            ToolCategory::Skill,
            str_field(input, "skill")
                .or_else(|| str_field(input, "name"))
                .unwrap_or("skill")
                .to_string(),
        ),
        "WebSearch" => (
            ToolCategory::Web,
            short_text(str_field(input, "query").unwrap_or(""), 40),
        ),
        "WebFetch" => (
            ToolCategory::Web,
            short_text(str_field(input, "url").unwrap_or(""), 40),
        ),
        "Task" | "Agent" => (
            ToolCategory::Agent,
            str_field(input, "subagent_type")
                .unwrap_or("agent")
                .to_string(),
        ),
        // work or a question handed to another session (or a running subagent)
        "SendMessage" => (
            ToolCategory::Task,
            format!(
                "→ {}",
                short_text(str_field(input, "to").unwrap_or("?"), 38)
            ),
        ),
        "TaskCreate" | "TaskUpdate" | "TodoWrite" => (ToolCategory::Task, name.to_string()),
        _ if name.starts_with("mcp__") => {
            let server = name
                .trim_start_matches("mcp__")
                .split("__")
                .next()
                .unwrap_or("mcp");
            (ToolCategory::Mcp, server.to_string())
        }
        _ => (ToolCategory::Other, name.to_string()),
    };
    ToolInfo {
        name: name.to_string(),
        category,
        summary,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn categories() {
        let c = |n: &str, i: Value| categorize(n, &i).category;
        assert_eq!(
            c("Read", json!({"file_path": "C:\\a\\schema.ts"})),
            ToolCategory::Read
        );
        assert_eq!(
            categorize("Read", &json!({"file_path": "C:\\a\\schema.ts"})).summary,
            "schema.ts"
        );
        assert_eq!(c("Grep", json!({"pattern": "x"})), ToolCategory::Search);
        assert_eq!(c("Glob", json!({})), ToolCategory::Search);
        let sent = categorize("SendMessage", &json!({"to": "backend", "message": "gizli"}));
        assert_eq!(
            (sent.category, sent.summary.as_str()),
            (ToolCategory::Task, "→ backend")
        );
        assert_eq!(
            c("Write", json!({"file_path": "/x/y.rs"})),
            ToolCategory::Edit
        );
        assert_eq!(
            c("Bash", json!({"command": "pnpm test"})),
            ToolCategory::Test
        );
        assert_eq!(
            c("Bash", json!({"command": "cargo test --lib"})),
            ToolCategory::Test
        );
        assert_eq!(
            c("PowerShell", json!({"command": "git status"})),
            ToolCategory::Git
        );
        assert_eq!(
            c("Bash", json!({"command": "cd foo && git push"})),
            ToolCategory::Git
        );
        assert_eq!(
            c("Bash", json!({"command": "pnpm add zustand"})),
            ToolCategory::Install
        );
        assert_eq!(c("Bash", json!({"command": "ls -la"})), ToolCategory::Shell);
        // only real test runs count, not scripts that mention a runner
        for (cmd, cat) in [
            ("cd x && pnpm vitest run src/a.test.ts", ToolCategory::Test),
            ("npx playwright test tests/e2e", ToolCategory::Test),
            ("pnpm test:e2e 2>&1 | tail", ToolCategory::Test),
            ("cd src-tauri && cargo test usage", ToolCategory::Test),
            ("python -m pytest -q", ToolCategory::Test),
            ("node shot.tmp.mjs", ToolCategory::Shell),
            (
                "python - <<'EOF'\nfrom playwright.sync_api import x\nEOF",
                ToolCategory::Shell,
            ),
            ("grep -n test src/a.rs", ToolCategory::Shell),
            (
                "cat > t.mjs <<'EOF'\nimport { test } from '@playwright/test'\nEOF",
                ToolCategory::Shell,
            ),
        ] {
            assert_eq!(classify_command(cmd), cat, "{cmd}");
        }
        assert_eq!(
            c("Bash", json!({"command": "cat latest.txt"})),
            ToolCategory::Shell
        );
        assert_eq!(
            c("WebFetch", json!({"url": "https://x"})),
            ToolCategory::Web
        );
        assert_eq!(
            c("Agent", json!({"subagent_type": "visual-qa"})),
            ToolCategory::Agent
        );
        assert_eq!(c("TaskCreate", json!({})), ToolCategory::Task);
        assert_eq!(c("NeverSeenTool", json!(null)), ToolCategory::Other);
    }

    #[test]
    fn mcp_and_skill_dynamic() {
        let t = categorize("mcp__yepyeni-sunucu__do_thing", &json!({}));
        assert_eq!(
            (t.category, t.summary.as_str()),
            (ToolCategory::Mcp, "yepyeni-sunucu")
        );
        let s = categorize("Skill", &json!({"skill": "hic-gorulmemis"}));
        assert_eq!(
            (s.category, s.summary.as_str()),
            (ToolCategory::Skill, "hic-gorulmemis")
        );
        let r = categorize(
            "Read",
            &json!({"file_path": "C:\\u\\.claude\\skills\\izo\\SKILL.md"}),
        );
        assert_eq!(
            (r.category, r.summary.as_str()),
            (ToolCategory::Skill, "izo")
        );
    }

    #[test]
    fn short_text_counts_chars() {
        assert_eq!(short_text("ğüşiöç", 10), "ğüşiöç");
        assert_eq!(short_text("abcdefghij", 5).chars().count(), 5);
        assert_eq!(short_text("a\n  b", 10), "a b");
    }

    #[test]
    fn kind_roundtrip() {
        assert_eq!(Kind::parse("tool_start"), Some(Kind::ToolStart));
        assert_eq!(
            Kind::parse(Kind::PermissionWait.as_str()),
            Some(Kind::PermissionWait)
        );
        assert_eq!(Kind::parse("nope"), None);
    }
}
