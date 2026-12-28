#!/usr/bin/env bash
# Loads the background runner's script in the engine the app has it in: the one of Capacitor's plugin, out of node_modules,
# with the few things it wants of Android made up (android.c). In Node it can be fine and still not start on a phone.
#   node scripts/build-runner.mjs /tmp/runner.js && bash scripts/runner-engine/check.sh /tmp/runner.js
# On 64-bit Intel Linux only, with a JDK and gcc.
set -euo pipefail
[ "$(uname -sm)" = "Linux x86_64" ] || { echo "only on Linux x86_64" >&2; exit 2; }
[ $# -gt 0 ] || { echo "usage: check.sh <script>..." >&2; exit 2; }
here=$(cd "$(dirname "$0")" && pwd)
aar="$here/../../node_modules/@capacitor/background-runner/android/src/main/libs/android-js-engine-release.aar"

jars="${ANDROID_TEST_JARS:-$HOME/.cache/storm-central-android-test}"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$jars"
unzip -q "$aar" classes.jar 'jni/x86_64/*' -d "$out"
path="$out:$out/classes.jar"
while read -r sum file; do
  jar="$jars/${file##*/}"
  echo "$sum  $jar" | sha256sum -c --status 2>/dev/null ||
    curl -fsS --retry 6 --retry-all-errors -m 60 -o "$jar" "https://repo1.maven.org/maven2/$file"
  echo "$sum  $jar" | sha256sum -c --quiet
  path="$path:$jar"
done <<'JARS'
3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796 org/json/json/20250517/json-20250517.jar
858b902696da9cf585ab9d98ffc1c2712269828354dfe9107e3711b084a36468 org/jetbrains/kotlin/kotlin-stdlib/1.9.24/kotlin-stdlib-1.9.24.jar
JARS

# Android's libraries by their names, with this system's own behind them.
gcc -w -shared -fPIC -o "$out/libc.so" "$here/android.c" -Wl,-soname,libc.so -Wl,--no-as-needed -lm
for lib in m dl log android; do gcc -shared -o "$out/lib$lib.so" -x c /dev/null -Wl,-soname,"lib$lib.so"; done
# Android names the version of what it asks for ("LIBC"), which nothing here has: without those tables, any will do.
node - "$out" <<'JS'
const { readFileSync, writeFileSync } = require("node:fs");
const [, , out] = process.argv;
for (const name of ["libJSEngine.so", "libandroid_js_engine.so"]) {
  const elf = readFileSync(`${out}/jni/x86_64/${name}`);
  const [heads, size, count] = [Number(elf.readBigUInt64LE(32)), elf.readUInt16LE(54), elf.readUInt16LE(56)];
  for (let i = 0; i < count; i++) {
    const head = heads + i * size;
    // PT_DYNAMIC
    if (elf.readUInt32LE(head) !== 2) continue;
    for (let at = Number(elf.readBigUInt64LE(head + 8)); elf.readBigUInt64LE(at); at += 16) {
      // DT_VERSYM, DT_VERNEED and DT_VERNEEDNUM become DT_DEBUG, which nobody reads.
      if ([0x6ffffff0n, 0x6ffffffen, 0x6fffffffn].includes(elf.readBigUInt64LE(at))) elf.writeBigUInt64LE(0x15n, at);
    }
  }
  writeFileSync(`${out}/${name}`, elf);
}
JS
javac -encoding UTF-8 -d "$out" -cp "$path" "$here/Check.java"
LD_LIBRARY_PATH="$out" java -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Djava.library.path="$out" -cp "$path" Check "$@"
