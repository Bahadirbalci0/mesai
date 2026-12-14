//! Hook vs transcript de-duplication (§4). Hook events win.
//!
//! Rules for a transcript event:
//! 1. If a hook event with the same session + kind (+ tool_use_id when present) arrived
//!    within 5 s, it is a duplicate.
//! 2. If the session has delivered any hook event within the last 10 min, hooks are live
//!    for it and transcript-derived activity events are dropped entirely (the transcript
//!    usually lands *before* the matching hook, so rule 1 alone cannot catch it).

use crate::events::{AgentEvent, Kind};
use std::collections::HashMap;

const SAME_EVENT_MS: i64 = 5_000;
const HOOK_LIVE_MS: i64 = 10 * 60_000;

#[derive(Default)]
pub struct Deduper {
    exact: HashMap<(String, &'static str, String), i64>,
    session_hook_at: HashMap<String, i64>,
}

fn key(e: &AgentEvent) -> (String, &'static str, String) {
    (
        e.session_id.clone(),
        e.kind.as_str(),
        e.tool_use_id.clone().unwrap_or_default(),
    )
}

impl Deduper {
    pub fn note_hook(&mut self, e: &AgentEvent) {
        self.exact.insert(key(e), e.ts);
        let at = self
            .session_hook_at
            .entry(e.session_id.clone())
            .or_insert(e.ts);
        *at = (*at).max(e.ts);
        if self.exact.len() > 50_000 {
            let cutoff = e.ts - HOOK_LIVE_MS;
            self.exact.retain(|_, ts| *ts >= cutoff);
        }
    }

    pub fn hooks_live_for(&self, session: &str, now: i64) -> bool {
        self.session_hook_at
            .get(session)
            .is_some_and(|t| (now - t).abs() <= HOOK_LIVE_MS)
    }

    pub fn is_duplicate(&self, e: &AgentEvent) -> bool {
        if let Some(t) = self.exact.get(&key(e)) {
            if (e.ts - t).abs() <= SAME_EVENT_MS {
                return true;
            }
        }
        // compaction markers are cheap to keep; everything else follows the live rule
        !matches!(e.kind, Kind::CompactEnd) && self.hooks_live_for(&e.session_id, e.ts)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::Source;

    fn ev(source: Source, kind: Kind, session: &str, ts: i64, tu: Option<&str>) -> AgentEvent {
        AgentEvent {
            id: format!("{ts}"),
            ts,
            source,
            kind,
            session_id: session.into(),
            agent_id: None,
            agent_type: None,
            project_id: String::new(),
            cwd: String::new(),
            tool: None,
            text: None,
            tool_use_id: tu.map(str::to_string),
        }
    }

    #[test]
    fn same_tool_use_within_5s_is_dup() {
        let mut d = Deduper::default();
        d.note_hook(&ev(Source::Hook, Kind::ToolStart, "s", 1_000, Some("t1")));
        assert!(d.is_duplicate(&ev(
            Source::Transcript,
            Kind::ToolStart,
            "s",
            4_000,
            Some("t1")
        )));
    }

    #[test]
    fn other_sessions_unaffected() {
        let mut d = Deduper::default();
        d.note_hook(&ev(Source::Hook, Kind::ToolStart, "s", 1_000, Some("t1")));
        assert!(!d.is_duplicate(&ev(
            Source::Transcript,
            Kind::ToolStart,
            "other",
            1_000,
            Some("t1")
        )));
    }

    #[test]
    fn hooks_live_suppresses_transcript_activity() {
        let mut d = Deduper::default();
        d.note_hook(&ev(Source::Hook, Kind::Prompt, "s", 0, None));
        assert!(d.is_duplicate(&ev(
            Source::Transcript,
            Kind::ToolStart,
            "s",
            60_000,
            Some("x")
        )));
        // long after hooks went quiet → transcript is the fallback again
        assert!(!d.is_duplicate(&ev(
            Source::Transcript,
            Kind::ToolStart,
            "s",
            20 * 60_000,
            Some("x")
        )));
    }
}
