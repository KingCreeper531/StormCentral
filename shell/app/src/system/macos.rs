//! macOS: WKWebView, the engine Safari has. What it leaves out for an app of one's own is added here: failures of a page,
//! `confirm`, the place, notifications, the menu bar and the Dock.
use super::Seen;
use crate::{Proxy, outside::OutsideGo, updates::How, words::{is_spanish, words}};
use block2::{Block, RcBlock};
use objc2::{AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, ffi::{class_addMethod, class_replaceMethod}, msg_send, rc::Retained, runtime::{AnyClass, AnyObject, Bool, Imp, NSObject, ProtocolObject, Sel}, sel};
use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn, NSAlertStyle, NSApplication, NSScreen, NSWorkspace};
use objc2_core_location::{CLLocation, CLLocationManager, CLLocationManagerDelegate, kCLLocationAccuracyHundredMeters};
use objc2_foundation::{NSActivityOptions, NSArray, NSError, NSLocale, NSObjectProtocol, NSProcessInfo, NSString, NSURL, ns_string};
use objc2_service_management::{SMAppService, SMAppServiceStatus};
use objc2_user_notifications::{UNAuthorizationOptions, UNMutableNotificationContent, UNNotification, UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse, UNNotificationSound, UNUserNotificationCenter, UNUserNotificationCenterDelegate};
use objc2_web_kit::{WKContentRuleList, WKContentRuleListStore, WKFrameInfo, WKUserContentController, WKWebView};
use std::{cell::RefCell, collections::HashMap, path::{Path, PathBuf}, process::Command, rc::Rc, sync::{Arc, Mutex}};
use storm_core::{address::Home, bridge::Note, files::Log, places::{Monitor, Rect}};
use tao::window::{Icon, Window};
use tray_icon::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu, accelerator::{Accelerator, Code, Modifiers}};
use wry::{NewWindowOpener, NewWindowResponse, WebView, WebViewBuilder, WebViewBuilderExtMacos, WebViewExtMacOS};

pub const PLATFORM: &str = "darwin";
pub const VIEW: &str = "WebKit";
pub const IN_POINTS: bool = true;
/// The web view has nobody to ask where it is.
pub const SEES_PLACE: bool = true;
pub const TOOLTIP: usize = 200;
pub const TRAY_ICON: &[u8] = include_bytes!("../../../../desktop/assets/trayTemplate@2x.png");
type Made = Result<WebView, Box<dyn std::error::Error>>;

fn main_thread() -> MainThreadMarker {
    MainThreadMarker::new().expect("the event loop's thread")
}
fn library() -> PathBuf {
    PathBuf::from(std::env::var_os("HOME").unwrap_or_default()).join("Library")
}
pub fn settings_dir() -> PathBuf {
    library().join("Application Support")
}
pub fn log_dir(data: &Path) -> PathBuf {
    if cfg!(feature = "tests") { data.join("logs") } else { library().join("Logs").join("StormCentral") }
}
/// The system keeps web views' data by the app's id (~/Library/WebKit).
pub fn web_dir(data: &Path) -> PathBuf {
    data.join("WebView")
}
pub fn download_dir(data: &Path) -> PathBuf {
    data.join("Update")
}
pub fn downloads() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("HOME")?).join("Downloads"))
}
pub fn language() -> String {
    NSLocale::preferredLanguages().firstObject().map(|l| l.to_string()).unwrap_or_default()
}
pub fn self_test() -> bool {
    true
}
pub fn before(_: &[String]) -> bool {
    false
}
pub fn works() {}
pub fn no_web_view() {}
pub fn let_others_forward() {}

pub fn prepare(_: &Log) {
    // Out of sight the system would let the app nap, and the page's clocks with it.
    let why = ns_string!("Watching for weather warnings");
    std::mem::forget(NSProcessInfo::processInfo().beginActivityWithOptions_reason(NSActivityOptions::UserInitiatedAllowingIdleSystemSleep, why));
    outside_rules();
}

