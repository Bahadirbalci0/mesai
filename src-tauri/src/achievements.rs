//! Achievements and levels (§5.7.10). XP rewards progress and finished work, never token use.
//! State lives in SQLite (tables `xp`, `badges`, setting `ach_state`); everything can be reset.

use crate::db::Db;
use crate::events::{AgentEvent, Kind, ToolCategory};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Rules {
    pub tool_ok: i64,
    pub test_fixed: i64,
    pub commit: i64,
    pub push: i64,
    pub phase_done: i64,
    pub subagent_done: i64,
}

impl Default for Rules {
    fn default() -> Self {
        Rules {
            tool_ok: 1,
            test_fixed: 15,
            commit: 10,
            push: 20,
            phase_done: 100,
            subagent_done: 5,
        }
    }
}

pub struct BadgeDef {
    pub id: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
    pub goal: i64,
}

pub const BADGES: [BadgeDef; 20] = [
    BadgeDef {
        id: "first_session",
        name: "İlk Adım",
        desc: "İlk oturum",
        goal: 1,
    },
    BadgeDef {
        id: "phase_hunter",
        name: "Faz Avcısı",
        desc: "5 faz tamamlandı",
        goal: 5,
    },
    BadgeDef {
        id: "project_finisher",
        name: "Proje Bitiren",
        desc: "Bir projede tüm fazlar tamam",
        goal: 1,
    },
    BadgeDef {
        id: "clean_streak",
        name: "Hatasız Seri",
        desc: "20 test arka arkaya başarılı",
        goal: 20,
    },
    BadgeDef {
        id: "recovery",
        name: "Toparlanma",
        desc: "Kırmızı testi 10 dk içinde yeşile çevirme",
        goal: 1,
    },
    BadgeDef {
        id: "push_master",
        name: "Push Ustası",
        desc: "50 push",
        goal: 50,
    },
    BadgeDef {
        id: "team_lead",
        name: "Ekip Lideri",
        desc: "Bir oturumda 5 farklı subagent",
        goal: 5,
    },
    BadgeDef {
        id: "cleaner",
        name: "Temizlikçi",
        desc: "10 compact",
        goal: 10,
    },
    BadgeDef {
        id: "night_owl",
        name: "Gece Kuşu",
        desc: "02:00'den sonra commit",
        goal: 1,
    },
    BadgeDef {
        id: "early_bird",
        name: "Erkenci",
        desc: "07:00'den önce oturum",
        goal: 1,
    },
    BadgeDef {
        id: "multi_arm",
        name: "Çok Kollu",
        desc: "Aynı anda 3 projede aktif oturum",
        goal: 3,
    },
    BadgeDef {
        id: "cat_friend",
        name: "Kedi Dostu",
        desc: "Kediyi 50 kez sevmek",
        goal: 50,
    },
    BadgeDef {
        id: "gazette_reader",
        name: "Gazete Okuru",
        desc: "7 gün üst üste gazete açmak",
        goal: 7,
    },
    BadgeDef {
        id: "librarian",
        name: "Kütüphaneci",
        desc: "5 farklı skill kullanmak",
        goal: 5,
    },
    BadgeDef {
        id: "toolbox",
        name: "Alet Çantası",
        desc: "5 farklı MCP kullanmak",
        goal: 5,
    },
    BadgeDef {
        id: "first_commit",
        name: "İlk Commit",
        desc: "İlk commit",
        goal: 1,
    },
    BadgeDef {
        id: "first_push",
        name: "Yörüngede",
        desc: "İlk push",
        goal: 1,
    },
    BadgeDef {
        id: "century",
        name: "Yüzlük",
        desc: "100 başarılı araç çağrısı",
        goal: 100,
    },
    BadgeDef {
        id: "marathon",
        name: "Maratoncu",
        desc: "4 saat süren bir oturum",
        goal: 4,
    },
    BadgeDef {
        id: "level_10",
        name: "Kıdemli",
        desc: "Ofis seviyesi 10",
        goal: 10,
    },
];

