#![cfg_attr(windows, windows_subsystem = "windows")]
//! Storm Central for Windows and macOS: a window with the system's own web view and the hosted app in it. What the page may ask
//! for is in core/src/bridge.rs, what each system does its own way in system/. Closing the window can leave the app in the
//! tray (the Mac's menu bar), where the page goes on watching for warnings.
mod instance;
mod outside;
mod panes;
mod rest;
mod system;
mod tray;
mod updates;
mod words;

use outside::{Outside, OutsideGo};
use panes::{Panes, Place, placed, rect_of};
use serde_json::{Value, json};
use std::{cell::{Cell, RefCell}, path::PathBuf, rc::Rc, time::{Duration, Instant}};
use storm_core::{address::Home, bridge::{self, Ask, PaneAsk, Refused}, files::{Log, now, write_whole}, moving::{self, Kept, OldApp}, pages, places, settings::{self, Settings}};
use system::Seen;
use tao::{event::{Event, StartCause, WindowEvent}, event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy}, window::{Fullscreen, Window, WindowBuilder, WindowId}};
use updates::{How, News, Updates};
use words::{is_spanish, words};
use wry::{PageLoadEvent, WebContext, WebView, WebViewBuilder};

const SITE: &str = match option_env!("STORMCENTRAL_URL") { Some(u) => u, None => "https://app.stormcentralwx.com" };
const BACKUP: Option<&str> = option_env!("STORMCENTRAL_BACKUP_URL");

/// The address this was built for. A test brings a small site of its own.
fn site() -> String {
    #[cfg(feature = "tests")]
    if let Ok(at) = std::env::var("STORM_SITE") {
        return at;
    }
    SITE.into()
}

/// A page that has said nothing for so long stands still.
const SILENT: Duration = Duration::from_secs(150);
const LOOK: Duration = Duration::from_secs(30);

/// Everything that happens outside the event loop's own events comes to it as one of these.
#[derive(Clone, Debug)]
pub enum Go {
    Heard { from: String, text: String },
    Loaded(String),
    LoadMain(String),
    Failed { url: String, why: String },
    Gone { all: bool, why: String },
    Browser(String),
    FullScreen(WindowId, bool),
    Zoom(f64),
    /// The page's own name for its window: a streaming program finds the picture by it.
    Title(WindowId, String),
    Pane(WindowId, PaneAsk),
    PaneGone(WindowId),
    /// The page's own answer to whether its window may go.
    MayClose(WindowId, bool),
    Outside(OutsideGo),
    OutsideBar,
    Menu(String),
    Open,
    Note(u64, &'static str),
    Again(Vec<String>),
    News(News),
    Answer(u64, Value),
    Place(u64, Option<Value>),
    TrayShown(bool),
    /// Every half minute.
    Tick,
    Saved(PathBuf),
    Rest(rest::RestGo),
    #[cfg(feature = "tests")]
    Test(system::tests::Try),
}

#[derive(Clone)]
pub struct Proxy(EventLoopProxy<Go>);
impl Proxy {
    pub fn send(&self, go: Go) {
        let _ = self.0.send_event(go);
    }
}

/// A word nobody can guess.
pub fn token() -> String {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).expect("the system has random numbers");
    b.iter().map(|b| format!("{b:02x}")).collect()
}

#[derive(Clone, Copy, PartialEq)]
enum Stage {
    Splash,
    App,
    Backup,
    Offline,
}

struct Main {
    window: Window,
    view: WebView,
    place: Place,
    token: String,
    stage: Cell<Stage>,
    heard: Cell<Instant>,
    /// Minimized.
    small: Cell<bool>,
}

/// What came along from the Electron app, for the first page and for what the person is told.
#[derive(Default)]
struct Moving {
    script: Option<String>,
    cookies: Vec<moving::Cookie>,
    lost_places: bool,
    lost_sign_in: bool,
    /// Said, or nothing to say.
    done: bool,
}

