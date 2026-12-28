//! Windows the page opens for itself: Professional mode's panels on other monitors, and Broadcast mode's picture. Every other
//! window.open is a link: the app's own opens in the main window, others in the person's browser.
use crate::{Go, Proxy, system::{self, Seen}};
use std::{cell::{Cell, RefCell}, path::PathBuf, rc::Rc};
use storm_core::{address::{Home, popout_key}, bridge, files::{Log, write_whole}, pages, places::{self, Rect, Saved}};
use tao::{dpi::{LogicalSize, PhysicalPosition, PhysicalSize}, event_loop::EventLoopWindowTarget, window::{Window, WindowBuilder, WindowId}};
use wry::{NewWindowFeatures, NewWindowResponse, WebView, WebViewBuilder};

/// A window's place and the file it's kept in.
pub struct Place {
    file: PathBuf,
    now: Cell<Option<Saved>>,
    written: Cell<Option<Saved>>,
}

pub fn rect_of(w: &Window) -> Option<Rect> {
    let (at, size) = (w.outer_position().ok()?, w.inner_size());
    let k = if system::IN_POINTS { w.scale_factor() } else { 1.0 };
    let by = |n: f64| (n / k).round() as i32;
    Some(Rect { x: by(at.x.into()), y: by(at.y.into()), width: by(size.width.into()), height: by(size.height.into()) })
}

impl Place {
    pub fn new(file: PathBuf) -> Place {
        Place { file, now: Cell::new(None), written: Cell::new(None) }
    }
    pub fn read(&self) -> Option<Saved> {
        places::read(&std::fs::read_to_string(&self.file).ok()?, &system::monitors(), system::IN_POINTS)
    }
    /// After every move: the place it has when it isn't filling the screen.
    pub fn note(&self, w: &Window) {
        if !w.is_visible() || w.is_minimized() || w.fullscreen().is_some() {
            return;
        }
        let maximized = w.is_maximized();
        let rect = if maximized { self.now.get().or(self.read()).map(|s| s.rect).or(rect_of(w)) } else { rect_of(w) };
        self.now.set(rect.map(|rect| Saved { rect, maximized }));
    }
    pub fn write(&self, w: &Window) {
        self.note(w);
        let Some(s) = self.now.get().filter(|s| self.written.get() != Some(*s)) else { return };
        if write_whole(&self.file, places::write(s, w.scale_factor(), system::IN_POINTS).as_bytes()).is_ok() {
            self.written.set(Some(s));
        }
    }
}

/// A builder with the place in the system's own units.
pub fn placed(b: WindowBuilder, r: Rect) -> WindowBuilder {
    if system::IN_POINTS {
        b.with_position(tao::dpi::LogicalPosition::new(r.x, r.y)).with_inner_size(LogicalSize::new(r.width, r.height))
    } else {
        b.with_position(PhysicalPosition::new(r.x, r.y)).with_inner_size(PhysicalSize::new(r.width.max(1) as u32, r.height.max(1) as u32))
    }
}

pub struct Pane {
    pub picture: bool,
    pub place: Place,
    pub view: WebView,
    pub window: Window,
}

pub struct Panes {
    pub home: Home,
    pub data: PathBuf,
    pub log: Log,
    pub to: Proxy,
    pub target: EventLoopWindowTarget<Go>,
    /// Where the main window is: a pop-out takes another monitor.
    pub main_at: Cell<Option<Rect>>,
    pub open: RefCell<Vec<Pane>>,
}

impl Panes {
    /// The answer to window.open, from any of the app's pages.
    pub fn asked(self: &Rc<Self>, url: String, features: NewWindowFeatures) -> NewWindowResponse {
        let Some(key) = popout_key(&self.home, &url) else {
            if self.home.has(&url) {
                self.to.send(Go::LoadMain(url));
            } else {
                self.to.send(Go::Browser(url));
            }
            return NewWindowResponse::Deny;
        };
        match self.build(&key, features) {
            Ok(r) => {
                self.log.say(&format!("pop-out opened: {key}"));
                r
            }
            Err(e) => {
                self.log.say(&format!("pop-out {key} couldn't be opened: {e}"));
                NewWindowResponse::Deny
            }
        }
    }

