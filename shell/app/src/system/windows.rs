//! Windows: WebView2, the engine Edge has.
use super::Seen;
use crate::{Proxy, outside::OutsideGo, updates::How, words::words};
use std::result::Result;
use std::{cell::RefCell, collections::HashMap, ffi::c_void, path::{Path, PathBuf}, process::Command, rc::Rc, sync::Arc};
use storm_core::{address::{self, Home}, bridge::Note, files::Log, pages, places::{Monitor, Rect}};
use tao::{platform::windows::{IconExtWindows, WindowExtWindows}, window::{Icon, Window}};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    Data::Xml::Dom::XmlDocument,
    Foundation::TypedEventHandler,
    UI::Notifications::{ToastDismissalReason, ToastDismissedEventArgs, ToastFailedEventArgs, ToastNotification, ToastNotificationManager, ToastNotifier},
    Win32::{
        Foundation::{APPMODEL_ERROR_NO_PACKAGE, HWND, LPARAM, RECT},
        Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO},
        Storage::Packaging::Appx::GetCurrentPackageFullName,
        UI::{
            Controls::{TASKDIALOG_BUTTON, TASKDIALOGCONFIG, TASKDIALOGCONFIG_0, TD_INFORMATION_ICON, TD_WARNING_ICON, TDF_ALLOW_DIALOG_CANCELLATION, TDF_POSITION_RELATIVE_TO_WINDOW, TDF_SIZE_TO_CONTENT, TaskDialogIndirect},
            HiDpi::{GetDpiForMonitor, GetDpiForSystem, GetSystemMetricsForDpi, MDT_EFFECTIVE_DPI},
            Shell::{SetCurrentProcessExplicitAppUserModelID, ShellExecuteW},
            WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow, MONITORINFOF_PRIMARY, SM_CXSMICON, SW_SHOWNORMAL},
        },
    },
    core::{BOOL, HSTRING, Interface, PCWSTR, PWSTR, w},
};
use windows_registry::{CURRENT_USER, Type};
use wry::{NewWindowOpener, NewWindowResponse, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

pub const PLATFORM: &str = "win32";
pub const VIEW: &str = "WebView2";
pub const IN_POINTS: bool = false;
pub const SEES_PLACE: bool = false;
pub const TOOLTIP: usize = 127;
pub const TRAY_ICON: &[u8] = include_bytes!("../../../../desktop/assets/tray@2x.png");
/// Shortcuts, notifications and the taskbar know the app by it, as the Electron app's did.
pub const APP_ID: &str = "io.github.kingcreeper531.stormcentral";
type Made = Result<WebView, Box<dyn std::error::Error>>;

fn known(name: &str) -> PathBuf {
    std::env::var_os(name).map(PathBuf::from).unwrap_or_else(std::env::temp_dir)
}
pub fn settings_dir() -> PathBuf {
    known("APPDATA")
}
pub fn log_dir(data: &Path) -> PathBuf {
    data.join("logs")
}
/// Beside other programs' caches, not in the folder that follows people from PC to PC on a company's network.
pub fn web_dir(data: &Path) -> PathBuf {
    if cfg!(feature = "tests") { data.join("WebView") } else { known("LOCALAPPDATA").join("StormCentral").join("WebView") }
}
pub fn download_dir(data: &Path) -> PathBuf {
    if cfg!(feature = "tests") { data.join("Update") } else { known("LOCALAPPDATA").join("StormCentral").join("Update") }
}
pub fn downloads() -> Option<PathBuf> {
    // WebView2 has already asked Windows where they go, and picked a free name.
    None
}

pub fn language() -> String {
    use windows::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
    let (mut n, mut len) = (0u32, 0u32);
    unsafe {
        let _ = GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut n, None, &mut len);
        let mut all = vec![0u16; len as usize];
        if GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut n, Some(PWSTR(all.as_mut_ptr())), &mut len).is_ok() {
            return String::from_utf16_lossy(&all).split('\0').next().unwrap_or("").to_string();
        }
    }
    String::new()
}

