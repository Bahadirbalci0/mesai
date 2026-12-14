//! Transcript discovery and incremental reading (§1.2).

pub mod parser;
pub mod watcher;

use parser::FileCtx;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

pub fn projects_dir() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".claude").join("projects"))
}

/// Derive session / subagent identity from a transcript path. Supports both
/// `<proj>/<session>.jsonl`, `<proj>/<session>/subagents/agent-<id>.jsonl` and
/// legacy `<proj>/agent-<id>.jsonl` (session id is then read from the lines).
pub fn classify_path(path: &Path) -> Option<FileCtx> {
    if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
        return None;
    }
    let stem = path.file_stem()?.to_str()?.to_string();
    let parent = path.parent()?;
    let parent_name = parent.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if let Some(agent) = stem.strip_prefix("agent-") {
        let session_id = if parent_name == "subagents" {
            parent
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string()
        } else {
            String::new()
        };
        let agent_type = read_agent_type(&path.with_extension("meta.json"));
        return Some(FileCtx {
            session_id,
            agent_id: Some(agent.to_string()),
            agent_type,
        });
    }
    // Main sessions are named by UUID; anything else (model-calls, tool output…) is skipped.
    if parent_name == "subagents" || !looks_like_uuid(&stem) {
        return None;
    }
    Some(FileCtx {
        session_id: stem,
        agent_id: None,
        agent_type: None,
    })
}

fn looks_like_uuid(s: &str) -> bool {
    s.len() == 36
        && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        && s.matches('-').count() == 4
}

fn read_agent_type(meta: &Path) -> Option<String> {
    let text = std::fs::read_to_string(meta).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    v.get("agentType")
        .and_then(|t| t.as_str())
        .map(str::to_string)
}

/// Recursively list transcript files (max depth 4 to stay cheap).
pub fn discover(root: &Path) -> Vec<PathBuf> {
    fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if depth < 4 {
                    walk(&p, depth + 1, out);
                }
            } else if classify_path(&p).is_some() {
                out.push(p);
            }
        }
    }
    let mut out = Vec::new();
    walk(root, 0, &mut out);
    out
}

/// Read complete lines after `offset`. A trailing partial line is left for the next read.
pub fn read_new_lines(path: &Path, offset: u64) -> std::io::Result<(Vec<String>, u64)> {
    let mut f = File::open(path)?;
    let len = f.metadata()?.len();
    let start = if offset > len { 0 } else { offset }; // file was truncated / replaced
    f.seek(SeekFrom::Start(start))?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf)?;
    let Some(last_nl) = buf.iter().rposition(|&b| b == b'\n') else {
        return Ok((Vec::new(), start));
    };
    let complete = &buf[..=last_nl];
    let text = String::from_utf8_lossy(complete);
    let lines = text
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(str::to_string)
        .collect();
    Ok((lines, start + last_nl as u64 + 1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn classify() {
        let id = "573d50a7-1443-4026-b0e8-93c92cd8a4a5";
        let c = classify_path(&Path::new("C:/x/proj").join(format!("{id}.jsonl"))).unwrap();
        assert_eq!(c.session_id, id);
        assert!(classify_path(Path::new("C:/x/proj/abc/model-calls/x.jsonl")).is_none());
        let c = classify_path(Path::new("C:/x/proj/abc/subagents/agent-a1.jsonl")).unwrap();
        assert_eq!(
            (c.session_id.as_str(), c.agent_id.as_deref()),
            ("abc", Some("a1"))
        );
        let c = classify_path(Path::new("C:/x/proj/agent-a2.jsonl")).unwrap();
        assert_eq!(
            (c.session_id.as_str(), c.agent_id.as_deref()),
            ("", Some("a2"))
        );
        assert!(classify_path(Path::new("C:/x/proj/abc.json")).is_none());
    }

    #[test]
    fn fixture_meta_agent_type() {
        let p = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tests/fixtures/transcripts/ev3d/573d50a7-1443-4026-b0e8-93c92cd8a4a5/subagents/agent-a4fdd160fcf740948.jsonl");
        assert_eq!(
            classify_path(&p).unwrap().agent_type.as_deref(),
            Some("visual-qa")
        );
    }

    #[test]
    fn incremental_read_keeps_partial_line() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("s.jsonl");
        let mut f = File::create(&p).unwrap();
        write!(f, "{{\"a\":1}}\n{{\"b\":").unwrap();
        f.flush().unwrap();
        let (lines, off) = read_new_lines(&p, 0).unwrap();
        assert_eq!(lines, vec!["{\"a\":1}"]);
        write!(f, "2}}\n").unwrap();
        f.flush().unwrap();
        let (lines, off2) = read_new_lines(&p, off).unwrap();
        assert_eq!(lines, vec!["{\"b\":2}"]);
        let (lines, _) = read_new_lines(&p, off2).unwrap();
        assert!(lines.is_empty());
    }
}