const ACTIVE_MS: i64 = 30 * 60_000;
const RECOVERY_MS: i64 = 10 * 60_000;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct SessionState {
    project: String,
    first: i64,
    last: i64,
    ended: bool,
    /// Time of the oldest test failure not yet followed by a passing test.
    fail_at: Option<i64>,
    agents: BTreeSet<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct State {
    sessions_seen: i64,
    phases: i64,
    projects_finished: i64,
    test_streak: i64,
    best_test_streak: i64,
    recoveries: i64,
    commits: i64,
    pushes: i64,
    compacts: i64,
    night_commits: i64,
    early_sessions: i64,
    best_concurrent: i64,
    pets: i64,
    gazette_days: BTreeSet<String>,
    best_gazette_streak: i64,
    skills: BTreeSet<String>,
    mcps: BTreeSet<String>,
    tools_ok: i64,
    best_team: i64,
    /// Longest main session span, ms.
    best_span: i64,
    sessions: BTreeMap<String, SessionState>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Award {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub ts: i64,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub awards: Vec<Award>,
    pub xp_changed: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Level {
    pub xp: i64,
    pub level: i64,
    /// XP inside the current level and XP needed for the next one.
    pub into: i64,
    pub need: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BadgeView {
    pub id: &'static str,
    pub name: &'static str,
    pub desc: &'static str,
    pub goal: i64,
    pub progress: i64,
    pub earned_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub global: Level,
    pub projects: BTreeMap<String, Level>,
    pub badges: Vec<BadgeView>,
    pub rules: Rules,
}

/// XP needed to go from level `n` to `n + 1`: 100 · n^1.5.
pub fn need_for(n: i64) -> i64 {
    (100.0 * (n as f64).powf(1.5)).round() as i64
}

pub fn level_of(xp: i64) -> Level {
    let (mut level, mut left) = (1, xp.max(0));
    while left >= need_for(level) {
        left -= need_for(level);
        level += 1;
    }
    Level {
        xp,
        level,
        into: left,
        need: need_for(level),
    }
}

fn local_hour(ts: i64) -> u32 {
    use chrono::{Local, TimeZone, Timelike};
    Local
        .timestamp_millis_opt(ts)
        .single()
        .map(|d| d.hour())
        .unwrap_or(12)
}

pub struct Engine {
    db: Db,
    rules: Rules,
    st: State,
}

impl Engine {
    pub fn new(db: Db) -> Engine {
        let rules = db
            .get_setting("xp_rules")
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let mut st: State = db
            .get_setting("ach_state")
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        // state saved before sessions were counted on first sight
        if st.sessions_seen == 0 {
            st.sessions_seen = st.sessions.len() as i64;
        }
        Engine { db, rules, st }
    }

    fn save(&mut self) {
        // keep the per-session map small: the 300 most recent sessions
        if self.st.sessions.len() > 300 {
            let mut by_last: Vec<(i64, String)> = self
                .st
                .sessions
                .iter()
                .map(|(k, v)| (v.last, k.clone()))
                .collect();
            by_last.sort();
            for (_, k) in by_last.iter().take(self.st.sessions.len() - 300) {
                self.st.sessions.remove(k);
            }
        }
        if let Ok(s) = serde_json::to_string(&self.st) {
            let _ = self.db.set_setting("ach_state", &s);
        }
    }

    fn add_xp(&self, project: &str, n: i64, out: &mut Outcome) {
        if n == 0 || project.is_empty() {
            return;
        }
        let _ = self.db.conn.execute(
            "INSERT INTO xp(project_id,xp) VALUES(?1,?2)
             ON CONFLICT(project_id) DO UPDATE SET xp=xp+excluded.xp",
            rusqlite::params![project, n],
        );
        out.xp_changed = true;
    }

    fn total_xp(&self) -> i64 {
        self.db
            .conn
            .query_row("SELECT COALESCE(SUM(xp),0) FROM xp", [], |r| r.get(0))
            .unwrap_or(0)
    }

    fn earned(&self) -> BTreeMap<String, i64> {
        let mut out = BTreeMap::new();
        if let Ok(mut st) = self.db.conn.prepare("SELECT id,earned_at FROM badges")
            && let Ok(rows) =
                st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
        {
            out.extend(rows.flatten());
        }
        out
    }

    fn progress(&self, id: &str) -> i64 {
        let s = &self.st;
        match id {
            "first_session" => s.sessions_seen,
            "phase_hunter" => s.phases,
            "project_finisher" => s.projects_finished,
            "clean_streak" => s.best_test_streak,
            "recovery" => s.recoveries,
            "push_master" | "first_push" => s.pushes,
            "team_lead" => s.best_team,
            "cleaner" => s.compacts,
            "night_owl" => s.night_commits,
            "early_bird" => s.early_sessions,
            "multi_arm" => s.best_concurrent,
            "cat_friend" => s.pets,
            "gazette_reader" => s.best_gazette_streak,
            "librarian" => s.skills.len() as i64,
            "toolbox" => s.mcps.len() as i64,
            "first_commit" => s.commits,
            "century" => s.tools_ok,
            "marathon" => s.best_span / 3_600_000,
            "level_10" => level_of(self.total_xp()).level,
            _ => 0,
        }
    }

    /// Store badges whose goal is reached now.
    fn check(&self, ts: i64, project: &str, out: &mut Outcome) {
        let have = self.earned();
        for b in &BADGES {
            if have.contains_key(b.id) || self.progress(b.id) < b.goal {
                continue;
            }
            let _ = self.db.conn.execute(
                "INSERT OR IGNORE INTO badges(id,earned_at,project_id) VALUES(?1,?2,?3)",
                rusqlite::params![b.id, ts, project],
            );
            out.awards.push(Award {
                id: b.id.into(),
                name: b.name.into(),
                desc: b.desc.into(),
                ts,
            });
        }
    }

    pub fn observe_events(&mut self, evs: &[AgentEvent]) -> Outcome {
        let mut out = Outcome::default();
        for e in evs {
            self.observe(e, &mut out);
            self.check(e.ts, &e.project_id, &mut out);
        }
        if !evs.is_empty() {
            self.save();
        }
        out
    }

    fn observe(&mut self, e: &AgentEvent, out: &mut Outcome) {
        let main = e.agent_id.is_none();
        // a session counts the first time it is seen (it may have started before the app)
        let fresh = !self.st.sessions.contains_key(&e.session_id);
        if fresh && main {
            self.st.sessions_seen += 1;
            if (4..7).contains(&local_hour(e.ts)) {
                self.st.early_sessions += 1;
            }
        }
        let s = self
            .st
            .sessions
            .entry(e.session_id.clone())
            .or_insert_with(|| SessionState {
                project: e.project_id.clone(),
                first: e.ts,
                last: e.ts,
                ..Default::default()
            });
        if main {
            s.first = s.first.min(e.ts);
            s.last = s.last.max(e.ts);
            let span = s.last - s.first;
            self.st.best_span = self.st.best_span.max(span);
        }
        let cat = e.tool.as_ref().map(|t| t.category);
        match e.kind {
            Kind::SessionStart if main => s.ended = false,
            Kind::SessionEnd if main => s.ended = true,
            Kind::SubagentStart => {
                if let Some(t) = &e.agent_type {
                    s.agents.insert(t.clone());
                    self.st.best_team = self.st.best_team.max(s.agents.len() as i64);
                }
            }
            Kind::SubagentStop => self.add_xp(&e.project_id, self.rules.subagent_done, out),
            Kind::CompactEnd => self.st.compacts += 1,
            Kind::ToolOk | Kind::ToolFail => {
                let ok = e.kind == Kind::ToolOk;
                if ok {
                    self.st.tools_ok += 1;
                    self.add_xp(&e.project_id, self.rules.tool_ok, out);
                }
                if cat == Some(ToolCategory::Test) {
                    let s = self.st.sessions.get_mut(&e.session_id).unwrap();
                    if ok {
                        self.st.test_streak += 1;
                        self.st.best_test_streak =
                            self.st.best_test_streak.max(self.st.test_streak);
                        if let Some(f) = s.fail_at.take() {
                            self.add_xp(&e.project_id, self.rules.test_fixed, out);
                            if e.ts - f <= RECOVERY_MS {
                                self.st.recoveries += 1;
                            }
                        }
                    } else {
                        self.st.test_streak = 0;
                        s.fail_at.get_or_insert(e.ts);
                    }
                }
                if ok && let Some(t) = &e.tool {
                    match t.category {
                        ToolCategory::Skill if !t.summary.is_empty() => {
                            self.st.skills.insert(t.summary.clone());
                        }
                        ToolCategory::Mcp => {
                            if let Some(server) = t.name.split("__").nth(1) {
                                self.st.mcps.insert(server.to_string());
                            }
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
        // projects with a live main session right now
        let projects: BTreeSet<&str> = self
            .st
            .sessions
            .values()
            .filter(|s| !s.ended && e.ts - s.last <= ACTIVE_MS && s.last <= e.ts)
            .map(|s| s.project.as_str())
            .collect();
        self.st.best_concurrent = self.st.best_concurrent.max(projects.len() as i64);
    }

    /// Board milestones: "commit" | "push" | "phase_done" | "project_done".
    pub fn milestone(&mut self, kind: &str, project: &str, ts: i64) -> Outcome {
        let mut out = Outcome::default();
        match kind {
            "commit" => {
                self.st.commits += 1;
                if (2..6).contains(&local_hour(ts)) {
                    self.st.night_commits += 1;
                }
                self.add_xp(project, self.rules.commit, &mut out);
            }
            "push" => {
                self.st.pushes += 1;
                self.add_xp(project, self.rules.push, &mut out);
            }
            "phase_done" => {
                self.st.phases += 1;
                self.add_xp(project, self.rules.phase_done, &mut out);
            }
            "project_done" => self.st.projects_finished += 1,
            _ => return out,
        }
        self.check(ts, project, &mut out);
        self.save();
        out
    }

    pub fn pet(&mut self, ts: i64) -> Outcome {
        let mut out = Outcome::default();
        self.st.pets += 1;
        self.check(ts, "", &mut out);
        self.save();
        out
    }

    /// The gazette was opened on local `day` ("YYYY-MM-DD").
    pub fn gazette_opened(&mut self, day: &str, ts: i64) -> Outcome {
        let mut out = Outcome::default();
        if self.st.gazette_days.insert(day.to_string()) {
            self.st.best_gazette_streak = self
                .st
                .best_gazette_streak
                .max(streak_ending(&self.st.gazette_days, day));
            self.check(ts, "", &mut out);
            self.save();
        }
        out
    }

    pub fn snapshot(&self) -> Snapshot {
        let mut projects = BTreeMap::new();
        if let Ok(mut st) = self.db.conn.prepare("SELECT project_id,xp FROM xp")
            && let Ok(rows) =
                st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
        {
            for (p, x) in rows.flatten() {
                projects.insert(p, level_of(x));
            }
        }
        let earned = self.earned();
        Snapshot {
            global: level_of(self.total_xp()),
            projects,
            badges: BADGES
                .iter()
                .map(|b| BadgeView {
                    id: b.id,
                    name: b.name,
                    desc: b.desc,
                    goal: b.goal,
                    progress: self.progress(b.id).min(b.goal),
                    earned_at: earned.get(b.id).copied(),
                })
                .collect(),
            rules: self.rules,
        }
    }

    /// Clear XP, badges and counters but keep what history cannot rebuild (cat pets, the days
    /// the gazette was read). Used by the history rebuild.
    pub fn reset_keeping_personal(&mut self) {
        let pets = self.st.pets;
        let days = std::mem::take(&mut self.st.gazette_days);
        let streak = self.st.best_gazette_streak;
        self.reset();
        self.st.pets = pets;
        self.st.gazette_days = days;
        self.st.best_gazette_streak = streak;
        self.save();
        let now = chrono::Utc::now().timestamp_millis();
        let mut out = Outcome::default();
        self.check(now, "", &mut out);
    }

    pub fn db(&self) -> &Db {
        &self.db
    }

    pub fn reset(&mut self) {
        let _ = self
            .db
            .conn
            .execute_batch("DELETE FROM xp; DELETE FROM badges;");
        self.st = State::default();
        self.save();
    }
}

/// Consecutive days up to and including `day` that are in `days`.
fn streak_ending(days: &BTreeSet<String>, day: &str) -> i64 {
    use chrono::{Duration, NaiveDate};
    let Ok(mut d) = NaiveDate::parse_from_str(day, "%Y-%m-%d") else {
        return 0;
    };
    let mut n = 0;
    while days.contains(&d.format("%Y-%m-%d").to_string()) {
        n += 1;
        d -= Duration::days(1);
    }
    n
}

/// Badges earned in [from, to), names — for the gazette.
pub fn earned_between(db: &Db, from: i64, to: i64) -> Vec<String> {
    let mut out = vec![];
    if let Ok(mut st) = db
        .conn
        .prepare("SELECT id FROM badges WHERE earned_at>=?1 AND earned_at<?2 ORDER BY earned_at")
        && let Ok(rows) = st.query_map(rusqlite::params![from, to], |r| r.get::<_, String>(0))
    {
        for id in rows.flatten() {
            if let Some(b) = BADGES.iter().find(|b| b.id == id) {
                out.push(b.name.to_string());
            }
        }
    }
    out
}

/// Shared engine + broadcasting of awards and XP changes to all windows.
pub struct AchState(pub std::sync::Mutex<Engine>);

pub fn publish(app: &tauri::AppHandle, out: Outcome) {
    use tauri::{Emitter, Manager};
    for a in &out.awards {
        let _ = app.emit("achievement", a);
    }
    if (out.xp_changed || !out.awards.is_empty())
        && let Some(st) = app.try_state::<AchState>()
        && let Ok(e) = st.0.lock()
    {
        let _ = app.emit("xp-update", e.snapshot());
    }
}

/// Run `f` on the shared engine (if the app has one) and broadcast the outcome.
pub fn with(app: &tauri::AppHandle, f: impl FnOnce(&mut Engine) -> Outcome) {
    use tauri::Manager;
    let Some(st) = app.try_state::<AchState>() else {
        return;
    };
    let out = match st.0.lock() {
        Ok(mut e) => f(&mut e),
        Err(_) => return,
    };
    publish(app, out);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::{Source, ToolInfo};

    fn ev(ts: i64, kind: Kind, sid: &str, pid: &str) -> AgentEvent {
        AgentEvent {
            id: format!("{ts}{sid}{}", kind.as_str()),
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
    fn tool(mut e: AgentEvent, name: &str, cat: ToolCategory, summary: &str) -> AgentEvent {
        e.tool = Some(ToolInfo {
            name: name.into(),
            category: cat,
            summary: summary.into(),
        });
        e
    }
    fn sub(mut e: AgentEvent, ty: &str) -> AgentEvent {
        e.agent_id = Some(format!("a-{ty}"));
        e.agent_type = Some(ty.into());
        e
    }
    fn earned(e: &Engine) -> Vec<&'static str> {
        e.snapshot()
            .badges
            .iter()
            .filter(|b| b.earned_at.is_some())
            .map(|b| b.id)
            .collect()
    }
    /// Noon of 2026-12-14, local time.
    fn noon() -> i64 {
        crate::gazette::day_bounds("2026-12-14").unwrap().0 + 12 * 3_600_000
    }

    #[test]
    fn levels_follow_the_curve() {
        assert_eq!(need_for(1), 100);
        assert_eq!(need_for(4), 800);
        assert_eq!(level_of(0).level, 1);
        assert_eq!(level_of(99).level, 1);
        let l = level_of(100 + 283 + 10);
        assert_eq!((l.level, l.into, l.need), (3, 10, 520));
    }

    #[test]
    fn badges_from_fixture_events() {
        let mut e = Engine::new(Db::open_in_memory().unwrap());
        let t = noon();
        let m = 60_000;
        let mut evs = vec![ev(t, Kind::SessionStart, "s1", "p1")];
        // red test, green 5 minutes later: Toparlanma + 15 XP; then 20 green in a row
        evs.push(tool(
            ev(t + m, Kind::ToolFail, "s1", "p1"),
            "Bash",
            ToolCategory::Test,
            "pnpm test",
        ));
        evs.push(tool(
            ev(t + 6 * m, Kind::ToolOk, "s1", "p1"),
            "Bash",
            ToolCategory::Test,
            "pnpm test",
        ));
        for i in 0..19 {
            evs.push(tool(
                ev(t + 7 * m + i, Kind::ToolOk, "s1", "p1"),
                "Bash",
                ToolCategory::Test,
                "cargo test",
            ));
        }
        // five subagent types in one session, five skills, five MCP servers
        for ty in ["visual-qa", "data-qa", "Explore", "Plan", "general-purpose"] {
            evs.push(sub(ev(t + 30 * m, Kind::SubagentStart, "s1", "p1"), ty));
        }
        for s in ["a", "b", "c", "d", "e"] {
            evs.push(tool(
                ev(t + 31 * m, Kind::ToolOk, "s1", "p1"),
                "Skill",
                ToolCategory::Skill,
                s,
            ));
            evs.push(tool(
                ev(t + 31 * m, Kind::ToolOk, "s1", "p1"),
                &format!("mcp__{s}srv__x"),
                ToolCategory::Mcp,
                "x",
            ));
        }
        // three projects active at once
        evs.push(ev(t + 40 * m, Kind::SessionStart, "s2", "p2"));
        evs.push(ev(t + 41 * m, Kind::SessionStart, "s3", "p3"));
        for i in 0..10 {
            evs.push(ev(t + 50 * m + i, Kind::CompactEnd, "s2", "p2"));
        }
        // a session spanning 4 hours
        evs.push(ev(t + 4 * 60 * m, Kind::Prompt, "s1", "p1"));
        let out = e.observe_events(&evs);
        let got = earned(&e);
        for id in [
            "first_session",
            "recovery",
            "clean_streak",
            "team_lead",
            "librarian",
            "toolbox",
            "multi_arm",
            "cleaner",
            "marathon",
        ] {
            assert!(got.contains(&id), "missing {id}: {got:?}");
        }
        assert!(!got.contains(&"early_bird") && !got.contains(&"century"));
        assert_eq!(out.awards.len(), got.len());
        // XP: 20 green tests + 10 tool ok + 15 for the fix
        assert_eq!(e.snapshot().projects["p1"].xp, 20 + 10 + 15);
        // a session first seen mid-way (started before the app) still counts
        let mut e2 = Engine::new(Db::open_in_memory().unwrap());
        e2.observe_events(&[ev(t, Kind::Prompt, "late", "p1")]);
        assert!(earned(&e2).contains(&"first_session"));
        // the same badge is never awarded twice
        assert!(
            e.observe_events(&[ev(t + 5 * 60 * m, Kind::SessionStart, "s9", "p1")])
                .awards
                .is_empty()
        );
    }

    #[test]
    fn milestones_pets_gazette_and_reset() {
        let db = Db::open_in_memory().unwrap();
        let mut e = Engine::new(db);
        let (from, _) = crate::gazette::day_bounds("2026-12-14").unwrap();
        let night = from + 3 * 3_600_000;
        assert_eq!(
            e.milestone("commit", "p", night)
                .awards
                .iter()
                .map(|a| a.id.as_str())
                .collect::<Vec<_>>(),
            ["night_owl", "first_commit"]
        );
        e.milestone("push", "p", night);
        for _ in 0..5 {
            e.milestone("phase_done", "p", night);
        }
        e.milestone("project_done", "p", night);
        for _ in 0..50 {
            e.pet(night);
        }
        for d in 8..=14 {
            e.gazette_opened(&format!("2026-12-{d:02}"), night);
        }
        let got = earned(&e);
        for id in [
            "first_push",
            "phase_hunter",
            "project_finisher",
            "cat_friend",
            "gazette_reader",
        ] {
            assert!(got.contains(&id), "missing {id}");
        }
        // 10 + 20 + 5·100 = 530 XP → level 3
        assert_eq!(e.snapshot().global, level_of(530));
        assert_eq!(e.snapshot().global.level, 3);
        assert_eq!(
            earned_between(&e.db, from, from + 86_400_000).len(),
            got.len()
        );
        e.reset();
        assert!(earned(&e).is_empty());
        assert_eq!(e.snapshot().global.xp, 0);
        // state survives a restart
        e.pet(night);
        let s = e.db.get_setting("ach_state").unwrap();
        assert!(s.contains("\"pets\":1"));
    }
}
