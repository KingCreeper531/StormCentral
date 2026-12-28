#![cfg(windows)]
//! Storm Central on a Windows PC: for one person, without an administrator, where the Electron app's installer put it
//! (%LOCALAPPDATA%\Programs\stormcentral-desktop) and under the same name in the registry. Shortcuts, the login entry and
//! stormcentral:// links all lead to that folder's StormCentral.exe, so they go on working when the folder is swapped.
use std::{fs, io::Read, os::windows::process::CommandExt, path::{Path, PathBuf}, process::Command, time::{Duration, Instant}};
use storm_core::{files::{Log, now}, swap::Folders};
use windows::{
    Win32::{
        Foundation::{CloseHandle, HANDLE, PROPERTYKEY, WAIT_OBJECT_0},
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        System::{
            Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, IPersistFile, StructuredStorage::PROPVARIANT},
            Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS},
            Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE, QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject},
        },
        UI::Shell::{FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_UserProgramFiles, IShellLinkW, KF_FLAG_CREATE, KNOWN_FOLDER_FLAG, PropertiesSystem::IPropertyStore, SHCNE_ASSOCCHANGED, SHCNF_IDLIST, SHChangeNotify, SHGetKnownFolderPath, ShellLink},
    },
    core::{GUID, HSTRING, Interface, PWSTR},
};
use windows_registry::CURRENT_USER;

pub const PROGRAM: &str = "StormCentral.exe";
pub const APP_ID: &str = "io.github.kingcreeper531.stormcentral";
/// What electron-builder makes of the app's id: one product in Windows' list of apps, before and after.
const PRODUCT: &str = "67d129fe-a9d9-5861-a0ca-0ed6824af137";
const LINK: &str = "Storm Central.lnk";
const NO_WINDOW: u32 = 0x0800_0000;

fn ours() -> String {
    format!(r"Software\{PRODUCT}")
}
fn listed() -> String {
    format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{PRODUCT}")
}
const RUN_ONCE: &str = r"Software\Microsoft\Windows\CurrentVersion\RunOnce";

fn folder(id: &GUID) -> Option<PathBuf> {
    unsafe {
        let p: PWSTR = SHGetKnownFolderPath(id, KNOWN_FOLDER_FLAG(KF_FLAG_CREATE.0), None).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
        s.map(PathBuf::from)
    }
}
fn local() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir)
}

/// Where it is, or would go.
pub fn place() -> PathBuf {
    let known = CURRENT_USER.open(ours()).and_then(|k| k.get_string("InstallLocation")).ok().filter(|s| !s.is_empty()).map(PathBuf::from);
    known.or_else(|| folder(&FOLDERID_UserProgramFiles).map(|d| d.join("stormcentral-desktop"))).unwrap_or_else(|| local().join(r"Programs\stormcentral-desktop"))
}
pub fn folders() -> Folders {
    Folders::beside(&place(), PROGRAM)
}
fn same(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy())
}
/// This program is the installed one, not a copy that somebody runs from a folder.
pub fn is_installed() -> bool {
    std::env::current_exe().ok().and_then(|e| e.parent().map(|d| same(d, &place()))).unwrap_or(false)
}
fn is_electron(dir: &Path) -> bool {
    dir.join(r"resources\app.asar").exists()
}

// ─── Processes ───

struct Handle(HANDLE);
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

/// What runs from a folder, except this very program.
fn running(dir: &Path) -> Vec<Handle> {
    let under = format!("{}\\", dir.to_string_lossy().to_lowercase());
    let mut all = vec![];
    unsafe {
        let Ok(list) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).map(Handle) else { return all };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(list.0, &mut e).is_ok();
        while more {
            if e.th32ProcessID != std::process::id() {
                if let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE | PROCESS_SYNCHRONIZE, false, e.th32ProcessID).map(Handle) {
                    let mut name = [0u16; 1024];
                    let mut n = name.len() as u32;
                    if QueryFullProcessImageNameW(p.0, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut n).is_ok() && String::from_utf16_lossy(&name[..n as usize]).to_lowercase().starts_with(&under) {
                        all.push(p);
                    }
                }
            }
            more = Process32NextW(list.0, &mut e).is_ok();
        }
    }
    all
}

