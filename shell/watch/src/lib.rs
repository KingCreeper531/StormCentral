//! Looks for warnings while the window is closed to the tray. The page is put away then, and the browser with it, which takes
//! hundreds of megabytes; its own checks go on here (src/native/desktop/watch.ts, one script), in an engine of a few. What
//! that script gets from outside is `host` in src/native/desktop/host.ts, and nothing else: no files, no programs.
use rquickjs::{CatchResultExt, Context, Ctx, Function, Object, Runtime, context::EvalOptions};
use serde_json::{Value, json};
use std::{collections::{HashMap, HashSet}, io::Read, sync::{Arc, atomic::{AtomicBool, AtomicU64, Ordering}, mpsc::{self, Receiver, RecvTimeoutError, Sender}}, thread, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use ureq::http::Uri;

static SCRIPT: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/watch.js.gz"));
/// More than the checks ever need: past it the engine says so, and the page comes back.
const MEMORY: usize = 192 << 20;
const STACK: usize = 1 << 20;
/// No answer is this long. (The country's whole list is a few megabytes.)
const MOST: u64 = 32 << 20;
/// The checks give up sooner; this ends what they gave up on.
const PATIENCE: Duration = Duration::from_secs(40);
/// Not more at a time, however slow the network is.
const AT_ONCE: usize = 12;

/// What the app does for the script. All of it is called from the watcher's own thread.
pub trait Around: Send {
    /// False when the system didn't show it.
    fn notify(&self, note: Value) -> bool;
    fn close(&self, tag: &str);
    /// Text, hover text, label and badge for the icon.
    fn tray(&self, words: Value);
    /// Something that the page has to know when it's back.
    fn keep(&self, key: &str, value: Option<&str>);
    fn log(&self, line: &str);
    /// It can't watch any more: the page has to.
    fn broken(&self, why: &str);
}

/// What it starts with.
pub struct From {
    /// The app's own server.
    pub site: String,
    /// The page's storage, as far as it's about warnings.
    pub saved: HashMap<String, String>,
    /// The sign-in, for the app's own server alone.
    pub cookie: Option<String>,
    /// Notifications that are still there: tag, title, body, and when they were shown (ms since 1970).
    pub showing: Vec<Value>,
    pub agent: String,
    /// A test's own weather service in place of the real one.
    #[cfg(any(test, feature = "tests"))]
    pub weather: Option<String>,
}

enum Heard {
    Answer(i32, Option<u16>, String, String),
    Gone(String),
    Stop,
}

pub struct Watcher {
    say: Sender<Heard>,
    /// When it last went round, in ms since `began`.
    alive: Arc<AtomicU64>,
    began: Instant,
    stopped: Arc<AtomicBool>,
    thread: Option<thread::JoinHandle<()>>,
}

impl Watcher {
    /// `Err`: it can't watch by what the page left, so the page has to stay.
    pub fn start(from: From, around: Box<dyn Around>) -> Result<Watcher, String> {
        let (say, heard) = mpsc::channel();
        let (ready, is_ready) = mpsc::channel();
        let (alive, stopped, began) = (Arc::new(AtomicU64::new(0)), Arc::new(AtomicBool::new(false)), Instant::now());
        let thread = thread::Builder::new().name("watcher".into()).stack_size(4 << 20).spawn({
            let (say, alive, stopped) = (say.clone(), alive.clone(), stopped.clone());
            move || run(from, Arc::from(around), say, heard, ready, alive, began, stopped)
        });
        let mut w = Watcher { say, alive, began, stopped, thread: Some(thread.map_err(|e| e.to_string())?) };
        match is_ready.recv_timeout(Duration::from_secs(20)) {
            Ok(Ok(())) => Ok(w),
            Ok(Err(e)) => { w.stop(); Err(e) }
            Err(_) => { w.stop(); Err("it didn't start".into()) }
        }
    }

    /// The notification isn't on the screen any more.
    pub fn gone(&self, tag: &str) {
        let _ = self.say.send(Heard::Gone(tag.into()));
    }

    /// How long ago it last went round. It does so every few seconds.
    pub fn silent(&self) -> Duration {
        self.began.elapsed().saturating_sub(Duration::from_millis(self.alive.load(Ordering::Relaxed)))
    }

    /// Ends it, and waits until it has: from then on only the page tells of a warning.
    pub fn stop(&mut self) {
        self.stopped.store(true, Ordering::Relaxed);
        let _ = self.say.send(Heard::Stop);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Drop for Watcher {
    fn drop(&mut self) {
        self.stop();
    }
}

fn agent(name: &str) -> ureq::Agent {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    ureq::Agent::config_builder().tls_config(tls).http_status_as_error(false).timeout_connect(Some(Duration::from_secs(12))).timeout_global(Some(PATIENCE)).user_agent(name).max_idle_connections(4).build().into()
}

fn origin(url: &str) -> Option<(String, String)> {
    let u: Uri = url.parse().ok()?;
    Some((u.scheme_str()?.to_ascii_lowercase(), u.authority()?.as_str().to_ascii_lowercase()))
}

/// Encrypted only, but for the app's own server (a test's is on this computer).
fn may_ask(url: &str, site: &str) -> bool {
    origin(url).is_some_and(|o| o.0 == "https" || Some(&o) == origin(site).as_ref())
}

fn ask(agent: &ureq::Agent, url: &str, headers: &str, cookie: Option<&str>) -> Result<(u16, String, String), String> {
    let mut q = agent.get(url);
    if let Ok(Value::Object(h)) = serde_json::from_str(headers) {
        for (k, v) in &h {
            if let Some(v) = v.as_str() { q = q.header(k, v); }
        }
    }
    if let Some(c) = cookie {
        // Whoever it's passed on to gets no sign-in.
        q = q.config().max_redirects(0).build().header("Cookie", c);
    }
    let mut r = q.call().map_err(|e| e.to_string())?;
    let status = r.status().as_u16();
    let head: Vec<_> = r.headers().iter().filter(|(k, _)| matches!(k.as_str(), "date" | "age" | "cache-control" | "content-type" | "last-modified")).filter_map(|(k, v)| Some(json!([k.as_str(), v.to_str().ok()?]))).collect();
    let mut body = vec![];
    r.body_mut().as_reader().take(MOST + 1).read_to_end(&mut body).map_err(|e| e.to_string())?;
    if body.len() as u64 > MOST { return Err("too large".into()); }
    Ok((status, json!(head).to_string(), String::from_utf8_lossy(&body).into_owned()))
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(any(test, feature = "tests"))]
fn stand_in(say: &Sender<Heard>, id: i32, url: String, headers: String) {
    let say = say.clone();
    thread::spawn(move || {
        let _ = say.send(match ask(&agent("test"), &url, &headers, None) { Ok((s, h, b)) => Heard::Answer(id, Some(s), h, b), Err(_) => Heard::Answer(id, None, "[]".into(), String::new()) });
    });
}

/// As `Date.getTimezoneOffset`, for the moment `ms`.
#[cfg(windows)]
fn minutes_west(ms: f64) -> f64 {
    use windows::Win32::{Foundation::{FILETIME, SYSTEMTIME}, System::Time::{FileTimeToSystemTime, SystemTimeToFileTime, SystemTimeToTzSpecificLocalTimeEx}};
    let ticks = |f: FILETIME| (u64::from(f.dwHighDateTime) << 32 | u64::from(f.dwLowDateTime)) as i64;
    let at = (ms as i64).saturating_add(11_644_473_600_000).saturating_mul(10_000);
    let (f, mut utc, mut local, mut back) = (FILETIME { dwLowDateTime: at as u32, dwHighDateTime: (at >> 32) as u32 }, SYSTEMTIME::default(), SYSTEMTIME::default(), FILETIME::default());
    let done = unsafe { FileTimeToSystemTime(&f, &mut utc).and_then(|_| SystemTimeToTzSpecificLocalTimeEx(None, &utc, &mut local)).and_then(|_| SystemTimeToFileTime(&local, &mut back)) };
    if done.is_err() { return f64::NAN; }
    ((at - ticks(back)) as f64 / 600_000_000.0).round()
}

#[allow(clippy::too_many_arguments)]
fn run(from: From, around: Arc<dyn Around>, say: Sender<Heard>, heard: Receiver<Heard>, ready: Sender<Result<(), String>>, alive: Arc<AtomicU64>, began: Instant, stopped: Arc<AtomicBool>) {
    let showing: Arc<std::sync::Mutex<Vec<Value>>> = Arc::new(std::sync::Mutex::new(from.showing.clone()));
    let dropped: Arc<std::sync::Mutex<HashSet<i32>>> = Arc::default();
    let result = (|| -> Result<(), String> {
        let (rt, mut script) = (Runtime::new().map_err(|e| e.to_string())?, String::new());
        rt.set_memory_limit(MEMORY);
        rt.set_max_stack_size(STACK);
        // Asked to end, a turn is let finish: between a notification and the note of it nothing may break off.
        // One turn that never ends would leave the app deaf: it's cut off, and the page comes back.
        let turn_began = Arc::new(AtomicU64::new(0));
        rt.set_interrupt_handler(Some(Box::new({ let t = turn_began.clone(); move || began.elapsed().as_millis() as u64 > t.load(Ordering::Relaxed) + if stopped.load(Ordering::Relaxed) { 2_000 } else { 60_000 } })));
        let cx = Context::full(&rt).map_err(|e| e.to_string())?;
        flate2::read::GzDecoder::new(SCRIPT).read_to_string(&mut script).map_err(|e| e.to_string())?;
        cx.with(|c| -> Result<(), String> {
            host(&c, &from, &around, &say, &showing, &dropped, began).catch(&c).map_err(|e| e.to_string())?;
            let mut o = EvalOptions::default();
            o.strict = false;
            c.eval_with_options::<(), _>(script.as_bytes(), o).catch(&c).map_err(|e| e.to_string())?;
            let start: Function = c.globals().get("start").map_err(|e| e.to_string())?;
            let saved = json!(from.saved).to_string();
            if start.call::<_, bool>((from.site.as_str(), saved)).catch(&c).map_err(|e| e.to_string())? { Ok(()) } else { Err("the page left nothing to watch by".into()) }
        })?;
        drop(script);
        let _ = ready.send(Ok(()));
        loop {
            turn_began.store(began.elapsed().as_millis() as u64, Ordering::Relaxed);
            // What was promised, then what is due, then what that promised.
            let jobs = || cx.with(|c| while c.drain_jobs().is_err() { let _ = c.catch(); });
            jobs();
            let sleep = cx.with(|c| c.globals().get::<_, Function>("turn").and_then(|f| f.call::<_, f64>(())).catch(&c).map_err(|e| e.to_string()))?;
            jobs();
            alive.store(began.elapsed().as_millis() as u64, Ordering::Relaxed);
            // Never longer than a few seconds: after the computer slept, the time of day is what counts.
            let first = match heard.recv_timeout(Duration::from_millis((sleep as u64).clamp(1, 5000))) {
                Ok(h) => h,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => return Ok(()),
            };
            for h in std::iter::once(first).chain(heard.try_iter()) {
                match h {
                    Heard::Stop => return Ok(()),
                    Heard::Gone(tag) => showing.lock().unwrap().retain(|n| n["tag"] != tag.as_str()),
                    Heard::Answer(id, status, headers, body) => {
                        if dropped.lock().unwrap().remove(&id) { continue; }
                        cx.with(|c| c.globals().get::<_, Function>("answered").and_then(|f| f.call::<_, ()>((id, status, headers, body))).catch(&c).map_err(|e| e.to_string()))?;
                        jobs();
                    }
                }
            }
        }
    })();
    if let Err(e) = result {
        // Before it was ready, whoever started it hears it; later the app has to.
        if ready.send(Err(e.clone())).is_err() { around.broken(&e); }
    }
}

fn host(c: &Ctx, from: &From, around: &Arc<dyn Around>, say: &Sender<Heard>, showing: &Arc<std::sync::Mutex<Vec<Value>>>, dropped: &Arc<std::sync::Mutex<HashSet<i32>>>, began: Instant) -> rquickjs::Result<()> {
    let h = Object::new(c.clone())?;
    let busy = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    h.set("ask", Function::new(c.clone(), {
        let (agent, say, site, cookie, around) = (agent(&from.agent), say.clone(), from.site.clone(), from.cookie.clone(), around.clone());
        #[cfg(any(test, feature = "tests"))]
        let weather = from.weather.clone();
        move |id: i32, url: String, headers: String| {
            #[cfg(any(test, feature = "tests"))]
            let url = match &weather { Some(w) if url.starts_with("https://api.weather.gov/") => { let to = url.replacen("https://api.weather.gov", w, 1); return stand_in(&say, id, to, headers); } _ => url };
            if !may_ask(&url, &site) || busy.load(Ordering::Relaxed) >= AT_ONCE * 4 {
                around.log("a question that isn't asked");
                let _ = say.send(Heard::Answer(id, None, "[]".into(), String::new()));
                return;
            }
            busy.fetch_add(1, Ordering::Relaxed);
            let (agent, say, busy) = (agent.clone(), say.clone(), busy.clone());
            let cookie = cookie.clone().filter(|_| origin(&url) == origin(&site));
            let asked = thread::Builder::new().stack_size(512 << 10).spawn({ let (say, busy) = (say.clone(), busy.clone()); move || {
                let answer = match ask(&agent, &url, &headers, cookie.as_deref()) {
                    Ok((status, head, body)) => Heard::Answer(id, Some(status), head, body),
                    Err(_) => Heard::Answer(id, None, "[]".into(), String::new()),
                };
                busy.fetch_sub(1, Ordering::Relaxed);
                let _ = say.send(answer);
            } });
            if asked.is_err() {
                busy.fetch_sub(1, Ordering::Relaxed);
                let _ = say.send(Heard::Answer(id, None, "[]".into(), String::new()));
            }
        }
    })?)?;
    h.set("drop", Function::new(c.clone(), { let d = dropped.clone(); move |id: i32| { d.lock().unwrap().insert(id); } })?)?;
    h.set("keep", Function::new(c.clone(), { let a = around.clone(); move |key: String, value: Option<String>| a.keep(&key, value.as_deref()) })?)?;
    h.set("notify", Function::new(c.clone(), { let (a, s) = (around.clone(), showing.clone()); move |note: String| {
        let Ok(n) = serde_json::from_str::<Value>(&note) else { return false };
        let shown = a.notify(n.clone());
        if shown {
            let mut s = s.lock().unwrap();
            s.retain(|o| o["tag"] != n["tag"]);
            s.push(json!({ "tag": n["tag"], "title": n["title"], "body": n["body"], "at": now_ms() }));
        }
        shown
    } })?)?;
    h.set("close", Function::new(c.clone(), { let (a, s) = (around.clone(), showing.clone()); move |tag: String| { s.lock().unwrap().retain(|n| n["tag"] != tag.as_str()); a.close(&tag); } })?)?;
    h.set("showing", Function::new(c.clone(), { let s = showing.clone(); move || Value::Array(s.lock().unwrap().clone()).to_string() })?)?;
    h.set("tray", Function::new(c.clone(), { let a = around.clone(); move |words: String| { if let Ok(w) = serde_json::from_str(&words) { a.tray(w); } } })?)?;
    h.set("log", Function::new(c.clone(), { let a = around.clone(); move |line: String| a.log(&line.chars().take(300).collect::<String>()) })?)?;
    h.set("broken", Function::new(c.clone(), { let a = around.clone(); move |why: String| a.broken(&why) })?)?;
    h.set("even", Function::new(c.clone(), move || began.elapsed().as_secs_f64() * 1000.0)?)?;
    // The engine has today's difference to UTC for every day there; Windows knows when the clocks change.
    #[cfg(windows)]
    h.set("offset", Function::new(c.clone(), |ms: f64| minutes_west(ms))?)?;
    c.globals().set("host", h)
}

#[cfg(test)]
mod tests;