/// macOS passes no words to an app it opens at login; it says so in the event that opened it.
pub fn opened_at_login() -> bool {
    const OPEN_APP: u32 = u32::from_be_bytes(*b"oapp");
    const DATA: u32 = u32::from_be_bytes(*b"prdt");
    const AT_LOGIN: u32 = u32::from_be_bytes(*b"lgit");
    unsafe {
        let Some(c) = AnyClass::get(c"NSAppleEventManager") else { return false };
        let m: Option<Retained<AnyObject>> = msg_send![c, sharedAppleEventManager];
        let Some(e): Option<Retained<AnyObject>> = m.and_then(|m| msg_send![&m, currentAppleEvent]) else { return false };
        let id: u32 = msg_send![&e, eventID];
        let p: Option<Retained<AnyObject>> = msg_send![&e, paramDescriptorForKeyword: DATA];
        id == OPEN_APP && p.is_some_and(|p| { let v: u32 = msg_send![&p, enumCodeValue]; v == AT_LOGIN })
    }
}
/// Ad-hoc signed, without an Apple Developer ID: it can say that there's a new version, not put it in place.
pub fn how_updates() -> How {
    How::Tells
}
pub fn run_installer(_: &Path, _: bool) -> Result<(), String> {
    Err("not on a Mac".into())
}
pub fn look_for_tray(_: bool, say: impl FnOnce(bool) + Send + 'static) {
    say(true);
}
pub fn follow_program(_: &Log) {}
pub fn tray_size() -> u32 {
    0
}
pub fn window_icon() -> Option<Icon> {
    None
}
/// The system asks for frames as well: the app has YouTube's in it (next.config.ts, frame-src), and nobody else's.
pub fn is_frame(url: &str) -> bool {
    let yes = ["https://www.youtube-nocookie.com/", "https://www.youtube.com/embed/"].iter().any(|s| url.starts_with(s));
    yes || (cfg!(feature = "tests") && url.ends_with("/frame"))
}

pub fn login_supported() -> bool {
    std::env::current_exe().is_ok_and(|e| e.to_string_lossy().contains(".app/Contents/MacOS/"))
}
pub fn opens_at_login() -> bool {
    unsafe { SMAppService::mainAppService().status() == SMAppServiceStatus::Enabled }
}
pub fn set_opens_at_login(on: bool) -> Result<(), String> {
    let s = unsafe { SMAppService::mainAppService() };
    let r = unsafe { if on { s.registerAndReturnError() } else { s.unregisterAndReturnError() } };
    r.map_err(|e| e.localizedDescription().to_string())
}

pub fn open(url: &str) {
    if let Some(u) = storm_core::address::for_browser(url).and_then(|u| NSURL::URLWithString(&NSString::from_str(&u))) {
        NSWorkspace::sharedWorkspace().openURL(&u);
    }
}
pub fn open_folder(dir: &Path) {
    let _ = Command::new("/usr/bin/open").arg(dir).spawn();
}

fn alert(title: &str, why: &str, buttons: &[&str]) -> bool {
    let a = NSAlert::new(main_thread());
    a.setMessageText(&NSString::from_str(title));
    a.setInformativeText(&NSString::from_str(why));
    a.setAlertStyle(NSAlertStyle::Informational);
    for b in buttons {
        a.addButtonWithTitle(&NSString::from_str(b));
    }
    #[allow(deprecated)]
    NSApplication::sharedApplication(main_thread()).activateIgnoringOtherApps(true);
    a.runModal() == NSAlertFirstButtonReturn
}
/// True for `yes`, the button on the right; Escape is `no` where the word is the system's own for it, and `no` has it here.
pub fn ask(_: Option<&Window>, title: &str, why: &str, yes: &str, no: &str) -> bool {
    #[cfg(feature = "tests")]
    if let Ok(a) = std::env::var("STORM_ASK") {
        println!("ASK {title} [{yes}]");
        return a == "yes";
    }
    // The first button is what Return presses: the harmless one.
    !alert(title, why, &[no, yes])
}
pub fn tell(_: Option<&Window>, title: &str, why: &str) {
    #[cfg(feature = "tests")]
    if std::env::var_os("STORM_ASK").is_some() {
        return println!("TELL {title}: {why}");
    }
    alert(title, why, &[words().ok]);
}

