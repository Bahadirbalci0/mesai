//! Stuck-agent watchdog (§5.7.3). Pure logic: feed events with `observe`, call `tick` periodically.
//! "JSONL did not change" is covered by `observe`: every new transcript line that matters becomes
//! an event, so silence in both hooks and transcripts means no events at all.
use crate::events::{AgentEvent, Kind};
use crate::i18n::english;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};

#[derive(Debug, Clone)]
pub struct Thresholds {
    pub shell_ms: i64,
    pub tool_ms: i64,
    pub prompt_ms: i64,
    pub error_window_ms: i64,
    pub error_count: usize,
    pub ghost_ms: i64,
    pub cooldown_ms: i64,
}

const MIN: i64 = 60_000;

impl Default for Thresholds {
    fn default() -> Self {
        Thresholds {
            shell_ms: 15 * MIN,
            tool_ms: 3 * MIN,
            prompt_ms: 5 * MIN,
            error_window_ms: 2 * MIN,
            error_count: 3,
            ghost_ms: 30 * MIN,
            cooldown_ms: 10 * MIN,
        }
    }
}

impl Thresholds {
    /// Overrides from the settings table (`wd_<name>_min`), whole minutes.
    pub fn from_settings(get: impl Fn(&str) -> Option<String>) -> Self {
        let mut t = Thresholds::default();
        let m = |k: &str, d: i64| {
            get(k)
                .and_then(|v| v.parse::<i64>().ok())
                .filter(|v| *v > 0)
                .map(|v| v * MIN)
                .unwrap_or(d)
        };
        t.shell_ms = m("wd_shell_min", t.shell_ms);
        t.tool_ms = m("wd_tool_min", t.tool_ms);
        t.prompt_ms = m("wd_prompt_min", t.prompt_ms);
        t.ghost_ms = m("wd_ghost_min", t.ghost_ms);
        t.error_window_ms = m("wd_err_window_min", t.error_window_ms);
        if let Some(n) = get("wd_err_count")
            .and_then(|v| v.parse::<usize>().ok())
            .filter(|n| *n >= 2)
        {
            t.error_count = n;
        }
        t
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    pub session_id: String,
    pub project_id: String,
    /// "stuck" | "errors" | "clear"
    pub kind: &'static str,
    pub text: String,
    pub ts: i64,
}

#[derive(Default)]
struct Sess {
    project_id: String,
    cwd: String,
    last_event: i64,
    open_tools: HashMap<String, (String, i64)>,
    prompt_at: Option<i64>,
    waiting: bool,
    fails: VecDeque<i64>,
    last_alert: HashMap<&'static str, i64>,
    alerted: bool,
}

pub struct Watchdog {
    pub th: Thresholds,
    sessions: HashMap<String, Sess>,
}

fn is_shell(name: &str) -> bool {
    matches!(name, "Bash" | "PowerShell")
}

impl Watchdog {
    /// Settings changed: new thresholds apply from the next check.
    pub fn set_thresholds(&mut self, th: Thresholds) {
        self.th = th;
    }

    pub fn new(th: Thresholds) -> Self {
        Watchdog {
            th,
            sessions: HashMap::new(),
        }
    }

    pub fn tracked(&self) -> usize {
        self.sessions.len()
    }

    /// Register a session known to be running (app start) without any event.
    pub fn seed(&mut self, session_id: &str, project_id: &str, cwd: &str, last_event: i64) {
        let s = self.sessions.entry(session_id.to_string()).or_default();
        s.project_id = project_id.to_string();
        s.cwd = cwd.to_string();
        s.last_event = s.last_event.max(last_event);
    }

    fn cooled(th: &Thresholds, s: &mut Sess, kind: &'static str, now: i64) -> bool {
        match s.last_alert.get(kind) {
            Some(t) if now - t < th.cooldown_ms => false,
            _ => {
                s.last_alert.insert(kind, now);
                true
            }
        }
    }

