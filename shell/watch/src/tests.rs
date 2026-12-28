//! The built script in this engine, with a server of its own. What it says and when is tested in src/native/desktop/watch.test.ts.
use super::*;
use std::{io::{BufRead, BufReader, Write}, net::TcpListener, sync::Mutex};

#[derive(Default, Clone)]
struct Seen(Arc<Mutex<Vec<(&'static str, String)>>>);
impl Seen {
    fn add(&self, what: &'static str, v: impl ToString) { self.0.lock().unwrap().push((what, v.to_string())); }
    fn all(&self, what: &str) -> Vec<String> { self.0.lock().unwrap().iter().filter(|(w, _)| *w == what).map(|(_, v)| v.clone()).collect() }
    fn wait(&self, what: &str, seconds: u64) -> Vec<String> {
        for _ in 0..seconds * 20 {
            if !self.all(what).is_empty() { break; }
            thread::sleep(Duration::from_millis(50));
        }
        self.all(what)
    }
}
impl Around for Seen {
    fn notify(&self, n: Value) -> bool { self.add("notify", n); true }
    fn close(&self, t: &str) { self.add("close", t); }
    fn tray(&self, w: Value) { self.add("tray", w); }
    fn keep(&self, k: &str, v: Option<&str>) { self.add("keep", format!("{k}={}", v.unwrap_or("-"))); }
    fn log(&self, l: &str) { self.add("log", l); }
    fn broken(&self, w: &str) { self.add("broken", w); }
}

/// A weather service with one warning, and notes what was asked.
fn server(asked: Seen) -> String {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let at = format!("http://{}", l.local_addr().unwrap());
    thread::spawn(move || for s in l.incoming().flatten() {
        let asked = asked.clone();
        thread::spawn(move || {
            let mut r = BufReader::new(s.try_clone().unwrap());
            let (mut first, mut line, mut cookie) = (String::new(), String::new(), String::new());
            r.read_line(&mut first).unwrap();
            while { line.clear(); r.read_line(&mut line).unwrap() > 2 } { if line.to_ascii_lowercase().starts_with("cookie:") { cookie = line.trim().into(); } }
            asked.add("asked", format!("{} {cookie}", first.trim()));
            let soon = |h: u64| { let t = (now_ms() / 1000 + h * 3600) as i64; let (d, s) = (t.div_euclid(86400) + 719468, t.rem_euclid(86400)); let e = d.div_euclid(146097); let doe = d - e * 146097; let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365; let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); let mp = (5 * doy + 2) / 153; let m = if mp < 10 { mp + 3 } else { mp - 9 }; format!("{:04}-{m:02}-{:02}T{:02}:{:02}:{:02}Z", yoe + e * 400 + (m <= 2) as i64, doy - (153 * mp + 2) / 5 + 1, s / 3600, s % 3600 / 60, s % 60) };
            let (status, body) = if first.contains("/alerts/active") {
                let id = "urn:oid:2.49.0.1.840.0.test.001.1";
                ("200 OK", json!({ "type": "FeatureCollection", "updated": soon(0), "features": [{ "id": id, "type": "Feature", "geometry": { "type": "Polygon", "coordinates": [[[-97.6, 35.1], [-97.3, 35.1], [-97.3, 35.4], [-97.6, 35.4], [-97.6, 35.1]]] }, "properties": { "id": id, "areaDesc": "Cleveland, OK", "event": "Tornado Warning", "severity": "Extreme", "certainty": "Observed", "urgency": "Immediate", "status": "Actual", "messageType": "Alert", "sent": soon(0), "effective": soon(0), "onset": soon(0), "expires": soon(1), "ends": soon(1), "headline": "Tornado Warning", "description": "A tornado was seen near Norman.", "instruction": "Take cover now.", "senderName": "NWS Norman OK", "affectedZones": [], "references": [], "parameters": {} } }] }).to_string())
            } else { ("404 Not Found", "{}".into()) };
            let _ = write!(&s, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        });
    });
    at
}

fn note() -> String {
    let place = json!({ "id": "home", "name": "Norman, OK", "lat": 35.2226, "lon": -97.4395, "country": "US", "source": "search" });
    json!({ "v": 1, "lang": "en", "canadaLang": "en", "gauges": { "radiusKm": 50, "picks": [] },
        "watch": { "settings": { "enabled": true, "level": "warnings", "watchCurrent": false }, "places": [place], "rules": [], "units": { "temp": "F", "wind": "mph" }, "drone": { "altitudeM": 100, "profileId": "x" }, "community": null, "server": null, "lang": "en" },
        "tray": { "place": place, "example": false, "unit": "F", "h24": false, "source": "auto", "googleKey": "" } }).to_string()
}
fn from(site: String, site_of: &str, saved: HashMap<String, String>) -> From {
    From { site, saved, cookie: Some("session=secret".into()), showing: vec![], agent: "StormCentral/test".into(), weather: Some(site_of.into()) }
}

#[test]
fn tells_of_a_warning_once() {
    let seen = Seen::default();
    let at = server(seen.clone());
    let mut w = Watcher::start(from(at.clone(), &at, HashMap::from([("stormcentral:alerts:watching".into(), note())])), Box::new(seen.clone())).unwrap();
    let told = seen.wait("notify", 20);
    assert!(told.first().is_some_and(|n| n.contains("Tornado Warning") && n.contains("Norman, OK")), "{:?}", seen.0.lock().unwrap());
    let said = seen.wait("log", 20);
    assert_eq!(said, ["looked for warnings"]);
    assert!(seen.all("broken").is_empty(), "{:?}", seen.all("broken"));
    assert!(seen.all("tray").iter().any(|t| t.contains("\"badge\":\"red\"")));
    // The sign-in is for the app's own server alone.
    assert!(seen.all("asked").iter().all(|a| a.contains("/alerts/active") != a.contains("session=secret")), "{:?}", seen.all("asked"));
    assert!(w.silent() < Duration::from_secs(10));
    w.stop();
    // Started anew with what it left behind, it says nothing again.
    let left: HashMap<String, String> = seen.all("keep").iter().filter_map(|k| k.split_once('=')).map(|(k, v)| (k.into(), v.into())).chain([("stormcentral:alerts:watching".into(), note())]).collect();
    let again = Seen::default();
    let _w = Watcher::start(from(at.clone(), &at, left), Box::new(again.clone())).unwrap();
    again.wait("log", 20);
    assert!(again.all("notify").is_empty());
}

#[test]
fn a_page_that_left_nothing_stays() {
    assert!(Watcher::start(from("http://127.0.0.1:9".into(), "", HashMap::new()), Box::new(Seen::default())).is_err_and(|e| e.contains("nothing to watch by")));
}

#[test]
fn asks_only_what_is_encrypted_or_ours() {
    assert!(may_ask("https://api.weather.gov/alerts/active", "https://a.b"));
    assert!(may_ask("http://127.0.0.1:80/x", "http://127.0.0.1:80"));
    assert!(!may_ask("http://api.weather.gov/", "https://a.b"));
    assert!(!may_ask("file:///etc/passwd", "https://a.b"));
}

/// Whatever today is: half a year apart, where clocks change, isn't the same.
#[cfg(windows)]
#[test]
fn knows_when_the_clocks_change() {
    let day = 86_400_000.0;
    let year: Vec<_> = (0..12).map(|m| minutes_west(1_767_225_600_000.0 + m as f64 * 30.4 * day)).collect();
    assert!(year.iter().all(|m| m.abs() <= 840.0 && m % 15.0 == 0.0), "{year:?}");
    println!("minutes west of UTC through the year: {year:?}");
}