/// The Microsoft Store's version: Windows gives it its name, its place and its updates.
pub fn from_store() -> bool {
    let mut n = 0;
    unsafe { GetCurrentPackageFullName(&mut n, None) != APPMODEL_ERROR_NO_PACKAGE }
}

/// For the installer, before it lets go of the old app: this program starts here, and WebView2 answers it.
pub fn self_test() -> bool {
    use tao::{event_loop::{ControlFlow, EventLoopBuilder}, platform::{run_return::EventLoopExtRunReturn, windows::EventLoopBuilderExtWindows}, window::WindowBuilder};
    let mut events = EventLoopBuilder::<bool>::with_user_event().with_any_thread(true).build();
    let Ok(window) = WindowBuilder::new().with_visible(false).build(&events) else { return false };
    let dir = std::env::temp_dir().join(format!("storm-central-test-{}", std::process::id()));
    let mut context = WebContext::new(Some(dir.clone()));
    let to = events.create_proxy();
    let view = WebViewBuilder::new_with_web_context(&mut context).with_ipc_handler(move |m| { let _ = to.send_event(m.body() == "2"); }).with_html("<script>window.ipc.postMessage(String(1+1))</script>").build(&window);
    let Ok(view) = view else { return false };
    let mut is = false;
    let end = std::time::Instant::now() + std::time::Duration::from_secs(60);
    events.run_return(|e, _, flow| {
        *flow = ControlFlow::WaitUntil(end);
        if let tao::event::Event::UserEvent(ok) = e {
            is = ok;
            *flow = ControlFlow::Exit;
        } else if std::time::Instant::now() >= end {
            *flow = ControlFlow::Exit;
        }
    });
    drop(view);
    let _ = std::fs::remove_dir_all(dir);
    is
}

pub fn before(args: &[String]) -> bool {
    // The second is how electron-builder's installer asks the version it finds to go (somebody went back to an old one).
    if args.iter().any(|a| a == "--uninstall" || a.starts_with("_?=")) {
        storm_install::uninstall(args.iter().any(|a| a == "/S"));
        return true;
    }
    if let Some(i) = args.iter().position(|a| a == "--back") {
        storm_install::back(Path::new(args.get(i + 1).map_or("", |s| s)));
        return true;
    }
    false
}

/// Named to Windows before the first window: a taskbar button and a notification take their name and picture from it.
pub fn prepare(log: &Log) {
    if from_store() {
        return;
    }
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(APP_ID));
    }
    if let Err(e) = storm_install::introduce(APP_ID) {
        log.say(&format!("windows: the app's name couldn't be registered: {e}"));
    }
    storm_install::started(log);
}

const VIEW_AT_MICROSOFT: &str = "https://developer.microsoft.com/microsoft-edge/webview2/consumer/";
pub fn no_web_view() {
    let w = words();
    if ask(None, w.no_view, w.no_view_why, w.get_view, w.cancel) {
        open(VIEW_AT_MICROSOFT);
    }
}

pub fn works() {
    storm_install::is_good();
}
pub fn let_others_forward() {
    unsafe {
        let _ = AllowSetForegroundWindow(ASFW_ANY);
    }
}
/// `--hidden` says it here.
pub fn opened_at_login() -> bool {
    false
}
pub fn how_updates() -> How {
    if from_store() { How::Store } else if storm_install::is_installed() || cfg!(feature = "tests") { How::Installs } else { How::Not }
}
pub fn menu_bar(_: &Proxy) {}
pub fn look_for_tray(_: bool, say: impl FnOnce(bool) + Send + 'static) {
    say(true);
}
pub fn tray_size() -> u32 {
    unsafe { GetSystemMetricsForDpi(SM_CXSMICON, GetDpiForSystem()).max(16) as u32 }
}
pub fn window_icon() -> Option<Icon> {
    Icon::from_resource(1, None).ok()
}
/// Only whole pages come to the shell's check here.
pub fn is_frame(_: &str) -> bool {
    false
}

