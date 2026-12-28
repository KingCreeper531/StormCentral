//! The script (scripts/build-watcher.mjs makes it) goes into the program compressed.
use std::{env, fs, io::Write, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=watch.js");
    let script = fs::read("watch.js").unwrap_or_else(|e| panic!("shell/watch/watch.js: {e}. `node scripts/build-watcher.mjs` makes it."));
    let to = Path::new(&env::var("OUT_DIR").unwrap()).join("watch.js.gz");
    let mut z = flate2::write::GzEncoder::new(fs::File::create(to).unwrap(), flate2::Compression::best());
    z.write_all(&script).unwrap();
    z.finish().unwrap();
}
