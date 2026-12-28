//! Puts a new version's folder in the old one's place. At every moment one of the two is whole, and `mend` finds it after a
//! power cut: `dir` is what shortcuts and the login entry start, `new` waits beside it, `previous` is what was there.
use std::{fs, io, path::{Path, PathBuf}, thread::sleep, time::Duration};

#[derive(Clone, Debug)]
pub struct Folders {
    pub dir: PathBuf,
    pub new: PathBuf,
    pub previous: PathBuf,
    /// The program in it: a folder without it is no app.
    pub program: String,
}

impl Folders {
    pub fn beside(dir: &Path, program: &str) -> Folders {
        let with = |end: &str| { let mut n = dir.as_os_str().to_owned(); n.push(end); PathBuf::from(n) };
        Folders { dir: dir.into(), new: with(".new"), previous: with(".previous"), program: program.into() }
    }
    fn is_app(&self, d: &Path) -> bool {
        fs::metadata(d.join(&self.program)).is_ok_and(|m| m.len() > 0)
    }

    /// `tries` times, half a second apart: a virus scanner or a process on its way out can hold a file for a while.
    pub fn swap(&self, tries: u32) -> io::Result<()> {
        if !self.is_app(&self.new) {
            return Err(io::Error::other("the new version isn't whole"));
        }
        if self.dir.exists() {
            if self.is_app(&self.dir) {
                again(tries, || gone(&self.previous))?;
                again(tries, || fs::rename(&self.dir, &self.previous))?;
            } else {
                // Rests without a program: nothing to go back to.
                again(tries, || gone(&self.dir))?;
            }
        }
        if let Err(e) = again(tries, || fs::rename(&self.new, &self.dir)) {
            if self.previous.exists() {
                again(tries.max(20), || fs::rename(&self.previous, &self.dir))?;
            }
            return Err(e);
        }
        Ok(())
    }

    /// Back to what was there before. The version that's left behind goes.
    pub fn back(&self, tries: u32) -> io::Result<()> {
        if !self.is_app(&self.previous) {
            return Err(io::Error::other("there's nothing to go back to"));
        }
        again(tries, || gone(&self.new))?;
        if self.dir.exists() {
            again(tries, || fs::rename(&self.dir, &self.new))?;
        }
        if let Err(e) = again(tries, || fs::rename(&self.previous, &self.dir)) {
            let _ = fs::rename(&self.new, &self.dir);
            return Err(e);
        }
        let _ = gone(&self.new);
        Ok(())
    }

    /// After a cut between the two renames nothing is in the app's place: whichever is whole goes there. True if it had to.
    pub fn mend(&self) -> io::Result<bool> {
        if self.is_app(&self.dir) {
            return Ok(false);
        }
        let from = if self.is_app(&self.new) { &self.new } else if self.is_app(&self.previous) { &self.previous } else { return Err(io::Error::other("no version is left")) };
        gone(&self.dir)?;
        fs::rename(from, &self.dir).map(|()| true)
    }
}

fn gone(d: &Path) -> io::Result<()> {
    match fs::remove_dir_all(d) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

fn again(tries: u32, f: impl Fn() -> io::Result<()>) -> io::Result<()> {
    let mut r = f();
    for _ in 1..tries {
        if r.is_ok() {
            break;
        }
        sleep(Duration::from_millis(500));
        r = f();
    }
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::testing::Dir;

    fn app(d: &Path, what: &str) {
        fs::create_dir_all(d).unwrap();
        fs::write(d.join("app.exe"), what).unwrap();
    }
    fn is(d: &Path) -> String {
        fs::read_to_string(d.join("app.exe")).unwrap_or_default()
    }
    fn folders(d: &Dir) -> Folders {
        Folders::beside(&d.0.join("storm.central"), "app.exe")
    }

    #[test]
    fn takes_the_place_and_keeps_the_old_one() {
        let (d, f) = { let d = Dir::new(); let f = folders(&d); (d, f) };
        app(&f.dir, "old");
        fs::write(f.dir.join("big.pak"), "x").unwrap();
        app(&f.new, "new");
        f.swap(1).unwrap();
        assert_eq!((is(&f.dir), is(&f.previous), f.dir.join("big.pak").exists(), f.new.exists()), ("new".into(), "old".into(), false, false));
        // And once more: the one before the last goes.
        app(&f.new, "newer");
        f.swap(1).unwrap();
        assert_eq!((is(&f.dir), is(&f.previous)), ("newer".into(), "new".into()));
        drop(d);
    }

    #[test]
    fn goes_back() {
        let d = Dir::new();
        let f = folders(&d);
        app(&f.dir, "old");
        app(&f.new, "new");
        f.swap(1).unwrap();
        f.back(1).unwrap();
        assert_eq!((is(&f.dir), f.previous.exists(), f.new.exists()), ("old".into(), false, false));
        assert!(f.back(1).is_err());
        assert_eq!(is(&f.dir), "old");
    }

    #[test]
    fn works_where_nothing_was() {
        let d = Dir::new();
        let f = folders(&d);
        app(&f.new, "new");
        f.swap(1).unwrap();
        assert_eq!((is(&f.dir), f.previous.exists()), ("new".into(), false));
    }

    #[test]
    fn a_new_one_that_isnt_whole_changes_nothing() {
        let d = Dir::new();
        let f = folders(&d);
        app(&f.dir, "old");
        assert!(f.swap(1).is_err());
        fs::create_dir_all(&f.new).unwrap();
        fs::write(f.new.join("app.exe"), "").unwrap();
        assert!(f.swap(1).is_err());
        assert_eq!(is(&f.dir), "old");
    }

    #[test]
    fn a_cut_at_any_moment_leaves_an_app() {
        // Between the two renames.
        let d = Dir::new();
        let f = folders(&d);
        app(&f.previous, "old");
        app(&f.new, "new");
        assert!(f.mend().unwrap());
        assert_eq!(is(&f.dir), "new");
        // The new one was lost: the old one comes back.
        let d = Dir::new();
        let f = folders(&d);
        app(&f.previous, "old");
        fs::create_dir_all(&f.dir).unwrap();
        assert!(f.mend().unwrap());
        assert_eq!(is(&f.dir), "old");
        assert!(!f.mend().unwrap());
        // Nothing at all is said, not hidden.
        assert!(folders(&Dir::new()).mend().is_err());
    }
}