// ─── Opening at login ───

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Where Task Manager keeps what somebody switched off.
const SWITCHED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
/// The Electron app's name for it, so that its entry is ours.
const ENTRY: &str = APP_ID;

/// The Store's version can't add itself.
pub fn login_supported() -> bool {
    !from_store() && storm_install::is_installed()
}
fn run_line() -> String {
    format!("\"{}\" --hidden", std::env::current_exe().unwrap_or_default().display())
}
fn entries() -> Vec<String> {
    CURRENT_USER.open(RUN).and_then(|k| k.values().map(|v| v.filter(|(_, v)| String::try_from(v.clone()).is_ok_and(|s| is_ours(&s))).map(|(n, _)| n).collect())).unwrap_or_default()
}
fn is_ours(line: &str) -> bool {
    let me = std::env::current_exe().unwrap_or_default().display().to_string().to_lowercase();
    line.to_lowercase().trim_start_matches('"').starts_with(&me)
}
pub fn opens_at_login() -> bool {
    entries().iter().any(|n| CURRENT_USER.open(SWITCHED).and_then(|k| k.get_value(n)).map_or(true, |v| v.first().is_none_or(|b| b & 1 == 0)))
}
pub fn set_opens_at_login(on: bool) -> Result<(), String> {
    let set = || -> windows_registry::Result<()> {
        let k = CURRENT_USER.create(RUN)?;
        let mut names = entries();
        if on && names.is_empty() {
            names.push(ENTRY.into());
        }
        for n in &names {
            if on { k.set_string(n, run_line())? } else { k.remove_value(n)? }
            // Switched on here counts more than switched off in Task Manager before.
            if let Ok(s) = CURRENT_USER.options().read().write().open(SWITCHED) {
                let _ = if on { s.set_bytes(n, Type::Bytes, &[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) } else { s.remove_value(n) };
            }
        }
        Ok(())
    };
    set().map_err(|e| e.to_string())
}
/// The program keeps its place when it's updated.
pub fn follow_program(_: &Log) {}

// ─── Opening things, asking, telling ───

pub fn open(url: &str) {
    let Some(url) = address::for_browser(url) else { return };
    unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
}
pub fn open_folder(dir: &Path) {
    let _ = Command::new("explorer.exe").arg(dir).spawn();
}
pub fn run_installer(file: &Path, open: bool) -> Result<(), String> {
    // As electron-updater starts it.
    let mut c = Command::new(file);
    c.args(["--updated", "/S"]);
    if open {
        c.arg("--force-run");
    }
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn dialog(parent: Option<&Window>, title: &str, why: &str, buttons: &[(i32, &str)], default: i32, warns: bool) -> i32 {
    let (title, why, name) = (HSTRING::from(title), HSTRING::from(why), HSTRING::from("Storm Central"));
    let texts: Vec<HSTRING> = buttons.iter().map(|(_, t)| HSTRING::from(*t)).collect();
    let list: Vec<TASKDIALOG_BUTTON> = buttons.iter().zip(&texts).map(|((id, _), t)| TASKDIALOG_BUTTON { nButtonID: *id, pszButtonText: PCWSTR(t.as_ptr()) }).collect();
    let c = TASKDIALOGCONFIG {
        cbSize: size_of::<TASKDIALOGCONFIG>() as u32,
        hwndParent: parent.map_or(HWND::default(), |w| HWND(w.hwnd() as *mut c_void)),
        dwFlags: TDF_ALLOW_DIALOG_CANCELLATION | TDF_POSITION_RELATIVE_TO_WINDOW | TDF_SIZE_TO_CONTENT,
        pszWindowTitle: PCWSTR(name.as_ptr()),
        Anonymous1: TASKDIALOGCONFIG_0 { pszMainIcon: if warns { TD_WARNING_ICON } else { TD_INFORMATION_ICON } },
        pszMainInstruction: PCWSTR(title.as_ptr()),
        pszContent: PCWSTR(why.as_ptr()),
        cButtons: list.len() as u32,
        pButtons: list.as_ptr(),
        nDefaultButton: default,
        ..Default::default()
    };
    let mut pressed = 0;
    unsafe {
        let _ = TaskDialogIndirect(&c, Some(&mut pressed), None, None);
    }
    pressed
}
/// True for `yes`. Escape and closing it are `no`, which is also what Enter presses.
pub fn ask(parent: Option<&Window>, title: &str, why: &str, yes: &str, no: &str) -> bool {
    #[cfg(feature = "tests")]
    if let Ok(a) = std::env::var("STORM_ASK") {
        println!("ASK {title} [{yes}]");
        return a == "yes";
    }
    // 2 is IDCANCEL.
    dialog(parent, title, why, &[(100, yes), (2, no)], 2, true) == 100
}
pub fn tell(parent: Option<&Window>, title: &str, why: &str) {
    #[cfg(feature = "tests")]
    if std::env::var_os("STORM_ASK").is_some() {
        return println!("TELL {title}: {why}");
    }
    dialog(parent, title, why, &[(1, words().ok)], 1, false);
}

pub fn monitors() -> Vec<Monitor> {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, all: LPARAM) -> BOOL {
        let all = unsafe { &mut *(all.0 as *mut Vec<(bool, Monitor)>) };
        let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let (mut x, mut y) = (96, 96);
        unsafe {
            if GetMonitorInfoW(m, &mut i).as_bool() {
                let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut x, &mut y);
                let r = i.rcWork;
                all.push((i.dwFlags & MONITORINFOF_PRIMARY != 0, Monitor { area: Rect { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }, scale: f64::from(x) / 96.0 }));
            }
        }
        true.into()
    }
    let mut all: Vec<(bool, Monitor)> = vec![];
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut all as *mut _ as isize));
    }
    all.sort_by_key(|(first, _)| !first);
    all.into_iter().map(|(_, m)| m).collect()
}

