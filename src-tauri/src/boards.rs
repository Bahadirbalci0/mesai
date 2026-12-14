//! Project boards (§5.7.4–5.7.5): phase board + git board per room, celebrations on change.
//! A background thread watches progress files and `.git`, with a 60 s fallback.

use crate::gitinfo::{self, GitInfo};
use crate::progress::{self, PhaseStatus, Progress};
use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub project_id: String,
    pub progress: Option<Progress>,
    pub git: Option<GitInfo>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Celebration {
    pub project_id: String,
    /// "commit" | "push" | "phase_done"
    pub kind: &'static str,
    pub text: String,
    pub ts: i64,
}

/// What changed between two readings of the same project's board. Pure.
pub fn diff(prev: &Board, next: &Board, ts: i64) -> Vec<Celebration> {
    let mut out = vec![];
    let c = |kind, text: String| Celebration {
        project_id: next.project_id.clone(),
        kind,
        text,
        ts,
    };
    if let (Some(a), Some(b)) = (&prev.git, &next.git) {
        // a new commit on the same branch (a checkout to an older commit is not one)
        if !b.head.is_empty() && a.head != b.head && a.branch == b.branch && b.ts >= a.ts {
            out.push(c("commit", b.subject.clone()));
        }
        // push: "ahead" drops to zero against the same upstream
        if a.upstream && b.upstream && a.branch == b.branch && a.ahead > 0 && b.ahead == 0 {
            out.push(c("push", b.branch.clone()));
        }
    }
    if let (Some(a), Some(b)) = (&prev.progress, &next.progress) {
        for p in &b.phases {
            let was = a.phases.iter().find(|q| q.name == p.name).map(|q| q.status);
            if p.status == PhaseStatus::Done && was.is_some_and(|w| w != PhaseStatus::Done) {
                out.push(c("phase_done", p.name.clone()));
            }
        }
    }
    out
}

pub fn read_board(project_id: &str, root: &Path) -> Board {
    Board {
        project_id: project_id.to_string(),
        progress: progress::read(root),
        git: gitinfo::read(root),
    }
}

#[derive(Default)]
pub struct BoardsState {
    pub boards: Mutex<HashMap<String, Board>>,
    pub refresh: Mutex<Option<mpsc::Sender<Req>>>,
}

pub enum Req {
    /// A git tool finished in this project: re-read its git board.
    Git(String),
}

impl BoardsState {
    pub fn request_git(&self, project_id: &str) {
        if let Ok(g) = self.refresh.lock()
            && let Some(tx) = g.as_ref()
        {
            let _ = tx.send(Req::Git(project_id.to_string()));
        }
    }
}

const ROOM_DAYS_MS: i64 = 14 * 86_400_000;

enum Msg {
    Fs(PathBuf),
    Req(Req),
}

