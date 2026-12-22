//! Glue: transcript lines / hook events → project resolution → SQLite.

use crate::db::Db;
use crate::dedup::Deduper;
use crate::events::{AgentEvent, Source};
use crate::projects::{self, ProjectRef};
use crate::transcript::{self, parser};
use std::collections::HashMap;
use std::path::Path;

pub type Resolver = Box<dyn Fn(&str) -> ProjectRef + Send>;

pub struct Ingestor {
    pub db: Db,
    resolver: Resolver,
    cache: HashMap<String, ProjectRef>,
    last_cwd: HashMap<String, String>,
    pub dedup: Deduper,
}

impl Ingestor {
    pub fn new(db: Db) -> Self {
        Self::with_resolver(db, Box::new(projects::resolve))
    }

    pub fn with_resolver(db: Db, resolver: Resolver) -> Self {
        Ingestor {
            db,
            resolver,
            cache: HashMap::new(),
            last_cwd: HashMap::new(),
            dedup: Deduper::default(),
        }
    }

    pub fn project_for(&mut self, cwd: &str) -> ProjectRef {
        if let Some(p) = self.cache.get(cwd) {
            return p.clone();
        }
        let p = (self.resolver)(cwd);
        self.cache.insert(cwd.to_string(), p.clone());
        p
    }

    /// Store one event (any source). Returns it with `project_id` filled if it was new and
    /// not a duplicate of a hook event.
    pub fn store_event(&mut self, mut e: AgentEvent) -> rusqlite::Result<Option<AgentEvent>> {
        let p = self.project_for(&e.cwd.clone());
        e.project_id = p.id.clone();
        let keep = match e.source {
            Source::Hook => {
                self.dedup.note_hook(&e);
                true
            }
            Source::Transcript => !self.dedup.is_duplicate(&e),
        };
        if !keep {
            return Ok(None);
        }
        self.db.upsert_project(&p, e.ts)?;
        self.db.touch_session(&e)?;
        Ok(if self.db.insert_event(&e)? {
            Some(e)
        } else {
            None
        })
    }

    /// Ingest transcript lines. Events older than `event_cutoff` only update tokens.
    pub fn ingest_lines(
        &mut self,
        file_key: &str,
        ctx: &parser::FileCtx,
        lines: &[String],
        event_cutoff: i64,
    ) -> rusqlite::Result<Vec<AgentEvent>> {
        if !self.db.conn.is_autocommit() {
            // a COMMIT that failed earlier would otherwise block every later batch
            let _ = self.db.conn.execute_batch("ROLLBACK");
        }
        self.db.conn.execute_batch("BEGIN")?;
        let res = self.ingest_lines_inner(file_key, ctx, lines, event_cutoff);
        self.db
            .conn
            .execute_batch(if res.is_ok() { "COMMIT" } else { "ROLLBACK" })?;
        res
    }

    fn ingest_lines_inner(
        &mut self,
        file_key: &str,
        ctx: &parser::FileCtx,
        lines: &[String],
        event_cutoff: i64,
    ) -> rusqlite::Result<Vec<AgentEvent>> {
        let mut out = Vec::new();
        for line in lines {
            let parsed = parser::parse_line(line, ctx);
            if let Some(c) = &parsed.cwd {
                self.last_cwd.insert(file_key.to_string(), c.clone());
            }
            let cwd = self.last_cwd.get(file_key).cloned().unwrap_or_default();
            if let Some(u) = &parsed.usage {
                let p = self.project_for(if u.cwd.is_empty() { &cwd } else { &u.cwd });
                self.db.upsert_project(&p, u.ts)?;
                self.db.upsert_usage(u, &p.id)?;
            }
            for mut e in parsed.events {
                if e.cwd.is_empty() {
                    e.cwd = cwd.clone();
                }
                if e.ts < event_cutoff || e.session_id.is_empty() {
                    continue;
                }
                if let Some(stored) = self.store_event(e)? {
                    out.push(stored);
                }
            }
        }
        Ok(out)
    }

    pub fn ingest_file(
        &mut self,
        path: &Path,
        event_cutoff: i64,
    ) -> std::io::Result<Vec<AgentEvent>> {
        let Some(ctx) = transcript::classify_path(path) else {
            return Ok(Vec::new());
        };
        let key = path.to_string_lossy().to_string();
        let offset = self.db.get_offset(&key);
        let (lines, new_off) = transcript::read_new_lines(path, offset)?;
        if lines.is_empty() {
            return Ok(Vec::new());
        }
        let evs = self
            .ingest_lines(&key, &ctx, &lines, event_cutoff)
            .map_err(std::io::Error::other)?;
        self.db
            .set_offset(&key, new_off)
            .map_err(std::io::Error::other)?;
        Ok(evs)
    }