struct App {
    main: Option<Main>,
    panes: Rc<Panes>,
    outside: Option<Outside>,
    tray: Option<tray::Tray>,
    tray_shown: bool,
    notes: system::Notes,
    store: settings::Store,
    updates: Updates,
    moving: Moving,
    rest: rest::Rest,
    web: WebContext,
    home: Home,
    data: PathBuf,
    log: Log,
    to: Proxy,
    quitting: bool,
    looked: Instant,
    gone: Vec<Instant>,
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let data = system::data_dir();
    if args.iter().any(|a| a == "--self-test") {
        std::process::exit(if system::self_test() { 0 } else { 1 });
    }
    if system::before(&args) {
        return;
    }
    let events = EventLoopBuilder::<Go>::with_user_event().build();
    let to = Proxy(events.create_proxy());
    // Asked to quit, and nothing runs.
    let quit = args.iter().any(|a| a == "--quit");
    let again = to.clone();
    if !instance::claim(&data, &args, move |args| again.send(Go::Again(args))) || quit {
        return;
    }
    let log = Log::new(system::log_dir(&data).join("main.log"));
    let home = Home::new(&site(), BACKUP).expect("the address this was built with");
    log.say(&format!("Storm Central {} starting ({}, web view {})", updates::VERSION, home.url, wry::webview_version().unwrap_or("missing".into())));
    if wry::webview_version().is_err() {
        system::no_web_view();
        return;
    }
    system::prepare(&log);

    let news = to.clone();
    let updates = Updates::new(system::how_updates(), system::download_dir(&data), log.clone(), move |n| news.send(Go::News(n)));
    let told = to.clone();
    let panes = Rc::new(Panes { home: home.clone(), data: data.clone(), log: log.clone(), to: to.clone(), target: (*events).clone(), main_at: Cell::new(None), open: RefCell::new(vec![]) });
    let mut app = App {
        main: None,
        panes,
        outside: None,
        tray: None,
        tray_shown: !cfg!(target_os = "linux"),
        notes: system::Notes::new(log.clone(), move |id, what| told.send(Go::Note(id, what))),
        store: settings::Store::open(data.join("settings.json")),
        updates,
        moving: Moving::default(),
        rest: rest::Rest::new(system::web_dir(&data).join("told.json")),
        web: WebContext::new(Some(system::web_dir(&data))),
        home,
        data,
        log,
        to: to.clone(),
        quitting: false,
        looked: Instant::now(),
        gone: vec![],
    };
    let link = args.iter().any(|a| a.starts_with("stormcentral:"));
    let hidden = args.iter().any(|a| a == "--hidden");
    #[cfg(feature = "tests")]
    system::tests::listen(to.clone());

    // A clock of its own: the event loop's waits aren't kept on every system.
    let tick = to.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(LOOK);
        tick.send(Go::Tick);
    });

    let mut started = false;
    events.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::NewEvents(StartCause::Init) => {
                started = true;
                // The Mac says only now what opened it.
                app.start((hidden || system::opened_at_login()) && !link);
            }
            Event::UserEvent(go) => app.go(go),
            // The Mac's Dock icon, and stormcentral:// links there.
            Event::Reopen { .. } | Event::Opened { .. } if started => app.show_main(),
            Event::WindowEvent { window_id, event, .. } => app.window(window_id, event),
            Event::LoopDestroyed => app.end(),
            _ => {}
        }
        if app.quitting {
            *flow = ControlFlow::Exit;
        }
    });
}

impl App {
    fn start(&mut self, hidden: bool) {
        self.bring_along();
        let to = self.to.clone();
        match tray::Tray::new(move |id| to.send(if id == "open" { Go::Open } else { Go::Menu(id) })) {
            Ok(t) => self.tray = Some(t),
            Err(e) => {
                self.log.say(&format!("tray unavailable: {e}"));
                self.tray_shown = false;
            }
        }
        system::menu_bar(&self.to);
        // A window that can't be brought back doesn't start out of sight.
        let hidden = hidden && (self.tray.is_some() || cfg!(target_os = "macos"));
        self.open_main(hidden);
        if hidden {
            self.rest_soon();
        }
        let to = self.to.clone();
        system::look_for_tray(hidden, move |is| to.send(Go::TrayShown(is)));
        self.updates.start();
        system::follow_program(&self.log);
    }

    /// Beside the new storage, since it says what that one has got: the Store's version and the installed one can see each
    /// other's settings, and have a storage each.
    fn moved_note(&self) -> PathBuf {
        system::web_dir(&self.data).join("moved.json")
    }

