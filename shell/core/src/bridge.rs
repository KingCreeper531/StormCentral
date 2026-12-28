//! The page's only door into the shell: `window.stormcentralDesktop`, with the same functions as desktop/preload.cjs. The
//! page's side copies arguments field by field; this side checks them again, and who asks.
use crate::{address::{self, Home, OutsideRequest}, settings::{self, Patch}, tray};
use serde::Deserialize;
use serde_json::Value;

/// bridge.js in this folder, for one window of one start: `token` is a word only that window's own page gets.
pub fn script(platform: &str, token: &str, origin: &str, sees_place: bool, tests: bool) -> String {
    let say = |v: &str| serde_json::to_string(v).unwrap_or_default();
    include_str!("bridge.js").replace("$PLATFORM", &say(platform)).replace("$TOKEN", &say(token)).replace("$ORIGIN", &say(origin)).replace("$PLACE", if sees_place { "true" } else { "false" }).replace("$TESTS", if tests { "true" } else { "false" })
}

/// An answer for the page. `value` is ours, never the page's own words back.
pub fn answer(id: u64, result: Result<Value, &str>) -> String {
    let (ok, v) = match result {
        Ok(v) => (true, v),
        Err(e) => (false, Value::from(e)),
    };
    format!("window.__stormShell?.({id},{ok},{v})")
}

/// Something about a notification: "click", "close", "show" or "error".
pub fn told(id: u64, what: &str) -> String {
    format!("window.__stormShell?.(-1,{:?},{id})", what)
}

#[derive(Debug, PartialEq, Clone)]
pub struct Note {
    pub id: u64,
    pub title: String,
    pub body: String,
    /// A new one with the same tag takes the old one's place.
    pub tag: String,
    pub silent: bool,
    /// Until somebody closes it: a warning.
    pub stays: bool,
}

#[derive(Debug, PartialEq)]
pub enum Ask {
    Tray(tray::Status),
    ShowWindow,
    GetSettings,
    SetSettings(Patch),
    CheckUpdates,
    InstallUpdate,
    /// None when that address may not be opened.
    OpenOutside(Option<OutsideRequest>),
    Notify(Note),
    CloseNote(u64),
    /// The page's clocks still run: said every half minute, also while nobody sees the window.
    Alive,
    Print,
    /// Where this computer is, for a Mac's web view, which can't ask the system itself.
    Place,
    /// What the old app kept is in the page's storage now: how many entries, and which there was no room for.
    Moved { n: i64, lost: Vec<String> },
}

#[derive(Deserialize)]
struct Raw {
    token: String,
    id: u64,
    ask: String,
    #[serde(default)]
    with: Value,
}

