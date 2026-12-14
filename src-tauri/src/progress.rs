//! Phase board (§5.7.4): find and parse a project's ILERLEME.md / PROGRESS.md. Pure and tolerant.

use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PhaseStatus {
    Done,
    Active,
    Waiting,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Phase {
    pub name: String,
    pub status: PhaseStatus,
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    /// Path relative to the project root, e.g. "docs/ILERLEME.md".
    pub file: String,
    pub phases: Vec<Phase>,
    pub done: usize,
    pub total: usize,
    /// First phase that is running, else the first waiting one.
    pub current: Option<String>,
    /// Bullet lines under the "Açık sorunlar" heading.
    pub issues: Vec<String>,
}

pub const CANDIDATES: [&str; 3] = ["docs/ILERLEME.md", "ILERLEME.md", "PROGRESS.md"];

pub fn find_file(root: &Path) -> Option<(PathBuf, &'static str)> {
    CANDIDATES
        .iter()
        .map(|c| (root.join(c), *c))
        .find(|(p, _)| p.is_file())
}

pub fn read(root: &Path) -> Option<Progress> {
    let (path, rel) = find_file(root)?;
    let text = std::fs::read_to_string(path).ok()?;
    parse(&text, rel)
}

pub fn classify(status: &str) -> PhaseStatus {
    let s = status.to_lowercase();
    let has = |ws: &[&str]| ws.iter().any(|w| s.contains(w));
    // "tamamland" also matches "TAMAMLANDI" (dotless ı lower-cases to i)
    if has(&["tamamland", "tamamlandi", "bitti", "done", "✅"]) {
        PhaseStatus::Done
    } else if has(&["devam", "başladı", "basladi", "in progress", "🔄"]) {
        PhaseStatus::Active
    } else {
        PhaseStatus::Waiting
    }
}

fn cells(line: &str) -> Vec<String> {
    let t = line.trim();
    let t = t.strip_prefix('|').unwrap_or(t);
    let t = t.strip_suffix('|').unwrap_or(t);
    t.split('|').map(|c| c.trim().to_string()).collect()
}

fn is_separator(line: &str) -> bool {
    let c = cells(line);
    !c.is_empty()
        && c.iter().all(|x| {
            let x = x.trim_matches(':');
            !x.is_empty() && x.chars().all(|ch| ch == '-')
        })
}

fn clean(s: &str) -> String {
    s.replace("**", "").replace('`', "").trim().to_string()
}

/// First markdown table that has a "Faz"/"Phase" and a "Durum"/"Status" column.
pub fn parse(text: &str, file: &str) -> Option<Progress> {
    let lines: Vec<&str> = text.lines().collect();
    let mut phases = None;
    let mut i = 0;
    while i + 1 < lines.len() {
        let l = lines[i].trim();
        if l.starts_with('|') && is_separator(lines[i + 1]) {
            let head: Vec<String> = cells(l).iter().map(|h| h.to_lowercase()).collect();
            let col = |names: &[&str]| {
                head.iter()
                    .position(|h| names.iter().any(|n| h.contains(n)))
            };
            let (fc, dc) = (col(&["faz", "phase"]), col(&["durum", "status"]));
            let nc = col(&["not", "note", "açıklama", "aciklama"]);
            let mut j = i + 2;
            let mut out = vec![];
            while j < lines.len() && lines[j].trim().starts_with('|') {
                let c = cells(lines[j]);
                if let (Some(f), Some(d)) = (fc, dc) {
                    let name = c.get(f).map(|s| clean(s)).unwrap_or_default();
                    if !name.is_empty() {
                        let status = c.get(d).map(|s| s.as_str()).unwrap_or("");
                        out.push(Phase {
                            name,
                            status: classify(status),
                            note: nc
                                .and_then(|n| c.get(n))
                                .map(|s| clean(s))
                                .unwrap_or_default(),
                        });
                    }
                }
                j += 1;
            }
            if fc.is_some() && dc.is_some() {
                phases = Some(out);
                break;
            }
            i = j;
            continue;
        }
        i += 1;
    }
    let phases = phases?;
    if phases.is_empty() {
        return None;
    }
    let done = phases
        .iter()
        .filter(|p| p.status == PhaseStatus::Done)
        .count();
    let current = phases
        .iter()
        .find(|p| p.status == PhaseStatus::Active)
        .or_else(|| phases.iter().find(|p| p.status == PhaseStatus::Waiting))
        .map(|p| p.name.clone());
    Some(Progress {
        file: file.to_string(),
        total: phases.len(),
        done,
        current,
        issues: issues(&lines),
        phases,
    })
}

fn issues(lines: &[&str]) -> Vec<String> {
    let mut out = vec![];
    let mut inside = false;
    for l in lines {
        let t = l.trim();
        if t.starts_with('#') {
            let h = t.trim_start_matches('#').trim().to_lowercase();
            inside =
                h.contains("açık sorun") || h.contains("acik sorun") || h.contains("open issue");
            continue;
        }
        if inside && let Some(b) = t.strip_prefix("- ").or_else(|| t.strip_prefix("* ")) {
            let b = clean(b);
            if !b.is_empty() && out.len() < 50 {
                out.push(crate::events::short_text(&b, 200));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_first_phase_table_and_issues() {
        let md = "# İlerleme\n\n| Kod | Ad |\n|---|---|\n| x | y |\n\n\
| Faz | Durum | Not |\n|:---|---|---|\n| 0 | tamamlandı (2026-12-12) | iskelet |\n\
| **1** | ✅ | a |\n| 2 | Devam ediyor | b |\n| 3 | başlamadı | |\n| 4 | TAMAMLANDI | |\n\n\
## Açık sorunlar\n- Birinci `sorun`\n* ikinci\n\n## Sonra\n- değil\n";
        let p = parse(md, "docs/ILERLEME.md").unwrap();
        assert_eq!(p.total, 5);
        assert_eq!(p.done, 3);
        assert_eq!(p.phases[1].name, "1");
        assert_eq!(p.phases[2].status, PhaseStatus::Active);
        assert_eq!(p.phases[3].status, PhaseStatus::Waiting);
        assert_eq!(p.current.as_deref(), Some("2"));
        assert_eq!(p.issues, vec!["Birinci sorun", "ikinci"]);
        assert_eq!(p.phases[0].note, "iskelet");
    }

    #[test]
    fn tolerant_on_missing_or_broken_tables() {
        assert!(parse("no table here", "x").is_none());
        assert!(parse("| a | b |\n|---|---|\n| 1 | 2 |", "x").is_none());
        assert!(parse("| Faz | Durum |\n|---|---|\n", "x").is_none());
        // short rows do not panic
        let p = parse("| Faz | Durum |\n|---|---|\n| 1 |\n| 2 | bitti |", "x").unwrap();
        assert_eq!((p.total, p.done), (2, 1));
    }
}