    /// The Electron app's places, settings and sign-in. Reads them once; tries again at the next start if they couldn't be read.
    fn bring_along(&mut self) {
        let note = self.moved_note();
        let mut said: Value = std::fs::read(&note).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(json!({}));
        let old = OldApp { dir: self.data.clone() };
        if said["done"] == true {
            self.moving.done = true;
            // Nobody goes back after a month.
            if old.is_there() && said["at"].as_u64().is_some_and(|t| t + 30 * 86_400 < now()) {
                old.forget(true);
                self.log.say("moving: the old app's browser data is gone");
            }
            return;
        }
        if !old.is_there() {
            self.moving.done = true;
            let _ = write_whole(&note, json!({ "done": true, "nothing": true }).to_string().as_bytes());
            return;
        }
        let origin = storm_core::address::origin(&self.home.url).unwrap_or_default();
        let temp = self.data.join("moving");
        match old.storage(&origin, &temp) {
            Kept::Read(all) => {
                self.log.say(&format!("moving: {} entries from the old app", all.len()));
                self.moving.script = moving::script(&origin, &all);
            }
            Kept::Nothing => self.log.say("moving: the old app had kept nothing"),
            Kept::Lost(why) => {
                self.log.say(&format!("moving: the old app's storage can't be read: {why}"));
                self.moving.lost_places = true;
            }
        }
        match old.cookies(&self.home.url, &temp) {
            Kept::Read(all) => self.moving.cookies = all,
            Kept::Nothing => {}
            Kept::Lost(why) => {
                self.log.say(&format!("moving: the old app's cookies can't be read: {why}"));
                self.moving.lost_sign_in = true;
            }
        }
        let _ = std::fs::remove_dir_all(&temp);
        let tried = said["tried"].as_u64().unwrap_or(0) + 1;
        said["tried"] = json!(tried);
        // Written down before anything can go wrong with it, so a crash can't make it start over for good.
        if tried >= 3 {
            said["done"] = json!(true);
            said["at"] = json!(now());
        }
        let _ = write_whole(&note, said.to_string().as_bytes());
    }

    /// The page has it (or there was nothing for it): from now on it's this app's. Says what didn't come along.
    fn came_along(&mut self, n: i64, lost: &[String]) {
        if self.moving.done {
            return;
        }
        self.moving.done = true;
        self.log.say(&format!("moving: {n} entries are in the page's storage, {} aren't", lost.len()));
        let places = self.moving.lost_places || lost.iter().any(|k| k == "stormcentral:v1" || k == "stormcentral:alerts:v1");
        let sign_in = self.moving.lost_sign_in;
        if !places {
            let _ = write_whole(&self.moved_note(), json!({ "done": true, "at": now(), "entries": n }).to_string().as_bytes());
            OldApp { dir: self.data.clone() }.forget(false);
        }
        self.moving.script = None;
        if places || sign_in {
            // Said on a window that's there to be seen, also at login: a warning that never comes is worse than a window.
            self.show_main();
            let w = words();
            let (title, why) = if places { (w.lost, w.lost_why) } else { (w.signed_out, w.signed_out_why) };
            system::tell(self.main.as_ref().map(|m| &m.window), title, why);
        }
    }

    // ─── The main window ───

    fn open_main(&mut self, hidden: bool) {
        match self.build_main(hidden) {
            Ok(m) => {
                self.panes.main_at.set(rect_of(&m.window));
                self.main = Some(m);
            }
            Err(e) => {
                self.log.say(&format!("the window couldn't be opened: {e}"));
                system::tell(None, "Storm Central", &e.to_string());
                self.quitting = true;
            }
        }
    }

