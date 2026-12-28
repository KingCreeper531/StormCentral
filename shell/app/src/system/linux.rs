//! For working on the app on a Linux computer. People there have the Electron app.
use super::Seen;
use crate::{Proxy, outside::OutsideGo, updates::How};
use std::{path::{Path, PathBuf}, process::Command, rc::Rc};
use storm_core::{address::Home, bridge::Note, files::Log, places::{Monitor, Rect}};
use tao::{platform::unix::WindowExtUnix, window::{Icon, Window}};
use webkit2gtk::WebViewExt;
use wry::{NewWindowOpener, NewWindowResponse, WebView, WebViewBuilder, WebViewBuilderExtUnix, WebViewExtUnix};

pub const PLATFORM: &str = "linux";
pub const VIEW: &str = "WebKitGTK";
pub const IN_POINTS: bool = false;
pub const SEES_PLACE: bool = false;
pub const TOOLTIP: usize = 200;
pub const TRAY_ICON: &[u8] = include_bytes!("../../../../desktop/assets/icon.png");
type Made = Result<WebView, Box<dyn std::error::Error>>;

pub fn settings_dir() -> PathBuf {
    std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join(".config"))
}
pub fn log_dir(data: &Path) -> PathBuf { data.join("logs") }
pub fn web_dir(data: &Path) -> PathBuf { data.join("WebView") }
pub fn download_dir(data: &Path) -> PathBuf { data.join("update") }
pub fn downloads() -> Option<PathBuf> { None }
pub fn language() -> String { std::env::var("LC_ALL").or(std::env::var("LANG")).unwrap_or_default() }
pub fn self_test() -> bool { true }
pub fn before(_: &[String]) -> bool { false }
pub fn prepare(_: &Log) {}
pub fn no_web_view() {}
pub fn works() {}
pub fn let_others_forward() {}
pub fn opened_at_login() -> bool { false }
pub fn how_updates() -> How { How::Not }
pub fn menu_bar(_: &Proxy) {}
pub fn look_for_tray(_: bool, say: impl FnOnce(bool) + Send + 'static) { say(std::env::var_os("STORM_TRAY").is_some()) }
pub fn follow_program(_: &Log) {}
pub fn tray_size() -> u32 { 32 }
pub fn window_icon() -> Option<Icon> { None }
/// WebKitGTK asks for frames as well.
pub fn is_frame(url: &str) -> bool { url.ends_with("/frame") }
pub fn login_supported() -> bool { false }
pub fn opens_at_login() -> bool { false }
pub fn set_opens_at_login(_: bool) -> Result<(), String> { Ok(()) }
pub fn place(say: impl FnOnce(Option<serde_json::Value>) + Send + 'static) { say(None) }
pub fn open(url: &str) { let _ = Command::new("xdg-open").arg(url).spawn(); }
pub fn open_folder(dir: &Path) { let _ = Command::new("xdg-open").arg(dir).spawn(); }
pub fn run_installer(_: &Path, _: bool) -> Result<(), String> { Err("not here".into()) }
pub fn tell(_: Option<&Window>, title: &str, why: &str) { println!("TELL {title}: {why}"); }
/// Answered by STORM_ASK=yes for tests.
pub fn ask(_: Option<&Window>, title: &str, _: &str, yes: &str, _: &str) -> bool {
    println!("ASK {title} [{yes}]");
    std::env::var("STORM_ASK").is_ok_and(|a| a == "yes")
}

pub fn monitors() -> Vec<Monitor> {
    use gtk::prelude::*;
    let Some(d) = gtk::gdk::Display::default() else { return vec![] };
    (0..d.n_monitors()).filter_map(|i| d.monitor(i)).map(|m| { let a = m.workarea(); Monitor { area: Rect { x: a.x(), y: a.y(), width: a.width(), height: a.height() }, scale: f64::from(m.scale_factor()) } }).collect()
}

pub struct Notes(Box<dyn Fn(u64, &'static str)>);
impl Notes {
    pub fn new(_: Log, say: impl Fn(u64, &'static str) + Send + 'static) -> Notes { Notes(Box::new(say)) }
    pub fn show(&mut self, n: &Note) -> bool { println!("NOTE {} {}: {} | {} | silent {} stays {}", n.id, n.tag, n.title, n.body, n.silent, n.stays); (self.0)(n.id, "show"); true }
    pub fn close(&mut self, id: u64) { println!("NOTE {id} closed"); (self.0)(id, "close") }
    pub fn own(&mut self, title: &str, body: &str) { println!("NOTE own: {title} | {body}") }
}

fn at(w: &Window) -> &gtk::Box { w.default_vbox().expect("a window with a box") }
pub fn build_main(b: WebViewBuilder, w: &Window) -> Made { Ok(b.build_gtk(at(w))?) }
pub fn build_popout(b: WebViewBuilder, w: &Window, o: NewWindowOpener) -> Made { Ok(b.with_related_view(o.webview).build_gtk(at(w))?) }
pub fn build_child(b: WebViewBuilder, w: &Window) -> Made { Ok(b.build_gtk(at(w))?) }
pub fn build_outside(b: WebViewBuilder, w: &Window) -> Made { Ok(b.build_gtk(at(w))?) }
pub fn rest(_: &WebView, _: bool) {}
pub fn is_audible(_: &WebView) -> bool { false }
pub fn popout_answer(v: &WebView) -> NewWindowResponse { NewWindowResponse::Create { webview: v.webview() } }

pub fn dress(v: &WebView, _: &Home, say: Rc<dyn Fn(Seen)>) {
    let failed = say.clone();
    v.webview().connect_load_failed(move |_, _, url, e| {
        if !e.matches(webkit2gtk::NetworkError::Cancelled) { failed(Seen::Failed { url: url.into(), why: e.message().into() }) }
        true
    });
    v.webview().connect_web_process_terminated(move |_, why| say(Seen::Gone { all: false, why: format!("{why:?}") }));
}
pub fn dress_outside(v: &WebView, say: Rc<dyn Fn(OutsideGo)>) {
    v.webview().connect_load_failed(move |_, _, _, e| { if !e.matches(webkit2gtk::NetworkError::Cancelled) { say(OutsideGo::Failed(e.message().into())) } true });
}
