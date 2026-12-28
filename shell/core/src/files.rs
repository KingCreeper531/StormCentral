//! Small files of the app's own: written whole or not at all, and a log that doesn't grow for good.
use std::{fs, io::Write, path::{Path, PathBuf}};

/// Writes beside the file and puts it in place, so that a power cut never leaves half of one.
pub fn write_whole(file: &Path, text: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut beside = file.as_os_str().to_owned();
    beside.push(".tmp");
    let beside = PathBuf::from(beside);
    let mut f = fs::File::create(&beside)?;
    f.write_all(text)?;
    f.sync_all()?;
    drop(f);
    fs::rename(&beside, file)
}

const LOG_MAX: u64 = 1_000_000;

/// Appends to a file, which starts anew when it passes 1 MB. Never fails: a full disk is no reason to stop watching for warnings.
#[derive(Clone)]
pub struct Log(PathBuf);

impl Log {
    pub fn new(file: PathBuf) -> Log {
        if let Some(dir) = file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if fs::metadata(&file).is_ok_and(|m| m.len() > LOG_MAX) {
            let _ = fs::write(&file, "");
        }
        Log(file)
    }
    pub fn say(&self, line: &str) {
        let line = format!("{} {}\n", now_iso(), line.replace(['\n', '\r'], " "));
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&self.0) {
            let _ = f.write_all(line.as_bytes());
        }
        if std::env::var_os("STORMCENTRAL_QUIET").is_none() {
            let _ = std::io::stdout().write_all(line.as_bytes());
        }
    }
}

/// Seconds since 1970.
pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn now_iso() -> String {
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    iso(t.as_secs(), t.subsec_millis())
}

/// 2026-12-28T18:17:19.930Z, as the old app's log has it.
fn iso(seconds: u64, ms: u32) -> String {
    let (days, s) = ((seconds / 86400) as i64, seconds % 86400);
    // Days to a date (Howard Hinnant's civil_from_days).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{ms:03}Z", s / 3600, s / 60 % 60, s % 60)
}

#[cfg(test)]
pub mod testing {
    use std::{path::PathBuf, sync::atomic::{AtomicU32, Ordering}};
    static N: AtomicU32 = AtomicU32::new(0);
    /// A folder for one test, gone afterwards.
    pub struct Dir(pub PathBuf);
    impl Dir {
        pub fn new() -> Dir {
            let d = std::env::temp_dir().join(format!("storm-core-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
            std::fs::create_dir_all(&d).unwrap();
            Dir(d)
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{testing::Dir, *};

    #[test]
    fn tells_the_time_as_the_log_does() {
        assert_eq!(iso(0, 0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_798_481_839, 930), "2026-12-28T18:17:19.930Z");
        assert_eq!(iso(1_709_164_800, 5), "2024-02-29T00:00:00.005Z");
    }

    #[test]
    fn keeps_the_log_small_and_on_one_line_each() {
        let d = Dir::new();
        let file = d.0.join("logs/main.log");
        Log::new(file.clone()).say("a\nb");
        assert!(fs::read_to_string(&file).unwrap().ends_with(" a b\n"));
        fs::write(&file, vec![b'x'; 1_000_001]).unwrap();
        Log::new(file.clone());
        assert_eq!(fs::metadata(&file).unwrap().len(), 0);
    }
}
