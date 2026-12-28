//! Which addresses may be shown where: the app's own in its windows, others in the window for outside pages, the rest nowhere.
use serde::Deserialize;
use url::{Host, Url};

/// Scheme, host and port, as the web compares them. None for addresses without one (data:, about:).
pub fn origin(address: &str) -> Option<String> {
    let o = Url::parse(address).ok()?.origin();
    o.is_tuple().then(|| o.ascii_serialization())
}

/// The addresses the app itself is shown from: the site, and its backup when the site can't be reached.
#[derive(Clone, Debug)]
pub struct Home {
    pub url: String,
    origins: Vec<String>,
}

impl Home {
    /// None when the site's address is none.
    pub fn new(url: &str, backup: Option<&str>) -> Option<Home> {
        let origins: Vec<String> = [Some(url), backup].into_iter().flatten().filter_map(origin).collect();
        (origin(url).is_some()).then(|| Home { url: Url::parse(url).unwrap().into(), origins })
    }
    /// A page of the app.
    pub fn has(&self, address: &str) -> bool {
        origin(address).is_some_and(|o| self.origins.contains(&o))
    }
    /// The site itself, which alone may use the bridge and gets what the old app kept: the backup is the website.
    pub fn is_main(&self, address: &str) -> bool {
        origin(address).is_some_and(|o| self.origins.first() == Some(&o))
    }
}

/// What the person's own browser or mail program may be asked to open.
pub fn for_browser(address: &str) -> Option<String> {
    let u = Url::parse(address).ok()?;
    matches!(u.scheme(), "https" | "http" | "mailto").then(|| u.into())
}

/// An https address without a name and password in it: the only kind that's downloaded or opened from a release.
pub fn https(address: &str) -> Option<String> {
    let u = Url::parse(address).ok()?;
    (u.scheme() == "https" && u.username().is_empty() && u.password().is_none()).then(|| u.into())
}

/// This computer and the networks around it. The app's own server can answer there.
fn is_nearby(host: Host<&str>) -> bool {
    match host {
        Host::Ipv6(ip) => ip.is_loopback() || ip.is_unspecified() || ip.to_ipv4_mapped().is_some() || (ip.segments()[0] & 0xfe00) == 0xfc00 || (ip.segments()[0] & 0xffc0) == 0xfe80,
        Host::Ipv4(ip) => {
            let [a, b, ..] = ip.octets();
            a == 0 || a == 10 || a == 127 || (a == 169 && b == 254) || (a == 172 && (16..=31).contains(&b)) || (a == 192 && b == 168) || (a == 100 && (64..=127).contains(&b)) || a >= 224
        }
        Host::Domain(name) => {
            let name = name.strip_suffix('.').unwrap_or(name);
            !name.contains('.') || [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".home"].iter().any(|end| name.ends_with(end))
        }
    }
}

/// The https address to open in the window for outside pages, or None.
pub fn outside(address: &str) -> Option<String> {
    if address.len() > 4000 {
        return None;
    }
    let mut u = Url::parse(address).ok()?;
    // Sites answer https at the address they gave without it.
    if u.scheme() == "http" && u.port().is_none() {
        u.set_scheme("https").ok()?;
    }
    (u.scheme() == "https" && u.username().is_empty() && u.password().is_none() && !is_nearby(u.host()?)).then(|| u.into())
}

/// Whether an outside page may load something from there: https, and nothing of this computer or the home network.
pub fn outside_may_load(address: &str) -> bool {
    let Ok(u) = Url::parse(address) else { return false };
    match u.scheme() {
        "data" | "blob" => true,
        "https" | "wss" => u.host().is_some_and(|h| !is_nearby(h)),
        _ => false,
    }
}

/// The site, and what comes after it. A name in other letters stays spelled out (xn--…), so none can pass for another.
pub fn parts(address: &str) -> Option<(String, String)> {
    let u = Url::parse(address).ok()?;
    let host = u.host_str()?;
    let host = u.port().map_or(host.to_string(), |p| format!("{host}:{p}"));
    let rest = format!("{}{}", u.path(), u.query().map(|q| format!("?{q}")).unwrap_or_default());
    Some((host, if rest == "/" { String::new() } else { rest }))
}

#[derive(Debug, PartialEq, Clone)]
pub struct OutsideRequest {
    pub url: String,
    pub bar: Option<String>,
    pub spanish: bool,
}

#[derive(Deserialize)]
struct RawOutside {
    url: String,
    bar: Option<String>,
    lang: Option<String>,
}

fn is_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// What the page sent over the bridge, checked.
pub fn outside_request(value: &serde_json::Value) -> Option<OutsideRequest> {
    let raw = RawOutside::deserialize(value).ok()?;
    Some(OutsideRequest { url: outside(&raw.url)?, bar: raw.bar.filter(|c| is_color(c)), spanish: raw.lang.as_deref() == Some("es") })
}