/// Asks the Electron app to quit as Windows does at sign-out: closing its window would only put it in the tray. It writes its
/// browser's storage down when it quits, and that can be a minute behind (Chromium saves its writes up): ended the hard way,
/// a place somebody has just chosen wouldn't come along.
fn ask_to_quit(dir: &Path) {
    use windows::{Win32::{Foundation::{HWND, LPARAM, WPARAM}, System::Threading::GetProcessId, UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_CLOSE, WM_QUERYENDSESSION}}, core::BOOL};
    unsafe extern "system" fn each(w: HWND, all: LPARAM) -> BOOL {
        unsafe { (*(all.0 as *mut Vec<HWND>)).push(w) };
        true.into()
    }
    let processes = running(dir);
    let ids: Vec<u32> = processes.iter().map(|p| unsafe { GetProcessId(p.0) }).collect();
    let mut windows: Vec<HWND> = vec![];
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut windows as *mut _ as isize));
        windows.retain(|w| { let mut id = 0; GetWindowThreadProcessId(*w, Some(&mut id)); ids.contains(&id) });
        for what in [WM_QUERYENDSESSION, WM_CLOSE] {
            for w in &windows {
                SendMessageTimeoutW(*w, what, WPARAM(0), LPARAM(0), SMTO_ABORTIFHUNG, 3000, None);
            }
        }
    }
}

