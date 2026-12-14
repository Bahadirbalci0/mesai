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
        let mut st = self.conn.prepare(
            "SELECT id,ts,source,kind,session_id,agent_id,agent_type,project_id,cwd,tool_name,tool_category,
                    tool_summary,text,tool_use_id
             FROM events ORDER BY ts DESC, id DESC LIMIT ?1",
        )?;
        let rows = st.query_map([limit], |r| {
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

    pub fn prune_events(&self, older_than: i64) -> rusqlite::Result<usize> {
        self.conn
            .execute("DELETE FROM events WHERE ts < ?1", [older_than])
    }
}
