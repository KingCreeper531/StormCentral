//! The page put away while the window is closed to the tray, and the browser with it. The page's own checks go on in a small
//! engine (shell/watch) meanwhile. Only a page that left a note of what to watch is put away; when anything about it fails
//! it comes back, out of sight, and watches as before.
use crate::{App, Go, Proxy, Stage, system};
use serde_json::{Value, json};
use std::{collections::HashMap, path::PathBuf, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}, mpsc::{Sender, channel}}, time::Duration};
use storm_core::{bridge::Note, files::{Log, write_whole}, told, tray};
use storm_watch::{Around, From, Watcher, now_ms};

/// A window that's opened again soon needn't be loaded anew.
fn after() -> Duration {
    #[cfg(feature = "probe")]
    if let Some(ms) = std::env::var("STORM_REST_AFTER_MS").ok().and_then(|m| m.parse().ok()) {
        return Duration::from_millis(ms);
    }
    Duration::from_secs(60)
}
/// The watcher's notifications have numbers that no page's have.
const OURS: u64 = 1 << 52;

#[derive(Clone, Debug)]
pub enum RestGo {
    /// The window has been out of sight for a while; only the last such word counts.
    Soon(u64),
    /// The part of the page's storage that is about warnings.
    Read(String),
    /// With whether its watcher has ended since: then the page tells of it.
    Notify(Value, Sender<bool>, Arc<AtomicBool>),
    Close(String),
    Tray(Value),
    Broken(String),
}

struct ToApp {
    to: Proxy,
    log: Log,
    over: Arc<AtomicBool>,
    kept: Arc<Mutex<HashMap<String, Option<String>>>>,
    file: PathBuf,
}
impl Around for ToApp {
    fn notify(&self, note: Value) -> bool {
        let (say, hear) = channel();
        self.to.send(Go::Rest(RestGo::Notify(note, say, self.over.clone())));
        // The app may be waiting for this thread to end meanwhile: then the page tells of it.
        for _ in 0..200 {
            if let Ok(shown) = hear.recv_timeout(Duration::from_millis(50)) { return shown; }
            if self.over.load(Ordering::Relaxed) { break; }
        }
        false
    }
    fn close(&self, tag: &str) { self.to.send(Go::Rest(RestGo::Close(tag.into()))) }
    fn tray(&self, words: Value) { self.to.send(Go::Rest(RestGo::Tray(words))) }
    /// Here and not by way of the app: when the page comes back, all of it has to be there.
    fn keep(&self, key: &str, value: Option<&str>) {
        let Ok(mut kept) = self.kept.lock() else { return };
        kept.insert(key.into(), value.map(Into::into));
        if write_whole(&self.file, json!(*kept).to_string().as_bytes()).is_err() { self.log.say("rest: what was told can't be written"); }
    }
    fn log(&self, line: &str) { self.log.say(&format!("watch: {line}")) }
    fn broken(&self, why: &str) { self.to.send(Go::Rest(RestGo::Broken(why.into()))) }
}

pub struct Rest {
    watcher: Option<Watcher>,
    over: Arc<AtomicBool>,
    failed: bool,
    turn: u64,
    count: u64,
    file: PathBuf,
    /// What the page's storage lacks.
    kept: Arc<Mutex<HashMap<String, Option<String>>>>,
    /// Where the page was.
    pub at: Option<String>,
    /// Notifications still on the screen, the page's and the watcher's.
    pub showing: HashMap<u64, (Note, u64)>,
}

impl Rest {
    pub fn new(file: PathBuf) -> Rest {
        let kept = Arc::new(Mutex::new(std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()));
        Rest { watcher: None, over: Arc::default(), failed: false, turn: 0, count: 0, file, kept, at: None, showing: HashMap::new() }
    }
    pub fn on(&self) -> bool {
        self.watcher.is_some()
    }
    /// For the page's storage, before it reads that.
    pub fn script(&self, origin: &str) -> Option<String> {
        told::script(origin, &*self.kept.lock().ok()?, &crate::token())
    }
    /// The page has it.
    pub fn taken(&mut self) {
        let Ok(mut kept) = self.kept.lock() else { return };
        if self.watcher.is_none() && !kept.is_empty() {
            kept.clear();
            let _ = std::fs::remove_file(&self.file);
        }
    }
    pub fn shown(&mut self, n: &Note) {
        self.showing.retain(|_, (o, _)| n.tag.is_empty() || o.tag != n.tag);
        self.showing.insert(n.id, (n.clone(), now_ms()));
    }
    pub fn gone(&mut self, id: u64) {
        if let (Some((n, _)), Some(w)) = (self.showing.remove(&id), &self.watcher) {
            w.gone(&n.tag);
        }
    }
    /// From here on the page watches.
    pub fn end(&mut self) {
        self.turn += 1;
        self.over.store(true, Ordering::Relaxed);
        self.watcher = None;
    }
}

