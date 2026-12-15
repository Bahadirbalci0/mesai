//! Tolerant JSONL transcript parser (§1.2). Unknown line types and fields are ignored,
//! missing fields never panic.

use crate::events::{AgentEvent, Kind, Source, categorize, short_text};
use serde_json::Value;

/// Per-file context (derived from the file location).
#[derive(Debug, Clone, Default)]
pub struct FileCtx {
    pub session_id: String,
    pub agent_id: Option<String>,
    pub agent_type: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct UsageRecord {
    pub message_id: String,
    pub session_id: String,
    pub agent_id: Option<String>,
    pub ts: i64,
    pub model: String,
    pub cwd: String,
    pub input: i64,
    pub output: i64,
    pub cache_create: i64,
    pub cache_read: i64,
}

impl UsageRecord {
    pub fn total(&self) -> i64 {
        self.input + self.output + self.cache_create + self.cache_read
    }
}

#[derive(Debug, Default)]
pub struct ParsedLine {
    /// Events with an empty `project_id` (filled by the caller from `cwd`).
    pub events: Vec<AgentEvent>,
    pub usage: Option<UsageRecord>,
    pub cwd: Option<String>,
}

pub fn parse_ts(v: Option<&Value>) -> Option<i64> {
    let s = v?.as_str()?;
    chrono::DateTime::parse_from_rfc3339(s)
        .ok()
        .map(|d| d.timestamp_millis())
}

fn s<'a>(v: &'a Value, k: &str) -> Option<&'a str> {
    v.get(k).and_then(Value::as_str)
}

fn i(v: &Value, k: &str) -> i64 {
    v.get(k).and_then(Value::as_i64).unwrap_or(0)
}

fn is_command_wrapper(text: &str) -> bool {
    let t = text.trim_start();
    t.starts_with("<command-")
        || t.starts_with("<local-command")
        || t.starts_with("<system-reminder")
}