/// From the top left of the first screen, as windows are placed; the system counts from its bottom left.
pub fn monitors() -> Vec<Monitor> {
    let all = NSScreen::screens(main_thread());
    let height = all.firstObject().map_or(0.0, |s| s.frame().size.height);
    all.iter().map(|s| {
        let v = s.visibleFrame();
        let n = |f: f64| f.round() as i32;
        Monitor { area: Rect { x: n(v.origin.x), y: n(height - v.origin.y - v.size.height), width: n(v.size.width), height: n(v.size.height) }, scale: s.backingScaleFactor() }
    }).collect()
}

pub fn menu_bar(to: &Proxy) {
    let _ = to;
    let w = words();
    let es = is_spanish();
    let t = |en: &'static str, sp: &'static str| if es { sp } else { en };
    let cmd = |c: Code| Some(Accelerator::new(Modifiers::META, c));
    let item = |id: &str, text: &str, a: Option<Accelerator>| MenuItem::with_id(id, text, true, a);
    let build = || -> Result<Menu, tray_icon::menu::Error> {
        let window = Submenu::with_items(t("Window", "Ventana"), true, &[&P::minimize(Some(t("Minimize", "Minimizar"))), &P::maximize(Some("Zoom")), &P::separator(), &P::bring_all_to_front(Some(t("Bring All to Front", "Traer todo al frente")))])?;
        let help = Submenu::with_items(w.help, true, &[&item("notes", w.notes, None), &item("logs", w.logs, None), &item("licenses", w.licenses, None)])?;
        let m = Menu::with_items(&[
            &Submenu::with_items("Storm Central", true, &[
                &item("about", w.about, None), &item("check", w.check, None), &P::separator(), &P::services(Some(t("Services", "Servicios"))), &P::separator(),
                &P::hide(Some(t("Hide Storm Central", "Ocultar Storm Central"))), &P::hide_others(Some(t("Hide Others", "Ocultar otros"))), &P::show_all(Some(t("Show All", "Mostrar todo"))), &P::separator(),
                // Ours, so that someone on air is asked first.
                &item("quit", t("Quit Storm Central", "Salir de Storm Central"), cmd(Code::KeyQ)),
            ])?,
            &Submenu::with_items(t("File", "Archivo"), true, &[&item("close", t("Close Window", "Cerrar ventana"), cmd(Code::KeyW))])?,
            &Submenu::with_items(t("Edit", "Edición"), true, &[
                &P::undo(Some(t("Undo", "Deshacer"))), &P::redo(Some(t("Redo", "Rehacer"))), &P::separator(), &P::cut(Some(t("Cut", "Cortar"))), &P::copy(Some(t("Copy", "Copiar"))), &P::paste(Some(t("Paste", "Pegar"))),
                &P::paste_and_match_style(Some(t("Paste and Match Style", "Pegar con el mismo estilo"))), &P::delete(Some(t("Delete", "Eliminar"))), &P::select_all(Some(t("Select All", "Seleccionar todo"))),
            ])?,
            &Submenu::with_items(t("View", "Visualización"), true, &[
                &item("reload", t("Reload", "Recargar"), cmd(Code::KeyR)), &item("tools", t("Developer Tools", "Herramientas de desarrollo"), Some(Accelerator::new(Modifiers::META | Modifiers::ALT, Code::KeyI))), &P::separator(),
                &item("zoom-reset", t("Actual Size", "Tamaño real"), cmd(Code::Digit0)), &item("zoom-in", t("Zoom In", "Acercar"), cmd(Code::Equal)), &item("zoom-out", t("Zoom Out", "Alejar"), cmd(Code::Minus)), &P::separator(),
                &P::fullscreen(Some(t("Enter Full Screen", "Usar pantalla completa"))),
            ])?,
            &window,
            &help,
        ])?;
        m.init_for_nsapp();
        window.set_as_windows_menu_for_nsapp();
        help.set_as_help_menu_for_nsapp();
        std::mem::forget((window, help));
        Ok(m)
    };
    if let Ok(m) = build() {
        std::mem::forget(m);
    }
}

