//! Daily Office Gazette (§5.7.7): rule-based news from local data, stored per day in SQLite.

use crate::db::{Db, local_day};
use crate::i18n::pick;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

const TEMPLATES: &str = include_str!("../../src/game/gazette/templates.tr.json");
const TEMPLATES_EN: &str = include_str!("../../src/game/gazette/templates.en.json");

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct News {
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub sessions: u32,
    /// (project name, main sessions), most first
    pub rooms: Vec<(String, u32)>,
    /// (agent type, subagent starts), most first
    pub agents: Vec<(String, u32)>,
    pub commits: u32,
    pub pushes: u32,
    /// (project name, phase)
    pub phases_done: Vec<(String, String)>,
    /// (project name, ms) of the longest main session span of the day
    pub marathon: Option<(String, i64)>,
    pub tests: u32,
    pub test_fails: u32,
    pub test_fixed: u32,
    pub prompts: u32,
    pub tools: u32,
    pub tokens: i64,
    pub messages: u32,
    /// Badges earned that day (§5.7.10).
    pub badges: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub day: String,
    pub created_at: i64,
    pub headline: News,
    pub items: Vec<News>,
    pub stats: Stats,
}

/// Local midnight bounds [from, to) of a "YYYY-MM-DD" day, ms.
pub fn day_bounds(day: &str) -> Option<(i64, i64)> {
    use chrono::{Duration, Local, NaiveDate, TimeZone};
    let d = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
    let at = |d: NaiveDate| {
        Local
            .from_local_datetime(&d.and_hms_opt(0, 0, 0)?)
            .earliest()
            .map(|t| t.timestamp_millis())
    };
    Some((at(d)?, at(d + Duration::days(1))?))
}

/// Collect the day's numbers. `commits` and `pushes` come from git (every project repo).
pub fn stats(db: &Db, day: &str, commits: u32, pushes: u32) -> Stats {
    let Some((from, to)) = day_bounds(day) else {
        return Stats::default();
    };
    let names: HashMap<String, String> = db
        .projects()
        .unwrap_or_default()
        .into_iter()
        .map(|p| (p.id, p.name))
        .collect();
    let name = |id: &str| names.get(id).cloned().unwrap_or_else(|| id.to_string());
    let mut st = Stats {
        commits,
        pushes,
        ..Default::default()
    };
    let mut sessions: HashMap<String, (String, i64, i64)> = HashMap::new();
    let mut agents: HashMap<String, u32> = HashMap::new();
    // per session: test failures waiting for a later passing test
    let mut open_fails: HashMap<String, u32> = HashMap::new();
    let mut seen_agents: std::collections::HashSet<(String, Option<String>)> = Default::default();
    for (ts, kind, sid, agent_id, agent_type, pid, cat, _summary) in
        db.events_between(from, to).unwrap_or_default()
    {
        if agent_id.is_none() {
            let e = sessions.entry(sid.clone()).or_insert((pid.clone(), ts, ts));
            e.1 = e.1.min(ts);
            e.2 = e.2.max(ts);
        }
        match kind.as_str() {
            "prompt" if agent_id.is_none() => st.prompts += 1,
            // hook and transcript may both report the same run: count each agent id once
            "subagent_start" if seen_agents.insert((sid.clone(), agent_id.clone())) => {
                *agents
                    .entry(
                        agent_type
                            .clone()
                            .unwrap_or_else(|| pick("alt ajan", "subagent").into()),
                    )
                    .or_default() += 1
            }
            "tool_ok" | "tool_fail" => {
                st.tools += 1;
                let ok = kind == "tool_ok";
                if cat.as_deref() == Some("test") {
                    st.tests += 1;
                    let key = format!("{sid}#{}", agent_id.as_deref().unwrap_or(""));
                    if !ok {
                        st.test_fails += 1;
                        *open_fails.entry(key).or_default() += 1;
                    } else if let Some(n) = open_fails.remove(&key) {
                        st.test_fixed += n;
                    }
                }
            }
            _ => {}
        }
    }
    st.sessions = sessions.len() as u32;
    let mut rooms: HashMap<String, u32> = HashMap::new();
    for (pid, _, _) in sessions.values() {
        *rooms.entry(pid.clone()).or_default() += 1;
    }
    let mut rooms: Vec<(String, u32)> = rooms.into_iter().map(|(p, n)| (name(&p), n)).collect();
    rooms.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    st.rooms = rooms;
    let mut agents: Vec<(String, u32)> = agents.into_iter().collect();
    agents.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then(a.0.to_lowercase().cmp(&b.0.to_lowercase()))
    });
    st.agents = agents;
    st.marathon = sessions
        .values()
        .map(|(p, a, b)| (name(p), b - a))
        .max_by(|x, y| x.1.cmp(&y.1).then(y.0.cmp(&x.0)))
        .filter(|m| m.1 > 0);
    st.badges = crate::achievements::earned_between(db, from, to);
    for (pid, kind, text) in db.milestones_on(day).unwrap_or_default() {
        if kind == "phase_done" {
            st.phases_done.push((name(&pid), text));
        }
    }
    let usage = db.usage_rows_since(day).unwrap_or_default();
    for u in usage.iter().filter(|u| u.day == day) {
        st.tokens += u.total();
        st.messages += 1;
    }
    st
}

fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

/// Pick one of the 3–5 phrasings of a news kind (deterministic per day) and fill placeholders.
pub fn render(day: &str, kind: &str, vars: &[(&str, String)]) -> String {
    let t: Value = serde_json::from_str(pick(TEMPLATES, TEMPLATES_EN)).unwrap_or(Value::Null);
    let list: Vec<&str> = t[kind]
        .as_array()
        .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
        .unwrap_or_default();
    let mut s = if list.is_empty() {
        kind.to_string()
    } else {
        list[(fnv(&format!("{day}/{kind}")) % list.len() as u64) as usize].to_string()
    };
    for (k, v) in vars {
        s = s.replace(&format!("{{{k}}}"), v);
    }
    s
}

pub fn duration(ms: i64) -> String {
    let m = ms / 60_000;
    if m >= 60 {
        format!(
            "{} {} {} {}",
            m / 60,
            pick("sa", "h"),
            m % 60,
            pick("dk", "min")
        )
    } else {
        format!("{} {}", m.max(1), pick("dk", "min"))
    }
}

/// Turn the numbers into a headline + short news, most interesting first. Pure.
pub fn compose(day: &str, st: &Stats, created_at: i64) -> Issue {
    let mut news: Vec<News> = vec![];
    let push = |news: &mut Vec<News>, kind: &str, text: String| {
        news.push(News {
            kind: kind.into(),
            text,
        })
    };
    // phases, grouped per room
    let mut per: Vec<(String, Vec<String>)> = vec![];
    for (p, f) in &st.phases_done {
        match per.iter_mut().find(|(q, _)| q == p) {
            Some((_, v)) => v.push(f.clone()),
            None => per.push((p.clone(), vec![f.clone()])),
        }
    }
    for (p, fs) in &per {
        if fs.len() == 1 {
            push(
                &mut news,
                "phase_done",
                render(
                    day,
                    "phase_done",
                    &[("proje", p.clone()), ("faz", fs[0].clone())],
                ),
            );
        } else {
            push(
                &mut news,
                "phase_done",
                render(
                    day,
                    "phase_many",
                    &[("proje", p.clone()), ("n", fs.len().to_string())],
                ),
            );
        }
    }
    for b in &st.badges {
        push(
            &mut news,
            "badge",
            render(day, "badge", &[("rozet", crate::i18n::badge(b))]),
        );
    }
    if st.commits > 0 || st.pushes > 0 {
        push(
            &mut news,
            "git",
            render(
                day,
                "git",
                &[
                    ("commit", st.commits.to_string()),
                    ("push", st.pushes.to_string()),
                ],
            ),
        );
    }
    if let Some((p, ms)) = &st.marathon
        && *ms >= 30 * 60_000
    {
        push(
            &mut news,
            "marathon",
            render(
                day,
                "marathon",
                &[("sure", duration(*ms)), ("proje", p.clone())],
            ),
        );
    }
    if let Some((p, n)) = st.rooms.first() {
        push(
            &mut news,
            "busiest",
            render(
                day,
                "busiest",
                &[("proje", p.clone()), ("n", n.to_string())],
            ),
        );
    }
    if let Some((a, n)) = st.agents.first() {
        let total: u32 = st.agents.iter().map(|x| x.1).sum();
        if st.agents.len() == 1 {
            push(
                &mut news,
                "agent",
                render(day, "agent", &[("ajan", a.clone()), ("n", n.to_string())]),
            );
        } else if st.agents[1].1 < *n {
            push(
                &mut news,
                "agent",
                render(
                    day,
                    "agent_top",
                    &[
                        ("ajan", a.clone()),
                        ("n", n.to_string()),
                        ("toplam", total.to_string()),
                    ],
                ),
            );
        } else {
            push(
                &mut news,
                "agent",
                render(
                    day,
                    "agent_many",
                    &[
                        ("toplam", total.to_string()),
                        ("tur", st.agents.len().to_string()),
                    ],
                ),
            );
        }
    }
    if st.test_fails > 0 {
        push(
            &mut news,
            "tests",
            render(
                day,
                "tests",
                &[
                    ("n", st.test_fails.to_string()),
                    ("m", st.test_fixed.to_string()),
                ],
            ),
        );
    } else if st.tests > 0 {
        push(
            &mut news,
            "tests",
            render(day, "tests_clean", &[("n", st.tests.to_string())]),
        );
    }
    if st.prompts > 0 || st.tools > 0 {
        push(
            &mut news,
            "work",
            render(
                day,
                "work",
                &[
                    ("istek", st.prompts.to_string()),
                    ("arac", st.tools.to_string()),
                ],
            ),
        );
    }
    if news.is_empty() {
        push(&mut news, "quiet", render(day, "quiet", &[]));
    }
    let headline = news.remove(0);
    Issue {
        day: day.to_string(),
        created_at,
        headline,
        items: news,
        stats: st.clone(),
    }
}