// ─── Notifications ───

type Say = Arc<dyn Fn(u64, &'static str) + Send + Sync>;

pub struct Notes {
    say: Say,
    log: Log,
    with: Option<ToastNotifier>,
    /// Held: Windows tells nobody of a click when they're gone.
    shown: HashMap<u64, ToastNotification>,
}

/// What Windows draws. A warning stays until it's closed: that's a reminder, and one needs a button to be one.
fn toast_xml(n: &Note, dismiss: &str) -> String {
    let e = pages::escape;
    format!(
        r#"<toast{}><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual>{}{}</toast>"#,
        if n.stays { r#" scenario="reminder""# } else { "" },
        e(&n.title),
        e(&n.body),
        if n.silent { r#"<audio silent="true"/>"# } else { r#"<audio src="ms-winsoundevent:Notification.Default"/>"# },
        if n.stays { format!(r#"<actions><action content="{}" arguments="dismiss" activationType="system"/></actions>"#, e(dismiss)) } else { String::new() },
    )
}

impl Notes {
    pub fn new(log: Log, say: impl Fn(u64, &'static str) + Send + 'static) -> Notes {
        let say = std::sync::Mutex::new(say);
        let with = if from_store() { ToastNotificationManager::CreateToastNotifier() } else { ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID)) };
        if let Err(e) = &with {
            log.say(&format!("notifications: {e}"));
        }
        Notes { say: Arc::new(move |id, what| if let Ok(f) = say.lock() { f(id, what) }), log, with: with.ok(), shown: HashMap::new() }
    }
    /// False when Windows won't.
    pub fn show(&mut self, n: &Note) -> bool {
        let done = self.try_show(n);
        if let Err(e) = &done {
            // Said as the web does; the page then shows its own (src/lib/alerting).
            self.log.say(&format!("notification failed: {e}"));
            (self.say)(n.id, "error");
        }
        done.is_ok()
    }
    fn try_show(&mut self, n: &Note) -> windows::core::Result<()> {
        let with = self.with.as_ref().ok_or_else(|| windows::core::Error::new(windows::Win32::Foundation::E_FAIL, "no notifier"))?;
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(toast_xml(n, words().ok)))?;
        let t = ToastNotification::CreateToastNotification(&xml)?;
        if !n.tag.is_empty() {
            // The same tag takes the old one's place.
            t.SetTag(&HSTRING::from(&n.tag))?;
            t.SetGroup(&HSTRING::from("storm"))?;
        }
        if n.silent && !n.tag.is_empty() && self.shown.values().any(|o| o.Tag().is_ok_and(|x| x == *n.tag)) {
            // Changed words, not news: no banner again.
            t.SetSuppressPopup(true)?;
        }
        let (id, say) = (n.id, self.say.clone());
        t.Activated(&TypedEventHandler::new({ let say = say.clone(); move |_, _| { say(id, "click"); Ok(()) } }))?;
        t.Dismissed(&TypedEventHandler::<ToastNotification, ToastDismissedEventArgs>::new({ let say = say.clone(); move |_, a| {
            // Out of time: it's in the notification center, and can still be pressed there.
            if a.as_ref().and_then(|a| a.Reason().ok()) != Some(ToastDismissalReason::TimedOut) { say(id, "close"); }
            Ok(())
        } }))?;
        let log = self.log.clone();
        t.Failed(&TypedEventHandler::<ToastNotification, ToastFailedEventArgs>::new(move |_, a| {
            log.say(&format!("notification failed: {:?}", a.as_ref().map(|a| a.ErrorCode())));
            say(id, "error");
            Ok(())
        }))?;
        with.Show(&t)?;
        if self.shown.len() > 200 {
            self.shown.clear();
        }
        self.shown.insert(n.id, t);
        (self.say)(n.id, "show");
        Ok(())
    }
    pub fn close(&mut self, id: u64) {
        if let Some(t) = self.shown.remove(&id) {
            if let Some(w) = &self.with {
                let _ = w.Hide(&t);
            }
            (self.say)(id, "close");
        }
    }
    /// The shell's own, without a sound.
    pub fn own(&mut self, title: &str, body: &str) {
        let _ = self.try_show(&Note { id: 0, title: title.into(), body: body.into(), tag: "shell".into(), silent: true, stays: false });
    }
}

// ─── The web view ───

thread_local! {
    /// The outside pages' own browser, apart from the app's.
    static OUTSIDE: RefCell<Option<WebContext>> = const { RefCell::new(None) };
}

/// Edge's little menu on marked words and its viewer for PDFs aren't the app's, and SmartScreen would tell Microsoft which
/// pages are looked at (all wry's own choices). A window behind others counts as seen: the page has to go on.
const ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required";

fn plain(b: WebViewBuilder) -> WebViewBuilder {
    b.with_default_context_menus(false)
}
pub fn build_main(b: WebViewBuilder, w: &Window) -> Made {
    #[cfg(feature = "probe")]
    let args = format!("{ARGS} {}", std::env::var("STORM_BROWSER_ARGS").unwrap_or_default());
    #[cfg(not(feature = "probe"))]
    let args = ARGS;
    Ok(plain(b).with_additional_browser_args(args).with_browser_accelerator_keys(true).build(w)?)
}
pub fn build_popout(b: WebViewBuilder, w: &Window, o: NewWindowOpener) -> Made {
    Ok(plain(b).with_environment(o.environment).build(w)?)
}
fn outside_context<T>(f: impl FnOnce(&mut WebContext) -> T) -> T {
    OUTSIDE.with(|c| f(c.borrow_mut().get_or_insert_with(|| WebContext::new(Some(known("LOCALAPPDATA").join("StormCentral").join("Outside"))))))
}
/// Without 3D: the app may draw with software where there's no graphics card, which isn't meant for other people's pages.
const OUTSIDE_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=document-user-activation-required --disable-3d-apis --webrtc-ip-handling-policy=default_public_interface_only";

pub fn build_child(b: WebViewBuilder, w: &Window) -> Made {
    // A builder with this browser's folder: both views of the window share it.
    let env = outside_env()?;
    Ok(plain(b).with_environment(env).build_as_child(w)?)
}
pub fn build_outside(b: WebViewBuilder, w: &Window) -> Made {
    let env = outside_env()?;
    Ok(b.with_environment(env).build_as_child(w)?)
}
fn outside_env() -> Result<ICoreWebView2Environment, Box<dyn std::error::Error>> {
    thread_local! { static ENV: RefCell<Option<ICoreWebView2Environment>> = const { RefCell::new(None) }; }
    if let Some(e) = ENV.with(|e| e.borrow().clone()) {
        return Ok(e);
    }
    let dir = outside_context(|c| HSTRING::from(c.data_directory().unwrap_or(Path::new(""))));
    let (say, hear) = std::sync::mpsc::channel();
    let options = CoreWebView2EnvironmentOptions::default();
    unsafe {
        options.set_additional_browser_arguments(OUTSIDE_ARGS.into());
        options.set_language(language());
        CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &dir, &ICoreWebView2EnvironmentOptions::from(options), &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |code, env| {
            let _ = say.send(code.and_then(|()| env.ok_or_else(|| windows::core::Error::from(windows::Win32::Foundation::E_POINTER))));
            Ok(())
        })))?;
    }
    let env = webview2_com::wait_with_pump(hear).map_err(|e| format!("{e:?}"))??;
    ENV.with(|e| *e.borrow_mut() = Some(env.clone()));
    Ok(env)
}
/// Nobody sees it: WebView2 gives back what it can, and the page goes on.
pub fn rest(v: &WebView, on: bool) {
    #[cfg(feature = "probe")]
    if std::env::var("STORM_LOW").as_deref() != Ok("1") {
        return;
    }
    let _ = v.set_memory_usage_level(if on { wry::MemoryUsageLevel::Low } else { wry::MemoryUsageLevel::Normal });
}
/// Somebody listens to it: the weather radio, a warning read out.
pub fn is_audible(v: &WebView) -> bool {
    let mut on = windows::core::BOOL(0);
    unsafe { v.webview().cast::<ICoreWebView2_8>().and_then(|w| w.IsDocumentPlayingAudio(&mut on)) }.is_ok() && on.as_bool()
}
pub fn popout_answer(v: &WebView) -> NewWindowResponse {
    NewWindowResponse::Create { webview: v.webview() }
}

