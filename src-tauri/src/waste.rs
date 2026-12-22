//! Token savings hints for one session: Read results that are out of date but still in the
//! context, and the largest tool outputs. Pure scan of the transcript; nothing is stored.
//!
//! A Read is *stale* once the same file is edited or written afterwards, and *superseded* once
//! the same range (or the whole file) is read again. A compaction empties the context, so
//! everything before the last one is ignored. Token counts are estimates (characters / 4).

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Outputs below this many estimated tokens are not worth a hint.
pub const BIG_OUTPUT_TOKENS: i64 = 2_000;
const TOP: usize = 5;
const LABEL_CHARS: usize = 80;

#[derive(Debug, Default, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WasteReport {
    pub stale_reads: i64,
    pub stale_tokens: i64,
    /// Files with the most stale tokens, largest first.
    pub stale_files: Vec<Item>,
    /// Largest outputs of tools other than Read, largest first.
    pub big_outputs: Vec<Item>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub label: String,
    pub count: i64,
    pub tokens: i64,
}

enum Call {
    Read {
        path: String,
        range: (Option<i64>, Option<i64>),
    },
    Edit {
        path: String,
    },
    Other {
        label: String,
    },
}

struct LiveRead {
    range: (Option<i64>, Option<i64>),
    tokens: i64,
}

#[derive(Default)]
pub struct Scanner {
    calls: HashMap<String, Call>,
    live: HashMap<String, Vec<LiveRead>>,
    stale: HashMap<String, (i64, i64)>,
    outputs: Vec<Item>,
}

fn s<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or("")
}

fn norm(path: &str) -> String {
    let p = path.replace('\\', "/");
    if cfg!(windows) { p.to_lowercase() } else { p }
}

/// Characters of the text in a tool result (images are not counted).
fn text_chars(content: Option<&Value>) -> usize {
    match content {
        Some(Value::String(t)) => t.chars().count(),
        Some(Value::Array(blocks)) => blocks.iter().map(|b| s(b, "text").chars().count()).sum(),
        _ => 0,
    }
}

fn label(name: &str, input: &Value) -> String {
    let detail = ["command", "pattern", "url", "query", "description"]
        .iter()
        .map(|k| s(input, k))
        .find(|t| !t.is_empty())
        .unwrap_or("");
    let one_line = detail.split_whitespace().collect::<Vec<_>>().join(" ");
    let short: String = one_line.chars().take(LABEL_CHARS).collect();
    if short.is_empty() {
        name.to_string()
    } else {
        format!("{name}: {short}")
    }
}

impl Scanner {
    pub fn line(&mut self, line: &str) {
        // cheap filter: most of a transcript is text this scan does not need
        if !line.contains("tool_use")
            && !line.contains("tool_result")
            && !line.contains("compact_boundary")
        {
            return;
        }
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            return;
        };
        if s(&v, "type") == "system" && s(&v, "subtype") == "compact_boundary" {
            *self = Scanner::default();
            return;
        }
        // subagents have their own context
        if v.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            return;
        }
        let Some(blocks) = v
            .get("message")
            .and_then(|m| m.get("content"))
            .and_then(Value::as_array)
        else {
            return;
        };
        for b in blocks {
            match s(b, "type") {
                "tool_use" => self.start(b),
                "tool_result" => self.finish(b),
                _ => {}
            }
        }
    }

    fn start(&mut self, b: &Value) {
        let null = Value::Null;
        let input = b.get("input").unwrap_or(&null);
        let name = s(b, "name");
        let path = norm(s(input, "file_path"));
        let int = |k: &str| input.get(k).and_then(Value::as_i64);
        let call = match name {
            "Read" if !path.is_empty() => Call::Read {
                path,
                range: (int("offset"), int("limit")),
            },
            "Edit" | "Write" | "MultiEdit" if !path.is_empty() => Call::Edit { path },
            _ => Call::Other {
                label: label(name, input),
            },
        };
        self.calls.insert(s(b, "id").to_string(), call);
    }

    fn finish(&mut self, b: &Value) {
        // each result once: resumed sessions can repeat lines
        let Some(call) = self.calls.remove(s(b, "tool_use_id")) else {
            return;
        };
        let failed = b.get("is_error").and_then(Value::as_bool) == Some(true);
        let tokens = (text_chars(b.get("content")) / 4) as i64;
        match call {
            Call::Read { path, range } if !failed => {
                // "File unchanged since last read": the earlier copy is still the one in use
                if text_chars(b.get("content")) < 400
                    && b.get("content")
                        .is_some_and(|c| c.to_string().contains("unchanged since"))
                {
                    return;
                }
                let whole = range == (None, None);
                let live = self.live.entry(path.clone()).or_default();
                let (old, keep) = std::mem::take(live)
                    .into_iter()
                    .partition(|r: &LiveRead| whole || r.range == range);
                *live = keep;
                live.push(LiveRead { range, tokens });
                self.retire(&path, old);
            }
            Call::Edit { path } if !failed => {
                let old = self.live.remove(&path).unwrap_or_default();
                self.retire(&path, old);
            }
            Call::Other { label } if tokens >= BIG_OUTPUT_TOKENS => self.outputs.push(Item {
                label,
                count: 1,
                tokens,
            }),
            _ => {}
        }
    }

    fn retire(&mut self, path: &str, reads: Vec<LiveRead>) {
        // an image has no text to estimate from
        for r in reads.into_iter().filter(|r| r.tokens > 0) {
            let e = self.stale.entry(path.to_string()).or_default();
            e.0 += 1;
            e.1 += r.tokens;
        }
    }

    pub fn report(&self) -> WasteReport {
        let mut files: Vec<Item> = self
            .stale
            .iter()
            .map(|(p, &(count, tokens))| Item {
                label: p.rsplit('/').next().unwrap_or(p).to_string(),
                count,
                tokens,
            })
            .collect();
        let by_size = |a: &Item, b: &Item| b.tokens.cmp(&a.tokens).then(a.label.cmp(&b.label));
        let (stale_reads, stale_tokens) = files
            .iter()
            .fold((0, 0), |(c, t), i| (c + i.count, t + i.tokens));
        files.sort_by(by_size);
        files.truncate(TOP);
        let mut big_outputs = self.outputs.clone();
        big_outputs.sort_by(by_size);
        big_outputs.truncate(TOP);
        WasteReport {
            stale_reads,
            stale_tokens,
            stale_files: files,
            big_outputs,
        }
    }
}