pub fn spawn(app: AppHandle, db_path: PathBuf, state: Arc<BoardsState>) {
    let (tx, rx) = mpsc::channel::<Msg>();
    let (rtx, rrx) = mpsc::channel::<Req>();
    if let Ok(mut g) = state.refresh.lock() {
        *g = Some(rtx);
    }
    let tx_req = tx.clone();
    std::thread::spawn(move || {
        while let Ok(r) = rrx.recv() {
            if tx_req.send(Msg::Req(r)).is_err() {
                break;
            }
        }
    });
    std::thread::spawn(move || {
        let Ok(db) = crate::db::Db::open(&db_path) else {
            eprintln!("boards: db unavailable");
            return;
        };
        let txw = tx.clone();
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(ev) = res {
                for p in ev.paths {
                    let _ = txw.send(Msg::Fs(p));
                }
            }
        })
        .map_err(|e| eprintln!("boards: watcher unavailable, polling only: {e}"))
        .ok();
        let mut roots: HashMap<String, PathBuf> = HashMap::new();
        let mut watched: HashSet<PathBuf> = HashSet::new();
        let mut last_projects = Instant::now() - Duration::from_secs(3600);
        let mut last_full = Instant::now();
        let mut first = true;
        loop {
            // project list (new rooms) every 10 s
            if last_projects.elapsed() > Duration::from_secs(10) {
                last_projects = Instant::now();
                let now = crate::commands::now_ms();
                for p in db.projects().unwrap_or_default() {
                    if now - p.last_activity > ROOM_DAYS_MS || p.root.is_empty() {
                        continue;
                    }
                    let root = PathBuf::from(&p.root);
                    if roots.insert(p.id.clone(), root.clone()).is_none() {
                        if let Some(w) = watcher.as_mut() {
                            for (dir, mode) in [
                                (root.clone(), RecursiveMode::NonRecursive),
                                (root.join("docs"), RecursiveMode::NonRecursive),
                                (root.join(".git"), RecursiveMode::NonRecursive),
                                (root.join(".git").join("refs"), RecursiveMode::Recursive),
                            ] {
                                if dir.is_dir() && watched.insert(dir.clone()) {
                                    let _ = w.watch(&dir, mode);
                                }
                            }
                        }
                        refresh(&app, &db, &state, &p.id, &root, true, true, first);
                    }
                }
                first = false;
            }
            // 60 s fallback
            if last_full.elapsed() > Duration::from_secs(60) {
                last_full = Instant::now();
                for (id, root) in &roots {
                    refresh(&app, &db, &state, id, root, true, true, false);
                }
            }
            // gather a burst of changes, then refresh what they touch
            let mut dirty: HashMap<String, (bool, bool)> = HashMap::new();
            match rx.recv_timeout(Duration::from_millis(500)) {
                Ok(m) => {
                    let mut add = |m: Msg| match m {
                        Msg::Fs(p) => {
                            if let Some((id, prog, git)) = classify_path(&roots, &p) {
                                let e = dirty.entry(id).or_default();
                                e.0 |= prog;
                                e.1 |= git;
                            }
                        }
                        Msg::Req(Req::Git(id)) => dirty.entry(id).or_default().1 = true,
                    };
                    add(m);
                    let until = Instant::now() + Duration::from_millis(300);
                    while let Ok(m) =
                        rx.recv_timeout(until.saturating_duration_since(Instant::now()))
                    {
                        add(m);
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
            for (id, (prog, git)) in dirty {
                if let Some(root) = roots.get(&id) {
                    refresh(&app, &db, &state, &id, root, prog, git, false);
                }
            }
        }
    });
}

/// Which project a changed path belongs to, and whether it touches the progress file / git.
fn classify_path(roots: &HashMap<String, PathBuf>, p: &Path) -> Option<(String, bool, bool)> {
    let (id, root) = roots
        .iter()
        .filter(|(_, r)| p.starts_with(r))
        .max_by_key(|(_, r)| r.as_os_str().len())?;
    let rel = p.strip_prefix(root).ok()?;
    let rel_s = rel.to_string_lossy().replace('\\', "/");
    if rel_s.starts_with(".git") {
        // HEAD, refs/*, packed-refs; not the index or objects
        let interesting = rel_s == ".git/HEAD"
            || rel_s.starts_with(".git/refs")
            || rel_s == ".git/packed-refs"
            || rel_s == ".git/FETCH_HEAD"
            || rel_s == ".git/ORIG_HEAD";
        return interesting.then(|| (id.clone(), false, true));
    }
    let prog = progress::CANDIDATES
        .iter()
        .any(|c| rel_s.eq_ignore_ascii_case(c));
    prog.then(|| (id.clone(), true, false))
}

#[allow(clippy::too_many_arguments)]
fn refresh(
    app: &AppHandle,
    db: &crate::db::Db,
    state: &BoardsState,
    id: &str,
    root: &Path,
    prog: bool,
    git: bool,
    initial: bool,
) {
    let prev = state.boards.lock().ok().and_then(|b| b.get(id).cloned());
    let next = Board {
        project_id: id.to_string(),
        progress: if prog || prev.is_none() {
            progress::read(root)
        } else {
            prev.as_ref().and_then(|p| p.progress.clone())
        },
        git: if git || prev.is_none() {
            gitinfo::read(root)
        } else {
            prev.as_ref().and_then(|p| p.git.clone())
        },
    };
    if prev.as_ref() == Some(&next) {
        return;
    }
    let now = crate::commands::now_ms();
    if let (Some(p), false) = (&prev, initial) {
        let finished = |b: &Board| {
            b.progress
                .as_ref()
                .is_some_and(|p| p.total > 0 && p.done == p.total)
        };
        if finished(&next) && !finished(p) {
            crate::achievements::with(app, |a| a.milestone("project_done", id, now));
        }
        for c in diff(p, &next, now) {
            let _ = db.add_milestone(now, id, c.kind, &c.text);
            crate::achievements::with(app, |a| a.milestone(c.kind, id, now));
            eprintln!("celebrate {} {id} at {now}: {}", c.kind, c.text);
            let _ = app.emit("celebrate", &c);
        }
    }
    if let Ok(mut b) = state.boards.lock() {
        b.insert(id.to_string(), next.clone());
    }
    eprintln!(
        "board-update {id} at {now}: {}",
        next.progress
            .as_ref()
            .map(|p| format!("faz {}/{}", p.done, p.total))
            .unwrap_or_else(|| "-".into())
    );
    let _ = app.emit("board-update", &next);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::progress::Phase;

    fn board(head: &str, ts: i64, ahead: u32, phases: &[(&str, PhaseStatus)]) -> Board {
        Board {
            project_id: "p".into(),
            git: Some(GitInfo {
                branch: "main".into(),
                head: head.into(),
                subject: format!("msg {head}"),
                ts,
                ahead,
                upstream: true,
                ..Default::default()
            }),
            progress: Some(Progress {
                file: "docs/ILERLEME.md".into(),
                phases: phases
                    .iter()
                    .map(|(n, s)| Phase {
                        name: n.to_string(),
                        status: *s,
                        note: String::new(),
                    })
                    .collect(),
                done: 0,
                total: phases.len(),
                current: None,
                issues: vec![],
            }),
        }
    }

    #[test]
    fn commit_push_and_phase_celebrations() {
        use PhaseStatus::*;
        let a = board("aaa", 10, 0, &[("1", Done), ("2", Active)]);
        let b = board("bbb", 20, 1, &[("1", Done), ("2", Done), ("3", Waiting)]);
        let kinds: Vec<_> = diff(&a, &b, 0)
            .iter()
            .map(|c| (c.kind, c.text.clone()))
            .collect();
        assert_eq!(
            kinds,
            vec![("commit", "msg bbb".into()), ("phase_done", "2".into())]
        );
        let c = board("bbb", 20, 0, &[("1", Done), ("2", Done), ("3", Waiting)]);
        let kinds: Vec<_> = diff(&b, &c, 0).iter().map(|c| c.kind).collect();
        assert_eq!(kinds, vec!["push"]);
        // checkout of an older commit is not a commit; a new phase row that is done is not "finished now"
        let d = board(
            "old",
            5,
            0,
            &[("1", Done), ("2", Done), ("3", Waiting), ("4", Done)],
        );
        assert!(diff(&c, &d, 0).is_empty());
        assert!(diff(&c, &c, 0).is_empty());
    }

    #[test]
    fn paths_map_to_projects() {
        let mut roots = HashMap::new();
        roots.insert("a".to_string(), PathBuf::from("C:/x/a"));
        roots.insert("ab".to_string(), PathBuf::from("C:/x/a/b"));
        assert_eq!(
            classify_path(&roots, Path::new("C:/x/a/docs/ILERLEME.md")),
            Some(("a".into(), true, false))
        );
        assert_eq!(
            classify_path(&roots, Path::new("C:/x/a/b/.git/refs/heads/main")),
            Some(("ab".into(), false, true))
        );
        assert_eq!(classify_path(&roots, Path::new("C:/x/a/.git/index")), None);
        assert_eq!(classify_path(&roots, Path::new("C:/x/a/src/main.rs")), None);
    }
}