fn text(get: impl FnOnce(*mut PWSTR) -> windows::core::Result<()>) -> String {
    let mut p = PWSTR::null();
    if get(&mut p).is_ok() { take_pwstr(p) } else { String::new() }
}

/// ERR_NAME_NOT_RESOLVED as people know it, rather than a number.
fn why(status: COREWEBVIEW2_WEB_ERROR_STATUS) -> &'static str {
    match status {
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED => "ERR_NAME_NOT_RESOLVED",
        COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED => "ERR_INTERNET_DISCONNECTED",
        COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT => "ERR_TIMED_OUT",
        COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT | COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE => "ERR_CONNECTION_REFUSED",
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED | COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET => "ERR_CONNECTION_RESET",
        COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED | COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID => "ERR_CERT",
        _ => "ERR_FAILED",
    }
}

fn dress_any(v: &ICoreWebView2, home: Option<Home>, say: Rc<dyn Fn(Seen)>) -> windows::core::Result<()> {
    let mut t = Default::default();
    unsafe {
        // Edge's own page for that would show for a moment before ours.
        v.Settings()?.SetIsBuiltInErrorPageEnabled(false)?;
        let (s, ours) = (say.clone(), home.clone());
        // Which page it was: Source is still the one before.
        let asked = Rc::new(RefCell::new(String::new()));
        let at = asked.clone();
        v.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |_, a| {
            if let Some(a) = a { *at.borrow_mut() = text(|p| a.Uri(p)); }
            Ok(())
        })), &mut t)?;
        v.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let (mut ok, mut status) = (BOOL(1), COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN);
            a.IsSuccess(&mut ok)?;
            a.WebErrorStatus(&mut status)?;
            // Another site's 404 has a page of its own to show. Our server's 502 has too, and nothing on it watches for warnings.
            // One replaced by another isn't a failure.
            let mut http = 0;
            if let Ok(a) = a.cast::<ICoreWebView2NavigationCompletedEventArgs2>() { a.HttpStatusCode(&mut http)?; }
            let down = http >= 500 && ours.as_ref().is_some_and(|h| h.has(&asked.borrow()));
            if down {
                s(Seen::Failed { url: asked.borrow().clone(), why: format!("HTTP {http}") });
            } else if !ok.as_bool() && http == 0 && status != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED {
                s(Seen::Failed { url: asked.borrow().clone(), why: why(status).into() });
            }
            Ok(())
        })), &mut t)?;
        let s = say.clone();
        v.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
            a.ProcessFailedKind(&mut kind)?;
            match kind {
                COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED => s(Seen::Gone { all: true, why: "the browser's process".into() }),
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED => s(Seen::Gone { all: false, why: "the page's process".into() }),
                // Frames, the drawing and helpers come back by themselves; a page that hangs is found by its silence (App::look).
                _ => {}
            }
            Ok(())
        })), &mut t)?;
        let s = say.clone();
        v.add_ContainsFullScreenElementChanged(&ContainsFullScreenElementChangedEventHandler::create(Box::new(move |v, _| {
            let mut on = BOOL(0);
            if let Some(v) = v { v.ContainsFullScreenElement(&mut on)?; }
            s(Seen::FullScreen(on.as_bool()));
            Ok(())
        })), &mut t)?;
        // Only what the app uses, and only for its own pages: the place, copying, notifications (which the bridge shows).
        v.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
            a.PermissionKind(&mut kind)?;
            let from = text(|p| a.Uri(p));
            let ours = home.as_ref().is_some_and(|h| h.has(&from));
            let may = ours && matches!(kind, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION | COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS | COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY);
            a.SetState(if may { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY })?;
            say(Seen::Asked(format!("{} for permission {}: {}", if ours { "the app's page asked".into() } else { format!("{from} asked") }, kind.0, if may { "yes" } else { "no" })));
            // Asked each time, not remembered: the answer is always the same.
            if let Ok(a) = a.cast::<ICoreWebView2PermissionRequestedEventArgs3>() { a.SetSavesInProfile(false)?; }
            Ok(())
        })), &mut t)?;
    }
    Ok(())
}

