#![cfg_attr(windows, windows_subsystem = "windows")]
//! Storm Central's installer: StormCentral-Setup-<version>.exe. The Electron app's updater starts it with
//! `--updated /S [--force-run]`, as it did electron-builder's, and so does the new app itself.
#[cfg(not(windows))]
fn main() {
    eprintln!("This is for Windows.");
}

#[cfg(windows)]
fn main() {
    std::process::exit(this::run());
}

#[cfg(windows)]
mod this {
    use std::{process::Command, sync::{atomic::{AtomicBool, Ordering}, mpsc::channel}, time::Duration};
    use storm_core::{files::Log, pages::is_spanish};
    use storm_install::{PROGRAM, Trouble, install, language, place, wait_until_ended};
    use windows::{
        Win32::{
            Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HWND, LPARAM, S_OK, WPARAM},
            System::Threading::CreateMutexW,
            UI::{
                Controls::{TASKDIALOG_NOTIFICATIONS, TASKDIALOGCONFIG, TDCBF_CANCEL_BUTTON, TDF_CALLBACK_TIMER, TDF_SHOW_MARQUEE_PROGRESS_BAR, TDF_SIZE_TO_CONTENT, TDM_SET_PROGRESS_BAR_MARQUEE, TDN_BUTTON_CLICKED, TDN_CREATED, TDN_TIMER, TaskDialogIndirect},
                WindowsAndMessaging::{EndDialog, MB_ICONWARNING, MB_OK, MB_SETFOREGROUND, MessageBoxW, SendMessageW},
            },
        },
        core::{HRESULT, HSTRING, PCWSTR, w},
    };

    const APP: &[u8] = include_bytes!(env!("STORM_APP"));
    const VERSION: &str = match option_env!("STORM_VERSION") { Some(v) => v, None => "0.0.0-dev" };
    static DONE: AtomicBool = AtomicBool::new(false);

    /// A small window while it works: most of the time it's gone before anybody can read it, but WebView2 can take minutes.
    fn wait_with_window(spanish: bool) {
        unsafe extern "system" fn hear(h: HWND, what: TASKDIALOG_NOTIFICATIONS, _: WPARAM, _: LPARAM, _: isize) -> HRESULT {
            unsafe {
                match what {
                    TDN_CREATED => { SendMessageW(h, TDM_SET_PROGRESS_BAR_MARQUEE.0 as u32, Some(WPARAM(1)), Some(LPARAM(0))); }
                    TDN_TIMER if DONE.load(Ordering::SeqCst) => { let _ = EndDialog(h, 0); }
                    // There's nothing to stop halfway.
                    TDN_BUTTON_CLICKED if !DONE.load(Ordering::SeqCst) => return HRESULT(1),
                    _ => {}
                }
            }
            S_OK
        }
        let text = HSTRING::from(if spanish { "Instalando Storm Central…" } else { "Installing Storm Central…" });
        let c = TASKDIALOGCONFIG {
            cbSize: size_of::<TASKDIALOGCONFIG>() as u32,
            dwFlags: TDF_SHOW_MARQUEE_PROGRESS_BAR | TDF_CALLBACK_TIMER | TDF_SIZE_TO_CONTENT,
            dwCommonButtons: TDCBF_CANCEL_BUTTON,
            pszWindowTitle: w!("Storm Central"),
            pszMainInstruction: PCWSTR(text.as_ptr()),
            pfCallback: Some(hear),
            ..Default::default()
        };
        unsafe {
            let _ = TaskDialogIndirect(&c, None, None, None);
        }
    }

    fn say(text: &str) {
        unsafe { MessageBoxW(None, &HSTRING::from(text), w!("Storm Central"), MB_OK | MB_ICONWARNING | MB_SETFOREGROUND) };
    }

    fn sorry(t: &Trouble, spanish: bool, was_there: bool) -> String {
        let (what, why) = match (t, spanish) {
            (Trouble::NoWebView(e), false) => ("Storm Central needs Microsoft Edge WebView2, which couldn't be installed. Check your internet connection and run this again, or get it from Microsoft first: https://developer.microsoft.com/microsoft-edge/webview2/", e.as_str()),
            (Trouble::NoWebView(e), true) => ("Storm Central necesita Microsoft Edge WebView2, que no se pudo instalar. Revisa tu conexión a internet y ejecuta esto de nuevo, u obtenlo antes de Microsoft: https://developer.microsoft.com/microsoft-edge/webview2/", e.as_str()),
            (Trouble::DoesntStart, false) => ("The new version doesn't start on this PC, so it wasn't installed.", ""),
            (Trouble::DoesntStart, true) => ("La versión nueva no se inicia en este PC, así que no se instaló.", ""),
            (Trouble::Folder(e), false) => ("Storm Central couldn't be put in its folder. Close it and run this again.", e.as_str()),
            (Trouble::Folder(e), true) => ("No se pudo colocar Storm Central en su carpeta. Ciérralo y ejecuta esto de nuevo.", e.as_str()),
        };
        let still = match (was_there, spanish) {
            (false, _) => "",
            (true, false) => "\n\nThe version you have is still there and works.",
            (true, true) => "\n\nLa versión que tienes sigue ahí y funciona.",
        };
        let why = if why.is_empty() { String::new() } else { format!("\n\n({why})") };
        format!("{what}{still}{why}")
    }

    pub fn run() -> i32 {
        let args: Vec<String> = std::env::args().skip(1).collect();
        let has = |a: &str| args.iter().any(|x| x.eq_ignore_ascii_case(a));
        let (silent, open) = (has("/S"), has("--force-run") || !has("/S"));
        // One at a time, by the name electron-builder's installer has as well.
        let _one = unsafe { CreateMutexW(None, true, w!("67d129fe-a9d9-5861-a0ca-0ed6824af137")) };
        if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
            return 1;
        }
        if APP.is_empty() {
            return 3;
        }
        let data = std::env::var_os("APPDATA").map(std::path::PathBuf::from).unwrap_or_else(std::env::temp_dir).join("StormCentral");
        let log = Log::new(data.join("logs").join("main.log"));
        let spanish = is_spanish(&language());
        let (tell, hear) = channel();
        let l = log.clone();
        std::thread::spawn(move || {
            let r = install(APP, VERSION, &l);
            let _ = tell.send(r);
            DONE.store(true, Ordering::SeqCst);
        });
        if !silent {
            // A quick one needs no window.
            std::thread::sleep(Duration::from_millis(1500));
            if !DONE.load(Ordering::SeqCst) {
                wait_with_window(spanish);
            }
        }
        let r = hear.recv().unwrap_or(Err(Trouble::DoesntStart));
        let exe = place().join(PROGRAM);
        if let Err(t) = &r {
            log.say(&format!("setup: {t:?}"));
            if !silent {
                say(&sorry(t, spanish, exe.exists()));
            }
        }
        // Whoever was asked to restart gets an app back, the old one if need be.
        if open && exe.exists() && (r.is_ok() || has("--updated")) {
            if r.is_err() {
                wait_until_ended(Duration::from_secs(15));
            }
            let _ = Command::new(exe).args(if has("--updated") { &["--updated"][..] } else { &[] }).spawn();
        }
        if r.is_ok() { 0 } else { 2 }
    }
}
