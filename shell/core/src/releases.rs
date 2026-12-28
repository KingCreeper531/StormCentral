//! New versions, from the project's releases on GitHub. Windows reads latest.yml, which the Electron app's updater reads as
//! well: one file tells both. The Mac app only says that there's a new version.
use crate::address::https;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;
use sha2::{Digest, Sha512};

/// Compares part by part as numbers, so 0.10.0 is newer than 0.9.0. A leading v and what follows - or + don't count.
pub fn compare(a: &str, b: &str) -> std::cmp::Ordering {
    let parts = |v: &str| -> Vec<u64> { v.trim().trim_start_matches(['v', 'V']).split(['-', '+']).next().unwrap_or("").split('.').map(|n| n.parse().unwrap_or(0)).collect() };
    let (mut a, mut b) = (parts(a), parts(b));
    let n = a.len().max(b.len());
    a.resize(n, 0);
    b.resize(n, 0);
    a.cmp(&b)
}

fn is_version(v: &str) -> bool {
    let core = v.split(['-', '+']).next().unwrap_or("");
    v.len() < 40 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b".-+".contains(&b)) && core.split('.').all(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

#[derive(Debug, PartialEq, Clone)]
pub struct Update {
    pub version: String,
    /// The installer's file name in the same release.
    pub file: String,
    pub sha512: [u8; 64],
    pub size: Option<u64>,
}

/// Reads latest.yml: `version`, and of its files the one that ends as ours does. Only the few lines that electron-builder
/// writes and scripts/shell-feed.mjs does; anything else is no feed.
pub fn feed(text: &str, ending: &str) -> Option<Update> {
    let value = |line: &str, key: &str| -> Option<String> { line.trim_start().trim_start_matches("- ").strip_prefix(key)?.strip_prefix(':').map(|v| v.trim().trim_matches(['"', '\'']).to_string()) };
    let version = text.lines().find_map(|l| if l.starts_with(' ') { None } else { value(l, "version") }).filter(|v| is_version(v))?;
    let mut found: Option<(String, Option<String>, Option<u64>)> = None;
    for line in text.lines().filter(|l| l.starts_with(' ')) {
        if let Some(name) = value(line, "url") {
            if found.is_some() {
                break;
            }
            if name.ends_with(ending) {
                found = Some((name, None, None));
            }
        } else if let Some(f) = &mut found {
            if let Some(v) = value(line, "sha512") {
                f.1 = Some(v);
            } else if let Some(v) = value(line, "size") {
                f.2 = v.parse().ok();
            }
        }
    }
    let (file, sum, size) = found?;
    // A name, not a way to somewhere else.
    if !file.bytes().all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b)) || file.starts_with('.') {
        return None;
    }
    Some(Update { version, file, sha512: STANDARD.decode(sum?).ok()?.try_into().ok()?, size })
}

pub fn is_intact(file: &[u8], u: &Update) -> bool {
    u.size.is_none_or(|s| s == file.len() as u64) && Sha512::digest(file).as_slice() == u.sha512
}

/// "KingCreeper531/StormCentral" and nothing that could change the address it's put into.
pub fn is_repo(repo: &str) -> bool {
    let ok = |s: &str| !s.is_empty() && !s.starts_with('.') && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
    repo.split_once('/').is_some_and(|(a, b)| ok(a) && ok(b))
}

#[derive(Debug, PartialEq, Clone)]
pub struct Release {
    pub version: String,
    pub download: String,
}