/// `/pro-window?view=p2` is the pop-out "p2" (a pane, or "panel"), `/broadcast?desk=…` the picture on air.
pub fn popout_key(home: &Home, address: &str) -> Option<String> {
    if !home.has(address) {
        return None;
    }
    let u = Url::parse(address).ok()?;
    let ask = |name: &str| u.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.into_owned());
    if u.path() == "/broadcast" && ask("desk").is_some() {
        return Some("picture".into());
    }
    let view = ask("view")?;
    let pane = view.len() == 2 && view.starts_with('p') && (b'1'..=b'9').contains(&view.as_bytes()[1]);
    (u.path() == "/pro-window" && (pane || view == "panel")).then_some(view)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn takes_https_and_makes_a_plain_http_one_https() {
        assert_eq!(outside("https://www.khou.com/article/1?x=1#a").as_deref(), Some("https://www.khou.com/article/1?x=1#a"));
        assert_eq!(outside("http://www.khou.com/article/1").as_deref(), Some("https://www.khou.com/article/1"));
    }

    #[test]
    fn refuses_everything_else() {
        for a in ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "stormcentral://x", "http://www.khou.com:8080/", "https://user:pw@www.khou.com/", "mailto:a@example.com", "not a url", ""] {
            assert_eq!(outside(a), None, "{a}");
        }
        assert_eq!(outside(&format!("https://example.com/{}", "a".repeat(4000))), None);
    }

    #[test]
    fn refuses_this_computer_and_the_home_network() {
        for h in ["localhost", "app.localhost", "127.0.0.1", "127.1", "0.0.0.0", "10.0.0.4", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "[::1]", "[::]", "[fe80::1]", "[fd00::1]", "[::ffff:127.0.0.1]", "router", "printer.local", "PRINTER.LOCAL.", "nas.home.arpa", "x.internal"] {
            assert_eq!(outside(&format!("https://{h}/")), None, "{h}");
            assert!(!outside_may_load(&format!("https://{h}/a.js")), "{h}");
        }
        for h in ["172.32.0.1", "11.0.0.1", "8.8.8.8", "fdic.gov", "[2606:4700::1111]", "localhost.example.com"] {
            assert!(outside(&format!("https://{h}/")).is_some(), "{h}");
        }
    }

    #[test]
    fn an_outside_page_loads_https_only() {
        for a in ["https://cdn.example.com/a.js", "wss://live.example.com/", "data:image/png;base64,AA", "blob:https://example.com/1"] {
            assert!(outside_may_load(a), "{a}");
        }
        for a in ["http://example.com/a.js", "http://127.0.0.1:3111/api/account", "ws://127.0.0.1:3111/", "file:///etc/passwd", "chrome://settings", "edge://settings", "devtools://x"] {
            assert!(!outside_may_load(a), "{a}");
        }
    }

    #[test]
    fn sets_the_site_apart_and_spells_out_a_look_alike() {
        assert_eq!(parts("https://www.khou.com/article/1?x=1"), Some(("www.khou.com".into(), "/article/1?x=1".into())));
        assert_eq!(parts("https://www.khou.com/"), Some(("www.khou.com".into(), String::new())));
        assert!(parts("https://kh\u{43E}u.com/").unwrap().0.starts_with("xn--"));
    }

    #[test]
    fn copies_what_it_knows_of_a_request() {
        assert_eq!(outside_request(&json!({"url":"https://www.khou.com/a","bar":"#101C34","lang":"es","preload":"x"})), Some(OutsideRequest { url: "https://www.khou.com/a".into(), bar: Some("#101C34".into()), spanish: true }));
        assert_eq!(outside_request(&json!({"url":"https://www.khou.com/a","bar":"red;}</style>","lang":"xx"})), Some(OutsideRequest { url: "https://www.khou.com/a".into(), bar: None, spanish: false }));
        for bad in [json!(null), json!("https://www.khou.com/"), json!({}), json!({"url":"file:///x"}), json!({"url":7})] {
            assert_eq!(outside_request(&bad), None);
        }
    }

    #[test]
    fn knows_its_own_pages() {
        let home = Home::new("https://app.stormcentralwx.com", Some("https://stormcentral.vercel.app")).unwrap();
        assert!(home.has("https://app.stormcentralwx.com/?mode=severe") && home.has("https://stormcentral.vercel.app/"));
        assert!(home.is_main("https://app.stormcentralwx.com/x") && !home.is_main("https://stormcentral.vercel.app/"));
        for a in ["http://app.stormcentralwx.com/", "https://app.stormcentralwx.com.evil.example/", "https://app.stormcentralwx.com:8443/", "https://stormcentralwx.com/", "about:blank", "data:text/html,x", "null", ""] {
            assert!(!home.has(a), "{a}");
        }
        assert!(Home::new("not an address", None).is_none());
    }

    #[test]
    fn knows_a_popout_by_its_address() {
        let home = Home::new("https://app.stormcentralwx.com", None).unwrap();
        let key = |p: &str| popout_key(&home, &format!("https://app.stormcentralwx.com{p}"));
        assert_eq!(key("/pro-window?view=p2&ws=1").as_deref(), Some("p2"));
        assert_eq!(key("/pro-window?view=panel").as_deref(), Some("panel"));
        assert_eq!(key("/broadcast?desk=abc").as_deref(), Some("picture"));
        for p in ["/pro-window?view=../x", "/pro-window?view=p0", "/pro-window?view=p10", "/pro-window", "/broadcast", "/broadcast/desk?desk=a", "/?view=p2"] {
            assert_eq!(key(p), None, "{p}");
        }
        assert_eq!(popout_key(&home, "https://evil.example/pro-window?view=p2"), None);
    }

    #[test]
    fn the_browser_gets_only_what_is_for_it() {
        assert!(for_browser("https://a.example/").is_some() && for_browser("mailto:a@example.com").is_some());
        for a in ["file:///C:/Windows/System32/calc.exe", "ms-settings:", "javascript:1", "stormcentral://x", "x"] {
            assert_eq!(for_browser(a), None, "{a}");
        }
        assert_eq!(https("https://user:pw@example.com/"), None);
        assert_eq!(https("http://example.com/"), None);
    }
}
