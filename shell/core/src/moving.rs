//! What people have in the Electron app comes along: places, settings and alert rules (its browser's localStorage) and the
//! sign-in (a cookie). Both are read from that browser's own files, whatever version wrote them, so nobody has to have had a
//! certain version in between. Always from a copy: the old app must find its files as they were, should it come back.
use rusqlite::{Connection, OpenFlags};
use rusty_leveldb::{DB, LdbIterator, Options};
use std::{fs, path::{Path, PathBuf}};
use url::Url;

#[derive(Clone, PartialEq)]
pub struct Cookie {
    pub name: String,
    pub value: String,
    pub path: String,
    pub secure: bool,
    pub http_only: bool,
    /// "None", "Lax" or "Strict"; none if the server didn't say.
    pub same_site: Option<&'static str>,
    /// Seconds since 1970; none for one that ends with the browser.
    pub expires: Option<i64>,
}

/// A sign-in is a secret: it can't get into a log by way of `{:?}`.
impl std::fmt::Debug for Cookie {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "Cookie({}, {} characters)", self.name, self.value.len())
    }
}

#[derive(Debug, PartialEq)]
pub enum Kept<T> {
    /// There was no such app here, or nothing of this kind in it.
    Nothing,
    Read(T),
    /// There is something, and it can't be read: the person has to be told.
    Lost(String),
}

/// The folder of the old app's browser: %APPDATA%\StormCentral, ~/Library/Application Support/StormCentral, ~/.config/StormCentral.
pub struct OldApp {
    pub dir: PathBuf,
}

struct Copied(PathBuf);
impl Drop for Copied {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Copies the files of one folder, without the lock a running browser holds.
fn copy(from: &Path, to: &Path, only: impl Fn(&str) -> bool) -> std::io::Result<Copied> {
    let _ = fs::remove_dir_all(to);
    fs::create_dir_all(to)?;
    let copied = Copied(to.to_path_buf());
    for e in fs::read_dir(from)? {
        let e = e?;
        let name = e.file_name().to_string_lossy().into_owned();
        if e.file_type()?.is_file() && name != "LOCK" && only(&name) {
            fs::copy(e.path(), to.join(&name))?;
        }
    }
    Ok(copied)
}

/// How that browser writes text: a byte that says which way, then Latin-1 or UTF-16.
fn text(bytes: &[u8]) -> Option<String> {
    let (kind, rest) = bytes.split_first()?;
    match kind {
        1 => Some(rest.iter().map(|&b| b as char).collect()),
        0 if rest.len() % 2 == 0 => Some(String::from_utf16_lossy(&rest.chunks_exact(2).map(|p| u16::from_le_bytes([p[0], p[1]])).collect::<Vec<_>>())),
        _ => None,
    }
}

/// Everything that browser has kept, of one address or (none given) of all.
fn entries(dir: &Path, temp: &Path, origin: Option<&str>) -> Result<Vec<(String, String)>, String> {
    let copied = copy(dir, temp, |_| true).map_err(|e| format!("copy: {e}"))?;
    let options = Options { create_if_missing: false, ..Default::default() };
    let mut db = DB::open(&copied.0, options).map_err(|e| format!("open: {e}"))?;
    let ours = match origin { Some(o) => [b"_", o.as_bytes(), b"\0"].concat(), None => b"_".to_vec() };
    let mut all = vec![];
    let mut it = db.new_iter().map_err(|e| format!("read: {e}"))?;
    it.seek(&ours);
    while let Some((k, v)) = it.current() {
        let Some(mut key) = k.strip_prefix(ours.as_slice()) else { break };
        if origin.is_none() { key = key.iter().position(|b| *b == 0).map_or(key, |at| &key[at + 1..]); }
        if let (Some(k), Some(v)) = (text(key), text(&v)) {
            all.push((k, v));
        }
        if !it.advance() {
            break;
        }
    }
    drop(it);
    let _ = db.close();
    Ok(all)
}

/// Somebody has said where they are (src/lib/first-visit.ts), or saved places.
fn has_place(all: &[(String, String)]) -> bool {
    all.iter().any(|(k, v)| {
        let state = || serde_json::from_str::<serde_json::Value>(v).map(|v| v["state"].clone()).unwrap_or_default();
        match k.as_str() {
            "stormcentral:v1" => { let s = state(); s["placeAsked"] == true || matches!(s["location"]["source"].as_str(), Some("search" | "gps")) }
            "stormcentral:alerts:v1" => state()["places"].as_array().is_some_and(|p| !p.is_empty()),
            _ => false,
        }
    })
}

/// What the app would fetch again goes last: should there not be room for all of it, that's what stays behind.
fn in_order(mut all: Vec<(String, String)>) -> Vec<(String, String)> {
    all.sort_by_key(|(k, v)| (k.starts_with("stormcentral:feed:") || k == "stormcentral:queries", v.len()));
    all
}

impl OldApp {
    pub fn is_there(&self) -> bool {
        self.storage_dir().is_dir() || !self.copies().is_empty() || self.cookies_file().is_some()
    }
    fn storage_dir(&self) -> PathBuf {
        self.dir.join("Local Storage").join("leveldb")
    }
    fn cookies_file(&self) -> Option<PathBuf> {
        [self.dir.join("Network").join("Cookies"), self.dir.join("Cookies")].into_iter().find(|f| f.is_file())
    }