    pub fn observe(&mut self, e: &AgentEvent) -> Vec<Alert> {
        let mut out = vec![];
        if e.kind == Kind::SessionEnd && e.agent_id.is_none() {
            self.sessions.remove(&e.session_id);
            return out;
        }
        let th = self.th.clone();
        let s = self.sessions.entry(e.session_id.clone()).or_default();
        s.project_id = e.project_id.clone();
        s.cwd = e.cwd.clone();
        s.last_event = s.last_event.max(e.ts);
        let mk = |kind: &'static str, text: String| Alert {
            session_id: e.session_id.clone(),
            project_id: e.project_id.clone(),
            kind,
            text,
            ts: e.ts,
        };
        // any sign of life clears a shown "stuck" marker
        let progressed = !matches!(e.kind, Kind::Notification);
        if s.alerted && progressed && e.kind != Kind::ToolFail && e.kind != Kind::ApiError {
            s.alerted = false;
            out.push(mk("clear", String::new()));
        }
        s.waiting = e.kind == Kind::PermissionWait || (s.waiting && e.kind == Kind::Notification);
        s.prompt_at = if e.kind == Kind::Prompt {
            Some(e.ts)
        } else {
            None
        };
        match e.kind {
            Kind::ToolStart => {
                let name = e.tool.as_ref().map(|t| t.name.clone()).unwrap_or_default();
                let key = e
                    .tool_use_id
                    .clone()
                    .unwrap_or_else(|| format!("{}@{}", name, e.ts));
                s.open_tools.insert(key, (name, e.ts));
            }
            Kind::ToolOk | Kind::ToolFail => match &e.tool_use_id {
                Some(id) if s.open_tools.contains_key(id) => {
                    s.open_tools.remove(id);
                }
                _ => {
                    // no id: close the oldest open tool
                    if let Some(k) = s
                        .open_tools
                        .iter()
                        .min_by_key(|(_, v)| v.1)
                        .map(|(k, _)| k.clone())
                    {
                        s.open_tools.remove(&k);
                    }
                }
            },
            Kind::Idle | Kind::Interrupt | Kind::Prompt => s.open_tools.clear(),
            _ => {}
        }
        if matches!(e.kind, Kind::ToolFail | Kind::ApiError) {
            s.fails.push_back(e.ts);
            while s
                .fails
                .front()
                .is_some_and(|t| e.ts - t > th.error_window_ms)
            {
                s.fails.pop_front();
            }
            if s.fails.len() >= th.error_count && Self::cooled(&th, s, "errors", e.ts) {
                s.alerted = true;
                out.push(mk(
                    "errors",
                    if english() {
                        format!("Error streak: {} errors", s.fails.len())
                    } else {
                        format!("Hata serisi: {} hata / 2 dk", s.fails.len())
                    },
                ));
            }
        }
        out
    }

