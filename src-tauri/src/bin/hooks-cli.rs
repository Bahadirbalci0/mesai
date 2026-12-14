//! Developer CLI: inspect / preview / apply the hook installation using the app's DB
//! (port + token). Usage: hooks-cli status|preview-install|preview-uninstall|install|uninstall
//! |recent|usage <days>  (usage: the same JSON the usage panel shows)

use ajan_ofisi_lib::{db::Db, hooks_ops, usage};

fn main() {
    let cmd = std::env::args().nth(1).unwrap_or_else(|| "status".into());
    let path = hooks_ops::db_path().expect("data dir");
    let db = Db::open(&path).expect("open db");
    let res = match cmd.as_str() {
        "status" => Ok(serde_json::to_string_pretty(&hooks_ops::status(&db)).unwrap()),
        "preview-install" => hooks_ops::preview(&db, true).map(|p| p.diff),
        "preview-uninstall" => hooks_ops::preview(&db, false).map(|p| p.diff),
        "install" => hooks_ops::apply(&db, true),
        "uninstall" => hooks_ops::apply(&db, false),
        "auto-on" => hooks_ops::set_auto(&db, true).map(|_| "otomatik: açık".into()),
        "auto-off" => hooks_ops::set_auto(&db, false).map(|_| "otomatik: kapalı".into()),
        "recent" => db.recent_events(8).map_err(|e| e.to_string()).map(|evs| {
            evs.iter()
                .map(|e| {
                    format!(
                        "{} {:?} {} {}",
                        e.ts,
                        e.source,
                        e.kind.as_str(),
                        e.tool.as_ref().map(|t| t.name.as_str()).unwrap_or("")
                    )
                })
                .collect::<Vec<_>>()
                .join("\n")
        }),
        "usage" => {
            let days = std::env::args()
                .nth(2)
                .and_then(|d| d.parse().ok())
                .unwrap_or(7);
            usage::report(&db, days, chrono::Utc::now().timestamp_millis())
                .map(|r| serde_json::to_string_pretty(&r).unwrap())
                .map_err(|e| e.to_string())
        }
        // phase + git boards of every project, read directly (no app needed)
        "boards" => {
            let out: Vec<_> = db
                .projects()
                .unwrap_or_default()
                .into_iter()
                .filter(|p| !p.root.is_empty())
                .map(|p| ajan_ofisi_lib::boards::read_board(&p.id, std::path::Path::new(&p.root)))
                .collect();
            Ok(serde_json::to_string_pretty(&out).unwrap())
        }
        // gazette <day> [print]: show the stored issue, or (re)print it first
        "gazette" => {
            let day = std::env::args().nth(2).unwrap_or_else(|| {
                ajan_ofisi_lib::db::local_day(chrono::Utc::now().timestamp_millis())
            });
            let issue = if std::env::args().nth(3).as_deref() == Some("print") {
                ajan_ofisi_lib::gazette::print(&path, &day)
            } else {
                ajan_ofisi_lib::gazette::load(&db, &day)
            };
            issue
                .map(|i| serde_json::to_string_pretty(&i).unwrap())
                .ok_or_else(|| format!("{day} için gazete yok"))
        }
        _ => Err(format!("bilinmeyen komut: {cmd}")),
    };
    match res {
        Ok(s) => println!("{s}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    }
}