pub fn scan_file(path: &Path) -> std::io::Result<WasteReport> {
    let mut r = BufReader::new(std::fs::File::open(path)?);
    let mut sc = Scanner::default();
    let mut buf = Vec::new();
    while r.read_until(b'\n', &mut buf)? > 0 {
        sc.line(&String::from_utf8_lossy(&buf));
        buf.clear();
    }
    Ok(sc.report())
}

type Cached = (PathBuf, u64, WasteReport);
static LAST: Mutex<Option<Cached>> = Mutex::new(None);

/// `scan_file`, skipped while the transcript has not grown (the detail panel polls).
pub fn scan_cached(path: &Path) -> std::io::Result<WasteReport> {
    let len = std::fs::metadata(path)?.len();
    if let Ok(g) = LAST.lock()
        && let Some((p, l, r)) = g.as_ref()
        && p == path
        && *l == len
    {
        return Ok(r.clone());
    }
    let r = scan_file(path)?;
    if let Ok(mut g) = LAST.lock() {
        *g = Some((path.to_path_buf(), len, r.clone()));
    }
    Ok(r)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn call(sc: &mut Scanner, id: &str, name: &str, input: Value, out: Value, err: bool) {
        sc.line(
            &json!({"type":"assistant","message":{"content":[
                {"type":"tool_use","id":id,"name":name,"input":input}]}})
            .to_string(),
        );
        sc.line(
            &json!({"type":"user","message":{"content":[
                {"type":"tool_result","tool_use_id":id,"content":out,"is_error":err}]}})
            .to_string(),
        );
    }

    fn read(sc: &mut Scanner, id: &str, input: Value, chars: usize) {
        call(sc, id, "Read", input, json!("x".repeat(chars)), false);
    }

    #[test]
    fn edit_makes_earlier_reads_stale() {
        let mut sc = Scanner::default();
        read(&mut sc, "1", json!({"file_path":"/p/a.rs"}), 4000);
        read(&mut sc, "2", json!({"file_path":"/p/b.rs"}), 400);
        assert_eq!(sc.report(), WasteReport::default());
        let edit = json!({"file_path":"/p/a.rs"});
        call(&mut sc, "3", "Edit", edit.clone(), json!("no match"), true);
        assert_eq!(sc.report().stale_reads, 0, "a failed edit changes nothing");
        call(&mut sc, "4", "Edit", edit.clone(), json!("ok"), false);
        call(&mut sc, "5", "Edit", edit, json!("ok"), false);
        let r = sc.report();
        assert_eq!((r.stale_reads, r.stale_tokens), (1, 1000));
        assert_eq!(r.stale_files[0].label, "a.rs");
    }

    #[test]
    fn reread_supersedes_only_the_same_range() {
        let mut sc = Scanner::default();
        let part = |o: i64| json!({"file_path":"/p/a.rs","offset":o,"limit":10});
        read(&mut sc, "1", part(1), 400);
        read(&mut sc, "2", part(50), 800);
        assert_eq!(sc.report().stale_reads, 0);
        read(&mut sc, "3", part(1), 400);
        assert_eq!(sc.report().stale_tokens, 100);
        read(&mut sc, "4", json!({"file_path":"/p/a.rs"}), 4000);
        let r = sc.report();
        assert_eq!((r.stale_reads, r.stale_tokens), (3, 400));
        let image = json!([{"type":"image"}]);
        for id in ["i1", "i2"] {
            let png = json!({"file_path":"/p/a.png"});
            call(&mut sc, id, "Read", png, image.clone(), false);
        }
        assert_eq!(sc.report().stale_reads, 3, "images are not counted");
        let same = json!("File unchanged since last read.");
        let whole = json!({"file_path":"/p/a.rs"});
        call(&mut sc, "5", "Read", whole, same, false);
        assert_eq!(sc.report().stale_reads, 3);
    }

    #[test]
    fn big_outputs_and_compaction() {
        let mut sc = Scanner::default();
        let blocks = json!([{"type":"text","text":"ğ".repeat(12_000)},{"type":"image"}]);
        call(
            &mut sc,
            "1",
            "Bash",
            json!({"command":"cargo\n test"}),
            blocks,
            true,
        );
        call(
            &mut sc,
            "2",
            "Bash",
            json!({"command":"ls"}),
            json!("a"),
            false,
        );
        let r = sc.report();
        assert_eq!(r.big_outputs.len(), 1);
        assert_eq!(r.big_outputs[0].label, "Bash: cargo test");
        assert_eq!(r.big_outputs[0].tokens, 3000);
        sc.line(r#"{"type":"system","subtype":"compact_boundary"}"#);
        assert_eq!(sc.report(), WasteReport::default());
    }

    #[test]
    fn garbage_is_ignored() {
        let mut sc = Scanner::default();
        for l in [
            "{tool_use",
            r#"["tool_use"]"#,
            r#"{"message":{"content":[{"type":"tool_use"},{"type":"tool_result"},5]}}"#,
        ] {
            sc.line(l);
        }
        assert_eq!(sc.report(), WasteReport::default());
    }
}
