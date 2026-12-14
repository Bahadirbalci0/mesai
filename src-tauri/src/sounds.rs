//! User sound packs (§5.7.11): `<app data>/sounds/<pack>/<event>.<wav|ogg|mp3>`.
//! Files travel to and from the frontend as base64 (no asset protocol needed).

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const EVENTS: [&str; 12] = [
    "tool_start",
    "tool_ok",
    "tool_fail",
    "permission",
    "done",
    "commit",
    "push",
    "subagent_in",
    "subagent_out",
    "achievement",
    "phase_done",
    "cat",
];
const MAX_FILE: usize = 2 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct InFile {
    pub event: String,
    pub ext: String,
    pub b64: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct OutFile {
    pub event: String,
    pub mime: String,
    pub b64: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Pack {
    pub name: String,
    pub files: Vec<OutFile>,
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= c.len() {
                out.push(B64[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

pub fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    let (mut buf, mut bits) = (0u32, 0);
    for ch in s.bytes() {
        if ch == b'=' {
            break;
        }
        if ch.is_ascii_whitespace() {
            continue;
        }
        let v = B64.iter().position(|&b| b == ch)? as u32;
        buf = buf << 6 | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Some(out)
}

/// Safe folder name: letters, digits, space, - and _ only.
pub fn clean_name(name: &str) -> Option<String> {
    let s: String = name
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_'))
        .take(40)
        .collect();
    let s = s.trim().to_string();
    (!s.is_empty()).then_some(s)
}

pub fn add(root: &Path, name: &str, files: &[InFile]) -> Result<usize, String> {
    let name = clean_name(name).ok_or("geçersiz paket adı")?;
    let dir = root.join(&name);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut n = 0;
    for f in files {
        let ext = f.ext.to_ascii_lowercase();
        if !EVENTS.contains(&f.event.as_str()) || !matches!(ext.as_str(), "wav" | "ogg" | "mp3") {
            continue;
        }
        let Some(bytes) = b64_decode(&f.b64) else {
            continue;
        };
        if bytes.is_empty() || bytes.len() > MAX_FILE {
            continue;
        }
        // one file per event: drop the other formats
        for e in ["wav", "ogg", "mp3"] {
            let _ = std::fs::remove_file(dir.join(format!("{}.{e}", f.event)));
        }
        std::fs::write(dir.join(format!("{}.{ext}", f.event)), bytes).map_err(|e| e.to_string())?;
        n += 1;
    }
    Ok(n)
}

pub fn list(root: &Path) -> Vec<Pack> {
    let mut out = vec![];
    let Ok(rd) = std::fs::read_dir(root) else {
        return out;
    };
    let mut dirs: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    dirs.sort();
    for d in dirs {
        let name = d
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        let mut files = vec![];
        for ev in EVENTS {
            for (ext, mime) in [
                ("wav", "audio/wav"),
                ("ogg", "audio/ogg"),
                ("mp3", "audio/mpeg"),
            ] {
                let p = d.join(format!("{ev}.{ext}"));
                if let Ok(b) = std::fs::read(&p) {
                    if b.len() <= MAX_FILE {
                        files.push(OutFile {
                            event: ev.into(),
                            mime: mime.into(),
                            b64: b64_encode(&b),
                        });
                    }
                    break;
                }
            }
        }
        out.push(Pack { name, files });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_roundtrip() {
        for s in ["", "f", "fo", "foo", "foob", "fooba", "foobar"] {
            assert_eq!(b64_decode(&b64_encode(s.as_bytes())).unwrap(), s.as_bytes());
        }
        assert_eq!(b64_encode(b"foobar"), "Zm9vYmFy");
        assert_eq!(b64_encode(b"fo"), "Zm8=");
    }

    #[test]
    fn add_and_list_packs() {
        let root = std::env::temp_dir().join(format!("ajan-sounds-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let f = |event: &str, ext: &str| InFile {
            event: event.into(),
            ext: ext.into(),
            b64: b64_encode(b"RIFFxxxx"),
        };
        let n = add(
            &root,
            "../Benim paketim!",
            &[
                f("permission", "wav"),
                f("hack", "wav"),
                f("commit", "exe"),
                f("push", "OGG"),
            ],
        )
        .unwrap();
        assert_eq!(n, 2);
        let packs = list(&root);
        assert_eq!(packs.len(), 1);
        assert_eq!(packs[0].name, "Benim paketim");
        let evs: Vec<_> = packs[0]
            .files
            .iter()
            .map(|f| (f.event.as_str(), f.mime.as_str()))
            .collect();
        assert_eq!(evs, [("permission", "audio/wav"), ("push", "audio/ogg")]);
        // replacing a sound in another format keeps one file per event
        add(&root, "Benim paketim", &[f("permission", "mp3")]).unwrap();
        assert_eq!(list(&root)[0].files[0].mime, "audio/mpeg");
        assert!(add(&root, "///", &[]).is_err());
        let _ = std::fs::remove_dir_all(&root);
    }
}