// ─── Notifications ───

type Say = Arc<Mutex<dyn Fn(u64, &'static str) + Send>>;

struct Clicks {
    say: Say,
}
define_class!(
    #[unsafe(super(NSObject))]
    #[name = "StormNoteDelegate"]
    #[ivars = Clicks]
    struct NoteDelegate;
    unsafe impl NSObjectProtocol for NoteDelegate {}
    unsafe impl UNUserNotificationCenterDelegate for NoteDelegate {
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &Block<dyn Fn(UNNotificationPresentationOptions)>) {
            // Also while the app is in front: its page doesn't show warnings a second time.
            done.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List | UNNotificationPresentationOptions::Sound,));
        }
        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(&self, _: &UNUserNotificationCenter, r: &UNNotificationResponse, done: &Block<dyn Fn()>) {
            let thread = r.notification().request().content().threadIdentifier().to_string();
            if let (Ok(id), Ok(say)) = (thread.parse(), self.ivars().say.lock()) {
                say(id, "click");
            }
            done.call(());
        }
    }
);

pub struct Notes {
    say: Say,
    log: Log,
    center: Option<(Retained<UNUserNotificationCenter>, Retained<NoteDelegate>)>,
    /// The system knows them by a name: the tag, so that a new one takes the old one's place.
    names: HashMap<u64, String>,
}

impl Notes {
    pub fn new(log: Log, say: impl Fn(u64, &'static str) + Send + 'static) -> Notes {
        let say: Say = Arc::new(Mutex::new(say));
        // Outside an .app the system ends a program that asks for its center.
        let center = login_supported().then(|| {
            let c = UNUserNotificationCenter::currentNotificationCenter();
            let d = NoteDelegate::alloc().set_ivars(Clicks { say: say.clone() });
            let d: Retained<NoteDelegate> = unsafe { msg_send![super(d), init] };
            c.setDelegate(Some(ProtocolObject::from_ref(&*d)));
            let l = log.clone();
            let done = RcBlock::new(move |ok: Bool, e: *mut NSError| {
                let why = unsafe { e.as_ref() }.map(|e| e.localizedDescription().to_string()).unwrap_or_default();
                l.say(&format!("notifications: {} {why}", if ok.as_bool() { "allowed" } else { "not allowed" }));
            });
            c.requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound, &done);
            (c, d)
        });
        Notes { say, log, center, names: HashMap::new() }
    }
    pub fn show(&mut self, n: &Note) -> bool {
        let Some((center, _)) = &self.center else { self.plain(n); return true };
        let c = UNMutableNotificationContent::new();
        c.setTitle(&NSString::from_str(&n.title));
        c.setBody(&NSString::from_str(&n.body));
        c.setThreadIdentifier(&NSString::from_str(&n.id.to_string()));
        if !n.silent {
            c.setSound(Some(&UNNotificationSound::defaultSound()));
        }
        let name = if n.tag.is_empty() { format!("storm-{}", n.id) } else { n.tag.clone() };
        let r = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(&name), &c, None);
        let (log, say, n2) = (self.log.clone(), self.say.clone(), n.clone());
        let done = RcBlock::new(move |e: *mut NSError| {
            let e = unsafe { e.as_ref() }.map(|e| e.localizedDescription().to_string());
            if let Some(e) = &e {
                // Refused, or the system won't have an app without Apple's signature: a warning is shown another way.
                log.say(&format!("notification failed: {e}"));
                script(&n2);
            }
            if let Ok(say) = say.lock() { say(n2.id, "show") }
        });
        center.addNotificationRequest_withCompletionHandler(&r, Some(&done));
        self.names.insert(n.id, name);
        true
    }
    fn plain(&self, n: &Note) {
        script(n);
        if let Ok(say) = self.say.lock() { say(n.id, "show") }
    }
    pub fn close(&mut self, id: u64) {
        let Some(name) = self.names.remove(&id) else {
            if let Ok(say) = self.say.lock() { say(id, "close") }
            return;
        };
        if let Some((c, _)) = &self.center {
            c.removeDeliveredNotificationsWithIdentifiers(&NSArray::from_retained_slice(&[NSString::from_str(&name)]));
        }
        if let Ok(say) = self.say.lock() { say(id, "close") }
    }
    pub fn own(&mut self, title: &str, body: &str) {
        self.show(&Note { id: 0, title: title.into(), body: body.into(), tag: "shell".into(), silent: true, stays: false });
    }
}