impl App {
    /// The window went out of sight.
    pub fn rest_soon(&mut self) {
        self.rest.turn += 1;
        if self.rest.failed || self.rest.on() {
            return;
        }
        let (to, turn) = (self.to.clone(), self.rest.turn);
        std::thread::spawn(move || {
            std::thread::sleep(after());
            to.send(Go::Rest(RestGo::Soon(turn)));
        });
    }

    fn may_rest(&self) -> bool {
        self.store.get().put_away && !self.rest.failed && !self.rest.on() && self.panes.open.borrow().is_empty() && self.outside.is_none() && self.keeps_running()
            && self.main.as_ref().is_some_and(|m| !m.window.is_visible() && m.stage.get() == Stage::App && !system::is_audible(&m.view))
    }

    pub fn rest(&mut self, go: RestGo) {
        match go {
            RestGo::Soon(turn) if turn != self.rest.turn => {}
            RestGo::Soon(_) if !self.may_rest() => {
                if self.main.as_ref().is_some_and(|m| !m.window.is_visible()) { self.rest_soon(); }
            }
            RestGo::Soon(_) => {
                let to = self.to.clone();
                if let Some(m) = &self.main {
                    let _ = m.view.evaluate_script_with_callback(told::READ, move |r| to.send(Go::Rest(RestGo::Read(r))));
                }
            }
            RestGo::Read(r) => self.put_away(&r),
            RestGo::Notify(_, _, over) if over.load(Ordering::Relaxed) => {}
            RestGo::Notify(note, say, _) => {
                let text = |k: &str| note[k].as_str().unwrap_or_default().to_string();
                self.rest.count += 1;
                let n = Note { id: OURS + self.rest.count, title: text("title"), body: text("body"), tag: text("tag"), silent: note["silent"] == true, stays: note["stays"] == true };
                let shown = self.notes.show(&n);
                self.log.say(&format!("watch: tells{}: {}", if shown { "" } else { " (not shown)" }, n.title));
                if shown { self.rest.shown(&n); }
                let _ = say.send(shown);
            }
            RestGo::Close(tag) => {
                let ids: Vec<u64> = self.rest.showing.iter().filter(|(_, (n, _))| n.tag == tag).map(|(id, _)| *id).collect();
                for id in ids { self.notes.close(id); self.rest.showing.remove(&id); }
            }
            // One that comes when the page is back already is out of date.
            RestGo::Tray(words) if self.rest.on() => { if let (Some(t), Some(s)) = (&mut self.tray, tray::status(&words)) { t.set(&s) } }
            RestGo::Tray(_) => {}
            RestGo::Broken(why) => self.rest_broken(&why),
        }
    }

    fn put_away(&mut self, read: &str) {
        if !self.may_rest() { return self.say(told::STAYS); }
        let Some(m) = &self.main else { return };
        let Some(saved) = told::read(read) else {
            self.say(told::STAYS);
            return self.rest_soon();
        };
        let origin = storm_core::address::origin(&self.home.url).unwrap_or_default();
        let cookie = m.view.cookies_for_url(&self.home.url).unwrap_or_default().iter().map(|c| format!("{}={}", c.name(), c.value())).collect::<Vec<_>>().join("; ");
        let from = From {
            site: origin,
            saved,
            cookie: Some(cookie).filter(|c| !c.is_empty()),
            showing: self.rest.showing.values().map(|(n, at)| json!({ "tag": n.tag, "title": n.title, "body": n.body, "at": at })).collect(),
            agent: format!("StormCentral/{} (github.com/{})", crate::updates::VERSION, crate::updates::REPO),
            #[cfg(feature = "tests")]
            weather: std::env::var("STORM_WEATHER").ok(),
        };
        self.rest.at = m.view.url().ok().filter(|u| self.home.is_main(u));
        self.rest.over = Arc::default();
        match Watcher::start(from, Box::new(ToApp { to: self.to.clone(), log: self.log.clone(), over: self.rest.over.clone(), kept: self.rest.kept.clone(), file: self.rest.file.clone() })) {
            Ok(w) => {
                self.rest.watcher = Some(w);
                self.close_main();
                self.log.say("rest: the page is put away");
            }
            Err(e) => {
                self.say(told::STAYS);
                self.log.say(&format!("rest: the page stays: {e}"));
            }
        }
    }

    /// Until the next start the page does it itself.
    pub fn rest_broken(&mut self, why: &str) {
        self.log.say(&format!("rest: the page has to watch itself: {why}"));
        self.rest.failed = true;
        if self.rest.on() {
            self.rest.end();
            self.open_main(true);
        }
    }

    /// Every half minute, after a night's sleep not at once.
    pub fn look_at_watcher(&mut self) {
        if let Some(s) = self.rest.watcher.as_ref().map(Watcher::silent).filter(|s| *s > crate::SILENT) {
            self.rest_broken(&format!("it has said nothing for {} s", s.as_secs()));
        }
    }
}