#[derive(Debug, PartialEq)]
pub enum Refused {
    /// Not from the app's own page: no answer.
    Stranger,
    /// From the page, but nothing that can be done.
    Wrong(u64, &'static str),
}

fn cut(v: &Value, most: usize) -> String {
    v.as_str().unwrap_or("").chars().filter(|c| *c == '\n' || !c.is_control()).take(most).collect()
}

/// `from` is the address the web view itself says the message came from.
pub fn hear(message: &str, from: &str, token: &str, home: &Home) -> Result<(u64, Ask), Refused> {
    if !home.has(from) || message.len() > 200_000 {
        return Err(Refused::Stranger);
    }
    let raw: Raw = serde_json::from_str(message).map_err(|_| Refused::Stranger)?;
    if raw.token != token {
        return Err(Refused::Stranger);
    }
    let wrong = |why| Refused::Wrong(raw.id, why);
    let w = &raw.with;
    let ask = match raw.ask.as_str() {
        "tray" => Ask::Tray(tray::status(w).ok_or(wrong("Invalid tray status"))?),
        "show" => Ask::ShowWindow,
        "getSettings" => Ask::GetSettings,
        "setSettings" => Ask::SetSettings(settings::patch(w).ok_or(wrong("Invalid settings"))?),
        "checkForUpdates" => Ask::CheckUpdates,
        "installUpdate" => Ask::InstallUpdate,
        "outside" => Ask::OpenOutside(address::outside_request(w)),
        "notify" => Ask::Notify(Note { id: raw.id, title: cut(&w["title"], 200), body: cut(&w["body"], 1000), tag: cut(&w["tag"], 64), silent: w["silent"] == true, stays: w["stays"] == true }),
        "closeNote" => Ask::CloseNote(w.as_u64().ok_or(wrong("Invalid notification"))?),
        "alive" => Ask::Alive,
        "print" => Ask::Print,
        "place" => Ask::Place,
        "moved" => Ask::Moved { n: w["n"].as_i64().unwrap_or(0), lost: w["lost"].as_array().map(|l| l.iter().map(|k| cut(k, 80)).take(100).collect()).unwrap_or_default() },
        _ => return Err(wrong("Unknown")),
    };
    Ok((raw.id, ask))
}

/// pane.js, for a pop-out: no way into the shell but closing its own window and coming to the front.
pub fn pane_script(token: &str) -> String {
    include_str!("pane.js").replace("$TOKEN", &serde_json::to_string(token).unwrap_or_default())
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum PaneAsk {
    Close,
    Front,
}

pub fn hear_pane(message: &str, from: &str, token: &str, home: &Home) -> Option<PaneAsk> {
    if !home.has(from) || message.len() > 200 {
        return None;
    }
    match message.strip_prefix(token)? {
        " close" => Some(PaneAsk::Close),
        " front" => Some(PaneAsk::Front),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const APP: &str = "https://app.stormcentralwx.com/?mode=severe";
    fn home() -> Home {
        Home::new("https://app.stormcentralwx.com", None).unwrap()
    }
    fn say(ask: &str, with: Value) -> String {
        json!({"token":"t","id":7,"ask":ask,"with":with}).to_string()
    }

    #[test]
    fn hears_the_apps_own_page_only() {
        assert_eq!(hear(&say("show", json!(null)), APP, "t", &home()), Ok((7, Ask::ShowWindow)));
        for from in ["https://evil.example/", "about:blank", "data:text/html,x", "null", "", "https://www.youtube.com/embed/x", "http://app.stormcentralwx.com/"] {
            assert_eq!(hear(&say("show", json!(null)), from, "t", &home()), Err(Refused::Stranger), "{from}");
        }
        // Another window of the app's, or a frame in it, doesn't know this window's word.
        assert_eq!(hear(&say("show", json!(null)), APP, "other", &home()), Err(Refused::Stranger));
        assert_eq!(hear("{", APP, "t", &home()), Err(Refused::Stranger));
        assert_eq!(hear(&say("show", json!("x".repeat(200_000))), APP, "t", &home()), Err(Refused::Stranger));
    }

    #[test]
    fn checks_what_is_asked() {
        let ask = |a, w| hear(&say(a, w), APP, "t", &home()).map(|(_, a)| a);
        assert_eq!(ask("setSettings", json!({"closeToTray":true})), Ok(Ask::SetSettings(Patch { close_to_tray: Some(true), launch_at_login: None })));
        assert_eq!(ask("setSettings", json!({"closeToTray":"yes"})), Err(Refused::Wrong(7, "Invalid settings")));
        assert_eq!(ask("tray", json!({"text":1})), Err(Refused::Wrong(7, "Invalid tray status")));
        assert_eq!(ask("outside", json!({"url":"file:///etc/passwd"})), Ok(Ask::OpenOutside(None)));
        assert_eq!(ask("run", json!("calc.exe")), Err(Refused::Wrong(7, "Unknown")));
        let Ok(Ask::Notify(n)) = ask("notify", json!({"title":"T\u{0}".repeat(300),"body":"a\nb","tag":"stormcentral-5","stays":true})) else { panic!() };
        assert_eq!((n.title.len(), n.body.as_str(), n.silent, n.stays), (200, "a\nb", false, true));
    }

    #[test]
    fn a_popout_can_close_and_come_forward_and_nothing_else() {
        assert_eq!(hear_pane("t close", APP, "t", &home()), Some(PaneAsk::Close));
        assert_eq!(hear_pane("t front", APP, "t", &home()), Some(PaneAsk::Front));
        for (m, from) in [("t close", "https://evil.example/"), ("x close", APP), ("t quit", APP), (&say("show", json!(null)) as &str, APP)] {
            assert_eq!(hear_pane(m, from, "t", &home()), None, "{m}");
        }
    }

    #[test]
    fn answers_with_data_only() {
        assert_eq!(answer(3, Ok(json!({"a":"\"</script>"}))), r#"window.__stormShell?.(3,true,{"a":"\"</script>"})"#);
        assert_eq!(answer(3, Err("Not allowed")), r#"window.__stormShell?.(3,false,"Not allowed")"#);
        assert_eq!(told(4, "click"), r#"window.__stormShell?.(-1,"click",4)"#);
        let s = script("win32", "t\"", "https://app.stormcentralwx.com", false, false);
        assert!(s.contains(r#""t\"""#) && !["$PLATFORM", "$TOKEN", "$ORIGIN", "$PLACE", "$TESTS"].iter().any(|w| s.contains(w)));
    }
}
