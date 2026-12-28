//! What Windows and macOS each do their own way. The Linux one is for working on the app there.
#[cfg_attr(windows, path = "windows.rs")]
#[cfg_attr(target_os = "macos", path = "macos.rs")]
#[cfg_attr(target_os = "linux", path = "linux.rs")]
mod this;
#[cfg(feature = "tests")]
pub mod tests;
pub use this::*;

use std::path::{Path, PathBuf};
use storm_core::moving::Cookie;
use wry::{WebView, cookie};

/// What a window's web view tells the shell beyond what wry passes on.
pub enum Seen {
    /// A page of the app didn't load.
    Failed { url: String, why: String },
    /// Its process ended; `all`: the whole browser, so that the view is no use any more.
    Gone { all: bool, why: String },
    #[cfg_attr(not(windows), allow(dead_code))]
    FullScreen(bool),
    #[cfg_attr(not(windows), allow(dead_code))]
    Zoom(f64),
    /// A page asked for a permission, and what it was told: for the log.
    #[cfg_attr(not(windows), allow(dead_code))]
    Asked(String),
    #[cfg_attr(target_os = "linux", allow(dead_code))]
    Closed,
}

/// Where the Electron app keeps its things too: settings and places of windows go on from there.
pub fn data_dir() -> PathBuf {
    #[cfg(feature = "tests")]
    if let Some(d) = std::env::var_os("STORM_DATA") {
        return d.into();
    }
    this::settings_dir().join("StormCentral")
}

/// The page of a shell's own that `load_html` shows, by the address the system gives it.
pub fn is_own_page(url: &str) -> bool {
    url.starts_with("data:text/html") || url == "about:blank" || url.is_empty()
}

/// Takes over a sign-in. The value goes nowhere else.
pub fn set_cookie(view: &WebView, site: &str, c: &Cookie) -> wry::Result<()> {
    let host = storm_core::address::parts(site).map(|(h, _)| h).unwrap_or_default();
    let mut b = cookie::Cookie::build((c.name.as_str(), c.value.as_str())).domain(host.as_str()).path(c.path.as_str()).secure(c.secure).http_only(c.http_only);
    if let Some(s) = c.same_site {
        b = b.same_site(match s { "Lax" => cookie::SameSite::Lax, "Strict" => cookie::SameSite::Strict, _ => cookie::SameSite::None });
    }
    if let Some(t) = c.expires.and_then(|t| cookie::time::OffsetDateTime::from_unix_timestamp(t).ok()) {
        b = b.expires(t);
    }
    view.set_cookie(&b.build())
}

/// For downloads the page makes itself (a map's loop, settings): into the person's downloads, never over another file.
pub fn where_to_save(_url: String, file: &mut PathBuf) -> bool {
    if let (Some(dir), Some(name)) = (this::downloads(), file.file_name()) {
        *file = free(&dir, Path::new(name));
    }
    true
}

fn free(dir: &Path, name: &Path) -> PathBuf {
    let (stem, end) = (name.file_stem().unwrap_or_default().to_string_lossy(), name.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    (1..1000).map(|n| dir.join(if n == 1 { format!("{stem}{end}") } else { format!("{stem} ({n}){end}") })).find(|f| !f.exists()).unwrap_or(dir.join(name))
}

#[cfg(test)]
mod check {
    use super::*;

    #[test]
    fn saves_beside_what_is_there() {
        let d = std::env::temp_dir().join(format!("storm-save-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert_eq!(free(&d, Path::new("loop.mp4")), d.join("loop.mp4"));
        std::fs::write(d.join("loop.mp4"), "").unwrap();
        assert_eq!(free(&d, Path::new("loop.mp4")), d.join("loop (2).mp4"));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn knows_its_own_pages() {
        assert!(is_own_page("about:blank") && is_own_page("data:text/html;charset=utf-8,x"));
        assert!(!is_own_page("https://evil.example/") && !is_own_page("file:///x"));
    }
}