/// Generate and store the issue of `day` (own DB connection; git may take a moment).
pub fn print(db_path: &std::path::Path, day: &str) -> Option<Issue> {
    let db = Db::open(db_path).ok()?;
    let (from, to) = day_bounds(day)?;
    let mut seen = HashSet::new();
    let (mut commits, mut pushes) = (0, 0);
    for p in db.projects().unwrap_or_default() {
        if p.root.is_empty() || !seen.insert(p.root.clone()) {
            continue;
        }
        let root = std::path::Path::new(&p.root);
        commits += crate::gitinfo::commits_between(root, from, to);
        pushes += crate::gitinfo::pushes_between(root, from, to);
    }
    let st = stats(&db, day, commits, pushes);
    let issue = compose(day, &st, crate::commands::now_ms());
    let json = serde_json::to_string(&issue).ok()?;
    db.put_gazette(day, issue.created_at, &json).ok()?;
    Some(issue)
}

pub fn load(db: &Db, day: &str) -> Option<Issue> {
    serde_json::from_str(&db.get_gazette(day)?).ok()
}

/// "HH:MM" from settings (default 23:00) → minutes after midnight.
pub fn print_minute(v: Option<String>) -> u32 {
    v.and_then(|s| {
        let (h, m) = s.trim().split_once(':')?;
        let (h, m) = (h.parse::<u32>().ok()?, m.parse::<u32>().ok()?);
        (h < 24 && m < 60).then_some(h * 60 + m)
    })
    .unwrap_or(23 * 60)
}