    fn build(self: &Rc<Self>, key: &str, features: NewWindowFeatures) -> Result<NewWindowResponse, Box<dyn std::error::Error>> {
        let picture = key == "picture";
        let tall = features.size.is_some_and(|s| s.height > s.width);
        let file = if picture { if tall { "picture-tall" } else { "picture-wide" } } else { key };
        let place = Place::new(self.data.join(format!("popout-{file}.json")));
        let monitors = system::monitors();
        let home = self.main_at.get().map_or(0, |r| places::monitor_of(r, &monitors));
        let saved = place.read().and_then(|s| if picture { places::picture_again(s, tall) } else { Some(s) });
        let first = || if picture { places::picture(tall, home, &monitors).map(|rect| Saved { rect, maximized: false }) } else { places::popout(home, &monitors, system::IN_POINTS) };
        let at = saved.or_else(first);
        let mut b = WindowBuilder::new().with_title("Storm Central").with_min_inner_size(LogicalSize::new(320, 240)).with_background_color(pages::PAGE).with_window_icon(system::window_icon());
        if let Some(s) = at {
            b = placed(b, s.rect);
        }
        let window = b.build(&self.target)?;
        let (id, token) = (window.id(), crate::token());
        let (me, to, home, named) = (self.clone(), self.to.clone(), self.home.clone(), self.to.clone());
        let builder = WebViewBuilder::new()
            .with_background_color(pages::PAGE)
            .with_background_throttling(wry::BackgroundThrottlingPolicy::Disabled)
            .with_devtools(true)
            .with_hotkeys_zoom(true)
            .with_initialization_script_for_main_only(bridge::pane_script(&token), true)
            .with_document_title_changed_handler(move |t| named.send(Go::Title(id, t)))
            .with_ipc_handler(move |m| {
                if let Some(ask) = bridge::hear_pane(m.body(), &m.uri().to_string(), &token, &home) {
                    to.send(Go::Pane(id, ask));
                }
            })
            .with_navigation_handler(self.navigation())
            .with_new_window_req_handler(move |url, features| me.asked(url, features));
        let view = system::build_popout(builder, &window, features.opener)?;
        let (to, home) = (self.to.clone(), self.home.clone());
        system::dress(&view, &home, Rc::new(move |seen| match seen {
            Seen::FullScreen(on) => to.send(Go::FullScreen(id, on)),
            Seen::Closed => to.send(Go::Pane(id, bridge::PaneAsk::Close)),
            Seen::Gone { .. } => to.send(Go::PaneGone(id)),
            _ => {}
        }));
        if at.is_some_and(|s| s.maximized) {
            window.set_maximized(true);
        }
        let answer = system::popout_answer(&view);
        self.open.borrow_mut().push(Pane { picture, place, view, window });
        Ok(answer)
    }

    /// Pages of the app stay in its windows; a link to anywhere else opens in the browser.
    pub fn navigation(self: &Rc<Self>) -> impl Fn(String) -> bool + 'static {
        let me = self.clone();
        move |url| {
            if me.home.has(&url) || system::is_own_page(&url) || system::is_frame(&url) {
                return true;
            }
            me.to.send(Go::Browser(url));
            false
        }
    }

    pub fn with<T>(&self, id: WindowId, f: impl FnOnce(&Pane) -> T) -> Option<T> {
        self.open.borrow().iter().find(|p| p.window.id() == id).map(f)
    }

    pub fn close(&self, id: WindowId) {
        let gone: Vec<Pane> = { let mut all = self.open.borrow_mut(); let (go, stay) = all.drain(..).partition(|p| p.window.id() == id); *all = stay; go };
        for p in gone {
            p.place.write(&p.window);
            // The web view first: its window is what it draws in.
            drop(p.view);
        }
    }

    /// Panels go and come with the workspace that drives them. The picture on air stays.
    pub fn show_panels(&self, on: bool) {
        self.open.borrow().iter().filter(|p| !p.picture).for_each(|p| p.window.set_visible(on));
    }
    pub fn close_panels(&self) {
        let ids: Vec<_> = self.open.borrow().iter().filter(|p| !p.picture).map(|p| p.window.id()).collect();
        ids.into_iter().for_each(|id| self.close(id));
    }
    pub fn on_air(&self) -> bool {
        self.open.borrow().iter().any(|p| p.picture)
    }
    pub fn write_places(&self) {
        self.open.borrow().iter().for_each(|p| p.place.write(&p.window));
    }
}
