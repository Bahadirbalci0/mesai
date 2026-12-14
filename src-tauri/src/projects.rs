//! cwd → project root → room (§1.4).

use std::path::{Path, PathBuf};

/// Walk up from `cwd` looking for a directory where `is_root` returns true.
/// Falls back to `cwd` itself. Pure: the filesystem check is injected.
pub fn find_project_root_with(cwd: &Path, is_root: impl Fn(&Path) -> bool) -> PathBuf {
    let mut cur = Some(cwd);
    while let Some(dir) = cur {
        if is_root(dir) {
            return dir.to_path_buf();
        }
        cur = dir.parent();
    }
    cwd.to_path_buf()
}

pub fn is_root_on_disk(dir: &Path) -> bool {
    dir.join(".git").exists() || dir.join("CLAUDE.md").exists()
}

pub fn find_project_root(cwd: &str) -> PathBuf {
    find_project_root_with(Path::new(cwd), is_root_on_disk)
}

/// Stable project id: normalised lower-case path with forward slashes.
pub fn project_id(root: &Path) -> String {
    let s = root.to_string_lossy().replace('\\', "/");
    s.trim_end_matches('/').to_lowercase()
}

/// Room display name: folder name.
pub fn project_name(root: &Path) -> String {
    root.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| root.to_string_lossy().to_string())
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProjectRef {
    pub id: String,
    pub name: String,
    pub root: String,
}

pub fn resolve(cwd: &str) -> ProjectRef {
    if cwd.is_empty() {
        return ProjectRef {
            id: "unknown".into(),
            name: "bilinmeyen".into(),
            root: String::new(),
        };
    }
    let root = find_project_root(cwd);
    ProjectRef {
        id: project_id(&root),
        name: project_name(&root),
        root: root.to_string_lossy().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn walks_up_to_marker() {
        let cwd = Path::new("C:/Users/dev/projects/ev3d/src/game");
        let root = find_project_root_with(cwd, |d| d.ends_with("ev3d"));
        assert_eq!(root, PathBuf::from("C:/Users/dev/projects/ev3d"));
        assert_eq!(project_name(&root), "ev3d");
    }

    #[test]
    fn falls_back_to_cwd() {
        let cwd = Path::new("C:/tmp/foo");
        assert_eq!(
            find_project_root_with(cwd, |_| false),
            PathBuf::from("C:/tmp/foo")
        );
    }

    #[test]
    fn id_is_normalised() {
        assert_eq!(
            project_id(Path::new("C:\\Users\\Dev\\Ev3d\\")),
            "c:/users/dev/ev3d"
        );
    }

    #[test]
    fn real_disk_with_tempdir() {
        let dir = tempfile::tempdir().unwrap();
        let proj = dir.path().join("oyun");
        std::fs::create_dir_all(proj.join("src/a")).unwrap();
        std::fs::write(proj.join("CLAUDE.md"), "x").unwrap();
        let r = resolve(proj.join("src/a").to_str().unwrap());
        assert_eq!(r.name, "oyun");
    }
}