/// Parse one JSONL line. Returns an empty result for anything it does not understand.
pub fn parse_line(line: &str, ctx: &FileCtx) -> ParsedLine {
    let mut out = ParsedLine::default();
    let v: Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(_) => return out,
    };
    let Some(kind) = s(&v, "type") else {
        return out;
    };
    let ts = parse_ts(v.get("timestamp")).unwrap_or(0);
    let cwd = s(&v, "cwd").unwrap_or("").to_string();
    if !cwd.is_empty() {
        out.cwd = Some(cwd.clone());
    }
    let session_id = s(&v, "sessionId")
        .map(str::to_string)
        .unwrap_or_else(|| ctx.session_id.clone());
    let agent_id = ctx
        .agent_id
        .clone()
        .or_else(|| s(&v, "agentId").map(str::to_string));
    let uuid = s(&v, "uuid").unwrap_or("").to_string();

    let mk = |idx: usize, kind: Kind| AgentEvent {
        id: format!(
            "t:{}:{}:{}",
            session_id,
            if uuid.is_empty() {
                ts.to_string()
            } else {
                uuid.clone()
            },
            idx
        ),
        ts,
        source: Source::Transcript,
        kind,
        session_id: session_id.clone(),
        agent_id: agent_id.clone(),
        agent_type: ctx.agent_type.clone(),
        project_id: String::new(),
        cwd: cwd.clone(),
        tool: None,
        text: None,
        tool_use_id: None,
    };

    let msg = v.get("message").cloned().unwrap_or(Value::Null);
    match kind {
        "assistant" => {
            if v.get("isApiErrorMessage").and_then(Value::as_bool) == Some(true) {
                out.events.push(mk(0, Kind::ApiError));
            }
            if let Some(blocks) = msg.get("content").and_then(Value::as_array) {
                for (idx, b) in blocks.iter().enumerate() {
                    if s(b, "type") == Some("tool_use") {
                        let name = s(b, "name").unwrap_or("unknown");
                        let input = b.get("input").cloned().unwrap_or(Value::Null);
                        let mut e = mk(idx + 1, Kind::ToolStart);
                        e.tool = Some(categorize(name, &input));
                        e.tool_use_id = s(b, "id").map(str::to_string);
                        out.events.push(e);
                    }
                }
            }
            if s(&msg, "stop_reason") == Some("end_turn") {
                out.events.push(mk(999, Kind::Idle));
            }
            if let (Some(mid), Some(u)) = (s(&msg, "id"), msg.get("usage"))
                && u.is_object()
            {
                out.usage = Some(UsageRecord {
                    message_id: mid.to_string(),
                    session_id: session_id.clone(),
                    agent_id: agent_id.clone(),
                    ts,
                    model: s(&msg, "model").unwrap_or("unknown").to_string(),
                    cwd: cwd.clone(),
                    input: i(u, "input_tokens"),
                    output: i(u, "output_tokens"),
                    cache_create: i(u, "cache_creation_input_tokens"),
                    cache_read: i(u, "cache_read_input_tokens"),
                });
            }
        }
        "user" => {
            // first line of a subagent file (`subagents/agent-<id>.jsonl`): the subagent starts here.
            // Sessions that send no hooks only learn about their subagents this way.
            if ctx.agent_id.is_some() && v.get("parentUuid").is_some_and(Value::is_null) {
                out.events.push(mk(900, Kind::SubagentStart));
            }
            let is_meta = v.get("isMeta").and_then(Value::as_bool) == Some(true)
                || v.get("isCompactSummary").and_then(Value::as_bool) == Some(true)
                || v.get("isSidechain").and_then(Value::as_bool) == Some(true)
                    && ctx.agent_id.is_none();
            match msg.get("content") {
                Some(Value::String(text)) if !is_meta && !is_command_wrapper(text) => {
                    let mut e = mk(0, Kind::Prompt);
                    e.text = Some(short_text(text, 80));
                    out.events.push(e);
                }
                Some(Value::Array(blocks)) => {
                    let mut prompt_done = false;
                    for (idx, b) in blocks.iter().enumerate() {
                        match s(b, "type") {
                            Some("tool_result") => {
                                let failed =
                                    b.get("is_error").and_then(Value::as_bool) == Some(true);
                                let mut e =
                                    mk(idx + 1, if failed { Kind::ToolFail } else { Kind::ToolOk });
                                e.tool_use_id = s(b, "tool_use_id").map(str::to_string);
                                out.events.push(e);
                            }
                            Some("text") if !is_meta && !prompt_done => {
                                let text = s(b, "text").unwrap_or("");
                                if !is_command_wrapper(text) {
                                    let mut e = mk(idx + 1, Kind::Prompt);
                                    e.text = Some(short_text(text, 80));
                                    out.events.push(e);
                                    prompt_done = true;
                                }
                            }
                            _ => {}
                        }
                    }
                }
                _ => {}
            }
        }
        "system" if s(&v, "subtype") == Some("compact_boundary") => {
            out.events.push(mk(0, Kind::CompactEnd));
        }
        _ => {}
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_line_of_subagent_file_starts_the_subagent() {
        let ctx = FileCtx {
            session_id: "s".into(),
            agent_id: Some("a1".into()),
            agent_type: Some("visual-qa".into()),
        };
        let first = r#"{"type":"user","parentUuid":null,"isSidechain":true,"uuid":"u1","timestamp":"2026-12-11T22:15:56.359Z","sessionId":"s","message":{"role":"user","content":"bak"}}"#;
        let evs = parse_line(first, &ctx).events;
        let st = evs
            .iter()
            .find(|e| e.kind == Kind::SubagentStart)
            .expect("start");
        assert_eq!(
            (st.agent_id.as_deref(), st.agent_type.as_deref()),
            (Some("a1"), Some("visual-qa"))
        );
        let later = first.replace(r#""parentUuid":null"#, r#""parentUuid":"u1""#);
        assert!(
            !parse_line(&later, &ctx)
                .events
                .iter()
                .any(|e| e.kind == Kind::SubagentStart)
        );
        // the main transcript never starts a subagent
        let main = FileCtx {
            session_id: "s".into(),
            ..Default::default()
        };
        assert!(
            !parse_line(first, &main)
                .events
                .iter()
                .any(|e| e.kind == Kind::SubagentStart)
        );
    }
    use crate::events::ToolCategory;

    fn ctx() -> FileCtx {
        FileCtx {
            session_id: "s".into(),
            ..Default::default()
        }
    }

    #[test]
    fn garbage_is_ignored() {
        assert!(parse_line("{bozuk", &ctx()).events.is_empty());
        assert!(parse_line("[]", &ctx()).events.is_empty());
        assert!(
            parse_line(r#"{"type":"future","x":1}"#, &ctx())
                .events
                .is_empty()
        );
        assert!(
            parse_line(r#"{"type":"assistant"}"#, &ctx())
                .events
                .is_empty()
        );
        assert!(
            parse_line(r#"{"type":"user","message":{"content":5}}"#, &ctx())
                .events
                .is_empty()
        );
    }

    #[test]
    fn tool_use_and_usage() {
        let l = r#"{"type":"assistant","uuid":"u","sessionId":"S","timestamp":"2026-12-14T09:00:00Z","cwd":"C:\\p","message":{"id":"m1","model":"claude-x","content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"pnpm test"}}],"usage":{"input_tokens":3,"output_tokens":4,"cache_read_input_tokens":5,"cache_creation_input_tokens":6}}}"#;
        let p = parse_line(l, &ctx());
        assert_eq!(p.events.len(), 1);
        let e = &p.events[0];
        assert_eq!(e.kind, Kind::ToolStart);
        assert_eq!(e.session_id, "S");
        assert_eq!(e.tool.as_ref().unwrap().category, ToolCategory::Test);
        assert_eq!(e.tool_use_id.as_deref(), Some("t1"));
        let u = p.usage.unwrap();
        assert_eq!(
            (u.input, u.output, u.cache_read, u.cache_create),
            (3, 4, 5, 6)
        );
        assert_eq!(u.ts, 1_797_238_800_000);
    }

    #[test]
    fn prompt_and_results() {
        let p = parse_line(
            r#"{"type":"user","message":{"content":"Merhaba ğüş"}}"#,
            &ctx(),
        );
        assert_eq!(p.events[0].kind, Kind::Prompt);
        assert_eq!(p.events[0].text.as_deref(), Some("Merhaba ğüş"));
        let meta = parse_line(
            r#"{"type":"user","isMeta":true,"message":{"content":"x"}}"#,
            &ctx(),
        );
        assert!(meta.events.is_empty());
        let r = parse_line(
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":true}]}}"#,
            &ctx(),
        );
        assert_eq!(r.events[0].kind, Kind::ToolFail);
    }
}
