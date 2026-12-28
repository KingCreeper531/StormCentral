//! The watcher alone, for Norman, Oklahoma, with the real services: what it says, and what it takes. `cargo run --release --example watch [seconds]`
use serde_json::{Value, json};
use std::{collections::HashMap, thread, time::Duration};
use storm_watch::{Around, From, Watcher};

struct Print;
impl Around for Print {
    fn notify(&self, n: Value) -> bool { println!("notification: {n}"); true }
    fn close(&self, t: &str) { println!("closes {t}"); }
    fn tray(&self, w: Value) { println!("tray: {w}"); }
    fn keep(&self, _: &str, _: Option<&str>) {}
    fn log(&self, l: &str) { println!("{l}"); }
    fn broken(&self, w: &str) { println!("BROKEN: {w}"); }
}

fn main() {
    let seconds = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(60);
    let place = json!({ "id": "home", "name": "Norman, OK", "lat": 35.2226, "lon": -97.4395, "country": "US", "source": "search" });
    let on = json!({ "enabled": true });
    let note = json!({ "v": 1, "lang": "en", "canadaLang": "en", "gauges": { "radiusKm": 50, "picks": [] },
        "watch": { "settings": { "enabled": true, "level": "all", "watchCurrent": false, "storms": on, "lightning": { "enabled": true, "radiusKm": 16 }, "rain": { "enabled": true, "leadMin": 30 } }, "places": [place],
            "rules": [{ "id": "r", "enabled": true, "placeId": "home", "metric": "temp", "op": "above", "value": 60, "hours": 24 }], "units": { "temp": "F", "wind": "mph" }, "drone": { "altitudeM": 100, "profileId": "x" }, "community": null, "server": "https://app.stormcentralwx.com", "lang": "en" },
        "tray": { "place": place, "example": false, "unit": "F", "h24": false, "source": "auto", "googleKey": "" } });
    let from = From {
        site: "https://app.stormcentralwx.com".into(), saved: HashMap::from([("stormcentral:alerts:watching".into(), note.to_string())]), cookie: None, showing: vec![], agent: "StormCentral/0 (github.com/KingCreeper531/StormCentral)".into(),
        #[cfg(feature = "tests")]
        weather: None,
    };
    let w = Watcher::start(from, Box::new(Print)).unwrap();
    for _ in 0..seconds / 10 {
        thread::sleep(Duration::from_secs(10));
        // On Linux; elsewhere the task manager says it.
        let m = std::fs::read_to_string("/proc/self/smaps_rollup").unwrap_or_default();
        println!("  {} last round {:?} ago", m.lines().filter(|l| l.starts_with("Private_Dirty") || l.starts_with("Rss")).collect::<Vec<_>>().join(" "), w.silent());
    }
}