pub fn dress(v: &WebView, home: &Home, say: Rc<dyn Fn(Seen)>) {
    let _ = dress_any(&v.webview(), Some(home.clone()), say.clone());
    let mut t = Default::default();
    let c = v.controller();
    let s = say.clone();
    unsafe {
        let _ = c.add_ZoomFactorChanged(&ZoomFactorChangedEventHandler::create(Box::new(move |c, _| {
            let mut z = 1.0;
            if let Some(c) = c { c.ZoomFactor(&mut z)?; }
            s(Seen::Zoom(z));
            Ok(())
        })), &mut t);
        let _ = v.webview().add_WindowCloseRequested(&WindowCloseRequestedEventHandler::create(Box::new(move |_, _| { say(Seen::Closed); Ok(()) })), &mut t);
        // Words for a page's own questions (confirm) come in the window's name, not the address's; F11 is ours to do.
        let _ = c.add_AcceleratorKeyPressed(&AcceleratorKeyPressedEventHandler::create(Box::new(|c, a| {
            let (Some(c), Some(a)) = (c, a) else { return Ok(()) };
            let (mut kind, mut key) = (COREWEBVIEW2_KEY_EVENT_KIND_KEY_UP, 0);
            a.KeyEventKind(&mut kind)?;
            a.VirtualKey(&mut key)?;
            if kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && key == 0x7a {
                a.SetHandled(true)?;
                let js = "document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()";
                c.CoreWebView2()?.ExecuteScript(&HSTRING::from(js), None)?;
            }
            Ok(())
        })), &mut t);
    }
}

