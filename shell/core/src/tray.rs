//! What the page may put into the tray: short texts and a small square picture, checked before anything decodes it.
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Badge {
    Red,
    Orange,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Status {
    pub text: String,
    pub tooltip: String,
    /// A PNG, 16 to 64 pixels square.
    pub icon: Option<Vec<u8>>,
    pub badge: Option<Badge>,
}

const MAX_TEXT: usize = 200;
const MAX_DATA_URL: usize = 64 * 1024;
const PNG: &str = "data:image/png;base64,";

/// Without control characters; a new line stays, Windows shows tooltips of several lines.
fn words(v: &Value) -> Option<String> {
    let s = v.as_str().filter(|s| s.encode_utf16().count() <= MAX_TEXT)?;
    Some(s.chars().filter(|c| *c == '\n' || !c.is_control()).collect::<String>().trim().to_string())
}

/// Width and height from the file's first bytes, so that a tiny one that unpacks to a huge picture is refused before.
fn size(png: &[u8]) -> Option<(u32, u32)> {
    if png.len() < 24 || png[..8] != [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] || &png[12..16] != b"IHDR" {
        return None;
    }
    let n = |at: usize| u32::from_be_bytes(png[at..at + 4].try_into().unwrap());
    Some((n(16), n(20)))
}

/// None if anything is off.
pub fn status(v: &Value) -> Option<Status> {
    let o = v.as_object()?;
    let mut s = Status { text: words(o.get("text")?)?, tooltip: words(o.get("tooltip")?)?, ..Default::default() };
    match o.get("badge") {
        None => {}
        Some(b) => s.badge = Some(match b.as_str()? { "red" => Badge::Red, "orange" => Badge::Orange, _ => return None }),
    }
    if let Some(url) = o.get("iconDataUrl") {
        let url = url.as_str().filter(|u| u.len() < MAX_DATA_URL)?;
        let png = STANDARD.decode(url.strip_prefix(PNG)?).ok()?;
        let (w, h) = size(&png)?;
        if w != h || !(16..=64).contains(&w) {
            return None;
        }
        s.icon = Some(png);
    }
    Some(s)
}

/// Windows shows 127 characters.
pub fn tooltip(s: &Status, most: usize) -> String {
    let text = if s.tooltip.is_empty() { "Storm Central" } else { &s.tooltip };
    let units: Vec<u16> = text.encode_utf16().take(most).collect();
    String::from_utf16_lossy(&units).trim_end_matches('\u{fffd}').to_string()
}

/// The Mac's menu bar shows words instead of the drawn icon, so the warning's dot is one of them.
pub fn title(s: &Status) -> String {
    let dot = match s.badge { Some(Badge::Red) => "🔴", Some(Badge::Orange) => "🟠", None => "" };
    [dot, &s.text].into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn png(w: u32, h: u32) -> String {
        let mut b = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
        b.extend(b"IHDR");
        b.extend(w.to_be_bytes());
        b.extend(h.to_be_bytes());
        format!("{PNG}{}", STANDARD.encode(b))
    }

    #[test]
    fn takes_what_the_page_draws() {
        let s = status(&json!({"text":"76°F","tooltip":"Tornado Warning until 4:30 PM\nNorman, OK\u{7}: 76°F","iconDataUrl":png(32,32),"badge":"red"})).unwrap();
        assert_eq!((title(&s).as_str(), s.icon.is_some()), ("🔴 76°F", true));
        assert_eq!(s.tooltip, "Tornado Warning until 4:30 PM\nNorman, OK: 76°F");
        assert_eq!(title(&status(&json!({"text":"","tooltip":""})).unwrap()), "");
    }

    #[test]
    fn refuses_what_is_off() {
        let ok = |k: &str, v: Value| { let mut o = json!({"text":"a","tooltip":"b"}); o[k] = v; status(&o) };
        assert!(ok("extra", json!(1)).is_some());
        for (k, v) in [("text", json!(1)), ("text", json!("a".repeat(201))), ("tooltip", json!(null)), ("badge", json!("blue")), ("iconDataUrl", json!(png(32, 16))), ("iconDataUrl", json!(png(8, 8))), ("iconDataUrl", json!(png(60000, 60000))), ("iconDataUrl", json!("data:image/svg+xml,x")), ("iconDataUrl", json!(format!("{PNG}@@@"))), ("iconDataUrl", json!(format!("{PNG}{}", "A".repeat(70000))))] {
            assert_eq!(ok(k, v.clone()), None, "{k} {}", v.to_string().chars().take(60).collect::<String>());
        }
        assert_eq!(status(&json!([])), None);
    }

    #[test]
    fn cuts_the_tooltip_between_letters() {
        let s = Status { tooltip: format!("{}🌪", "a".repeat(126)), ..Default::default() };
        assert_eq!(tooltip(&s, 127), "a".repeat(126));
        assert_eq!(tooltip(&Status::default(), 127), "Storm Central");
    }
}