    /// Periodic check. Returns alerts and synthetic `session_end` events for ghost sessions.
    pub fn tick(&mut self, now: i64) -> (Vec<Alert>, Vec<AgentEvent>) {
        let th = self.th.clone();
        let mut alerts = vec![];
        let mut ghosts = vec![];
        for (id, s) in self.sessions.iter_mut() {
            if now - s.last_event >= th.ghost_ms {
                ghosts.push(id.clone());
                continue;
            }
            if s.waiting {
                continue; // waiting for the user is not "stuck"
            }
            let mut stuck: Option<String> = None;
            for (name, start) in s.open_tools.values() {
                let limit = if is_shell(name) {
                    th.shell_ms
                } else {
                    th.tool_ms
                };
                if now - start >= limit {
                    stuck = Some({
                        let m = (now - start) / MIN;
                        if english() {
                            format!("{name} running for {m} min")
                        } else {
                            format!("{name} {m} dk sürüyor")
                        }
                    });
                    break;
                }
            }
            if stuck.is_none()
                && let Some(p) = s.prompt_at
                && now - p >= th.prompt_ms
                && s.last_event == p
            {
                stuck = Some({
                    let m = (now - p) / MIN;
                    if english() {
                        format!("No answer for {m} min")
                    } else {
                        format!("İstek {m} dk cevapsız")
                    }
                });
            }
            if let Some(text) = stuck
                && Self::cooled(&th, s, "stuck", now)
            {
                s.alerted = true;
                alerts.push(Alert {
                    session_id: id.clone(),
                    project_id: s.project_id.clone(),
                    kind: "stuck",
                    text,
                    ts: now,
                });
            }
        }
        let mut evs = vec![];
        for id in ghosts {
            if let Some(s) = self.sessions.remove(&id) {
                evs.push(AgentEvent {
                    id: format!("w:{id}:{now}"),
                    ts: now,
                    source: crate::events::Source::Transcript,
                    kind: Kind::SessionEnd,
                    session_id: id,
                    agent_id: None,
                    agent_type: None,
                    project_id: s.project_id,
                    cwd: s.cwd,
                    tool: None,
                    text: Some("hayalet oturum: 30 dk olay yok".into()),
                    tool_use_id: None,
                });
            }
        }
        (alerts, evs)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::{Source, ToolCategory, ToolInfo};

    fn ev(kind: Kind, ts: i64, tool: Option<&str>, id: Option<&str>) -> AgentEvent {
        AgentEvent {
            id: format!("{ts}"),
            ts,
            source: Source::Hook,
            kind,
            session_id: "s".into(),
            agent_id: None,
            agent_type: None,
            project_id: "p".into(),
            cwd: "c".into(),
            tool: tool.map(|n| ToolInfo {
                name: n.into(),
                category: ToolCategory::Other,
                summary: String::new(),
            }),
            text: None,
            tool_use_id: id.map(String::from),
        }
    }

    /// Fixture: a tool that never finishes (the "artificially held" tool of the Faz 5 acceptance).
    fn stuck_fixture() -> Vec<AgentEvent> {
        let text = include_str!("../../tests/fixtures/hook-events/stuck.jsonl");
        text.lines()
            .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
            // only the main stuck session; "alert" lines are replay-only (what this module emits)
            .filter(|v| v["sessionId"] == "s-stuck" && v.get("alert").is_none())
            .map(|v| {
                let kind = Kind::parse(v["kind"].as_str().unwrap()).unwrap();
                let ts = (v["t"].as_f64().unwrap() * 1000.0) as i64;
                ev(
                    kind,
                    ts,
                    v["tool"]["name"].as_str(),
                    v["toolUseId"].as_str(),
                )
            })
            .collect()
    }

    #[test]
    fn stuck_tool_alerts_exactly_at_threshold() {
        let mut w = Watchdog::new(Thresholds::default());
        for e in stuck_fixture() {
            w.observe(&e);
        }
        // fixture: Read t1 starts at 10 s and never finishes
        assert!(w.tick(10_000 + 3 * MIN - 1).0.is_empty());
        let (a, _) = w.tick(10_000 + 3 * MIN);
        assert_eq!(a.len(), 1);
        assert_eq!(a[0].kind, "stuck");
        assert!(a[0].text.starts_with("Read 3 dk"));
        // cooldown: no repeat for 10 minutes
        assert!(w.tick(10_000 + 5 * MIN).0.is_empty());
        // progress clears it
        let c = w.observe(&ev(Kind::ToolOk, 10_000 + 6 * MIN, None, Some("t1")));
        assert_eq!(c[0].kind, "clear");
    }

    #[test]
    fn shell_has_a_longer_threshold_and_permission_pauses() {
        let mut w = Watchdog::new(Thresholds::default());
        w.observe(&ev(Kind::ToolStart, 0, Some("Bash"), Some("b")));
        assert!(w.tick(14 * MIN).0.is_empty());
        assert_eq!(w.tick(15 * MIN).0.len(), 1);

        let mut w = Watchdog::new(Thresholds::default());
        w.observe(&ev(Kind::ToolStart, 0, Some("Edit"), Some("e")));
        w.observe(&ev(Kind::PermissionWait, 1000, Some("Edit"), None));
        assert!(w.tick(20 * MIN).0.is_empty());
    }

    #[test]
    fn unanswered_prompt_and_error_streak() {
        let mut w = Watchdog::new(Thresholds::default());
        w.observe(&ev(Kind::Prompt, 0, None, None));
        assert!(w.tick(5 * MIN - 1).0.is_empty());
        assert_eq!(w.tick(5 * MIN).0[0].text, "İstek 5 dk cevapsız");

        let mut w = Watchdog::new(Thresholds::default());
        assert!(w.observe(&ev(Kind::ToolFail, 0, None, None)).is_empty());
        assert!(
            w.observe(&ev(Kind::ApiError, 30_000, None, None))
                .is_empty()
        );
        let a = w.observe(&ev(Kind::ToolFail, 60_000, None, None));
        assert_eq!(a[0].kind, "errors");
        // spread over more than 2 minutes: no alert
        let mut w = Watchdog::new(Thresholds::default());
        for t in [0, 70_000, 140_000] {
            assert!(w.observe(&ev(Kind::ToolFail, t, None, None)).is_empty());
        }
    }

    #[test]
    fn ghost_sessions_end_after_30_minutes_of_silence() {
        let mut w = Watchdog::new(Thresholds::default());
        w.observe(&ev(Kind::Idle, 0, None, None));
        assert!(w.tick(30 * MIN - 1).1.is_empty());
        let (_, g) = w.tick(30 * MIN);
        assert_eq!(g.len(), 1);
        assert_eq!(g[0].kind, Kind::SessionEnd);
        assert_eq!(w.tracked(), 0);
    }

    #[test]
    fn settings_override_thresholds() {
        let t = Thresholds::from_settings(|k| (k == "wd_tool_min").then(|| "1".to_string()));
        assert_eq!(t.tool_ms, MIN);
        assert_eq!(t.shell_ms, 15 * MIN);
    }

    #[test]
    fn error_streak_thresholds_come_from_settings() {
        let t = Thresholds::from_settings(|k| match k {
            "wd_err_count" => Some("5".into()),
            "wd_err_window_min" => Some("4".into()),
            "wd_ghost_min" => Some("bozuk".into()),
            _ => None,
        });
        assert_eq!(t.error_count, 5);
        assert_eq!(t.error_window_ms, 4 * MIN);
        assert_eq!(t.ghost_ms, 30 * MIN); // invalid values keep the default
        let t = Thresholds::from_settings(|k| (k == "wd_err_count").then(|| "1".into()));
        assert_eq!(t.error_count, 3); // a streak needs at least 2 errors
    }
}
