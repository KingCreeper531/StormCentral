// @ts-check
/**
 * Builds the C++ desktop app for Windows and its installer, beside scripts/shell-build.mjs, which builds the Rust one.
 *
 *   node shell-cpp/build.mjs [--tests | --probe]     → dist/shell-cpp/
 *   node shell-cpp/build.mjs --unit                  builds and runs the unit tests, also on Linux (all but Windows' own)
 *
 * It takes CMake and Visual Studio's C++ tools. STORMCENTRAL_URL and STORMCENTRAL_BACKUP_URL are the addresses it opens;
 * without them it's Storm Central's own site. STORM_APP: only an installer, with that program in it.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isFree } from "../scripts/shell-licenses.mjs";

const here = import.meta.dirname, root = path.resolve(here, "..");
const work = path.join(root, "dist", "shell-cpp-build"), out = path.join(root, "dist", "shell-cpp");
const version = process.env.STORM_VERSION || JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const windows = process.platform === "win32";
const has = (/** @type {string} */ word) => process.argv.includes(word);
/** `--tests` lets shell/test/ into the app; `--probe` only lets a test start the web view with switches of its own. */
const kind = has("--tests") ? "tests" : has("--probe") ? "probe" : "ship";

/** @param {string} cmd @param {string[]} args */
function run(cmd, ...args) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
const build = (/** @type {string} */ target) => run("cmake", "--build", work, "--config", "Release", "--target", target, "--parallel");

/** The licences of what's in it, for the file that comes with it. Stops at one that isn't free for everybody. @param {string} file */
function writeLicenses(file) {
  /** @type {[string, { version: string, license: string, text: string[], from: string }][]} */
  const all = Object.entries(JSON.parse(readFileSync(path.join(here, "deps.json"), "utf8")));
  const bad = all.filter(([, d]) => !isFree(d.license));
  if (bad.length) throw new Error(`Not free: ${bad.map(([n, d]) => `${n} (${d.license})`).join(", ")}`);
  const text = (/** @type {string} */ f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n").trim();
  const list = all.map(([n, d]) => `${n} ${d.version}: ${d.license} (${d.from})`).join("\n");
  const line = "=".repeat(80);
  const bodies = all.map(([n, d]) => `${line}\n${n} ${d.version}\n${line}\n\n${d.text.map((t) => text(path.join(work, "_deps", `${n}-src`, t))).join("\n\n")}`).join("\n\n");
  writeFileSync(file, `Storm Central\n\n${text(path.join(root, "LICENSE"))}\n\nIt contains these packages:\n\n${list}\n\n${bodies}\n`);
}

/** The feed that the installed apps read, the Electron one too: the lines electron-builder writes. @param {string} file */
function feed(file) {
  const bytes = readFileSync(file), name = path.basename(file);
  const sum = createHash("sha512").update(bytes).digest("base64");
  return `version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${sum}\n    size: ${bytes.length}\npath: ${name}\nsha512: ${sum}\nreleaseDate: '${new Date().toISOString()}'\n`;
}

/**
 * The Microsoft Store's package, with the identity and the pictures the Electron app's has (electron-builder.config.mjs), so
 * that the Store takes it for the next version of the same app. The Store signs it. MSIX_* are for a fork's own listing.
 * @param {string} app
 */
function storePackage(app) {
  const kits = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
  const kit = readdirSync(kits).filter((d) => /^10\./.test(d) && existsSync(path.join(kits, d, "x64", "makeappx.exe"))).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!kit) throw new Error("The Windows SDK (makeappx.exe) is missing");
  const stage = path.join(work, "store"), config = path.join(work, "priconfig.xml");
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(path.join(stage, "app"), { recursive: true });
  copyFileSync(app, path.join(stage, "app", "StormCentral.exe"));
  cpSync(path.join(root, "desktop", "resources", "appx"), path.join(stage, "assets"), { recursive: true });
  /** @type {Record<string, string>} */
  const words = {
    IDENTITY: process.env.MSIX_IDENTITY_NAME || "StormCentral.8571E95C8232",
    PUBLISHER: process.env.MSIX_PUBLISHER || "CN=52BC6B8C-96DD-4277-9BD0-4F00E72C021D",
    PUBLISHER_NAME: process.env.MSIX_PUBLISHER_DISPLAY_NAME || "StormCentral",
    NAME: process.env.MSIX_DISPLAY_NAME || "Storm Central",
    ABOUT: "Storm Central: open-data weather, NEXRAD radar and a spotter network.",
    VERSION: version.split("-")[0] ?? version,
  };
  const manifest = readFileSync(path.join(here, "AppxManifest.xml"), "utf8").replace(/\{([A-Z_]+)\}/g, (_, w) => (words[w] ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"));
  writeFileSync(path.join(stage, "AppxManifest.xml"), manifest);
  const tool = (/** @type {string} */ t, /** @type {string[]} */ ...args) => run(path.join(kits, kit, "x64", t), ...args);
  tool("makepri.exe", "createconfig", "/cf", config, "/dq", "en-US", "/o");
  // Every size and language in one index: without it the Store's app would come in parts by language and size.
  writeFileSync(config, readFileSync(config, "utf8").replace(/<packaging>[\s\S]*?<\/packaging>/, ""));
  tool("makepri.exe", "new", "/pr", stage, "/cf", config, "/mn", path.join(stage, "AppxManifest.xml"), "/of", path.join(stage, "resources.pri"), "/o");
  tool("makeappx.exe", "pack", "/o", "/d", stage, "/p", path.join(out, `StormCentral-${version}-store.appx`));
}

mkdirSync(work, { recursive: true });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const watch = path.join(work, "watch.js"), licenses = path.join(work, "licenses.txt");
run(process.execPath, path.join(root, "scripts", "build-watcher.mjs"), watch);
/** @type {Record<string, string>} */
const about = {
  STORM_KIND: kind, STORM_VERSION: version, STORM_WATCH: watch, STORM_LICENSES: licenses, STORM_APP: process.env.STORM_APP ?? "",
  STORM_REPO: process.env.GITHUB_REPOSITORY || "KingCreeper531/StormCentral",
  STORM_URL: process.env.STORMCENTRAL_URL || "https://app.stormcentralwx.com",
  STORM_BACKUP_URL: process.env.STORMCENTRAL_BACKUP_URL ?? "",
};
run("cmake", "-S", here, "-B", work, ...(windows ? ["-A", "x64"] : ["-DCMAKE_BUILD_TYPE=Release"]), ...Object.entries(about).map(([k, v]) => `-D${k}=${v.replaceAll("\\", "/")}`));
// What others wrote is there now, with their licences.
writeLicenses(licenses);

const made = path.join(work, "app"), setup = path.join(out, `StormCentral-Setup-${version}.exe`);
if (has("--unit")) {
  build("storm-tests");
  run(path.join(work, windows ? "Release/storm-tests.exe" : "storm-tests"));
} else if (process.env.STORM_APP) {
  build("storm-setup");
  copyFileSync(path.join(made, "storm-setup.exe"), setup);
} else {
  build("StormCentral");
  copyFileSync(path.join(made, "StormCentral.exe"), path.join(out, "StormCentral.exe"));
  if (kind !== "tests") {
    build("storm-setup");
    copyFileSync(path.join(made, "storm-setup.exe"), setup);
    writeFileSync(path.join(out, "latest.yml"), feed(setup));
    if (process.env.SKIP_MSIX !== "1") storePackage(path.join(made, "StormCentral.exe"));
  }
}
console.log(`✓ ${out}`);