    fn build_main(&mut self, hidden: bool) -> Result<Main, Box<dyn std::error::Error>> {
        let place = Place::new(self.data.join("window-state.json"));
        let monitors = system::monitors();
        let saved = place.read();
        let mut b = WindowBuilder::new().with_title("Storm Central").with_visible(false).with_min_inner_size(tao::dpi::LogicalSize::new(360, 560)).with_background_color(pages::FRAME).with_window_icon(system::window_icon());
        if let Some(r) = saved.map(|s| s.rect).or(monitors.first().map(|m| places::first(m, system::IN_POINTS))) {
            b = placed(b, r);
        }
        let window = b.build(&self.panes.target)?;
        let token = token();
        let origin = storm_core::address::origin(&self.home.url).unwrap_or_default();
        let (heard, loaded, down, named, id) = (self.to.clone(), self.to.clone(), self.to.clone(), self.to.clone(), window.id());
        let panes = self.panes.clone();
        let mut builder = WebViewBuilder::new_with_web_context(&mut self.web)
            .with_background_color(pages::FRAME)
            .with_background_throttling(wry::BackgroundThrottlingPolicy::Disabled)
            .with_devtools(true)
            .with_hotkeys_zoom(true)
            .with_document_title_changed_handler(move |t| named.send(Go::Title(id, t)))
            .with_ipc_handler(move |m| heard.send(Go::Heard { from: m.uri().to_string(), text: m.into_body() }))
            .with_navigation_handler(self.panes.navigation())
            .with_new_window_req_handler(move |url, features| panes.asked(url, features))
            .with_on_page_load_handler(move |e, url| if matches!(e, PageLoadEvent::Finished) { loaded.send(Go::Loaded(url)) })
            .with_download_started_handler(system::where_to_save)
            .with_download_completed_handler(move |_, file, ok| if let Some(f) = file.filter(|_| ok) { down.send(Go::Saved(f)) })
            .with_html(pages::splash(is_spanish()));
        // Before the bridge, which tells how it went.
        if let Some(script) = self.moving.script.clone() {
            builder = builder.with_initialization_script_for_main_only(script, true);
        }
        if let Some(script) = self.rest.script(&origin) {
            builder = builder.with_initialization_script_for_main_only(script, true);
        }
        builder = builder.with_initialization_script_for_main_only(bridge::script(system::PLATFORM, &token, &origin, system::SEES_PLACE, cfg!(feature = "tests")), true);
        let view = system::build_main(builder, &window)?;
        let (to, asked) = (self.to.clone(), self.log.clone());
        system::dress(&view, &self.home, Rc::new(move |seen| to.send(match seen {
            Seen::Failed { url, why } => Go::Failed { url, why },
            Seen::Gone { all, why } => Go::Gone { all, why },
            Seen::FullScreen(on) => Go::FullScreen(id, on),
            Seen::Zoom(z) => Go::Zoom(z),
            Seen::Asked(what) => return asked.say(&what),
            Seen::Closed => return,
        })));
        for c in std::mem::take(&mut self.moving.cookies) {
            if system::set_cookie(&view, &self.home.url, &c).is_err() {
                self.moving.lost_sign_in = true;
            }
        }
        if let Ok(z) = std::fs::read_to_string(self.data.join("zoom")).unwrap_or_default().trim().parse::<f64>() {
            let _ = view.zoom(z.clamp(0.25, 5.0));
        }
        if !hidden {
            if saved.is_some_and(|s| s.maximized) {
                window.set_maximized(true);
            }
            window.set_visible(true);
            window.set_focus();
        }
        Ok(Main { window, view, place, token, stage: Cell::new(Stage::Splash), heard: Cell::new(Instant::now()), small: Cell::new(false) })
    }

    fn show_main(&mut self) {
        self.rest.end();
        if self.main.is_none() {
            return self.open_main(false);
        }
        let Some(m) = &self.main else { return };
        // The first time after a start out of sight.
        let first = !m.window.is_visible() && m.place.read().is_some_and(|s| s.maximized) && !m.window.is_maximized();
        system::rest(&m.view, false);
        m.window.set_visible(true);
        self.tell_seen(true);
        if first {
            m.window.set_maximized(true);
        }
        if m.window.is_minimized() {
            m.window.set_minimized(false);
        }
        m.window.set_focus();
        self.panes.show_panels(true);
    }

    fn hide_main(&mut self) {
        if let Some(m) = &self.main {
            m.place.write(&m.window);
            m.window.set_visible(false);
            system::rest(&m.view, true);
            self.tell_seen(false);
            self.panes.show_panels(false);
            self.rest_soon();
        }
    }

    fn close_main(&mut self) {
        let Some(m) = self.main.take() else { return };
        m.place.write(&m.window);
        self.panes.close_panels();
        self.outside = None;
        drop(m.view);
        // Nothing keeps the temperature up to date now.
        if let Some(t) = self.tray.as_mut().filter(|_| !self.rest.on()) {
            t.set(&Default::default());
        }
    }

    /// The page rests while nobody can see it, but for its checks.
    fn tell_seen(&self, is: bool) {
        if self.main.as_ref().is_some_and(|m| m.stage.get() == Stage::App) {
            self.say(&storm_core::told::seen(is));
        }
    }

    fn load(&self, url: &str) {
        if let Some(m) = &self.main {
            let _ = m.view.load_url(url);
        }
    }