/// Background printer: today's issue at the set time, yesterday's if it was missed.
/// Waits for `ready` (transcript backfill done) so a catch-up issue is not printed half-empty.
pub fn spawn_scheduler(
    app: tauri::AppHandle,
    db_path: PathBuf,
    ready: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    use chrono::Timelike;
    use tauri::Emitter;
    std::thread::spawn(move || {
        while !ready.load(std::sync::atomic::Ordering::SeqCst) {
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
        let mut first = true;
        loop {
            if let Ok(db) = Db::open(&db_path) {
                let now = chrono::Local::now();
                let today = local_day(now.timestamp_millis());
                let yesterday = local_day(now.timestamp_millis() - 86_400_000);
                let at = print_minute(db.get_setting("gazette_time"));
                let mut printed = None;
                if first
                    && db.get_gazette(&yesterday).is_none()
                    && let Some((f, t)) = day_bounds(&yesterday)
                    && !db.events_between(f, t).unwrap_or_default().is_empty()
                {
                    print(&db_path, &yesterday);
                }
                if now.hour() * 60 + now.minute() >= at && db.get_gazette(&today).is_none() {
                    printed = print(&db_path, &today);
                }
                if let Some(issue) = printed {
                    if crate::live::notifications_on(&app, "notify_gazette") {
                        use tauri_plugin_notification::NotificationExt;
                        let _ = app
                            .notification()
                            .builder()
                            .title(pick("Ofis Gazetesi basıldı", "The Office Gazette is out"))
                            .body(&issue.headline.text)
                            .show();
                    }
                    let _ = app.emit("gazette-printed", &issue.day);
                }
            }
            first = false;
            std::thread::sleep(std::time::Duration::from_secs(30));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::{AgentEvent, Kind, Source, ToolCategory, ToolInfo};

    fn ev(ts: i64, kind: Kind, sid: &str, pid: &str) -> AgentEvent {
        AgentEvent {
            id: format!("{ts}-{sid}-{}", kind.as_str()),
            ts,
            source: Source::Hook,
            kind,
            session_id: sid.into(),
            agent_id: None,
            agent_type: None,
            project_id: pid.into(),
            cwd: String::new(),
            tool: None,
            text: None,
            tool_use_id: None,
        }
    }

    fn tool(mut e: AgentEvent, cat: ToolCategory, summary: &str) -> AgentEvent {
        e.tool = Some(ToolInfo {
            name: "Bash".into(),
            category: cat,
            summary: summary.into(),
        });
        e
    }

    #[test]
    fn stats_and_compose() {
        let db = Db::open_in_memory().unwrap();
        let (from, _) = day_bounds("2026-12-14").unwrap();
        let t = |m: i64| from + 9 * 3_600_000 + m * 60_000;
        let mut evs = vec![
            ev(t(0), Kind::SessionStart, "s1", "p1"),
            ev(t(1), Kind::Prompt, "s1", "p1"),
            tool(
                ev(t(2), Kind::ToolFail, "s1", "p1"),
                ToolCategory::Test,
                "pnpm test",
            ),
            tool(
                ev(t(3), Kind::ToolFail, "s1", "p1"),
                ToolCategory::Test,
                "pnpm test",
            ),
            tool(
                ev(t(4), Kind::ToolOk, "s1", "p1"),
                ToolCategory::Test,
                "pnpm test",
            ),
            tool(
                ev(t(5), Kind::ToolFail, "s1", "p1"),
                ToolCategory::Test,
                "pnpm test",
            ),
            tool(
                ev(t(6), Kind::ToolOk, "s1", "p1"),
                ToolCategory::Git,
                "git push origin main",
            ),
            tool(
                ev(t(7), Kind::ToolOk, "s1", "p1"),
                ToolCategory::Git,
                "git commit -m x",
            ),
            ev(t(130), Kind::Idle, "s1", "p1"),
            ev(t(10), Kind::SessionStart, "s2", "p2"),
            ev(t(11), Kind::SessionStart, "s3", "p2"),
            // the next day does not count
            ev(t(24 * 60), Kind::Prompt, "s1", "p1"),
        ];
        // transcript-style result: no tool info, linked to its start by tool_use_id
        let mut start = tool(
            ev(t(8), Kind::ToolStart, "s1", "p1"),
            ToolCategory::Test,
            "cargo test",
        );
        start.tool_use_id = Some("tu1".into());
        let mut fail = ev(t(9), Kind::ToolFail, "s1", "p1");
        fail.tool_use_id = Some("tu1".into());
        fail.source = Source::Transcript;
        evs.push(start);
        evs.push(fail);
        let mut sub = ev(t(12), Kind::SubagentStart, "s2", "p2");
        sub.agent_id = Some("a1".into());
        sub.agent_type = Some("visual-qa".into());
        evs.push(sub);
        for e in &evs {
            db.insert_event(e).unwrap();
        }
        db.add_milestone(t(20), "p1", "phase_done", "6").unwrap();
        let st = stats(&db, "2026-12-14", 3, 2);
        assert_eq!(st.sessions, 3);
        assert_eq!(st.rooms[0], ("p2".into(), 2));
        assert_eq!(st.agents, vec![("visual-qa".into(), 1)]);
        assert_eq!((st.tests, st.test_fails, st.test_fixed), (5, 4, 2));
        assert_eq!((st.pushes, st.commits, st.prompts, st.tools), (2, 3, 1, 7));
        assert_eq!(st.marathon, Some(("p1".into(), 130 * 60_000)));
        let is = compose("2026-12-14", &st, 0);
        assert_eq!(is.headline.kind, "phase_done");
        assert!(is.headline.text.contains("p1") && is.headline.text.contains('6'));
        let kinds: Vec<_> = is.items.iter().map(|n| n.kind.as_str()).collect();
        assert_eq!(
            kinds,
            vec!["git", "marathon", "busiest", "agent", "tests", "work"]
        );
        assert!(is.items[1].text.contains("2 sa 10 dk"));
        // the same day always picks the same phrasing
        assert_eq!(compose("2026-12-14", &st, 5).items, is.items);
        assert_eq!(
            compose("2026-12-15", &Stats::default(), 0).headline.kind,
            "quiet"
        );
    }

    #[test]
    fn every_template_kind_has_three_to_five_phrasings() {
        let t: Value = serde_json::from_str(TEMPLATES).unwrap();
        for (k, v) in t.as_object().unwrap() {
            let n = v.as_array().unwrap().len();
            assert!((3..=5).contains(&n), "{k}: {n}");
        }
        assert_eq!(print_minute(None), 23 * 60);
        assert_eq!(print_minute(Some("07:30".into())), 450);
        assert_eq!(print_minute(Some("25:00".into())), 23 * 60);
    }
}