    /// Takes away what the old app's browser left. Its copies of pages at once, the rest (`all`) once nobody will go back.
    /// By name: the folder has the app's own files too (settings, places of windows, a local database, logs).
    pub fn forget(&self, all: bool) {
        const COPIES: [&str; 12] = ["Cache", "Code Cache", "GPUCache", "GPUPersistentCache", "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache", "Service Worker", "Shared Dictionary", "blob_storage", "Crashpad", "component_crx_cache"];
        const REST: [&str; 23] = [
            "Storage copies", "Local Storage", "Session Storage", "IndexedDB", "WebStorage", "Network", "Cookies", "Cookies-journal", "Trust Tokens", "Trust Tokens-journal", "DIPS", "DIPS-wal", "DIPS-shm", "SharedStorage", "Preferences", "Local State", "Network Persistent State",
            "TransportSecurity", "Dictionaries", "declarative_performance_observer.db", "declarative_performance_observer.db-journal", "lockfile", "DevToolsActivePort",
        ];
        for name in COPIES.iter().chain(if all { REST.iter() } else { [].iter() }) {
            let f = self.dir.join(name);
            let _ = if f.is_dir() { fs::remove_dir_all(&f) } else { fs::remove_file(&f) };
        }
    }

    /// Everything one address has kept, and nothing of any other. `origin` as in "https://app.stormcentralwx.com"; `temp` is a
    /// folder of the app's own for the copy.
    pub fn storage(&self, origin: &str, temp: &Path) -> Kept<Vec<(String, String)>> {
        let now = self.storage_dir();
        let found = if now.is_dir() { entries(&now, &temp.join("old-storage"), Some(origin)) } else { Ok(vec![]) };
        // An older copy of it, where the place is missing now: that's what people can't do without.
        if !found.as_ref().is_ok_and(|all| has_place(all)) {
            for copy in self.copies() {
                match entries(&copy.join("leveldb"), &temp.join("old-storage"), Some(origin)) {
                    Ok(all) if has_place(&all) => return Kept::Read(in_order(all)),
                    _ => {}
                }
            }
        }
        match found {
            Ok(all) if !all.is_empty() => Kept::Read(in_order(all)),
            Ok(_) => Kept::Nothing,
            Err(e) => Kept::Lost(e),
        }
    }

    fn copies_dir(&self) -> PathBuf {
        self.dir.join("Storage copies")
    }
    /// The newest first.
    fn copies(&self) -> Vec<PathBuf> {
        let mut all: Vec<(u64, PathBuf)> = fs::read_dir(self.copies_dir()).into_iter().flatten().flatten().filter_map(|e| Some((e.file_name().to_str()?.parse().ok()?, e.path()))).collect();
        all.sort_by(|a, b| b.cmp(a));
        all.into_iter().map(|(_, p)| p).collect()
    }
    /// Before an installer changes anything: the storage as it is, if there's a place in it. The sign-in isn't copied. True when
    /// there's a new copy.
    pub fn keep_copy(&self) -> bool {
        let to = self.copies_dir().join(crate::files::now().to_string());
        let Ok(copied) = copy(&self.storage_dir(), &to.join("leveldb"), |_| true) else {
            let _ = fs::remove_dir(&to);
            return false;
        };
        // From under a running app it can be half of something: only one that can be read is worth keeping.
        let good = entries(&copied.0, &to.join("look"), None).is_ok_and(|all| has_place(&all));
        if good {
            std::mem::forget(copied);
            for old in self.copies().into_iter().skip(3) { let _ = fs::remove_dir_all(old); }
        } else {
            drop(copied);
            let _ = fs::remove_dir_all(&to);
        }
        good
    }