    fn say(&self, script: &str) {
        if let Some(m) = &self.main {
            let _ = m.view.evaluate_script(script);
        }
    }

    fn keeps_running(&self) -> bool {
        (cfg!(target_os = "macos") || (self.tray.is_some() && self.tray_shown)) && self.store.get().close_to_tray
    }

    /// Every half minute: places of windows, and whether the page still lives. It says so itself (bridge.js); when it hasn't for
    /// two and a half minutes while this loop kept its time, its clocks stand still and it would warn nobody.
    fn look(&mut self) {
        let late = self.looked.elapsed();
        self.looked = Instant::now();
        self.panes.write_places();
        if late <= LOOK * 2 {
            self.look_at_watcher();
        }
        let Some(m) = &self.main else { return };
        m.place.write(&m.window);
        if m.stage.get() != Stage::App || late > LOOK * 2 {
            // The computer slept: the page gets its time again.
            m.heard.set(Instant::now());
        } else if m.heard.get().elapsed() > SILENT {
            self.log.say("the page stands still: loading it again");
            m.heard.set(Instant::now());
            if m.view.reload().is_err() {
                self.to.send(Go::Gone { all: true, why: "no answer".into() });
            }
        }
    }

    fn window(&mut self, id: WindowId, event: WindowEvent) {
        let main = self.main.as_ref().is_some_and(|m| m.window.id() == id);
        let outside = self.outside.as_ref().is_some_and(|o| o.window.id() == id);
        match event {
            WindowEvent::CloseRequested if main => {
                if self.keeps_running() {
                    self.hide_main();
                    self.hint_once();
                } else if cfg!(target_os = "macos") {
                    self.close_main();
                } else {
                    self.quit();
                }
            }
            WindowEvent::CloseRequested if outside => self.outside = None,
            WindowEvent::CloseRequested => self.ask_page(id),
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                if main {
                    let m = self.main.as_ref().unwrap();
                    if m.window.is_visible() {
                        let small = m.window.is_minimized();
                        system::rest(&m.view, small);
                        if m.small.replace(small) != small {
                            self.tell_seen(!small);
                        }
                    }
                    m.place.note(&m.window);
                    self.panes.main_at.set(rect_of(&m.window));
                } else if outside {
                    self.outside.as_ref().unwrap().fit();
                } else {
                    self.panes.with(id, |p| p.place.note(&p.window));
                }
            }
            WindowEvent::Focused(true) if main => {
                let to = self.to.clone();
                system::look_for_tray(false, move |is| to.send(Go::TrayShown(is)));
            }
            _ => {}
        }
    }

    /// A page on air wants to stay (src/components/broadcast/leave-guard.ts); a system's web view asks nobody when its window is
    /// closed from outside, so the page is asked here. One that doesn't answer goes.
    fn ask_page(&mut self, id: WindowId) {
        let to = self.to.clone();
        let asked = self.panes.with(id, |p| {
            p.picture && p.view.evaluate_script_with_callback(r#"(()=>{const e=new Event("beforeunload",{cancelable:true});dispatchEvent(e);return e.defaultPrevented})()"#, move |r| to.send(Go::MayClose(id, r.trim() != "true"))).is_ok()
        });
        if asked != Some(true) {
            self.panes.close(id);
        }
    }

    // ─── What came ───

    fn go(&mut self, go: Go) {
        match go {
            Go::Heard { from, text } => self.heard(&from, &text),
            Go::Loaded(url) => self.loaded(&url),
            Go::LoadMain(url) => self.load(&url),
            Go::Failed { url, why } => {
                if self.home.has(&url) {
                    self.log.say(&format!("load failed: {why}"));
                    if let Some(m) = &self.main {
                        m.stage.set(Stage::Offline);
                        let _ = m.view.load_html(&pages::offline(&url, &why, is_spanish()));
                    }
                }
            }
            Go::Gone { all, why } => self.gone(all, &why),
            Go::Browser(url) => {
                if let Some(url) = storm_core::address::for_browser(&url) {
                    system::open(&url);
                }
            }
            Go::FullScreen(id, on) => {
                let full = || on.then_some(Fullscreen::Borderless(None));
                match &self.main {
                    Some(m) if m.window.id() == id => m.window.set_fullscreen(full()),
                    _ => { self.panes.with(id, |p| p.window.set_fullscreen(full())); }
                }
            }
            Go::Zoom(z) => { let _ = std::fs::write(self.data.join("zoom"), z.to_string()); }
            Go::Title(id, title) => {
                let title: String = title.chars().filter(|c| !c.is_control()).take(120).collect();
                let title = if title.trim().is_empty() { "Storm Central" } else { &title };
                match &self.main {
                    Some(m) if m.window.id() == id => m.window.set_title(title),
                    _ => { self.panes.with(id, |p| p.window.set_title(title)); }
                }
            }
            Go::Pane(id, PaneAsk::Close) => self.panes.close(id),
            Go::Pane(id, PaneAsk::Front) => {
                self.panes.with(id, |p| {
                    p.window.set_minimized(false);
                    p.window.set_visible(true);
                    p.window.set_focus();
                });
            }
            Go::PaneGone(id) => { self.panes.with(id, |p| p.view.reload().is_ok()); }
            Go::MayClose(id, may) => {
                let w = words();
                if may || system::ask(None, w.air, w.air_picture, w.close_picture, w.stay) {
                    self.panes.close(id);
                }
            }
            Go::Outside(go) => {
                if self.outside.as_ref().is_some_and(|o| o.hear(go)) {
                    self.outside = None;
                }
            }
            Go::OutsideBar => { if let Some(o) = &self.outside { o.show() } }
            Go::Tick => self.look(),
            Go::Open => self.show_main(),
            Go::Menu(id) => self.menu(&id),
            Go::Note(id, what) => {
                // The page brings its window forward itself (notify-web.ts); one that was loaded again since then doesn't know it.
                if what == "click" {
                    self.show_main();
                }
                if what != "show" {
                    self.rest.gone(id);
                }
                self.say(&bridge::told(id, what));
            }
            Go::Again(args) => {
                // The installer of a new version, or of none.
                if args.iter().any(|a| a == "--quit") {
                    self.quitting = true;
                } else if !args.iter().any(|a| a == "--hidden") {
                    self.show_main();
                }
            }
            Go::News(n) => self.news(n),
            Go::Answer(id, v) => self.say(&bridge::answer(id, Ok(v))),
            Go::Place(id, Some(v)) => self.say(&bridge::answer(id, Ok(v))),
            Go::Place(id, None) => self.say(&bridge::answer(id, Err("denied"))),
            Go::TrayShown(is) => {
                self.tray_shown = is && self.tray.is_some();
                if !is && self.main.as_ref().is_some_and(|m| !m.window.is_visible()) && !cfg!(target_os = "macos") {
                    self.show_main();
                }
            }
            Go::Saved(file) => {
                let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                self.notes.own(words().saved, &name);
            }
            Go::Rest(go) => self.rest(go),
            #[cfg(feature = "tests")]
            Go::Test(t) => self.test(t),
        }
    }

    fn heard(&mut self, from: &str, text: &str) {
        let Some(m) = &self.main else { return };
        let (id, ask) = match bridge::hear(text, from, &m.token, &self.home) {
            Ok(a) => a,
            Err(Refused::Stranger) => return self.log.say("bridge: ignored a message that isn't from the app's page"),
            Err(Refused::Wrong(id, why)) => {
                self.log.say(&format!("bridge: {why}"));
                return self.say(&bridge::answer(id, Err(why)));
            }
        };
        m.heard.set(Instant::now());
        // The page itself speaks, so what was told is in its storage: that went in just before the bridge. (A page that failed to
        // load is "finished" too.)
        self.rest.taken();
        let answer = |v: Value| bridge::answer(id, Ok(v));
        match ask {
            Ask::Alive => {}
            Ask::Tray(s) => { if let Some(t) = &mut self.tray { t.set(&s) } }
            Ask::ShowWindow => self.show_main(),
            Ask::GetSettings => self.say(&answer(self.settings())),
            Ask::SetSettings(p) => {
                self.set(p);
                self.say(&answer(self.settings()));
            }
            Ask::CheckUpdates => {
                let (u, to) = (self.updates.clone(), self.to.clone());
                std::thread::spawn(move || to.send(Go::Answer(id, u.status())));
            }
            Ask::InstallUpdate => {
                let done = self.install();
                self.say(&answer(json!(done)));
            }
            Ask::OpenOutside(None) => self.say(&answer(json!(false))),
            Ask::OpenOutside(Some(r)) => {
                let ok = match &self.outside {
                    Some(o) => { o.go(r); true }
                    None => match Outside::open(r, self.panes.main_at.get(), &self.panes.target, &self.to, &self.log) {
                        Ok(o) => { self.outside = Some(o); true }
                        Err(e) => { self.log.say(&format!("outside page: {e}")); false }
                    },
                };
                self.say(&answer(json!(ok)));
            }
            Ask::Notify(n) => { if self.notes.show(&n) { self.rest.shown(&n); } }
            Ask::CloseNote(id) => self.notes.close(id),
            Ask::Place => {
                let to = self.to.clone();
                system::place(move |p| to.send(Go::Place(id, p)));
            }
            Ask::Print => { let _ = m.view.print(); }
            Ask::Moved { n, lost } => self.came_along(n, &lost),
        }
    }

    fn loaded(&mut self, url: &str) {
        let Some(m) = &self.main else { return };
        // Whatever it shows: this version works here.
        system::works();
        if self.home.has(url) {
            // Its backup is the website: no bridge there, so nothing to hear from it either (look).
            let stage = if self.home.is_main(url) { Stage::App } else { Stage::Backup };
            if m.stage.get() != stage {
                self.log.say("the app is loaded");
                m.heard.set(Instant::now());
                m.stage.set(stage);
            }
            if self.home.is_main(url) {
                self.tell_seen(self.main.as_ref().is_some_and(|m| m.window.is_visible() && !m.window.is_minimized()));
            }
            // Nothing for the page to take over, but something to say.
            if !self.moving.done && self.moving.script.is_none() && self.home.is_main(url) {
                self.came_along(0, &[]);
            }
        } else if m.stage.get() == Stage::Splash {
            let url = self.rest.at.take().unwrap_or(self.home.url.clone());
            self.load(&url);
        }
    }

    /// The page's process ended, or the whole browser behind it: it comes back, since it's what watches for warnings. Not over
    /// and over at once.
    fn gone(&mut self, all: bool, why: &str) {
        self.log.say(&format!("the web view ended: {why}"));
        self.gone.retain(|t| t.elapsed() < Duration::from_secs(60));
        self.gone.push(Instant::now());
        let Some(m) = &self.main else { return };
        if self.gone.len() > 5 {
            m.stage.set(Stage::Offline);
            let _ = m.view.load_html(&pages::offline(&self.home.url, why, is_spanish()));
            return;
        }
        if !all && m.view.reload().is_ok() {
            return;
        }
        let hidden = !m.window.is_visible();
        self.close_main();
        self.open_main(hidden);
    }

    // ─── Settings, menus, updates, the end ───

    fn settings(&self) -> Value {
        let s = self.store.get();
        // The system knows better: people switch it off in Task Manager or System Settings.
        let at_login = if system::login_supported() { system::opens_at_login() } else { false };
        json!({ "closeToTray": s.close_to_tray, "launchAtLogin": at_login, "launchAtLoginSupported": system::login_supported(), "closeToTraySupported": self.tray_shown })
    }

    fn set(&mut self, p: settings::Patch) {
        let mut s = self.store.get();
        if let Some(on) = p.close_to_tray {
            s.close_to_tray = on;
        }
        if let Some(on) = p.launch_at_login {
            if system::login_supported() {
                if let Err(e) = system::set_opens_at_login(on) {
                    self.log.say(&format!("settings: opening at login: {e}"));
                }
            }
            s.launch_at_login = on;
        }
        self.log.say(&format!("settings: {p:?}"));
        if !self.store.set(s) {
            self.log.say("settings: couldn't be written");
        }
    }

    fn hint_once(&mut self) {
        let s = self.store.get();
        if !s.tray_hint_shown {
            self.store.set(Settings { tray_hint_shown: true, ..s });
            self.notes.own(words().hint, if cfg!(target_os = "macos") { words().hint_mac } else { words().hint_tray });
        }
    }

    fn parent(&self) -> Option<&Window> {
        self.main.as_ref().map(|m| &m.window).filter(|w| w.is_visible())
    }

    fn menu(&mut self, id: &str) {
        let w = words();
        match id {
            "quit" => self.quit(),
            "check" => {
                let (u, to) = (self.updates.clone(), self.to.clone());
                std::thread::spawn(move || to.send(Go::News(News::Asked(Ok(u.status())))));
            }
            "notes" => system::open(&format!("https://github.com/{}/releases", updates::REPO)),
            "logs" => system::open_folder(&system::log_dir(&self.data)),
            "licenses" => {
                let file = self.data.join("licenses.txt");
                if std::fs::write(&file, include_str!(env!("STORM_LICENSES"))).is_ok() {
                    system::open_folder(&file);
                }
            }
            "about" => system::tell(self.parent(), &format!("Storm Central {}", updates::VERSION), &format!("{}\n\n{}\n{} {}", w.about_why, self.home.url, system::VIEW, wry::webview_version().unwrap_or_default())),
            "close" => {
                let front = |w: &Window| w.is_focused().then(|| w.id());
                let id = self.outside.as_ref().and_then(|o| front(&o.window)).or_else(|| self.panes.open.borrow().iter().find_map(|p| front(&p.window))).or(self.main.as_ref().map(|m| m.window.id()));
                if let Some(id) = id {
                    self.window(id, WindowEvent::CloseRequested);
                }
            }
            "reload" => { if let Some(m) = &self.main { let _ = m.view.reload(); } }
            "tools" => { if let Some(m) = &self.main { m.view.open_devtools() } }
            "zoom-in" | "zoom-out" | "zoom-reset" => {
                let file = self.data.join("zoom");
                let now = std::fs::read_to_string(&file).ok().and_then(|z| z.trim().parse::<f64>().ok()).unwrap_or(1.0);
                let next = match id { "zoom-in" => now * 1.2, "zoom-out" => now / 1.2, _ => 1.0 }.clamp(0.4, 4.0);
                if let Some(m) = &self.main {
                    let _ = m.view.zoom(next);
                }
                self.to.send(Go::Zoom(next));
            }
            _ => {}
        }
    }

    fn news(&mut self, n: News) {
        let w = words();
        let with = |s: &str, v: &str| s.replace("{v}", v).replace("{now}", updates::VERSION);
        match n {
            News::Ready(v) => {
                if system::ask(self.parent(), &with(w.ready, &v), w.ready_why, w.restart, w.later) {
                    self.install();
                }
            }
            News::Available(r) => {
                if system::ask(self.parent(), &with(w.available, &r.version), &with(w.available_why, &r.version), w.download, w.later) {
                    system::open(&r.download);
                }
            }
            News::Asked(answer) => {
                let s = answer.unwrap_or_default();
                match s["state"].as_str() {
                    Some("ready") => self.news(News::Ready(s["latest"].as_str().unwrap_or_default().into())),
                    Some("available") => { if let Some(r) = self.updates.available() { self.news(News::Available(r)) } }
                    Some("downloading") => system::tell(self.parent(), "Storm Central", w.downloading),
                    Some("store") => system::tell(self.parent(), "Storm Central", w.store),
                    Some("error") => system::tell(self.parent(), w.no_check, w.no_check_why),
                    _ => system::tell(self.parent(), w.up_to_date, updates::VERSION),
                }
            }
        }
    }

    /// Restarts into the downloaded version; on a Mac, opens the download.
    fn install(&mut self) -> bool {
        if self.updates.how == How::Tells {
            return self.updates.available().map(|r| system::open(&r.download)).is_some();
        }
        let Some(file) = self.updates.ready() else { return false };
        if self.stays_on_air() {
            return false;
        }
        match system::run_installer(&file, true) {
            Ok(()) => {
                self.log.say("updates: installing");
                self.updates.how = How::Not;
                self.quitting = true;
                true
            }
            Err(e) => {
                self.log.say(&format!("updates: the installer didn't start: {e}"));
                false
            }
        }
    }

    /// Someone is on air and wants to stay there: the picture would go with the app, and viewers see it.
    fn stays_on_air(&self) -> bool {
        let w = words();
        self.panes.on_air() && !system::ask(self.parent(), w.air, w.air_all, w.end_air, w.stay)
    }

    fn quit(&mut self) {
        if !self.stays_on_air() {
            self.quitting = true;
        }
    }

    fn end(&mut self) {
        // One that was put off goes in as the app quits.
        if self.updates.how == How::Installs {
            if let Some(file) = self.updates.ready() {
                let _ = system::run_installer(&file, false);
            }
        }
        self.panes.write_places();
        self.panes.open.borrow_mut().clear();
        self.outside = None;
        self.close_main();
        self.tray = None;
        self.log.say("quit");
    }
}

