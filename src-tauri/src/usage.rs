//! Token & usage panel (§8) and context bin (§5.7.6). Pure aggregation over `usage` rows, so the
//! numbers can be checked against the JSONL files independently (data-qa).
use crate::db::{Db, local_day};
use chrono::{Datelike, Local, TimeZone, Timelike};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};

/// One deduplicated assistant message (same columns as the `usage` table).
#[derive(Debug, Clone)]
pub struct UsageRow {
    pub project_id: String,
    pub session_id: String,
    pub agent_id: Option<String>,
    pub day: String,
    pub ts: i64,
    pub model: String,
    pub input: i64,
    pub output: i64,
    pub cache_create: i64,
    pub cache_read: i64,
}

impl UsageRow {
    pub fn total(&self) -> i64 {
        self.input + self.output + self.cache_create + self.cache_read
    }
}

#[derive(Debug, Serialize, Clone, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Kinds {
    pub input: i64,
    pub output: i64,
    pub cache_create: i64,
    pub cache_read: i64,
}

impl Kinds {
    fn add(&mut self, r: &UsageRow) {
        self.input += r.input;
        self.output += r.output;
        self.cache_create += r.cache_create;
        self.cache_read += r.cache_read;
    }
    pub fn total(&self) -> i64 {
        self.input + self.output + self.cache_create + self.cache_read
    }
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectUsage {
    pub id: String,
    pub name: String,
    /// Total tokens per day, aligned with `UsageReport::days`.
    pub per_day: Vec<i64>,
    pub kinds: Kinds,
    pub total: i64,
    pub messages: i64,
    pub sessions: i64,
    pub subagents: i64,
    /// cache_read / (input + cache_create + cache_read)
    pub cache_read_ratio: f64,
    pub top_tools: Vec<(String, i64)>,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelUsage {
    pub model: String,
    pub kinds: Kinds,
}

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UsageReport {
    /// Oldest first, local calendar days ("YYYY-MM-DD"), `range` of them ending today.
    pub days: Vec<String>,
    pub projects: Vec<ProjectUsage>,
    /// Tokens by local weekday (0 = Monday) × hour, over the range.
    pub heat: Vec<Vec<i64>>,
    pub models: Vec<ModelUsage>,
    /// Range-independent totals: today, last 7 days, last 30 days (calendar days incl. today).
    pub today: i64,
    pub week: i64,
    pub month: i64,
}

/// `n` local days ending at `now`, oldest first.
pub fn last_days(now: i64, n: usize) -> Vec<String> {
    (0..n as i64)
        .rev()
        .map(|i| local_day(now - i * 86_400_000))
        .collect()
}

pub fn build_report(
    rows: &[UsageRow],
    range: usize,
    now: i64,
    names: &HashMap<String, String>,
    tools: &HashMap<String, Vec<(String, i64)>>,
) -> UsageReport {
    let range = range.clamp(1, 90);
    let days = last_days(now, range);
    let day_ix: HashMap<&str, usize> = days
        .iter()
        .enumerate()
        .map(|(i, d)| (d.as_str(), i))
        .collect();
    let week: HashSet<String> = last_days(now, 7).into_iter().collect();
    let month: HashSet<String> = last_days(now, 30).into_iter().collect();
    let today = local_day(now);

    struct Acc {
        per_day: Vec<i64>,
        kinds: Kinds,
        messages: i64,
        sessions: HashSet<String>,
        subagents: HashSet<String>,
    }
    let mut by_project: BTreeMap<String, Acc> = BTreeMap::new();
    let mut models: BTreeMap<String, Kinds> = BTreeMap::new();
    let mut heat = vec![vec![0i64; 24]; 7];
    let (mut t_today, mut t_week, mut t_month) = (0, 0, 0);

    for r in rows {
        let t = r.total();
        if r.day == today {
            t_today += t;
        }
        if week.contains(&r.day) {
            t_week += t;
        }
        if month.contains(&r.day) {
            t_month += t;
        }
        let Some(&i) = day_ix.get(r.day.as_str()) else {
            continue;
        };
        let a = by_project
            .entry(r.project_id.clone())
            .or_insert_with(|| Acc {
                per_day: vec![0; range],
                kinds: Kinds::default(),
                messages: 0,
                sessions: HashSet::new(),
                subagents: HashSet::new(),
            });
        a.per_day[i] += t;
        a.kinds.add(r);
        a.messages += 1;
        a.sessions.insert(r.session_id.clone());
        if let Some(ag) = &r.agent_id {
            a.subagents.insert(format!("{}#{ag}", r.session_id));
        }
        models.entry(r.model.clone()).or_default().add(r);
        if let Some(d) = Local.timestamp_millis_opt(r.ts).single() {
            heat[d.weekday().num_days_from_monday() as usize][d.hour() as usize] += t;
        }
    }

    let mut projects: Vec<ProjectUsage> = by_project
        .into_iter()
        .map(|(id, a)| {
            let denom = a.kinds.input + a.kinds.cache_create + a.kinds.cache_read;
            ProjectUsage {
                name: names.get(&id).cloned().unwrap_or_else(|| id.clone()),
                per_day: a.per_day,
                total: a.kinds.total(),
                cache_read_ratio: if denom > 0 {
                    a.kinds.cache_read as f64 / denom as f64
                } else {
                    0.0
                },
                kinds: a.kinds,
                messages: a.messages,
                sessions: a.sessions.len() as i64,
                subagents: a.subagents.len() as i64,
                top_tools: tools
                    .get(&id)
                    .cloned()
                    .unwrap_or_default()
                    .into_iter()
                    .take(5)
                    .collect(),
                id,
            }
        })
        .collect();
    projects.sort_by(|a, b| b.total.cmp(&a.total).then(a.id.cmp(&b.id)));
    let mut models: Vec<ModelUsage> = models
        .into_iter()
        .map(|(model, kinds)| ModelUsage { model, kinds })
        .collect();
    models.sort_by_key(|m| std::cmp::Reverse(m.kinds.total()));

    UsageReport {
        days,
        projects,
        heat,
        models,
        today: t_today,
        week: t_week,
        month: t_month,
    }
}

pub fn report(db: &Db, range: usize, now: i64) -> rusqlite::Result<UsageReport> {
    let first = last_days(now, 30.max(range)).remove(0);
    let rows = db.usage_rows_since(&first)?;
    let names: HashMap<String, String> =
        db.projects()?.into_iter().map(|p| (p.id, p.name)).collect();
    let since = now - range as i64 * 86_400_000;
    let mut tools = HashMap::new();
    for id in names.keys() {
        tools.insert(id.clone(), db.top_tools(id, since)?);
    }
    Ok(build_report(&rows, range, now, &names, &tools))
}

// ---------- context bin ----------

pub const DEFAULT_WINDOW: i64 = 200_000;
pub const LARGE_WINDOW: i64 = 1_000_000;
/// Model families whose context window is 1M tokens.
const LARGE_MODELS: [&str; 5] = [
    "claude-fable-5",
    "claude-mythos-5",
    "claude-opus-5",
    "claude-sonnet-5",
    "claude-haiku-5",
];

#[derive(Debug, Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContextFill {
    pub session_id: String,
    pub model: String,
    pub used: i64,
    pub window: i64,
    /// Timestamp of the assistant message the value comes from.
    pub ts: i64,
}

/// Context window per model from the `ctx_windows` setting (JSON object, model → tokens).
/// Exact model name first, then the longest configured prefix; otherwise the
/// built-in size of the model family (1M for Claude 5, 200k for the rest).
pub fn window_for(model: &str, table: &HashMap<String, i64>) -> i64 {
    if let Some(&w) = table.get(model) {
        return w;
    }
    table
        .iter()
        .filter(|(k, _)| !k.is_empty() && model.starts_with(k.as_str()))
        .max_by_key(|(k, _)| k.len())
        .map(|(_, &w)| w)
        .unwrap_or_else(|| {
            if LARGE_MODELS.iter().any(|m| model.starts_with(m)) {
                LARGE_WINDOW
            } else {
                DEFAULT_WINDOW
            }
        })
}

pub fn windows_table(db: &Db) -> HashMap<String, i64> {
    db.get_setting("ctx_windows")
        .and_then(|s| serde_json::from_str::<HashMap<String, i64>>(&s).ok())
        .unwrap_or_default()
        .into_iter()
        .filter(|(_, w)| *w > 0)
        .collect()
}

pub fn context_fill(db: &Db, session_ids: &[String]) -> rusqlite::Result<Vec<ContextFill>> {
    let table = windows_table(db);
    let mut out = vec![];
    for id in session_ids {
        if let Some((model, used, ts)) = db.last_main_usage(id)? {
            out.push(ContextFill {
                session_id: id.clone(),
                // more tokens than the window holds: the session runs with the large window
                window: match window_for(&model, &table) {
                    w if used > w => w.max(LARGE_WINDOW),
                    w => w,
                },
                model,
                used,
                ts,
            });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(
        project: &str,
        session: &str,
        agent: Option<&str>,
        ts: i64,
        model: &str,
        k: [i64; 4],
    ) -> UsageRow {
        UsageRow {
            project_id: project.into(),
            session_id: session.into(),
            agent_id: agent.map(Into::into),
            day: local_day(ts),
            ts,
            model: model.into(),
            input: k[0],
            output: k[1],
            cache_create: k[2],
            cache_read: k[3],
        }
    }

    #[test]
    fn report_aggregates_by_project_day_hour_and_model() {
        let now = Local
            .with_ymd_and_hms(2026, 12, 14, 18, 0, 0)
            .unwrap()
            .timestamp_millis();
        let h = 3_600_000;
        let rows = vec![
            row("a", "s1", None, now - h, "m1", [10, 20, 30, 40]),
            row("a", "s1", Some("x"), now - 2 * h, "m1", [1, 1, 1, 1]),
            row("a", "s2", None, now - 24 * h, "m2", [100, 0, 0, 0]),
            row("b", "s3", None, now - 3 * 24 * h, "m1", [0, 5, 0, 5]),
            row("b", "s3", None, now - 40 * 24 * h, "m1", [999, 0, 0, 0]),
        ];
        let names = HashMap::from([("a".to_string(), "Proje A".to_string())]);
        let r = build_report(&rows, 7, now, &names, &HashMap::new());
        assert_eq!(r.days.len(), 7);
        assert_eq!(r.days[6], "2026-12-14");
        assert_eq!(r.today, 104);
        assert_eq!(r.week, 214);
        assert_eq!(r.month, 214);
        let a = &r.projects[0];
        assert_eq!(
            (a.id.as_str(), a.name.as_str(), a.total),
            ("a", "Proje A", 204)
        );
        assert_eq!(a.per_day[6], 104);
        assert_eq!(a.per_day[5], 100);
        assert_eq!((a.sessions, a.subagents, a.messages), (2, 1, 3));
        // cache_read / (input + cache_create + cache_read) = 41 / (111 + 31 + 41)
        assert!((a.cache_read_ratio - 41.0 / 183.0).abs() < 1e-9);
        assert_eq!(r.projects[1].per_day[3], 10);
        // Monday 2026-12-14 17:00 and 16:00
        assert_eq!(r.heat[0][17], 100);
        assert_eq!(r.heat[0][16], 4);
        assert_eq!(r.heat.iter().flatten().sum::<i64>(), 214);
        assert_eq!(r.models[0].model, "m1");
        assert_eq!(r.models[0].kinds.total(), 114);
    }

    #[test]
    fn window_lookup() {
        let t = HashMap::from([
            ("claude-opus".to_string(), 1_000_000),
            ("claude-opus-5-5".to_string(), 500_000),
        ]);
        assert_eq!(window_for("claude-opus-5-5", &t), 500_000);
        assert_eq!(window_for("claude-opus-4", &t), 1_000_000);
        assert_eq!(window_for("unknown", &t), DEFAULT_WINDOW);
        let none = HashMap::new();
        assert_eq!(window_for("claude-opus-5-6", &none), LARGE_WINDOW);
        assert_eq!(window_for("claude-haiku-4-5", &none), DEFAULT_WINDOW);
    }

    #[test]
    fn duplicate_message_keeps_earliest_timestamp_in_any_order() {
        use crate::transcript::parser::UsageRecord;
        let rec = |ts: i64, input: i64| UsageRecord {
            message_id: "m1".into(),
            session_id: "s".into(),
            agent_id: None,
            ts,
            model: "m".into(),
            cwd: String::new(),
            input,
            output: 0,
            cache_create: 0,
            cache_read: 0,
        };
        let h = 3_600_000;
        for order in [[2 * h, h], [h, 2 * h]] {
            let db = Db::open_in_memory().unwrap();
            for ts in order {
                db.upsert_usage(&rec(ts, 10), "p").unwrap();
            }
            let rows = db.usage_rows_since("1970-01-01").unwrap();
            assert_eq!(rows.len(), 1);
            assert_eq!((rows[0].ts, rows[0].input), (h, 10));
        }
    }
}