/// By the system's own scripts, which need nobody's signature. The words go in as arguments, never as part of the script.
fn script(n: &Note) {
    let code = if n.silent { "on run a\ndisplay notification (item 2 of a) with title (item 1 of a)\nend run" } else { "on run a\ndisplay notification (item 2 of a) with title (item 1 of a) sound name \"default\"\nend run" };
    let _ = Command::new("/usr/bin/osascript").args(["-e", code, "--", &n.title, &n.body]).spawn();
}

// ─── The place ───

type Found = Box<dyn FnOnce(Option<serde_json::Value>) + Send>;
struct Looking {
    say: RefCell<Vec<Found>>,
}
define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "StormPlaceDelegate"]
    #[ivars = Looking]
    struct PlaceDelegate;
    unsafe impl NSObjectProtocol for PlaceDelegate {}
    unsafe impl CLLocationManagerDelegate for PlaceDelegate {
        #[unsafe(method(locationManager:didUpdateLocations:))]
        fn found(&self, _: &CLLocationManager, all: &NSArray<CLLocation>) {
            let Some(l) = all.lastObject() else { return };
            let (c, near) = unsafe { (l.coordinate(), l.horizontalAccuracy()) };
            let at = unsafe { l.timestamp() }.timeIntervalSince1970() * 1000.0;
            self.answer(Some(serde_json::json!({ "coords": { "latitude": c.latitude, "longitude": c.longitude, "accuracy": near }, "timestamp": at })));
        }
        #[unsafe(method(locationManager:didFailWithError:))]
        fn failed(&self, _: &CLLocationManager, _: &NSError) {
            self.answer(None);
        }
        #[unsafe(method(locationManagerDidChangeAuthorization:))]
        fn changed(&self, m: &CLLocationManager) {
            if !self.ivars().say.borrow().is_empty() {
                unsafe { m.requestLocation() };
            }
        }
    }
);
impl PlaceDelegate {
    fn answer(&self, v: Option<serde_json::Value>) {
        let all: Vec<Found> = self.ivars().say.borrow_mut().drain(..).collect();
        all.into_iter().for_each(|f| f(v.clone()));
    }
}
thread_local! {
    static PLACE: RefCell<Option<(Retained<CLLocationManager>, Retained<PlaceDelegate>)>> = const { RefCell::new(None) };
    static VIEWS: RefCell<HashMap<usize, Rc<dyn Fn(Seen)>>> = RefCell::new(HashMap::new());
    static RULES: RefCell<Option<Retained<WKContentRuleList>>> = const { RefCell::new(None) };
}
pub fn place(say: impl FnOnce(Option<serde_json::Value>) + Send + 'static) {
    PLACE.with(|p| {
        let mut p = p.borrow_mut();
        let (m, d) = p.get_or_insert_with(|| unsafe {
            let m = CLLocationManager::new();
            let d = PlaceDelegate::alloc(main_thread()).set_ivars(Looking { say: RefCell::new(vec![]) });
            let d: Retained<PlaceDelegate> = msg_send![super(d), init];
            m.setDelegate(Some(ProtocolObject::from_ref(&*d)));
            m.setDesiredAccuracy(kCLLocationAccuracyHundredMeters);
            (m, d)
        });
        d.ivars().say.borrow_mut().push(Box::new(say));
        unsafe {
            // Asks the person the first time, and then says that it changed.
            m.requestWhenInUseAuthorization();
            m.requestLocation();
        }
    });
}

