//! Hook payload (Claude Code HTTP hook JSON) → AgentEvent. Pure and tolerant.

use crate::events::{AgentEvent, Kind, Source, categorize, short_text};
use serde_json::Value;

/// Hook events we register. `Interrupt` is not an official hook event, so it is not installed.
pub const HOOK_EVENTS: &[&str] = &[
    "SessionStart",
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PermissionRequest",
    "Notification",
    "SubagentStart",
    "SubagentStop",
    "TaskCreated",
    "TaskCompleted",
    "PreCompact",
    "PostCompact",
    "Stop",
    "StopFailure",
    "SessionEnd",
];

/// Events whose hooks accept a tool matcher.
pub const MATCHER_EVENTS: &[&str] = &[
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PermissionRequest",
];

fn s(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(str::to_string)
}

pub fn normalize_hook(v: &Value, now_ms: i64, id: String) -> Option<AgentEvent> {
    let name = v.get("hook_event_name")?.as_str()?;
    let session_id = s(v, "session_id")?;
    let kind = match name {
        "SessionStart" => Kind::SessionStart,
        "SessionEnd" => Kind::SessionEnd,
        "UserPromptSubmit" => Kind::Prompt,
        "PreToolUse" => Kind::ToolStart,
        "PostToolUse" => Kind::ToolOk,
        "PostToolUseFailure" => Kind::ToolFail,
        "PermissionRequest" => Kind::PermissionWait,
        "Notification" => Kind::Notification,
        "SubagentStart" => Kind::SubagentStart,
        "SubagentStop" => Kind::SubagentStop,
        "TaskCreated" => Kind::TaskCreated,
        "TaskCompleted" => Kind::TaskDone,
        "PreCompact" => Kind::CompactStart,
        "PostCompact" => Kind::CompactEnd,
        "Stop" => Kind::Idle,
        "StopFailure" => Kind::ApiError,
        "Interrupt" => Kind::Interrupt,
        _ => return None,
    };
    let tool = v.get("tool_name").and_then(Value::as_str).map(|n| {
        let input = v.get("tool_input").cloned().unwrap_or(Value::Null);
        categorize(n, &input)
    });
    let text = match kind {
        Kind::Prompt => s(v, "prompt"),
        // report sheet summary (§5.4); field present in newer Claude Code versions
        Kind::SubagentStop => s(v, "last_assistant_message"),
        Kind::Notification => s(v, "message"),
        Kind::TaskCreated | Kind::TaskDone => s(v, "task_subject"),
        Kind::ToolFail => s(v, "error"),
        _ => None,
    }
    .map(|t| short_text(&t, if kind == Kind::SubagentStop { 240 } else { 80 }));
    Some(AgentEvent {
        id,
        ts: now_ms,
        source: Source::Hook,
        kind,
        session_id,
        agent_id: s(v, "agent_id"),
        agent_type: s(v, "agent_type"),
        project_id: String::new(),
        cwd: s(v, "cwd").unwrap_or_default(),
        tool,
        text,
        tool_use_id: s(v, "tool_use_id"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::ToolCategory;
    use serde_json::json;

    fn n(v: Value) -> Option<AgentEvent> {
        normalize_hook(&v, 1, "x".into())
    }

    #[test]
    fn pre_tool_use() {
        let e = n(json!({"session_id":"s","cwd":"C:\\p","hook_event_name":"PreToolUse","permission_mode":"default",
            "tool_name":"Bash","tool_input":{"command":"npm test"},"tool_use_id":"toolu_1","extra":{"x":1}}))
        .unwrap();
        assert_eq!(e.kind, Kind::ToolStart);
        assert_eq!(e.tool.unwrap().category, ToolCategory::Test);
        assert_eq!(e.tool_use_id.as_deref(), Some("toolu_1"));
    }

    #[test]
    fn subagent_stop_keeps_last_message() {
        let e = n(
            json!({"session_id":"s","hook_event_name":"SubagentStop","agent_id":"a1",
            "agent_type":"visual-qa","last_assistant_message":"5 kare kontrol edildi, sorun yok"}),
        )
        .unwrap();
        assert_eq!(e.text.as_deref(), Some("5 kare kontrol edildi, sorun yok"));
        assert_eq!(e.agent_type.as_deref(), Some("visual-qa"));
    }

    #[test]
    fn subagent_and_permission() {
        let e = n(json!({"session_id":"s","hook_event_name":"SubagentStart","agent_id":"a1","agent_type":"visual-qa"})).unwrap();
        assert_eq!(
            (e.kind, e.agent_type.as_deref()),
            (Kind::SubagentStart, Some("visual-qa"))
        );
        let p = n(json!({"session_id":"s","hook_event_name":"PermissionRequest","tool_name":"Write","tool_input":{"file_path":"a.ts"}})).unwrap();
        assert_eq!(p.kind, Kind::PermissionWait);
        let no = n(json!({"session_id":"s","hook_event_name":"Notification","message":"Claude needs your permission"})).unwrap();
        assert_eq!(no.text.as_deref(), Some("Claude needs your permission"));
    }

    #[test]
    fn tolerant() {
        assert!(n(json!({"hook_event_name":"PreToolUse"})).is_none()); // no session
        assert!(n(json!({"session_id":"s","hook_event_name":"FutureEvent"})).is_none());
        assert!(n(json!("str")).is_none());
        let e = n(json!({"session_id":"s","hook_event_name":"PreToolUse"})).unwrap();
        assert!(e.tool.is_none());
    }
}
