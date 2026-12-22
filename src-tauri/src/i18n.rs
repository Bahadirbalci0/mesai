//! Language of the texts the backend writes itself (notifications, tray, alerts, gazette).
//! The UI stores its choice in the `ui_lang` setting; everything else is translated there.
use std::sync::atomic::{AtomicBool, Ordering};

pub const KEY: &str = "ui_lang";
static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn set(lang: Option<&str>) {
    ENGLISH.store(lang == Some("en"), Ordering::Relaxed);
}

pub fn english() -> bool {
    ENGLISH.load(Ordering::Relaxed)
}

/// The Turkish or the English text, by the current language.
pub fn pick<T>(tr: T, en: T) -> T {
    if english() { en } else { tr }
}

/// Badge names are Turkish in the code; the UI and the backend share one dictionary.
pub fn badge(name: &str) -> String {
    const EN: &str = include_str!("../../src/i18n/badges.en.json");
    if !english() {
        return name.to_string();
    }
    serde_json::from_str::<std::collections::HashMap<String, String>>(EN)
        .ok()
        .and_then(|m| m.get(name).cloned())
        .unwrap_or_else(|| name.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_badge_is_translated() {
        let en: std::collections::HashMap<String, String> =
            serde_json::from_str(include_str!("../../src/i18n/badges.en.json")).unwrap();
        for b in &crate::achievements::BADGES {
            assert!(en.contains_key(b.name), "{}", b.name);
            assert!(en.contains_key(b.desc), "{}", b.desc);
        }
    }
}