/// A release as GitHub's API tells it, for the apps that only say that there's a new one.
pub fn release(v: &Value, ending: &str) -> Option<Release> {
    if v["draft"] == true || v["prerelease"] == true {
        return None;
    }
    let version = v["tag_name"].as_str()?.trim().trim_start_matches(['v', 'V']).to_string();
    if !is_version(&version) {
        return None;
    }
    let files: Vec<&Value> = v["assets"].as_array().map(|a| a.iter().collect()).unwrap_or_default();
    let name = format!("StormCentral-{version}{ending}");
    let file = files.iter().find(|a| a["name"] == name).or_else(|| files.iter().find(|a| a["name"].as_str().is_some_and(|n| n.to_lowercase().ends_with(&ending.to_lowercase()))));
    let link = |v: &Value| v.as_str().and_then(https);
    let download = file.and_then(|f| link(&f["browser_download_url"])).or_else(|| link(&v["html_url"]))?;
    Some(Release { version, download })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::cmp::Ordering::*;

    #[test]
    fn compares_each_part_as_a_number() {
        for (a, b, is) in [("0.10.0", "0.9.0", Greater), ("0.9.0", "0.10.0", Less), ("1.0.0", "0.99.99", Greater), ("0.5.1", "0.5.1", Equal), ("v0.6.0", "0.6.0", Equal), ("1.2", "1.2.0", Equal), ("1.2.1", "1.2", Greater), ("0.6.0-beta.1", "0.6.0", Equal)] {
            assert_eq!(compare(a, b), is, "{a} {b}");
        }
    }

    const REAL: &str = "version: 0.10.0\nfiles:\n  - url: StormCentral-Setup-0.10.0.exe\n    sha512: 3Zg/Mz4Yq3mUAV9kO7n5Wm8b1c5mCq0oV5zvB2l1m1u8JpHqvZfGqD6s0o3rj1kY9n0eXo2QdV0c4wJmM2J2aA==\n    size: 195219330\npath: StormCentral-Setup-0.10.0.exe\nsha512: 3Zg/Mz4Yq3mUAV9kO7n5Wm8b1c5mCq0oV5zvB2l1m1u8JpHqvZfGqD6s0o3rj1kY9n0eXo2QdV0c4wJmM2J2aA==\nreleaseDate: '2026-12-25T15:40:02.013Z'\n";

    #[test]
    fn reads_the_feed_the_old_app_reads() {
        let u = feed(REAL, ".exe").unwrap();
        assert_eq!((u.version.as_str(), u.file.as_str(), u.size), ("0.10.0", "StormCentral-Setup-0.10.0.exe", Some(195_219_330)));
        assert_eq!(feed(REAL, ".AppImage"), None);
        assert_eq!(feed(&REAL.replace("url: Storm", "url: ../../x/Storm"), ".exe"), None);
        assert_eq!(feed(&REAL.replace("url: Storm", "url: https://evil.example/Storm"), ".exe"), None);
        assert_eq!(feed(&REAL.replace("version: 0.10.0", "version: ../x"), ".exe"), None);
        assert_eq!(feed(&REAL.replace("sha512: 3Zg", "sha512: "), ".exe"), None);
        assert_eq!(feed("Not Found", ".exe"), None);
    }

    #[test]
    fn a_file_must_be_the_one_the_feed_means() {
        let u = Update { version: "1.0.0".into(), file: "a.exe".into(), sha512: Sha512::digest(b"abc").into(), size: Some(3) };
        assert!(is_intact(b"abc", &u));
        assert!(!is_intact(b"abd", &u) && !is_intact(b"abcd", &u));
        assert!(is_repo("KingCreeper531/StormCentral"));
        for bad in ["", "a", "a/b/c", "a/../b", "../b", "a/b?x", "a b/c"] {
            assert!(!is_repo(bad), "{bad}");
        }
    }

    #[test]
    fn finds_the_macs_file_in_a_release() {
        let at = |n: &str| format!("https://github.com/x/y/releases/download/v0.6.0/{n}");
        let r = json!({"tag_name":"v0.6.0","html_url":"https://github.com/x/y/releases/tag/v0.6.0","assets":[{"name":"StormCentral-0.6.0.apk","browser_download_url":at("StormCentral-0.6.0.apk")},{"name":"StormCentral-0.6.0.dmg","browser_download_url":at("StormCentral-0.6.0.dmg")}]});
        assert_eq!(release(&r, ".dmg"), Some(Release { version: "0.6.0".into(), download: at("StormCentral-0.6.0.dmg") }));
        assert_eq!(release(&r, ".deb").unwrap().download, "https://github.com/x/y/releases/tag/v0.6.0");
        for (k, v) in [("tag_name", json!("latest")), ("prerelease", json!(true)), ("draft", json!(true))] {
            let mut r = r.clone();
            r[k] = v;
            assert_eq!(release(&r, ".dmg"), None, "{k}");
        }
        assert_eq!(release(&json!({"tag_name":"v1.0.0","html_url":"http://example.com/","assets":[{"name":"a.dmg","browser_download_url":"javascript:alert(1)"}]}), ".dmg"), None);
        assert_eq!(release(&json!(null), ".dmg"), None);
    }
}
