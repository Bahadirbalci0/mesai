//! Git board (§5.7.5): branch, dirty count, ahead/behind, last commit, via the git CLI (3 s timeout).

use serde::Serialize;
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    pub branch: String,
    pub dirty: u32,
    pub ahead: u32,
    pub behind: u32,
    pub upstream: bool,
    pub head: String,
    pub subject: String,
    /// Last commit time, ms.
    pub ts: i64,
}

const TIMEOUT: Duration = Duration::from_secs(3);

/// Run `git -C root args…`; None on failure or timeout. Never takes optional locks.
pub fn git(root: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C")
        .arg(root)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = cmd.spawn().ok()?;
    let mut out = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = out.read_to_string(&mut s);
        s
    });
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(st)) => {
                let s = reader.join().ok()?;
                return st.success().then_some(s);
            }
            Ok(None) if start.elapsed() < TIMEOUT => std::thread::sleep(Duration::from_millis(15)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

pub fn is_repo(root: &Path) -> bool {
    root.join(".git").exists()
}

pub fn read(root: &Path) -> Option<GitInfo> {
    if !is_repo(root) {
        return None;
    }
    let branch = git(root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|s| s.trim().to_string())
        .or_else(|| {
            git(root, &["symbolic-ref", "--short", "HEAD"]).map(|s| s.trim().to_string())
        })?;
    let dirty = git(root, &["status", "--porcelain"])
        .map(|s| s.lines().filter(|l| !l.trim().is_empty()).count() as u32)
        .unwrap_or(0);
    let mut info = GitInfo {
        branch,
        dirty,
        ..Default::default()
    };
    if let Some(s) = git(
        root,
        &["rev-list", "--left-right", "--count", "HEAD...@{u}"],
    ) {
        let mut it = s.split_whitespace().filter_map(|x| x.parse::<u32>().ok());
        if let (Some(a), Some(b)) = (it.next(), it.next()) {
            info.ahead = a;
            info.behind = b;
            info.upstream = true;
        }
    }
    if let Some(s) = git(root, &["log", "-1", "--format=%H%x1f%s%x1f%ct"]) {
        let p: Vec<&str> = s.trim().splitn(3, '\u{1f}').collect();
        if p.len() == 3 {
            info.head = p[0].to_string();
            info.subject = crate::events::short_text(p[1], 120);
            info.ts = p[2].parse::<i64>().unwrap_or(0) * 1000;
        }
    }
    Some(info)
}

/// Commits (all branches) with committer time in [from, to), ms. For the gazette.
pub fn commits_between(root: &Path, from: i64, to: i64) -> u32 {
    commit_times(root)
        .into_iter()
        .filter(|t| *t >= from && *t < to)
        .count() as u32
}

/// Committer times (ms) of every commit on any branch, each commit once.
pub fn commit_times(root: &Path) -> Vec<i64> {
    if !is_repo(root) {
        return vec![];
    }
    git(root, &["log", "--all", "--format=%H %ct"])
        .map(|s| {
            let mut seen = std::collections::HashSet::new();
            s.lines()
                .filter_map(|l| {
                    let (h, t) = l.split_once(' ')?;
                    let t = t.trim().parse::<i64>().ok()? * 1000;
                    seen.insert(h.to_string()).then_some(t)
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Pushes in [from, to), ms: "update by push" entries in the remote-tracking refs' reflogs.
pub fn pushes_between(root: &Path, from: i64, to: i64) -> u32 {
    push_times(root)
        .into_iter()
        .filter(|t| *t >= from && *t < to)
        .count() as u32
}

/// Times (ms) of every push recorded in the remote-tracking refs' reflogs.
pub fn push_times(root: &Path) -> Vec<i64> {
    let mut out = vec![];
    if !is_repo(root) {
        return out;
    }
    let Some(refs) = git(
        root,
        &["for-each-ref", "--format=%(refname)", "refs/remotes"],
    ) else {
        return out;
    };
    for r in refs
        .lines()
        .map(str::trim)
        .filter(|r| !r.is_empty() && !r.ends_with("/HEAD"))
    {
        let Some(log) = git(
            root,
            &["reflog", "show", "--date=unix", "--format=%gd%x1f%gs", r],
        ) else {
            continue;
        };
        for l in log.lines() {
            let Some((sel, msg)) = l.split_once('\u{1f}') else {
                continue;
            };
            let ts = sel
                .rsplit_once("@{")
                .and_then(|(_, t)| t.trim_end_matches('}').parse::<i64>().ok())
                .map(|t| t * 1000);
            if let Some(t) = ts
                && msg.starts_with("update by push")
            {
                out.push(t);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_fresh_repo() {
        let dir = std::env::temp_dir().join(format!("ajan-git-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        if git(&dir, &["init", "-q", "-b", "main"]).is_none() {
            return; // git not installed: nothing to check
        }
        std::fs::write(dir.join("a.txt"), "x").unwrap();
        let g = read(&dir).unwrap();
        assert_eq!((g.branch.as_str(), g.dirty, g.upstream), ("main", 1, false));
        git(&dir, &["add", "."]).unwrap();
        git(
            &dir,
            &[
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "commit",
                "-q",
                "-m",
                "ilk commit",
            ],
        )
        .unwrap();
        let g = read(&dir).unwrap();
        assert_eq!(
            (g.dirty, g.subject.as_str(), g.head.len()),
            (0, "ilk commit", 40)
        );
        assert_eq!(commits_between(&dir, g.ts, g.ts + 1000), 1);
        assert_eq!(commits_between(&dir, 0, g.ts), 0);
        // a push to a local bare remote shows up in the reflog of the remote-tracking ref
        let bare = dir.with_extension("remote");
        let _ = std::fs::remove_dir_all(&bare);
        git(&dir, &["init", "-q", "--bare", bare.to_str().unwrap()]).unwrap();
        git(&dir, &["remote", "add", "origin", bare.to_str().unwrap()]).unwrap();
        git(&dir, &["push", "-q", "-u", "origin", "main"]).unwrap();
        let now = crate::commands::now_ms();
        assert_eq!(pushes_between(&dir, now - 60_000, now + 60_000), 1);
        let g = read(&dir).unwrap();
        assert_eq!((g.upstream, g.ahead, g.behind), (true, 0, 0));
        let _ = std::fs::remove_dir_all(&bare);
        let _ = std::fs::remove_dir_all(&dir);
        assert!(read(&dir).is_none());
    }
}