/// Before an app is started again: until every process of the one before has ended, or a browser that begins finds its storage
/// still held by the other. Nobody is ended for it.
pub fn wait_until_ended(patience: Duration) {
    let (dir, end) = (place(), Instant::now() + patience);
    while Instant::now() < end && !running(&dir).is_empty() {
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Waits for the app to end; one that doesn't in time is ended.
fn stop(dir: &Path, patience: Duration) {
    let end = Instant::now() + patience;
    loop {
        let all = running(dir);
        if all.is_empty() {
            return;
        }
        if Instant::now() < end {
            std::thread::sleep(Duration::from_millis(250));
            continue;
        }
        for p in &all {
            unsafe {
                let _ = TerminateProcess(p.0, 0);
                let _ = WaitForSingleObject(p.0, 5000) == WAIT_OBJECT_0;
            }
        }
        // Children of theirs that were just starting.
        std::thread::sleep(Duration::from_millis(300));
        if running(dir).is_empty() || Instant::now() > end + Duration::from_secs(20) {
            return;
        }
    }
}

// ─── WebView2 ───

pub fn has_web_view() -> bool {
    const KEY: &str = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    let there = |k: windows_registry::Result<windows_registry::Key>| k.and_then(|k| k.get_string("pv")).is_ok_and(|v| !v.is_empty() && v != "0.0.0.0");
    there(windows_registry::LOCAL_MACHINE.open(format!(r"SOFTWARE\WOW6432Node\{KEY}"))) || there(windows_registry::LOCAL_MACHINE.open(format!(r"SOFTWARE\{KEY}"))) || there(CURRENT_USER.open(format!(r"Software\{KEY}")))
}

/// Microsoft's own small installer, from Microsoft, for this person only. About 150 MB come down with it.
fn get_web_view() -> Result<(), String> {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    let agent: ureq::Agent = ureq::Agent::config_builder().tls_config(tls).https_only(true).timeout_global(Some(Duration::from_secs(120))).build().into();
    let mut r = agent.get("https://go.microsoft.com/fwlink/p/?LinkId=2124703").call().map_err(|e| e.to_string())?;
    let mut all = vec![];
    r.body_mut().as_reader().take(20 << 20).read_to_end(&mut all).map_err(|e| e.to_string())?;
    if !all.starts_with(b"MZ") {
        return Err("that's no program".into());
    }
    let file = std::env::temp_dir().join(format!("storm-webview2-{}.exe", std::process::id()));
    fs::write(&file, all).map_err(|e| e.to_string())?;
    let done = Command::new(&file).args(["/silent", "/install"]).status();
    let _ = fs::remove_file(&file);
    done.map_err(|e| e.to_string())?;
    if has_web_view() { Ok(()) } else { Err("it's still missing".into()) }
}

// ─── Installing ───

#[derive(Debug, PartialEq)]
pub enum Trouble {
    /// WebView2 isn't there and couldn't be got.
    NoWebView(String),
    /// The new version doesn't run on this PC.
    DoesntStart,
    /// Its folder couldn't be put in place.
    Folder(String),
}

/// `program` is the app's whole file. Until the swap nothing of what's there changes: when something goes wrong before, or in
/// it, the old app is where it was, and starts.
pub fn install(program: &[u8], version: &str, log: &Log) -> Result<(), Trouble> {
    let f = folders();
    let old = is_electron(&f.dir);
    log.say(&format!("setup: {version} into {} ({})", f.dir.display(), if old { "over the Electron app" } else if f.dir.join(PROGRAM).exists() { "over an older version" } else { "new here" }));
    let wrong = |e: std::io::Error| Trouble::Folder(e.to_string());
    // First of all, whatever comes: the places and settings of the app that's there.
    if old {
        let kept = std::env::var_os("APPDATA").is_some_and(|d| storm_core::moving::OldApp { dir: PathBuf::from(d).join("StormCentral") }.keep_copy());
        log.say(if kept { "setup: a copy of the places and settings is kept" } else { "setup: no copy of the places and settings: there are none, or they can't be read" });
    }
    if !has_web_view() {
        log.say("setup: WebView2 is missing, getting it from Microsoft");
        get_web_view().map_err(Trouble::NoWebView)?;
    }
    // A cut in an earlier try.
    if f.previous.exists() || f.new.exists() {
        match f.mend() {
            Ok(true) => log.say("setup: put a version back in its place first"),
            Ok(false) => {}
            Err(e) => log.say(&format!("setup: {e}")),
        }
    }
    let _ = fs::remove_dir_all(&f.new);
    let began = Instant::now();
    let after = |what: &str| log.say(&format!("setup: {what} after {:.1} s", began.elapsed().as_secs_f32()));
    fs::create_dir_all(&f.new).map_err(wrong)?;
    let exe = f.new.join(PROGRAM);
    storm_core::files::write_whole(&exe, program).map_err(wrong)?;
    // It has to start here and show a page before anything is taken away.
    let ok = Command::new(&exe).arg("--self-test").creation_flags(NO_WINDOW).status().is_ok_and(|s| s.success());
    if !ok {
        let _ = fs::remove_dir_all(&f.new);
        return Err(Trouble::DoesntStart);
    }
    after("it starts here,");
    // One of ours quits when it's told to; the Electron app has quit itself to start this, or is ended.
    if !old && f.dir.join(PROGRAM).exists() && !running(&f.dir).is_empty() {
        let _ = Command::new(f.dir.join(PROGRAM)).arg("--quit").status();
    }
    if old {
        // Its updater has it quitting already.
        let end = Instant::now() + Duration::from_secs(4);
        while Instant::now() < end && !running(&f.dir).is_empty() {
            std::thread::sleep(Duration::from_millis(250));
        }
        if !running(&f.dir).is_empty() {
            log.say("setup: the Electron app still runs, asking it to quit");
            ask_to_quit(&f.dir);
        }
    }
    stop(&f.dir, Duration::from_secs(15));
    after("the version before has ended,");
    if let Ok(k) = CURRENT_USER.create(RUN_ONCE) {
        let _ = k.set_string("StormCentral", format!("cmd.exe {}", mend_line(&f)));
    }
    let swapped = f.swap(40);
    if let Ok(k) = CURRENT_USER.options().read().write().open(RUN_ONCE) {
        let _ = k.remove_value("StormCentral");
    }
    if let Err(e) = swapped {
        let _ = fs::remove_dir_all(&f.new);
        return Err(Trouble::Folder(e.to_string()));
    }
    let fresh = !f.previous.exists() && !has_links();
    if let Err(e) = register(&f.dir, version, program.len() as u64) {
        log.say(&format!("setup: Windows' list of apps: {e}"));
    }
    if fresh {
        for (id, what) in [(&FOLDERID_Programs, "start menu"), (&FOLDERID_Desktop, "desktop")] {
            if let Some(d) = folder(id) {
                if let Err(e) = link(&d.join(LINK), &f.dir.join(PROGRAM)) {
                    log.say(&format!("setup: {what}: {e}"));
                }
            }
        }
    }
    let _ = introduce(APP_ID);
    if let Ok(k) = CURRENT_USER.create(ours()) {
        let _ = k.set_u32("Starts", 0);
        let _ = k.remove_value("Good");
    }
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
    log.say(&format!("setup: {version} is in place"));
    Ok(())
}

/// What Windows runs at the next sign-in, should the power go between the swap's two renames: `Folders::mend`, without any
/// program of ours to count on.
fn mend_line(f: &Folders) -> String {
    let q = |p: &Path| p.display().to_string();
    format!(r#"/d /c if not exist "{0}\{PROGRAM}" (if exist "{1}\{PROGRAM}" (move "{1}" "{0}") else (move "{2}" "{0}"))"#, q(&f.dir), q(&f.new), q(&f.previous))
}

fn register(dir: &Path, version: &str, size: u64) -> windows_registry::Result<()> {
    let k = CURRENT_USER.create(ours())?;
    k.set_string("InstallLocation", dir.display().to_string())?;
    // The words electron-builder's installer looks for, should somebody go back to an old version with it.
    k.set_string("KeepShortcuts", "true")?;
    k.set_string("ShortcutName", "Storm Central")?;
    let exe = dir.join(PROGRAM).display().to_string();
    let u = CURRENT_USER.create(listed())?;
    u.set_string("DisplayName", "Storm Central")?;
    u.set_string("DisplayVersion", version)?;
    u.set_string("DisplayIcon", format!("{exe},0"))?;
    u.set_string("Publisher", "KingCreeper531")?;
    u.set_string("URLInfoAbout", "https://www.stormcentralwx.com")?;
    u.set_string("InstallLocation", dir.display().to_string())?;
    u.set_string("UninstallString", format!("\"{exe}\" --uninstall"))?;
    u.set_string("QuietUninstallString", format!("\"{exe}\" --uninstall /S"))?;
    u.set_u32("NoModify", 1)?;
    u.set_u32("NoRepair", 1)?;
    u.set_u32("EstimatedSize", (size / 1024) as u32)
}

/// The app's name for notifications, and stormcentral:// links. The installed app says it again at every start.
pub fn introduce(id: &str) -> windows_registry::Result<()> {
    let exe = place().join(PROGRAM).display().to_string();
    let k = CURRENT_USER.create(format!(r"Software\Classes\AppUserModelId\{id}"))?;
    k.set_string("DisplayName", "Storm Central")?;
    if let Some(icon) = icon() {
        k.set_string("IconUri", icon.display().to_string())?;
    }
    if place().join(PROGRAM).exists() {
        let l = CURRENT_USER.create(r"Software\Classes\stormcentral")?;
        l.set_string("", "URL:stormcentral")?;
        l.set_string("URL Protocol", "")?;
        l.create(r"shell\open\command")?.set_string("", format!("\"{exe}\" \"%1\""))?;
    }
    Ok(())
}
/// A picture file is all that notifications take.
fn icon() -> Option<PathBuf> {
    let f = local().join(r"StormCentral\icon.png");
    if !f.exists() {
        storm_core::files::write_whole(&f, include_bytes!("../../../desktop/assets/icon@2x.png")).ok()?;
    }
    Some(f)
}

fn has_links() -> bool {
    [&FOLDERID_Programs, &FOLDERID_Desktop].iter().any(|id| folder(id).is_some_and(|d| d.join(LINK).exists()))
}

fn link(at: &Path, exe: &Path) -> windows::core::Result<()> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        l.SetPath(&HSTRING::from(exe.as_os_str()))?;
        l.SetIconLocation(&HSTRING::from(exe.as_os_str()), 0)?;
        l.SetDescription(&HSTRING::from("Weather, NEXRAD radar and warnings"))?;
        if let Some(d) = exe.parent() {
            l.SetWorkingDirectory(&HSTRING::from(d.as_os_str()))?;
        }
        let s: IPropertyStore = l.cast()?;
        let key: PROPERTYKEY = PKEY_AppUserModel_ID;
        s.SetValue(&key, &PROPVARIANT::from(APP_ID))?;
        s.Commit()?;
        l.cast::<IPersistFile>()?.Save(&HSTRING::from(at.as_os_str()), true)
    }
}

// ─── Afterwards ───

/// At each start of the installed app. A new version that ended three times before it showed anything goes, and the one before
/// comes back.
pub fn started(log: &Log) {
    if !is_installed() {
        return;
    }
    let f = folders();
    let Ok(k) = CURRENT_USER.create(ours()) else { return };
    if k.get_u32("Good").is_ok() {
        return tidy();
    }
    let n = k.get_u32("Starts").unwrap_or(0) + 1;
    let _ = k.set_u32("Starts", n);
    if n > 3 && f.previous.join(PROGRAM).exists() {
        log.say("this version ended three times before it showed anything: going back to the one before");
        if go_back(&f).is_ok() {
            std::process::exit(0);
        }
    }
}

/// A folder can't be moved while a program in it runs, so a copy does it.
fn go_back(f: &Folders) -> std::io::Result<()> {
    let copy = std::env::temp_dir().join("storm-central-back.exe");
    fs::copy(std::env::current_exe()?, &copy)?;
    Command::new(copy).arg("--back").arg(&f.dir).creation_flags(NO_WINDOW).spawn().map(|_| ())
}

/// In that copy (`--back <folder>`).
pub fn back(dir: &Path) -> bool {
    let f = Folders::beside(dir, PROGRAM);
    if !same(dir, &place()) {
        return false;
    }
    stop(dir, Duration::from_secs(10));
    let is = f.back(40).is_ok();
    if let Ok(k) = CURRENT_USER.create(ours()) {
        let _ = k.set_u32("Good", now() as u32);
    }
    is && Command::new(dir.join(PROGRAM)).spawn().is_ok()
}

/// The app has shown its page: this version stays.
pub fn is_good() {
    if !is_installed() {
        return;
    }
    if let Ok(k) = CURRENT_USER.create(ours()) {
        if k.get_u32("Good").is_err() {
            let _ = k.set_u32("Good", now() as u32);
        }
    }
    tidy();
}

/// The version before goes after a day of the new one, and the Electron app's downloads with it.
fn tidy() {
    let good = CURRENT_USER.open(ours()).and_then(|k| k.get_u32("Good")).unwrap_or(u32::MAX);
    if u64::from(good) + 86_400 > now() {
        return;
    }
    let (f, updater) = (folders(), local().join("stormcentral-desktop-updater"));
    std::thread::spawn(move || {
        let _ = fs::remove_dir_all(f.previous);
        let _ = fs::remove_dir_all(updater);
    });
}

/// Takes the app off. Places, settings and the sign-in stay for the next time, as before.
pub fn uninstall(quiet: bool) {
    let f = folders();
    if !is_installed() {
        return;
    }
    if !quiet {
        use windows::Win32::UI::WindowsAndMessaging::{IDOK, MB_ICONQUESTION, MB_OKCANCEL, MessageBoxW};
        let spanish = storm_core::pages::is_spanish(&language());
        let text = if spanish { "¿Quieres quitar Storm Central de este PC?\n\nTus lugares y ajustes se conservan por si vuelves a instalarlo." } else { "Do you want to remove Storm Central from this PC?\n\nYour places and settings stay, in case you install it again." };
        if unsafe { MessageBoxW(None, &HSTRING::from(text), &HSTRING::from("Storm Central"), MB_OKCANCEL | MB_ICONQUESTION) } != IDOK {
            return;
        }
    }
    let _ = Command::new(f.dir.join(PROGRAM)).arg("--quit").status();
    stop(&f.dir, Duration::from_secs(10));
    for id in [&FOLDERID_Programs, &FOLDERID_Desktop] {
        if let Some(d) = folder(id) {
            let _ = fs::remove_file(d.join(LINK));
        }
    }
    let me = f.dir.join(PROGRAM).display().to_string().to_lowercase();
    if let Ok(k) = CURRENT_USER.options().read().write().open(r"Software\Microsoft\Windows\CurrentVersion\Run") {
        let names: Vec<String> = k.values().map(|v| v.filter(|(_, v)| String::try_from(v.clone()).is_ok_and(|s| s.to_lowercase().contains(&me))).map(|(n, _)| n).collect()).unwrap_or_default();
        names.iter().for_each(|n| { let _ = k.remove_value(n); });
    }
    for k in [ours(), listed(), r"Software\Classes\stormcentral".into(), format!(r"Software\Classes\AppUserModelId\{APP_ID}")] {
        let _ = CURRENT_USER.remove_tree(k);
    }
    let _ = fs::remove_dir_all(&f.previous);
    let _ = fs::remove_dir_all(local().join("stormcentral-desktop-updater"));
    let _ = fs::remove_dir_all(local().join(r"StormCentral\Update"));
    let _ = fs::remove_dir_all(local().join(r"StormCentral\Outside"));
    // The program itself, once it has ended. Something that looks into new files, as virus scanners do, can hold it a while.
    let _ = Command::new("cmd.exe").raw_arg(format!(r#"/d /c for /l %i in (1,1,60) do if exist "{0}" (ping -n 2 127.0.0.1 > nul & rmdir /s /q "{0}")"#, f.dir.display())).current_dir(std::env::temp_dir()).creation_flags(NO_WINDOW).spawn();
}

pub fn language() -> String {
    CURRENT_USER.open(r"Control Panel\Desktop").and_then(|k| k.get_multi_string("PreferredUILanguages")).ok().and_then(|l| l.first().map(|s| s.to_string())).or_else(|| CURRENT_USER.open(r"Control Panel\International").and_then(|k| k.get_string("LocaleName")).ok()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(d: &Path, what: &str) {
        fs::create_dir_all(d).unwrap();
        fs::write(d.join(PROGRAM), what).unwrap();
    }

    #[test]
    fn windows_mends_a_cut_swap_at_the_next_sign_in() {
        let t = std::env::temp_dir().join(format!("storm mend {}", std::process::id()));
        for (new, want) in [(true, "new"), (false, "old")] {
            let _ = fs::remove_dir_all(&t);
            let f = Folders::beside(&t.join("stormcentral-desktop"), PROGRAM);
            app(&f.previous, "old");
            if new {
                app(&f.new, "new");
            }
            for _ in 0..2 {
                assert!(Command::new("cmd.exe").raw_arg(mend_line(&f)).status().unwrap().success());
                assert_eq!(fs::read_to_string(f.dir.join(PROGRAM)).unwrap(), want);
            }
        }
        fs::remove_dir_all(&t).unwrap();
    }
}
