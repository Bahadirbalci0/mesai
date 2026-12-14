//! SQLite schema and queries.

use crate::events::{AgentEvent, Kind, Source, ToolCategory, ToolInfo};
use crate::projects::ProjectRef;
use crate::transcript::parser::UsageRecord;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::path::Path;

pub struct Db {
    pub conn: Connection,
}

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, root TEXT NOT NULL, last_activity INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, cwd TEXT NOT NULL DEFAULT '',
  started_at INTEGER NOT NULL, last_event_at INTEGER NOT NULL, ended INTEGER NOT NULL DEFAULT 0,
  last_kind TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, ts INTEGER NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL,
  session_id TEXT NOT NULL, agent_id TEXT, agent_type TEXT, project_id TEXT NOT NULL, cwd TEXT NOT NULL,
  tool_name TEXT, tool_category TEXT, tool_summary TEXT, text TEXT, tool_use_id TEXT
);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS events_tool_use ON events(session_id, tool_use_id);
CREATE TABLE IF NOT EXISTS usage (
  message_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, session_id TEXT NOT NULL, agent_id TEXT,
  day TEXT NOT NULL, ts INTEGER NOT NULL, model TEXT NOT NULL,
  input INTEGER NOT NULL, output INTEGER NOT NULL, cache_create INTEGER NOT NULL, cache_read INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_day ON usage(day, project_id);
CREATE TABLE IF NOT EXISTS file_offsets (path TEXT PRIMARY KEY, offset INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day TEXT NOT NULL,
  project_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS milestones_day ON milestones(day);
CREATE TABLE IF NOT EXISTS gazette (day TEXT PRIMARY KEY, created_at INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS xp (project_id TEXT PRIMARY KEY, xp INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS badges (id TEXT PRIMARY KEY, earned_at INTEGER NOT NULL, project_id TEXT NOT NULL DEFAULT '');
"#;

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRow {
    pub id: String,
    pub name: String,
    pub root: String,
    pub last_activity: i64,
    pub session_count: i64,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub cwd: String,
    pub started_at: i64,
    pub last_event_at: i64,
    pub last_kind: Option<String>,
}

#[derive(Debug, Serialize, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct TokenRow {
    pub project_id: String,
    pub project_name: String,
    pub input: i64,
    pub output: i64,
    pub cache_create: i64,
    pub cache_read: i64,
    pub messages: i64,
}

/// Local calendar day for a ms timestamp ("YYYY-MM-DD").
pub fn local_day(ts_ms: i64) -> String {
    use chrono::{Local, TimeZone};
    Local
        .timestamp_millis_opt(ts_ms)
        .single()
        .map(|d| d.format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| "1970-01-01".into())
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Db> {
        let conn = Connection::open(path)?;
        conn.execute_batch(SCHEMA)?;
        Ok(Db { conn })
    }

    pub fn open_in_memory() -> rusqlite::Result<Db> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(SCHEMA)?;
        Ok(Db { conn })
    }

    pub fn upsert_project(&self, p: &ProjectRef, ts: i64) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO projects(id,name,root,last_activity) VALUES(?1,?2,?3,?4)
             ON CONFLICT(id) DO UPDATE SET last_activity = MAX(last_activity, excluded.last_activity)",
            params![p.id, p.name, p.root, ts],
        )?;
        Ok(())
    }

    pub fn touch_session(&self, e: &AgentEvent) -> rusqlite::Result<()> {
        // Subagent events also keep the parent session alive.
        let ended = matches!(e.kind, Kind::SessionEnd) && e.agent_id.is_none();
        self.conn.execute(
            "INSERT INTO sessions(id,project_id,cwd,started_at,last_event_at,ended,last_kind)
             VALUES(?1,?2,?3,?4,?4,?5,?6)
             ON CONFLICT(id) DO UPDATE SET
               started_at = MIN(started_at, excluded.started_at),
               last_event_at = MAX(last_event_at, excluded.last_event_at),
               ended = CASE WHEN excluded.last_event_at >= last_event_at THEN excluded.ended ELSE ended END,
               last_kind = CASE WHEN excluded.last_event_at >= last_event_at THEN excluded.last_kind ELSE last_kind END,
               cwd = CASE WHEN cwd = '' THEN excluded.cwd ELSE cwd END",
            params![e.session_id, e.project_id, e.cwd, e.ts, ended as i64, e.kind.as_str()],
        )?;
        Ok(())
    }

    /// Returns true when the event was new.
    pub fn insert_event(&self, e: &AgentEvent) -> rusqlite::Result<bool> {
        let (tn, tc, ts) = match &e.tool {
            Some(t) => (
                Some(t.name.as_str()),
                Some(t.category.as_str()),
                Some(t.summary.as_str()),
            ),
            None => (None, None, None),
        };
        let n = self.conn.execute(
            "INSERT OR IGNORE INTO events(id,ts,source,kind,session_id,agent_id,agent_type,project_id,cwd,
               tool_name,tool_category,tool_summary,text,tool_use_id)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)",
            params![
                e.id,
                e.ts,
                match e.source {
                    Source::Hook => "hook",
                    Source::Transcript => "transcript",
                },
                e.kind.as_str(),
                e.session_id,
                e.agent_id,
                e.agent_type,
                e.project_id,
                e.cwd,
                tn,
                tc,
                ts,
                e.text,
                e.tool_use_id
            ],
        )?;
        Ok(n > 0)
    }

    /// Dedup by message id; on conflict keep the larger record (zeroed duplicates exist).
    pub fn upsert_usage(&self, u: &UsageRecord, project_id: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO usage(message_id,project_id,session_id,agent_id,day,ts,model,input,output,cache_create,cache_read)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
             ON CONFLICT(message_id) DO UPDATE SET
               input=excluded.input, output=excluded.output, cache_create=excluded.cache_create,
               cache_read=excluded.cache_read, model=excluded.model
             WHERE excluded.input+excluded.output+excluded.cache_create+excluded.cache_read
                 > usage.input+usage.output+usage.cache_create+usage.cache_read",
            params![
                u.message_id,
                project_id,
                u.session_id,
                u.agent_id,
                local_day(u.ts),
                u.ts,
                u.model,
                u.input,
                u.output,
                u.cache_create,
                u.cache_read
            ],
        )?;
        // a duplicated message keeps its earliest timestamp, whatever file order it was read in
        self.conn.execute(
            "UPDATE usage SET ts=?2, day=?3 WHERE message_id=?1 AND ts > ?2",
            params![u.message_id, u.ts, local_day(u.ts)],
        )?;
        Ok(())
    }

    pub fn get_offset(&self, path: &str) -> u64 {
        self.conn
            .query_row(
                "SELECT offset FROM file_offsets WHERE path=?1",
                [path],
                |r| r.get::<_, i64>(0),
            )
            .optional()
            .ok()
            .flatten()
            .unwrap_or(0) as u64
    }

    pub fn set_offset(&self, path: &str, off: u64) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO file_offsets(path,offset) VALUES(?1,?2) ON CONFLICT(path) DO UPDATE SET offset=excluded.offset",
            params![path, off as i64],
        )?;
        Ok(())
    }

    /// Observed board milestones (commit / push / phase_done), for the gazette.
    pub fn add_milestone(
        &self,
        ts: i64,
        project_id: &str,
        kind: &str,
        text: &str,
    ) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO milestones(ts,day,project_id,kind,text) VALUES(?1,?2,?3,?4,?5)",
            params![ts, local_day(ts), project_id, kind, text],
        )?;
        Ok(())
    }

    /// (project_id, kind, text) for a local day, oldest first.
    pub fn milestones_on(&self, day: &str) -> rusqlite::Result<Vec<(String, String, String)>> {
        let mut st = self
            .conn
            .prepare("SELECT project_id,kind,text FROM milestones WHERE day=?1 ORDER BY ts, id")?;
        let rows = st.query_map([day], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    }

    pub fn put_gazette(&self, day: &str, created_at: i64, json: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO gazette(day,created_at,json) VALUES(?1,?2,?3)
             ON CONFLICT(day) DO UPDATE SET created_at=excluded.created_at, json=excluded.json",
            params![day, created_at, json],
        )?;
        Ok(())
    }

    pub fn get_gazette(&self, day: &str) -> Option<String> {
        self.conn
            .query_row("SELECT json FROM gazette WHERE day=?1", [day], |r| r.get(0))
            .optional()
            .ok()
            .flatten()
    }

    pub fn gazette_days(&self) -> rusqlite::Result<Vec<String>> {
        let mut st = self.conn.prepare("SELECT day FROM gazette ORDER BY day")?;
        let rows = st.query_map([], |r| r.get(0))?;
        rows.collect()
    }

    /// Raw events of a time range, for gazette statistics: (ts, kind, session, agent_type, project, category, summary).
    #[allow(clippy::type_complexity)]
    pub fn events_between(
        &self,
        from: i64,
        to: i64,
    ) -> rusqlite::Result<
        Vec<(
            i64,
            String,
            String,
            Option<String>,
            Option<String>,
            String,
            Option<String>,
            Option<String>,
        )>,
    > {
        let mut st = self.conn.prepare(
            // transcript tool results carry no tool name: take it from the matching tool_start
            "SELECT e.ts,e.kind,e.session_id,e.agent_id,e.agent_type,e.project_id,
               COALESCE(e.tool_category, (SELECT s.tool_category FROM events s
                 WHERE s.session_id=e.session_id AND s.tool_use_id=e.tool_use_id
                   AND s.kind='tool_start' AND e.tool_use_id IS NOT NULL LIMIT 1)),
               COALESCE(e.tool_summary, (SELECT s.tool_summary FROM events s
                 WHERE s.session_id=e.session_id AND s.tool_use_id=e.tool_use_id
                   AND s.kind='tool_start' AND e.tool_use_id IS NOT NULL LIMIT 1))
             FROM events e WHERE e.ts>=?1 AND e.ts<?2 ORDER BY e.ts, e.id",
        )?;
        let rows = st.query_map(params![from, to], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
            ))
        })?;
        rows.collect()
    }

    pub fn get_setting(&self, key: &str) -> Option<String> {
        self.conn
            .query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
                r.get(0)
            })
            .optional()
            .ok()
            .flatten()
    }

    pub fn set_setting(&self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn projects(&self) -> rusqlite::Result<Vec<ProjectRow>> {
        let mut st = self.conn.prepare(
            "SELECT p.id,p.name,p.root,p.last_activity,
               (SELECT COUNT(*) FROM (SELECT id FROM sessions WHERE project_id=p.id
                                      UNION SELECT session_id FROM usage WHERE project_id=p.id))
             FROM projects p ORDER BY p.last_activity DESC",
        )?;
        let rows = st.query_map([], |r| {
            Ok(ProjectRow {
                id: r.get(0)?,
                name: r.get(1)?,
                root: r.get(2)?,
                last_activity: r.get(3)?,
                session_count: r.get(4)?,
            })
        })?;
        rows.collect()
    }

    /// Sessions with activity since `since` that have not ended.
    pub fn active_sessions(&self, since: i64) -> rusqlite::Result<Vec<SessionRow>> {
        let mut st = self.conn.prepare(
            "SELECT s.id,s.project_id,COALESCE(p.name,''),s.cwd,s.started_at,s.last_event_at,s.last_kind
             FROM sessions s LEFT JOIN projects p ON p.id=s.project_id
             WHERE s.ended=0 AND s.last_event_at>=?1 ORDER BY s.last_event_at DESC",
        )?;
        let rows = st.query_map([since], |r| {
            Ok(SessionRow {
                id: r.get(0)?,
                project_id: r.get(1)?,
                project_name: r.get(2)?,
                cwd: r.get(3)?,
                started_at: r.get(4)?,
                last_event_at: r.get(5)?,
                last_kind: r.get(6)?,
            })
        })?;
        rows.collect()
    }

    pub fn recent_events(&self, limit: i64) -> rusqlite::Result<Vec<AgentEvent>> {
        self.events_where("1=1", rusqlite::params![limit])
    }

    /// Latest events of one session (main + its subagents), newest first.
    pub fn session_events(
        &self,
        session_id: &str,
        limit: i64,
    ) -> rusqlite::Result<Vec<AgentEvent>> {
        self.events_where("session_id = ?2", rusqlite::params![limit, session_id])
    }

    fn events_where(
        &self,
        filter: &str,
        params: impl rusqlite::Params,
    ) -> rusqlite::Result<Vec<AgentEvent>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT id,ts,source,kind,session_id,agent_id,agent_type,project_id,cwd,tool_name,tool_category,
                    tool_summary,text,tool_use_id
             FROM events WHERE {filter} ORDER BY ts DESC, id DESC LIMIT ?1"
        ))?;
        let rows = st.query_map(params, |r| {
            let tool_name: Option<String> = r.get(9)?;
            let cat: Option<String> = r.get(10)?;
            let summary: Option<String> = r.get(11)?;
            let kind: String = r.get(3)?;
            let source: String = r.get(2)?;
            Ok(AgentEvent {
                id: r.get(0)?,
                ts: r.get(1)?,
                source: if source == "hook" {
                    Source::Hook
                } else {
                    Source::Transcript
                },
                kind: Kind::parse(&kind).unwrap_or(Kind::Notification),
                session_id: r.get(4)?,
                agent_id: r.get(5)?,
                agent_type: r.get(6)?,
                project_id: r.get(7)?,
                cwd: r.get(8)?,
                tool: tool_name.map(|name| ToolInfo {
                    name,
                    category: cat
                        .as_deref()
                        .map(ToolCategory::parse)
                        .unwrap_or(ToolCategory::Other),
                    summary: summary.unwrap_or_default(),
                }),
                text: r.get(12)?,
                tool_use_id: r.get(13)?,
            })
        })?;
        rows.collect()
    }

    pub fn session(&self, id: &str) -> rusqlite::Result<Option<SessionRow>> {
        let mut st = self.conn.prepare(
            "SELECT s.id,s.project_id,COALESCE(p.name,''),s.cwd,s.started_at,s.last_event_at,s.last_kind
             FROM sessions s LEFT JOIN projects p ON p.id=s.project_id WHERE s.id=?1",
        )?;
        let mut rows = st.query_map([id], |r| {
            Ok(SessionRow {
                id: r.get(0)?,
                project_id: r.get(1)?,
                project_name: r.get(2)?,
                cwd: r.get(3)?,
                started_at: r.get(4)?,
                last_event_at: r.get(5)?,
                last_kind: r.get(6)?,
            })
        })?;
        rows.next().transpose()
    }

    /// (input, output, cache_create, cache_read, messages) for one session, all time.
    pub fn session_tokens(&self, id: &str) -> rusqlite::Result<[i64; 5]> {
        self.conn.query_row(
            "SELECT COALESCE(SUM(input),0),COALESCE(SUM(output),0),COALESCE(SUM(cache_create),0),
                    COALESCE(SUM(cache_read),0),COUNT(*) FROM usage WHERE session_id=?1",
            [id],
            |r| Ok([r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?]),
        )
    }

    /// Subagents seen in a session: (agent_id, agent_type, last ts).
    pub fn session_subagents(&self, id: &str) -> rusqlite::Result<Vec<(String, String, i64)>> {
        let mut st = self.conn.prepare(
            "SELECT agent_id, COALESCE(MAX(agent_type),''), MAX(ts) FROM events
             WHERE session_id=?1 AND agent_id IS NOT NULL GROUP BY agent_id ORDER BY MAX(ts) DESC LIMIT 20",
        )?;
        let rows = st.query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    }

    /// Most used tools of a project since `since`: (tool name, count).
    pub fn top_tools(&self, project_id: &str, since: i64) -> rusqlite::Result<Vec<(String, i64)>> {
        let mut st = self.conn.prepare(
            "SELECT tool_name, COUNT(*) FROM events WHERE project_id=?1 AND ts>=?2 AND kind='tool_start'
             AND tool_name IS NOT NULL GROUP BY tool_name ORDER BY COUNT(*) DESC LIMIT 8",
        )?;
        let rows = st.query_map(rusqlite::params![project_id, since], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })?;
        rows.collect()
    }

    /// Daily token totals (all four kinds) of a project for the given days.
    pub fn daily_tokens(&self, project_id: &str, days: &[String]) -> rusqlite::Result<Vec<i64>> {
        let mut st = self.conn.prepare(
            "SELECT COALESCE(SUM(input+output+cache_create+cache_read),0) FROM usage WHERE project_id=?1 AND day=?2",
        )?;
        days.iter()
            .map(|d| st.query_row(rusqlite::params![project_id, d], |r| r.get(0)))
            .collect()
    }

    /// Token totals per project. `day = None` → all time.
    pub fn tokens(&self, day: Option<&str>) -> rusqlite::Result<Vec<TokenRow>> {
        let mut st = self.conn.prepare(
            "SELECT u.project_id, COALESCE(p.name,u.project_id), SUM(input),SUM(output),SUM(cache_create),SUM(cache_read),COUNT(*)
             FROM usage u LEFT JOIN projects p ON p.id=u.project_id
             WHERE (?1 IS NULL OR u.day = ?1)
             GROUP BY u.project_id ORDER BY SUM(input+output+cache_create+cache_read) DESC",
        )?;
        let rows = st.query_map([day], |r| {
            Ok(TokenRow {
                project_id: r.get(0)?,
                project_name: r.get(1)?,
                input: r.get(2)?,
                output: r.get(3)?,
                cache_create: r.get(4)?,
                cache_read: r.get(5)?,
                messages: r.get(6)?,
            })
        })?;
        rows.collect()
    }

    /// All usage rows from local day `first_day` on (for the usage report).
    pub fn usage_rows_since(
        &self,
        first_day: &str,
    ) -> rusqlite::Result<Vec<crate::usage::UsageRow>> {
        let mut st = self.conn.prepare(
            "SELECT project_id, session_id, agent_id, day, ts, model, input, output, cache_create, cache_read
             FROM usage WHERE day >= ?1",
        )?;
        let rows = st.query_map([first_day], |r| {
            Ok(crate::usage::UsageRow {
                project_id: r.get(0)?,
                session_id: r.get(1)?,
                agent_id: r.get(2)?,
                day: r.get(3)?,
                ts: r.get(4)?,
                model: r.get(5)?,
                input: r.get(6)?,
                output: r.get(7)?,
                cache_create: r.get(8)?,
                cache_read: r.get(9)?,
            })
        })?;
        rows.collect()
    }

    /// Latest main-chain (non-subagent) assistant message of a session:
    /// (model, input + cache_read + cache_create, ts) — the context the model saw (§5.7.6).
    pub fn last_main_usage(
        &self,
        session_id: &str,
    ) -> rusqlite::Result<Option<(String, i64, i64)>> {
        use rusqlite::OptionalExtension;
        self.conn
            .query_row(
                "SELECT model, input + cache_read + cache_create, ts FROM usage
                 WHERE session_id=?1 AND agent_id IS NULL ORDER BY ts DESC LIMIT 1",
                [session_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
    }

    pub fn prune_events(&self, older_than: i64) -> rusqlite::Result<usize> {
        self.conn
            .execute("DELETE FROM events WHERE ts < ?1", [older_than])
    }
}
