//! One app at a time. A second start hands its words to the first and ends, so a shortcut or a stormcentral:// link brings back
//! a window that's in the tray.
use interprocess::local_socket::{ListenerOptions, Name, Stream, prelude::*};
use std::{io::{BufRead, BufReader, Read, Write}, path::Path, time::Duration};

#[cfg(windows)]
fn name(data: &Path) -> std::io::Result<Name<'static>> {
    use interprocess::local_socket::GenericNamespaced;
    // One per person: two accounts on a PC each have their own app.
    let who = data.to_string_lossy().to_lowercase().bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x100000001b3));
    format!("storm-central-{who:x}").to_ns_name::<GenericNamespaced>()
}

#[cfg(not(windows))]
fn name(data: &Path) -> std::io::Result<Name<'static>> {
    use interprocess::local_socket::GenericFilePath;
    data.join("one").to_fs_name::<GenericFilePath>().map(Name::into_owned)
}

/// False: another one runs, and has been told. `on` gets the words of every later start.
pub fn claim(data: &Path, args: &[String], on: impl Fn(Vec<String>) + Send + 'static) -> bool {
    let _ = std::fs::create_dir_all(data);
    let Ok(listen) = name(data).and_then(|n| ListenerOptions::new().name(n).create_sync()) else {
        crate::system::let_others_forward();
        if let Ok(mut s) = name(data).and_then(Stream::connect) {
            let _ = s.write_all(format!("{}\n", serde_json::json!(args)).as_bytes());
            return false;
        }
        // Left behind by one that crashed (a Mac's is a file): take its place.
        #[cfg(not(windows))]
        {
            let _ = std::fs::remove_file(data.join("one"));
            if let Ok(l) = name(data).and_then(|n| ListenerOptions::new().name(n).create_sync()) {
                serve(l, on);
            }
        }
        return true;
    };
    serve(listen, on);
    true
}

fn serve(listen: interprocess::local_socket::Listener, on: impl Fn(Vec<String>) + Send + 'static) {
    std::thread::spawn(move || {
        for s in listen.incoming() {
            let Ok(s) = s else {
                std::thread::sleep(Duration::from_millis(200));
                continue;
            };
            let mut line = String::new();
            if BufReader::new(s.take(32_000)).read_line(&mut line).is_ok() {
                on(serde_json::from_str(&line).unwrap_or_default());
            }
        }
    });
}