    /// Initial scan of all transcript files.
    pub fn backfill(&mut self, root: &Path, event_cutoff: i64) -> usize {
        let mut n = 0;
        for p in transcript::discover(root) {
            if let Ok(evs) = self.ingest_file(&p, event_cutoff) {
                n += evs.len();
            }
        }
        n
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::{Kind, ToolCategory};
    use std::path::PathBuf;

    fn fixtures() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/transcripts")
    }

    fn ingestor() -> Ingestor {
        Ingestor::new(Db::open_in_memory().unwrap())
    }

    #[test]
    fn token_totals_match_independent_script() {
        // Expected values from tools/fixtures/expected_tokens.py (dedup by message.id).
        let mut ing = ingestor();
        ing.backfill(&fixtures(), 0);
        let rows = ing.db.tokens(None).unwrap();
        let sum = |f: fn(&crate::db::TokenRow) -> i64| rows.iter().map(f).sum::<i64>();
        assert_eq!(sum(|r| r.messages), 105);
        assert_eq!(sum(|r| r.input), 304);
        assert_eq!(sum(|r| r.output), 111_222);
        assert_eq!(sum(|r| r.cache_create), 376_088);
        assert_eq!(sum(|r| r.cache_read), 12_829_768);
    }

    #[test]
    fn edge_fixture_tokens_and_events() {
        let mut ing = ingestor();
        let evs = ing.backfill(&fixtures().join("edge"), 0);
        assert!(evs > 0);
        let rows = ing.db.tokens(None).unwrap();
        assert_eq!(rows.len(), 1);
        let r = &rows[0];
        assert_eq!(r.project_name, "yeni-proje");
        assert_eq!(
            (r.input, r.output, r.cache_create, r.cache_read, r.messages),
            (100, 32, 60, 1000, 5)
        );

        let ev = ing.db.recent_events(100).unwrap();
        let kinds: Vec<Kind> = ev.iter().rev().map(|e| e.kind).collect();
        assert_eq!(
            kinds,
            vec![
                Kind::Prompt,
                Kind::ToolStart,
                Kind::ToolOk,
                Kind::ToolStart,
                Kind::ToolOk,
                Kind::ToolStart,
                Kind::ToolFail,
                Kind::ToolStart,
                Kind::ToolOk,
                Kind::CompactEnd,
                Kind::Idle,
                Kind::ApiError,
                Kind::ToolStart,
            ]
        );
        let tools: Vec<(ToolCategory, String)> = ev
            .iter()
            .rev()
            .filter_map(|e| e.tool.as_ref().map(|t| (t.category, t.summary.clone())))
            .collect();
        assert_eq!(
            tools,
            vec![
                (ToolCategory::Skill, "hic-gorulmemis-skill".into()),
                (ToolCategory::Mcp, "yepyeni-sunucu".into()),
                (ToolCategory::Test, "cargo test --lib".into()),
                (ToolCategory::Other, "GelecekAraci".into()),
                (ToolCategory::Skill, "izometrik-pixel-art".into()),
            ]
        );
        assert_eq!(
            ev.iter().rev().next().unwrap().text.as_deref(),
            Some("Yeni bir özellik ekle: ğüşiöç İ")
        );
    }

    #[test]
    fn reingest_is_idempotent_and_subagent_tagged() {
        let mut ing = ingestor();
        ing.backfill(&fixtures().join("ev3d"), 0);
        let n1 = ing.db.recent_events(100_000).unwrap().len();
        // reset offsets → re-read everything; ids are deterministic so nothing duplicates
        ing.db.conn.execute("DELETE FROM file_offsets", []).unwrap();
        ing.backfill(&fixtures().join("ev3d"), 0);
        let all = ing.db.recent_events(100_000).unwrap();
        assert_eq!(n1, all.len());
        assert!(
            all.iter()
                .any(|e| e.agent_type.as_deref() == Some("visual-qa"))
        );
        let projects = ing.db.projects().unwrap();
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "ev3d");
        assert_eq!(projects[0].session_count, 1);
    }

    #[test]
    fn cutoff_skips_old_events_but_keeps_tokens() {
        let mut ing = ingestor();
        ing.backfill(&fixtures().join("edge"), i64::MAX);
        assert!(ing.db.recent_events(10).unwrap().is_empty());
        assert_eq!(ing.db.tokens(None).unwrap()[0].input, 100);
    }
}
