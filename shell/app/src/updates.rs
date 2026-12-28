//! New versions. On Windows the installer is downloaded and checked against the feed that the Electron app reads as well
//! (latest.yml), and runs when the app quits. The Store's version is updated by the Store. A Mac only hears that there's one.
use serde_json::{Value, json};
use std::{io::Read, path::PathBuf, sync::{Arc, Mutex}, time::Duration};
use storm_core::{files::Log, releases::{self, Release, Update}};

pub const VERSION: &str = match option_env!("STORM_VERSION") { Some(v) => v, None => "0.0.0-dev" };
pub const REPO: &str = match option_env!("GITHUB_REPOSITORY") { Some(v) => v, None => "KingCreeper531/StormCentral" };
const EVERY: Duration = Duration::from_secs(4 * 3600);
/// Settings asks when it opens and again from its button; one answer does for both.
const FRESH: Duration = Duration::from_secs(60);
const MOST: u64 = 400 << 20;

#[derive(Clone, Copy, PartialEq, Debug)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum How {
    /// Built by somebody for themselves.
    Not,
    Store,
    Installs,
    Tells,
}

#[derive(Clone, Debug)]
pub enum News {
    /// Downloaded, and checked.
    Ready(String),
    Available(Release),
    /// The answer to somebody's question in the menu.
    Asked(Result<Value, ()>),
}

#[derive(Default)]
struct State {
    latest: Option<String>,
    downloading: bool,
    ready: Option<(String, PathBuf)>,
    available: Option<Release>,
    looked: Option<std::time::Instant>,
}

#[derive(Clone)]
pub struct Updates {
    pub how: How,
    dir: PathBuf,
    log: Log,
    state: Arc<Mutex<State>>,
    say: Arc<dyn Fn(News) + Send + Sync>,
}

fn agent() -> ureq::Agent {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    // The system's own certificates and TLS, as the web view has them.
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    ureq::Agent::config_builder().tls_config(tls).https_only(cfg!(not(feature = "tests"))).timeout_connect(Some(Duration::from_secs(20))).timeout_global(Some(Duration::from_secs(1800))).user_agent(format!("StormCentral/{VERSION}")).build().into()
}

/// Where releases are; a test has its own.
fn base() -> String {
    #[cfg(feature = "tests")]
    if let Ok(at) = std::env::var("STORM_RELEASES") {
        return at;
    }
    format!("https://github.com/{REPO}/releases")
}

fn get(url: &str, most: u64) -> Result<Vec<u8>, String> {
    let mut r = agent().get(url).call().map_err(|e| e.to_string())?;
    let mut all = vec![];
    r.body_mut().as_reader().take(most + 1).read_to_end(&mut all).map_err(|e| e.to_string())?;
    if all.len() as u64 > most { Err("too large".into()) } else { Ok(all) }
}

impl Updates {
    pub fn new(how: How, dir: PathBuf, log: Log, say: impl Fn(News) + Send + Sync + 'static) -> Updates {
        let how = if releases::is_repo(REPO) && VERSION != "0.0.0-dev" || cfg!(feature = "tests") { how } else { How::Not };
        Updates { how, dir, log, state: Default::default(), say: Arc::new(say) }
    }

    /// Now and every four hours.
    pub fn start(&self) {
        if matches!(self.how, How::Not | How::Store) {
            return;
        }
        let me = self.clone();
        std::thread::spawn(move || loop {
            me.look(false);
            std::thread::sleep(EVERY);
        });
    }

    /// For Settings: the answer as desktop/updater.mjs gives it. Takes as long as the network does.
    pub fn status(&self) -> Value {
        match self.how {
            How::Not => json!({ "state": "unsupported", "current": VERSION, "latest": null }),
            How::Store => json!({ "state": "store", "current": VERSION, "latest": null }),
            _ => {
                let went = self.look(true);
                let s = self.state.lock().unwrap();
                let latest = s.latest.clone();
                if s.ready.is_some() {
                    json!({ "state": "ready", "current": VERSION, "latest": latest })
                } else if s.downloading {
                    json!({ "state": "downloading", "current": VERSION, "latest": latest })
                } else if let Some(r) = &s.available {
                    json!({ "state": "available", "current": VERSION, "latest": latest, "downloadUrl": r.download })
                } else if !went {
                    json!({ "state": "error", "current": VERSION, "latest": latest })
                } else {
                    json!({ "state": "current", "current": VERSION, "latest": latest.unwrap_or(VERSION.into()) })
                }
            }
        }
    }