pub fn dress_outside(v: &WebView, say: Rc<dyn Fn(OutsideGo)>) {
    let view = v.webview();
    let failed = say.clone();
    let _ = dress_any(&view, None, Rc::new(move |s| match s {
        Seen::Failed { why, .. } | Seen::Gone { why, .. } => failed(OutsideGo::Failed(why)),
        _ => {}
    }));
    unsafe {
        // Ctrl+W, as in a browser. The way back (Alt+Left) and reloading are WebView2's own.
        let _ = v.controller().add_AcceleratorKeyPressed(&AcceleratorKeyPressedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let (mut kind, mut key) = (COREWEBVIEW2_KEY_EVENT_KIND_KEY_UP, 0);
            a.KeyEventKind(&mut kind)?;
            a.VirtualKey(&mut key)?;
            if kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && key == u32::from(b'W') && windows::Win32::UI::Input::KeyboardAndMouse::GetKeyState(0x11) < 0 {
                a.SetHandled(true)?;
                say(OutsideGo::Pressed("close".into()));
            }
            Ok(())
        })), &mut Default::default());
    }
    // Every request it makes, not only whole pages: https, and nothing of this computer or the home network.
    let env = v.environment();
    let mut t = Default::default();
    unsafe {
        let all = COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL;
        if let Ok(v) = view.cast::<ICoreWebView2_22>() {
            let _ = v.AddWebResourceRequestedFilterWithRequestSourceKinds(w!("*"), all, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL);
        } else {
            let _ = view.AddWebResourceRequestedFilter(w!("*"), all);
        }
        let _ = view.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |_, a| {
            let Some(a) = a else { return Ok(()) };
            let r = a.Request()?;
            if !address::outside_may_load(&text(|p| r.Uri(p))) {
                a.SetResponse(&env.CreateWebResourceResponse(None, 403, w!("Blocked"), w!(""))?)?;
            }
            Ok(())
        })), &mut t);
        // Web pages of other people don't get to put a question over the app.
        if let Ok(s) = view.Settings() {
            let _ = s.SetAreDefaultScriptDialogsEnabled(false);
            let _ = s.SetIsWebMessageEnabled(false);
        }
    }
}

/// WebView2 asks Windows itself.
pub fn place(say: impl FnOnce(Option<serde_json::Value>) + Send + 'static) {
    say(None);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_warning_stays_and_no_words_become_markup() {
        let n = Note { id: 1, title: "A & B </text><x>".into(), body: "\"1\"".into(), tag: "t".into(), silent: false, stays: true };
        let x = toast_xml(&n, "OK");
        assert!(x.contains(r#"scenario="reminder""#) && x.contains("A &amp; B &lt;/text&gt;&lt;x&gt;") && x.contains("dismiss"));
        assert!(XmlDocument::new().unwrap().LoadXml(&HSTRING::from(&x)).is_ok());
        let q = toast_xml(&Note { silent: true, stays: false, ..n }, "OK");
        assert!(q.contains(r#"silent="true""#) && !q.contains("reminder"));
    }
}
