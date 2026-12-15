//! One-time rebuild of XP and badges from history (§5.7.9): past transcripts, every commit and
//! push in the projects' git history, and finished phases in their progress files. Without it the
//! achievements only count what happened after the app was installed.
//!
//! The rebuild replaces the counters with values computed from the full history (which also
//! contains everything observed live so far); only what history cannot know is kept: cat pets
//! and the days the gazette was read.

use crate::achievements::Engine;
use crate::db::Db;
use crate::events::{AgentEvent, Kind};
use crate::{gitinfo, ingest::Ingestor, progress, projects, transcript};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

pub const DONE_KEY: &str = "ach_history";

/// Something that happened, in time order: an agent event or a board milestone.
pub enum Item {
    Event(Box<AgentEvent>),
    Milestone(&'static str, String),
}

/// Everything history knows, oldest first.
pub fn collect(transcripts: &Path) -> Vec<(i64, Item)> {
    let mut items: Vec<(i64, Item)> = vec![];
    let Ok(db) = Db::open_in_memory() else {
        return items;
    };
    let mut ing = Ingestor::new(db);
    let mut roots: BTreeMap<String, PathBuf> = BTreeMap::new();
    for p in transcript::discover(transcripts) {
        let Ok(evs) = ing.ingest_file(&p, 0) else {
            continue;
        };
        // a subagent file without hooks has no stop event: it stopped at its last line
        let mut last: HashMap<(String, String), AgentEvent> = HashMap::new();
        // transcript tool results carry only the tool_use_id: give them the tool of their start
        let mut started: HashMap<String, crate::events::ToolInfo> = HashMap::new();
        for mut e in evs {
            if let (Some(id), Some(t)) = (&e.tool_use_id, &e.tool)
                && e.kind == Kind::ToolStart
            {
                started.insert(id.clone(), t.clone());
            }
            if matches!(e.kind, Kind::ToolOk | Kind::ToolFail) && e.tool.is_none() {
                e.tool = e
                    .tool_use_id
                    .as_ref()
                    .and_then(|id| started.get(id).cloned());
            }
            if !e.cwd.is_empty() && !roots.contains_key(&e.project_id) {
                let r = projects::resolve(&e.cwd);
                if !r.root.is_empty() {
                    roots.insert(e.project_id.clone(), PathBuf::from(r.root));
                }
            }
            if let Some(a) = &e.agent_id {
                last.insert((e.session_id.clone(), a.clone()), e.clone());
            }
            items.push((e.ts, Item::Event(Box::new(e))));
        }
        for (_, mut e) in last {
            e.kind = Kind::SubagentStop;
            e.id = format!("{}:stop", e.id);
            e.tool = None;
            items.push((e.ts, Item::Event(Box::new(e))));
        }
    }
    for (pid, root) in &roots {
        for t in gitinfo::commit_times(root) {
            items.push((t, Item::Milestone("commit", pid.clone())));
        }
        for t in gitinfo::push_times(root) {
            items.push((t, Item::Milestone("push", pid.clone())));
        }
        if let Some(pr) = progress::read(root) {
            let at = progress::find_file(root)
                .and_then(|(f, _)| std::fs::metadata(f).ok()?.modified().ok())
                .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_millis() as i64);
            for _ in 0..pr.done {
                items.push((at, Item::Milestone("phase_done", pid.clone())));
            }
            if pr.total > 0 && pr.done == pr.total {
                items.push((at, Item::Milestone("project_done", pid.clone())));
            }
        }
    }
    items.sort_by_key(|(t, _)| *t);
    items
}

/// Replace the engine's counters with the ones computed from `items`.
pub fn replay(engine: &mut Engine, items: Vec<(i64, Item)>) {
    engine.reset_keeping_personal();
    let mut batch: Vec<AgentEvent> = vec![];
    for (ts, it) in items {
        match it {
            Item::Event(e) => batch.push(*e),
            Item::Milestone(kind, pid) => {
                engine.observe_events(&std::mem::take(&mut batch));
                engine.milestone(kind, &pid, ts);
            }
        }
    }
    engine.observe_events(&batch);
}

/// Run once per installation (also when the setting is missing after an update).
pub fn rebuild_once(engine: &std::sync::Mutex<Engine>, transcripts: &Path) -> bool {
    let done = |e: &Engine| e.db().get_setting(DONE_KEY).as_deref() == Some("1");
    if engine.lock().map_or(true, |e| done(&e)) {
        return false;
    }
    let items = collect(transcripts); // slow part, outside the lock
    let Ok(mut e) = engine.lock() else {
        return false;
    };
    replay(&mut e, items);
    let _ = e.db().set_setting(DONE_KEY, "1");
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rebuild_counts_past_sessions_tools_and_subagents() {
        let fx = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/transcripts/ev3d");
        let items = collect(&fx);
        assert!(items.windows(2).all(|w| w[0].0 <= w[1].0), "time order");
        let db = Db::open_in_memory().unwrap();
        let mut e = Engine::new(db);
        replay(&mut e, items);
        let snap = e.snapshot();
        let badge = |id: &str| snap.badges.iter().find(|b| b.id == id).unwrap().clone();
        assert!(badge("first_session").earned_at.is_some());
        assert!(badge("century").progress > 0);
        assert!(snap.projects.values().map(|p| p.xp).sum::<i64>() > 0);
        // subagent files start subagents even without hooks
        assert!(badge("team_lead").progress >= 1);
    }

    #[test]
    fn rebuild_keeps_pets_and_runs_once() {
        let mut e = Engine::new(Db::open_in_memory().unwrap());
        e.pet(1);
        e.pet(2);
        let m = std::sync::Mutex::new(e);
        let empty = std::env::temp_dir().join("ajan-history-empty");
        assert!(rebuild_once(&m, &empty));
        assert!(!rebuild_once(&m, &empty));
        let snap = m.lock().unwrap().snapshot();
        assert_eq!(
            snap.badges
                .iter()
                .find(|b| b.id == "cat_friend")
                .unwrap()
                .progress,
            2
        );
    }
}

#[cfg(test)]
mod real_data {
    #[test]
    #[ignore]
    fn dry_run_on_real_history() {
        let root = crate::transcript::projects_dir().unwrap();
        let t = std::time::Instant::now();
        let items = super::collect(&root);
        let n = items.len();
        let mut e = super::Engine::new(super::Db::open_in_memory().unwrap());
        super::replay(&mut e, items);
        let s = e.snapshot();
        println!(
            "items {n} in {:?}; level {} xp {}",
            t.elapsed(),
            s.global.level,
            s.global.xp
        );
        for b in &s.badges {
            println!(
                "{:16} {:>6}/{:<5} {}",
                b.id,
                b.progress,
                b.goal,
                if b.earned_at.is_some() { "✓" } else { "" }
            );
        }
    }
}