// ─── The web view ───

pub fn build_main(b: WebViewBuilder, w: &Window) -> Made {
    Ok(b.with_accept_first_mouse(true).build(w)?)
}
pub fn build_popout(b: WebViewBuilder, w: &Window, o: NewWindowOpener) -> Made {
    // The system hands over the opener's scripts and messages as well, and with them its bridge: this window gets its own.
    unsafe { o.target_configuration.setUserContentController(&WKUserContentController::new(main_thread())) };
    Ok(b.with_webview_configuration(o.target_configuration).with_accept_first_mouse(true).build(w)?)
}
pub fn build_child(b: WebViewBuilder, w: &Window) -> Made {
    Ok(b.build_as_child(w)?)
}
pub fn build_outside(b: WebViewBuilder, w: &Window) -> Made {
    let v = b.build_as_child(w)?;
    RULES.with(|r| if let Some(r) = &*r.borrow() { unsafe { v.manager().addContentRuleList(r) } });
    Ok(v)
}
pub fn rest(_: &WebView, _: bool) {}
pub fn is_audible(_: &WebView) -> bool { false }
pub fn popout_answer(v: &WebView) -> NewWindowResponse {
    let web = v.webview();
    NewWindowResponse::Create { webview: web.into_super() }
}

/// What an outside page may not load: nothing without https, and nothing of this Mac or the home network. The system takes
/// rules, and applies them where no code of the page's can get around them.
fn outside_rules() {
    let block = |f: &str| serde_json::json!({ "trigger": { "url-filter": f }, "action": { "type": "block" } });
    let host = r"^(https|wss)://";
    let rules: Vec<_> = [r"^http://", r"^ws://", r"^file:"].iter().map(|f| f.to_string())
        .chain([r"127\.", r"10\.", r"192\.168\.", r"169\.254\.", r"0\.", r"172\.1[6-9]\.", r"172\.2[0-9]\.", r"172\.3[01]\.", r"\[", r"localhost[:/]", r"[^/]*\.localhost[:/]", r"[^/]*\.local[:/]", r"[^/]*\.internal[:/]", r"[^/]*\.lan[:/]", r"[^/]*\.home[:/]", r"[^/.]*[:/]"].iter().map(|h| format!("{host}{h}")))
        .map(|f| block(&f)).collect();
    let text = NSString::from_str(&serde_json::Value::from(rules).to_string());
    unsafe {
        let Some(store) = WKContentRuleListStore::defaultStore(main_thread()) else { return };
        let done = RcBlock::new(|l: *mut WKContentRuleList, _: *mut NSError| {
            if let Some(l) = Retained::retain(l) { RULES.with(|r| *r.borrow_mut() = Some(l)) }
        });
        store.compileContentRuleListForIdentifier_encodedContentRuleList_completionHandler(Some(ns_string!("storm-outside")), Some(&text), Some(&done));
    }
}