    pub fn ready(&self) -> Option<PathBuf> {
        self.state.lock().unwrap().ready.as_ref().map(|(_, f)| f.clone())
    }
    pub fn available(&self) -> Option<Release> {
        self.state.lock().unwrap().available.clone()
    }

    /// False when nobody answered.
    fn look(&self, asked: bool) -> bool {
        {
            let mut s = self.state.lock().unwrap();
            if s.ready.is_some() || s.downloading || (asked && s.looked.is_some_and(|t| t.elapsed() < FRESH)) {
                return true;
            }
            s.looked = None;
        }
        let went = match self.how {
            How::Installs => self.look_for_installer(),
            _ => self.look_for_release(),
        };
        match &went {
            Ok(()) => self.state.lock().unwrap().looked = Some(std::time::Instant::now()),
            Err(e) => self.log.say(&format!("updates: check failed: {e}")),
        }
        went.is_ok()
    }

    fn look_for_release(&self) -> Result<(), String> {
        let text = get(&format!("https://api.github.com/repos/{REPO}/releases/latest"), 4 << 20)?;
        let r = serde_json::from_slice(&text).ok().and_then(|v| releases::release(&v, ".dmg")).ok_or("the latest release has no version or download")?;
        let mut s = self.state.lock().unwrap();
        let known = s.available.as_ref() == Some(&r);
        s.latest = Some(r.version.clone());
        if releases::compare(&r.version, VERSION).is_gt() {
            s.available = Some(r.clone());
            drop(s);
            if !known {
                self.log.say(&format!("updates: {} is available", r.version));
                (self.say)(News::Available(r));
            }
        }
        Ok(())
    }

    fn look_for_installer(&self) -> Result<(), String> {
        let text = String::from_utf8(get(&format!("{}/latest/download/latest.yml", base()), 64 << 10)?).map_err(|e| e.to_string())?;
        let u = releases::feed(&text, ".exe").ok_or("the feed can't be read")?;
        let mut s = self.state.lock().unwrap();
        s.latest = Some(u.version.clone());
        if !releases::compare(&u.version, VERSION).is_gt() {
            return Ok(());
        }
        s.downloading = true;
        drop(s);
        let me = self.clone();
        std::thread::spawn(move || {
            let got = me.fetch(&u);
            let mut s = me.state.lock().unwrap();
            s.downloading = false;
            match got {
                Ok(file) => {
                    s.ready = Some((u.version.clone(), file));
                    drop(s);
                    me.log.say(&format!("updates: {} is ready", u.version));
                    (me.say)(News::Ready(u.version));
                }
                Err(e) => {
                    s.looked = None;
                    drop(s);
                    me.log.say(&format!("updates: {} couldn't be downloaded: {e}", u.version));
                }
            }
        });
        Ok(())
    }

    fn fetch(&self, u: &Update) -> Result<PathBuf, String> {
        let file = self.dir.join(&u.file);
        if std::fs::read(&file).is_ok_and(|b| releases::is_intact(&b, u)) {
            return Ok(file);
        }
        self.log.say(&format!("updates: downloading {}", u.version));
        let bytes = get(&format!("{}/download/v{}/{}", base(), u.version, u.file), MOST)?;
        if !releases::is_intact(&bytes, u) {
            return Err("the file isn't the one the feed means".into());
        }
        let _ = std::fs::remove_dir_all(&self.dir);
        storm_core::files::write_whole(&file, &bytes).map_err(|e| e.to_string())?;
        Ok(file)
    }
}