    /// The cookies of exactly this site that haven't run out.
    pub fn cookies(&self, site: &str, temp: &Path) -> Kept<Vec<Cookie>> {
        let (Some(file), Some(host)) = (self.cookies_file(), Url::parse(site).ok().and_then(|u| u.host_str().map(String::from))) else { return Kept::Nothing };
        let read = || -> Result<(Vec<Cookie>, usize), String> {
            let copied = copy(file.parent().unwrap(), &temp.join("old-cookies"), |n| n.starts_with("Cookies")).map_err(|e| format!("copy: {e}"))?;
            let db = Connection::open_with_flags(copied.0.join("Cookies"), OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|e| format!("open: {e}"))?;
            let mut ask = db
                .prepare("SELECT name, value, path, is_secure, is_httponly, samesite, has_expires, expires_utc, length(encrypted_value) FROM cookies WHERE host_key = ?1")
                .map_err(|e| format!("read: {e}"))?;
            let rows = ask
                .query_map([host.as_str()], |r| {
                    let locked = r.get::<_, String>(1)?.is_empty() && r.get::<_, i64>(8)? > 0;
                    let same_site = match r.get::<_, i64>(5)? { 0 => Some("None"), 1 => Some("Lax"), 2 => Some("Strict"), _ => None };
                    // That browser counts microseconds since 1601.
                    let expires = r.get::<_, bool>(6)?.then_some(r.get::<_, i64>(7)? / 1_000_000 - 11_644_473_600);
                    Ok((locked, Cookie { name: r.get(0)?, value: r.get(1)?, path: r.get(2)?, secure: r.get(3)?, http_only: r.get(4)?, same_site, expires }))
                })
                .map_err(|e| format!("read: {e}"))?;
            let (mut all, mut locked) = (vec![], 0);
            for row in rows {
                let (is_locked, c) = row.map_err(|e| format!("read: {e}"))?;
                if c.expires.is_some_and(|t| t <= crate::files::now() as i64) {
                    continue;
                }
                if is_locked { locked += 1 } else { all.push(c) }
            }
            Ok((all, locked))
        };
        match read() {
            // It never encrypted them; should a build have done so, only that build can read them.
            Ok((all, locked)) if all.is_empty() && locked > 0 => Kept::Lost(format!("{locked} encrypted")),
            Ok((all, _)) if all.is_empty() => Kept::Nothing,
            Ok((all, _)) => Kept::Read(all),
            Err(e) => Kept::Lost(e),
        }
    }
}

/// The key in the new storage that says it has what the old one had.
pub const MARK: &str = "stormcentral:from-electron";

/// Puts what the old app kept into the page's storage before the page's own code runs, once. It's `None` when the text can't
/// be made. Whoever has chosen a place in the new app by then (it couldn't be read the first time) keeps that one.
pub fn script(origin: &str, items: &[(String, String)]) -> Option<String> {
    let json = serde_json::to_string(items).ok()?;
    Some(format!(
        r#"(()=>{{if(window.top!==window||location.origin!=={origin})return;
const say=(n,lost)=>Object.defineProperty(window,"__stormMoved",{{value:{{n,lost}}}});
if(localStorage.getItem({mark})!=null)return say(-1,[]);
const all={json};
try{{const s=JSON.parse(localStorage.getItem("stormcentral:v1")||"null");if(s&&s.state&&s.state.placeAsked){{localStorage.setItem({mark},"kept");return say(-1,[])}}}}catch{{}}
let n=0;const lost=[];
for(const[k,v]of all)try{{localStorage.setItem(k,v);n++}}catch{{lost.push(k)}}
try{{localStorage.setItem({mark},String(Date.now()))}}catch{{}}
say(n,lost.filter(k=>!/^stormcentral:(feed:|queries$)/.test(k)))}})();"#,
        origin = serde_json::to_string(origin).ok()?,
        mark = serde_json::to_string(MARK).ok()?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::testing::Dir;

    const SITE: &str = "https://app.stormcentralwx.com";

    fn wide(s: &str) -> Vec<u8> {
        [0].into_iter().chain(s.encode_utf16().flat_map(u16::to_le_bytes)).collect()
    }
    fn narrow(s: &str) -> Vec<u8> {
        [1].into_iter().chain(s.chars().map(|c| c as u8)).collect()
    }
    fn key(origin: &str, k: Vec<u8>) -> Vec<u8> {
        [b"_", origin.as_bytes(), b"\0", k.as_slice()].concat()
    }

