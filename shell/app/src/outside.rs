//! The window with another site's page: the page, and above it a bar of ours with its address, a way back and a button for the
//! person's own browser. The page gets nothing of the app: no bridge, a store of its own that's gone when the window closes,
//! no permissions and no downloads, https only, and no way to this computer or the home network, where the app's own server
//! can answer. The bar is a page without scripts; its buttons are links that are caught here.
use crate::{Go, Proxy, system};
use std::{cell::RefCell, rc::Rc};
use storm_core::{address::{self, OutsideRequest}, files::Log, pages, places::{self, Rect}};
use tao::{dpi::{LogicalPosition, LogicalSize}, event_loop::EventLoopWindowTarget, window::{Window, WindowBuilder}};
use wry::{NewWindowResponse, PageLoadEvent, Rect as ViewRect, WebView, WebViewBuilder};

#[derive(Clone, Debug)]
pub enum OutsideGo {
    /// One of the bar's buttons.
    Pressed(String),
    /// A link that wanted a window of its own.
    Load(String),
    Came(String),
    Failed(String),
}

struct Now {
    asked: OutsideRequest,
    /// The page on screen; none while the first one is on its way.
    at: Option<String>,
    failed: bool,
}

pub struct Outside {
    pub window: Window,
    bar: WebView,
    page: WebView,
    now: RefCell<Now>,
    log: Log,
}

fn all_of(w: &Window) -> LogicalSize<f64> {
    w.inner_size().to_logical(w.scale_factor())
}

fn below_bar(w: &Window) -> ViewRect {
    let s = all_of(w);
    let top = f64::from(pages::BAR_HEIGHT);
    ViewRect { position: LogicalPosition::new(0.0, top).into(), size: LogicalSize::new(s.width, (s.height - top).max(0.0)).into() }
}

impl Outside {
    pub fn open(asked: OutsideRequest, beside: Option<Rect>, target: &EventLoopWindowTarget<Go>, to: &Proxy, log: &Log) -> Result<Outside, Box<dyn std::error::Error>> {
        let monitors = system::monitors();
        let mut b = WindowBuilder::new().with_title("Storm Central").with_min_inner_size(LogicalSize::new(360, 320)).with_background_color(pages::back_color(asked.bar.as_deref())).with_window_icon(system::window_icon());
        if let Some(m) = monitors.get(beside.map_or(0, |r| places::monitor_of(r, &monitors))) {
            b = crate::panes::placed(b, places::reading(m, 860, system::IN_POINTS));
        }
        let window = b.build(target)?;
        let size = all_of(&window);
        let pressed = to.clone();
        let bar = WebViewBuilder::new()
            .with_bounds(ViewRect { position: LogicalPosition::new(0, 0).into(), size: size.into() })
            .with_background_color(pages::back_color(asked.bar.as_deref()))
            .with_incognito(true)
            .with_navigation_handler(move |url| {
                if let Some(what) = url.strip_prefix(pages::ACTION) {
                    pressed.send(Go::Outside(OutsideGo::Pressed(what.to_string())));
                    return false;
                }
                system::is_own_page(&url)
            })
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_download_started_handler(|_, _| false)
            .with_on_page_load_handler({ let to = to.clone(); move |e, _| if matches!(e, PageLoadEvent::Finished) { to.send(Go::OutsideBar) } })
            .with_html(pages::bar(&asked));
        let bar = system::build_child(bar, &window)?;
        let (new, went) = (to.clone(), to.clone());
        let page = WebViewBuilder::new()
            .with_bounds(below_bar(&window))
            .with_visible(false)
            .with_incognito(true)
            .with_autoplay(false)
            .with_hotkeys_zoom(true)
            .with_permission_handler(|_| wry::PermissionResponse::Deny)
            // Also mailto:, app links and the like: they would leave the window.
            .with_navigation_handler(|url| address::outside_may_load(&url) || url == "about:blank")
            .with_new_window_req_handler(move |url, features| {
                // A link that wants a new tab opens here. Pop-up windows don't.
                if let Some(url) = address::outside(&url).filter(|_| features.size.is_none()) {
                    new.send(Go::Outside(OutsideGo::Load(url)));
                }
                NewWindowResponse::Deny
            })
            .with_download_started_handler(|_, _| false)
            .with_on_page_load_handler(move |e, url| if matches!(e, PageLoadEvent::Started) { went.send(Go::Outside(OutsideGo::Came(url))) });
        let page = system::build_outside(page, &window)?;
        let failed = to.clone();
        system::dress_outside(&page, Rc::new(move |why| failed.send(Go::Outside(OutsideGo::Failed(why)))));
        let o = Outside { window, bar, page, now: RefCell::new(Now { asked, at: None, failed: false }), log: log.clone() };
        o.load();
        Ok(o)
    }

    /// Another page in the window that's already there.
    pub fn go(&self, asked: OutsideRequest) {
        let new_look = { let now = self.now.borrow(); (&asked.bar, asked.spanish) != (&now.asked.bar, now.asked.spanish) };
        if new_look {
            let _ = self.bar.load_html(&pages::bar(&asked));
        }
        self.now.borrow_mut().asked = asked;
        self.load();
        self.window.set_visible(true);
        self.window.set_focus();
    }

    fn load(&self) {
        let url = {
            let mut now = self.now.borrow_mut();
            now.failed = false;
            now.at = None;
            now.asked.url.clone()
        };
        self.show();
        let _ = self.page.load_url(&url);
    }

    pub fn show(&self) {
        let now = self.now.borrow();
        let at = now.at.as_ref().filter(|_| !now.failed).unwrap_or(&now.asked.url);
        if let Some((host, _)) = address::parts(at) {
            self.window.set_title(&format!("{host} - Storm Central"));
        }
        let _ = self.bar.evaluate_script(&pages::bar_state(at, self.page.can_go_back().unwrap_or(false), now.failed, now.asked.spanish));
    }

    pub fn fit(&self) {
        let _ = self.bar.set_bounds(ViewRect { position: LogicalPosition::new(0, 0).into(), size: all_of(&self.window).into() });
        let _ = self.page.set_bounds(below_bar(&self.window));
    }

    /// True when the window is to close.
    pub fn hear(&self, go: OutsideGo) -> bool {
        match go {
            OutsideGo::Pressed(what) => match what.as_str() {
                "close" => return true,
                "back" => { let _ = self.page.go_back(); }
                "again" => self.load(),
                "browser" => {
                    let now = self.now.borrow();
                    if let Some(url) = address::outside(now.at.as_ref().unwrap_or(&now.asked.url)) {
                        system::open(&url);
                    }
                }
                _ => {}
            },
            OutsideGo::Load(url) => {
                self.now.borrow_mut().asked.url = url;
                self.load();
            }
            OutsideGo::Came(url) => {
                if address::outside(&url).is_some() {
                    { let mut now = self.now.borrow_mut(); now.at = Some(url); now.failed = false; }
                    let _ = self.page.set_visible(true);
                    self.show();
                }
            }
            OutsideGo::Failed(why) => {
                self.log.say(&format!("outside page failed: {why}"));
                self.now.borrow_mut().failed = true;
                let _ = self.page.set_visible(false);
                self.show();
            }
        }
        false
    }
}