fn hear(view: *const WKWebView, seen: Seen) {
    if let Some(say) = VIEWS.with(|v| v.borrow().get(&(view as usize)).cloned()) {
        say(seen);
    }
}
fn failed(view: &WKWebView, e: &NSError) {
    // -999: replaced by another; 102: it became a download or was stopped by the shell.
    if e.code() == -999 || e.code() == 102 {
        return;
    }
    let url: Option<Retained<NSObject>> = e.userInfo().objectForKey(ns_string!("NSErrorFailingURLStringKey")).and_then(|u| u.downcast().ok());
    let url = url.and_then(|u| u.downcast::<NSString>().ok()).map(|u| u.to_string()).unwrap_or_default();
    hear(view, Seen::Failed { url, why: e.localizedDescription().to_string() });
}
extern "C-unwind" fn did_fail(_: &AnyObject, _: Sel, view: &WKWebView, _: *mut AnyObject, e: &NSError) {
    failed(view, e);
}
extern "C-unwind" fn did_end(_: &AnyObject, _: Sel, view: &WKWebView) {
    hear(view, Seen::Gone { all: false, why: "the page's process".into() });
}
extern "C-unwind" fn did_close(_: &AnyObject, _: Sel, view: &WKWebView) {
    hear(view, Seen::Closed);
}
extern "C-unwind" fn on_alert(_: &AnyObject, _: Sel, _: &WKWebView, text: &NSString, _: &WKFrameInfo, done: &Block<dyn Fn()>) {
    alert("Storm Central", &text.to_string(), &[words().ok]);
    done.call(());
}
extern "C-unwind" fn on_confirm(_: &AnyObject, _: Sel, _: &WKWebView, text: &NSString, _: &WKFrameInfo, done: &Block<dyn Fn(Bool)>) {
    done.call((Bool::new(alert("Storm Central", &text.to_string(), &[words().ok, words().cancel])),));
}

/// wry's delegates answer some of what the system asks; the rest is added to them, once for all views.
fn teach(v: &WKWebView) {
    unsafe {
        let nav: Option<Retained<AnyObject>> = msg_send![v, navigationDelegate];
        let ui: Option<Retained<AnyObject>> = msg_send![v, UIDelegate];
        if let Some(d) = &nav {
            let c = d.class() as *const AnyClass as *mut AnyClass;
            let f: extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, *mut AnyObject, &NSError) = did_fail;
            let f: Imp = std::mem::transmute(f);
            class_addMethod(c, sel!(webView:didFailProvisionalNavigation:withError:), f, c"v@:@@@".as_ptr());
            class_addMethod(c, sel!(webView:didFailNavigation:withError:), f, c"v@:@@@".as_ptr());
        }
        if let Some(d) = &nav {
            let c = d.class() as *const AnyClass as *mut AnyClass;
            let f: extern "C-unwind" fn(&AnyObject, Sel, &WKWebView) = did_end;
            class_replaceMethod(c, sel!(webViewWebContentProcessDidTerminate:), std::mem::transmute::<_, Imp>(f), c"v@:@".as_ptr());
        }
        if let Some(d) = &ui {
            let c = d.class() as *const AnyClass as *mut AnyClass;
            let f: extern "C-unwind" fn(&AnyObject, Sel, &WKWebView) = did_close;
            class_addMethod(c, sel!(webViewDidClose:), std::mem::transmute::<_, Imp>(f), c"v@:@".as_ptr());
            let f: extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &NSString, &WKFrameInfo, &Block<dyn Fn()>) = on_alert;
            class_addMethod(c, sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:), std::mem::transmute::<_, Imp>(f), c"v@:@@@@?".as_ptr());
            let f: extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &NSString, &WKFrameInfo, &Block<dyn Fn(Bool)>) = on_confirm;
            class_addMethod(c, sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:), std::mem::transmute::<_, Imp>(f), c"v@:@@@@?".as_ptr());
        }
        // The system looks once what a delegate can do, when it's set.
        let none: Option<&AnyObject> = None;
        let () = msg_send![v, setNavigationDelegate: none];
        let () = msg_send![v, setNavigationDelegate: nav.as_deref()];
        let () = msg_send![v, setUIDelegate: none];
        let () = msg_send![v, setUIDelegate: ui.as_deref()];
    }
}
fn known(v: &WebView, say: Rc<dyn Fn(Seen)>) {
    let web = v.webview();
    let web: &WKWebView = &web;
    teach(web);
    VIEWS.with(|all| all.borrow_mut().insert(web as *const _ as usize, say));
}
pub fn dress(v: &WebView, _: &Home, say: Rc<dyn Fn(Seen)>) {
    known(v, say);
}
pub fn dress_outside(v: &WebView, say: Rc<dyn Fn(OutsideGo)>) {
    known(v, Rc::new(move |s| if let Seen::Failed { why, .. } | Seen::Gone { why, .. } = s { say(OutsideGo::Failed(why)) }));
}
