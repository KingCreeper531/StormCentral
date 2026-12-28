//! The desktop app's own settings, in the same settings.json as before (desktop/settings.mjs). A missing or hand-edited file
//! falls back to the defaults field by field.
use crate::files::write_whole;
use serde_json::{Map, Value, json};
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub close_to_tray: bool,
    pub launch_at_login: bool,
    pub tray_hint_shown: bool,
    /// The page put away in the tray. Only in the file: false, and the page stays.
    pub put_away: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { close_to_tray: true, launch_at_login: false, tray_hint_shown: false, put_away: true }
    }
}

/// What the page may change.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Patch {
    pub close_to_tray: Option<bool>,
    pub launch_at_login: Option<bool>,
}

/// An object with nothing in it but settings the page may change, each true or false. None if anything is off.
pub fn patch(value: &Value) -> Option<Patch> {
    let o = value.as_object().filter(|o| !o.is_empty())?;
    let mut p = Patch::default();
    for (key, v) in o {
        match key.as_str() {
            "closeToTray" => p.close_to_tray = Some(v.as_bool()?),
            "launchAtLogin" => p.launch_at_login = Some(v.as_bool()?),
            _ => return None,
        }
    }
    Some(p)
}

pub struct Store {
    file: PathBuf,
    /// Also what this version doesn't know: the old app may come back.
    all: Map<String, Value>,
}

impl Store {
    pub fn open(file: PathBuf) -> Store {
        let all = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Store { file, all }
    }
    pub fn get(&self) -> Settings {
        let d = Settings::default();
        let is = |key: &str, or: bool| self.all.get(key).and_then(Value::as_bool).unwrap_or(or);
        Settings { close_to_tray: is("closeToTray", d.close_to_tray), launch_at_login: is("launchAtLogin", d.launch_at_login), tray_hint_shown: is("trayHintShown", d.tray_hint_shown), put_away: is("putAway", d.put_away) }
    }
    /// False when it couldn't be written; it counts until the app ends all the same.
    pub fn set(&mut self, s: Settings) -> bool {
        for (key, v) in [("closeToTray", s.close_to_tray), ("launchAtLogin", s.launch_at_login), ("trayHintShown", s.tray_hint_shown)] {
            self.all.insert(key.into(), json!(v));
        }
        write_whole(&self.file, serde_json::to_string_pretty(&self.all).unwrap_or_default().as_bytes()).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::testing::Dir;

    #[test]
    fn takes_only_known_settings_that_are_true_or_false() {
        assert_eq!(patch(&json!({"closeToTray": false})), Some(Patch { close_to_tray: Some(false), launch_at_login: None }));
        for bad in [json!({}), json!([]), json!(null), json!("x"), json!({"closeToTray": 1}), json!({"trayHintShown": true}), json!({"closeToTray": true, "x": true})] {
            assert_eq!(patch(&bad), None, "{bad}");
        }
    }

    #[test]
    fn reads_what_the_old_app_wrote_and_mends_the_rest() {
        let d = Dir::new();
        let file = d.0.join("settings.json");
        assert_eq!(Store::open(file.clone()).get(), Settings::default());
        std::fs::write(&file, r#"{"closeToTray": false, "launchAtLogin": "yes", "trayHintShown": true, "later": 5}"#).unwrap();
        let mut s = Store::open(file.clone());
        assert_eq!(s.get(), Settings { close_to_tray: false, launch_at_login: false, tray_hint_shown: true, put_away: true });
        assert!(s.set(Settings { launch_at_login: true, ..s.get() }));
        let again: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        assert_eq!(again, json!({"closeToTray": false, "launchAtLogin": true, "trayHintShown": true, "later": 5}));
        std::fs::write(&file, "{half").unwrap();
        assert_eq!(Store::open(file).get(), Settings::default());
    }
}