    fn old(d: &Dir) -> OldApp {
        let dir = d.0.join("StormCentral");
        fs::create_dir_all(dir.join("Local Storage")).unwrap();
        let mut db = DB::open(dir.join("Local Storage/leveldb"), Options::default()).unwrap();
        db.put(b"VERSION", b"1").unwrap();
        for (o, k, v) in [
            (SITE, narrow("stormcentral:v1"), narrow(r#"{"state":{"location":{"name":"Norman"}}}"#)),
            (SITE, narrow("stormcentral:alerts:v1"), wide("Española ✓")),
            (SITE, narrow("stormcentral:queries"), narrow("{}")),
            (SITE, wide("ключ"), narrow("caf\u{e9}")),
            ("https://app.stormcentralwx.com.evil.example", narrow("stormcentral:v1"), narrow("no")),
            ("https://app.stormcentralwx.co", narrow("stormcentral:v1"), narrow("no")),
        ] {
            db.put(&key(o, k), &v).unwrap();
        }
        db.put(&key(SITE, narrow("gone")), &narrow("x")).unwrap();
        db.delete(&key(SITE, narrow("gone"))).unwrap();
        db.flush().unwrap();
        db.close().unwrap();
        OldApp { dir }
    }

    #[test]
    fn reads_what_the_old_browser_kept_for_this_address_only() {
        let d = Dir::new();
        let Kept::Read(all) = old(&d).storage(SITE, &d.0) else { panic!() };
        let get = |k: &str| all.iter().find(|(x, _)| x == k).map(|(_, v)| v.as_str());
        assert_eq!(all.len(), 4);
        assert_eq!(get("stormcentral:v1"), Some(r#"{"state":{"location":{"name":"Norman"}}}"#));
        assert_eq!(get("stormcentral:alerts:v1"), Some("Española ✓"));
        assert_eq!(get("ключ"), Some("café"));
        assert_eq!(all.last().unwrap().0, "stormcentral:queries");
        assert!(!d.0.join("old-storage").exists(), "the copy stayed behind");
    }

    #[test]
    fn leaves_the_old_files_as_they_were() {
        let d = Dir::new();
        let app = old(&d);
        let state = |dir: &Path| { let mut l: Vec<_> = fs::read_dir(dir).unwrap().map(|e| { let e = e.unwrap(); (e.file_name(), fs::read(e.path()).unwrap()) }).collect(); l.sort(); l };
        let dir = app.dir.join("Local Storage/leveldb");
        let before = state(&dir);
        app.storage(SITE, &d.0);
        assert!(before == state(&dir));
    }

    #[test]
    fn an_older_copy_stands_in_for_a_place_that_is_gone() {
        let d = Dir::new();
        let app = old(&d);
        assert!(!app.keep_copy(), "nobody had chosen a place yet");
        assert!(app.copies().is_empty());
        let set = |state: &str| {
            let mut db = DB::open(app.storage_dir(), Options::default()).unwrap();
            db.put(&key(SITE, narrow("stormcentral:v1")), &narrow(state)).unwrap();
            db.flush().unwrap();
            db.close().unwrap();
        };
        set(r#"{"state":{"location":{"name":"Tulsa","source":"search"}}}"#);
        assert!(app.keep_copy());
        let name = |k: Kept<Vec<(String, String)>>| { let Kept::Read(all) = k else { panic!("{k:?}") }; all.into_iter().find(|(k, _)| k == "stormcentral:v1").unwrap().1 };
        // The app begins anew, as somebody who never chose; then its storage is gone altogether.
        set(r#"{"state":{"location":{"name":"Norman","source":"default"}}}"#);
        assert!(name(app.storage(SITE, &d.0)).contains("Tulsa"));
        fs::remove_dir_all(app.storage_dir()).unwrap();
        assert!(app.is_there() && name(app.storage(SITE, &d.0)).contains("Tulsa"));
        assert_eq!(app.storage("https://other.example", &d.0), Kept::Nothing);
        // One that has a place now is right, whatever the copy says.
        fs::remove_dir_all(app.copies_dir()).unwrap();
    }

    #[test]
    fn says_when_something_is_lost_and_when_nothing_was_there() {
        let d = Dir::new();
        assert_eq!(OldApp { dir: d.0.join("none") }.storage(SITE, &d.0), Kept::Nothing);
        assert!(!OldApp { dir: d.0.join("none") }.is_there());
        let app = old(&d);
        assert_eq!(app.storage("https://other.example", &d.0), Kept::Nothing);
        fs::write(app.dir.join("Local Storage/leveldb/CURRENT"), "MANIFEST-999999\n").unwrap();
        assert!(matches!(app.storage(SITE, &d.0), Kept::Lost(_)));
        fs::write(app.dir.join("Cookies"), "this is no database, but it's long enough to look at").unwrap();
        assert!(matches!(app.cookies(SITE, &d.0), Kept::Lost(_)));
    }

    #[test]
    fn brings_the_sign_in_of_this_site_only() {
        let d = Dir::new();
        let dir = d.0.join("old");
        fs::create_dir_all(dir.join("Network")).unwrap();
        let db = Connection::open(dir.join("Network/Cookies")).unwrap();
        db.execute_batch("CREATE TABLE cookies(host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, path TEXT, expires_utc INTEGER, is_secure INTEGER, is_httponly INTEGER, has_expires INTEGER, samesite INTEGER)").unwrap();
        let put = |host: &str, name: &str, value: &str, locked: &[u8], expires: i64| db.execute("INSERT INTO cookies VALUES(?1,?2,?3,?4,'/',?5,1,1,1,1)", (host, name, value, locked, expires)).unwrap();
        put("app.stormcentralwx.com", "__Host-sc_session", "token", b"", 13_445_547_447_284_000);
        put("app.stormcentralwx.com", "old", "x", b"", 13_000_000_000_000_000);
        put(".stormcentralwx.com", "wide", "x", b"", 13_445_547_447_284_000);
        put("evil.example", "x", "x", b"", 13_445_547_447_284_000);
        put("locked.example", "x", "", b"v10abc", 13_445_547_447_284_000);
        db.close().unwrap();
        let app = OldApp { dir };
        let Kept::Read(all) = app.cookies(SITE, &d.0) else { panic!() };
        assert_eq!(all, vec![Cookie { name: "__Host-sc_session".into(), value: "token".into(), path: "/".into(), secure: true, http_only: true, same_site: Some("Lax"), expires: Some(1_801_073_847) }]);
        assert!(!format!("{all:?}").contains("token"));
        assert!(matches!(app.cookies("https://locked.example", &d.0), Kept::Lost(_)));
        assert_eq!(app.cookies("https://nobody.example", &d.0), Kept::Nothing);
    }

    #[test]
    fn forgets_the_browser_and_not_the_app() {
        let d = Dir::new();
        let app = old(&d);
        fs::create_dir_all(app.dir.join("Cache")).unwrap();
        for f in ["settings.json", "window-state.json", "popout-p1.json", "stormcentral.db", "Preferences"] {
            fs::write(app.dir.join(f), "x").unwrap();
        }
        app.forget(false);
        assert!(!app.dir.join("Cache").exists() && app.is_there());
        app.forget(true);
        let mut left: Vec<_> = fs::read_dir(&app.dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left, ["popout-p1.json", "settings.json", "stormcentral.db", "window-state.json"]);
    }

    #[test]
    fn the_script_carries_any_text() {
        let s = script(SITE, &[("a\"</script>".into(), "\u{2028}${x}`".into())]).unwrap();
        assert!(s.contains(r#"[["a\"</script>","#) && s.contains(r#"location.origin!=="https://app.stormcentralwx.com""#));
    }

    /// With a real one: STORM_OLD=<folder> cargo test -- --nocapture real
    #[test]
    fn reads_a_real_one_when_there_is_one() {
        let Some(dir) = std::env::var_os("STORM_OLD") else { return };
        let (d, app) = (Dir::new(), OldApp { dir: dir.into() });
        let Kept::Read(all) = app.storage(SITE, &d.0) else { panic!("{:?}", app.storage(SITE, &d.0)) };
        println!("{:?}", all.iter().map(|(k, v)| (k.as_str(), v.len())).collect::<Vec<_>>());
        println!("{:?}", app.cookies(SITE, &d.0));
        if let Ok(want) = std::env::var("STORM_OLD_HAS") {
            for pair in want.split('|') {
                let (k, v) = pair.split_once('=').unwrap();
                assert!(all.iter().any(|(a, b)| a == k && b == v), "{k}");
            }
        }
    }
}
