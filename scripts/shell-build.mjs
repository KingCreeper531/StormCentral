// @ts-check
/**
 * Builds the desktop app with the system's own web view (shell/): on Windows the app and its installer, on a Mac the app and
 * its .dmg. Beside `npm run desktop:dist`, which builds the Electron app.
 *
 *   node scripts/shell-build.mjs [--tests | --probe]     → dist/shell/
 *
 * STORMCENTRAL_URL and STORMCENTRAL_BACKUP_URL are the addresses it opens; without them it's Storm Central's own site.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { writeLicenses } from "./shell-licenses.mjs";

const root = path.resolve(import.meta.dirname, "..");
const shell = path.join(root, "shell");
const out = path.join(root, "dist", "shell");
const version = process.env.STORM_VERSION || JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const licenses = path.join(out, "licenses.txt");
const tests = process.argv.includes("--tests");
/** `--tests` lets shell/test/ into the app; `--probe` only lets a test start the web view with switches of its own. */
const features = tests ? ["--features", "tests"] : process.argv.includes("--probe") ? ["--features", "probe"] : [];

/** @param {string} cmd @param {string[]} args @param {Record<string, string>} [env] */
function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { cwd: shell, stdio: "inherit", env: { ...process.env, STORM_VERSION: version, STORM_LICENSES: licenses, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
/** The feed that the installed apps read, the Electron one too: the lines electron-builder writes. @param {string} file */
export function feed(file) {
  const bytes = readFileSync(file);
  const sum = createHash("sha512").update(bytes).digest("base64");
  const name = path.basename(file);
  return `version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${sum}\n    size: ${bytes.length}\npath: ${name}\nsha512: ${sum}\nreleaseDate: '${new Date().toISOString()}'\n`;
}

/**
 * The Microsoft Store's package, with the identity and the pictures the Electron app's has (electron-builder.config.mjs), so
 * that the Store takes it for the next version of the same app. The Store signs it. MSIX_* are for a fork's own listing.
 * @param {string} app
 */
function storePackage(app) {
  const kits = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
  const tools = readdirSync(kits).filter((d) => /^10\./.test(d) && existsSync(path.join(kits, d, "x64", "makeappx.exe"))).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!tools) throw new Error("The Windows SDK (makeappx.exe) is missing");
  const x = (/** @type {string} */ s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const name = x(process.env.MSIX_DISPLAY_NAME || "Storm Central");
  const about = "Storm Central: open-data weather, NEXRAD radar and a spotter network.";
  const stage = path.join(out, "store");
  mkdirSync(path.join(stage, "app"), { recursive: true });
  copyFileSync(app, path.join(stage, "app", "StormCentral.exe"));
  cpSync(path.join(root, "desktop", "resources", "appx"), path.join(stage, "assets"), { recursive: true });
  writeFileSync(
    path.join(stage, "AppxManifest.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
  <Identity Name="${x(process.env.MSIX_IDENTITY_NAME || "StormCentral.8571E95C8232")}" ProcessorArchitecture="x64" Publisher="${x(process.env.MSIX_PUBLISHER || "CN=52BC6B8C-96DD-4277-9BD0-4F00E72C021D")}" Version="${version.split("-")[0]}.0" />
  <Properties><DisplayName>${name}</DisplayName><PublisherDisplayName>${x(process.env.MSIX_PUBLISHER_DISPLAY_NAME || "StormCentral")}</PublisherDisplayName><Description>${about}</Description><Logo>assets\\StoreLogo.png</Logo></Properties>
  <Resources><Resource Language="en-US" /><Resource Language="es-US" /><Resource Language="es-MX" /></Resources>
  <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" /></Dependencies>
  <Capabilities><Capability Name="internetClient" /><rescap:Capability Name="runFullTrust" /><DeviceCapability Name="location" /></Capabilities>
  <Applications>
    <Application Id="StormCentral" Executable="app\\StormCentral.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements BackgroundColor="#0b1a33" DisplayName="${name}" Square150x150Logo="assets\\Square150x150Logo.png" Square44x44Logo="assets\\Square44x44Logo.png" Description="${about}">
        <uap:DefaultTile Wide310x150Logo="assets\\Wide310x150Logo.png" Square310x310Logo="assets\\LargeTile.png" Square71x71Logo="assets\\SmallTile.png" />
      </uap:VisualElements>
      <Extensions><uap:Extension Category="windows.protocol"><uap:Protocol Name="stormcentral"><uap:DisplayName>Storm Central</uap:DisplayName></uap:Protocol></uap:Extension></Extensions>
    </Application>
  </Applications>
</Package>
`,
  );
  const tool = (/** @type {string} */ t, /** @type {string[]} */ ...args) => run(path.join(kits, tools, "x64", t), args);
  const config = path.join(out, "priconfig.xml");
  tool("makepri.exe", "createconfig", "/cf", config, "/dq", "en-US", "/o");
  // Every size and language in one index: without it the Store's app would come in parts by language and size.
  writeFileSync(config, readFileSync(config, "utf8").replace(/<packaging>[\s\S]*?<\/packaging>/, ""));
  tool("makepri.exe", "new", "/pr", stage, "/cf", config, "/mn", path.join(stage, "AppxManifest.xml"), "/of", path.join(stage, "resources.pri"), "/o");
  tool("makeappx.exe", "pack", "/o", "/d", stage, "/p", path.join(out, `StormCentral-${version}-store.appx`));
  rmSync(config);
  rmSync(stage, { recursive: true });
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
run(process.execPath, [path.join(root, "scripts/build-watcher.mjs"), path.join(shell, "watch", "watch.js")]);
writeLicenses(process.platform === "win32" ? "x86_64-pc-windows-msvc" : process.platform === "darwin" ? "aarch64-apple-darwin" : "x86_64-unknown-linux-gnu", licenses);
if (process.platform === "win32") {
  // The C runtime goes into the program: a fresh Windows doesn't have it.
  const env = { RUSTFLAGS: "-C target-feature=+crt-static" };
  run("cargo", ["build", "--release", "--locked", "-p", "storm-central", ...features], env);
  const app = path.join(shell, "target", "release", "StormCentral.exe");
  copyFileSync(app, path.join(out, "StormCentral.exe"));
  if (!tests) {
    run("cargo", ["build", "--release", "--locked", "-p", "storm-setup"], { ...env, STORM_APP: app });
    const setup = path.join(out, `StormCentral-Setup-${version}.exe`);
    copyFileSync(path.join(shell, "target", "release", "storm-setup.exe"), setup);
    writeFileSync(path.join(out, "latest.yml"), feed(setup));
    if (process.env.SKIP_MSIX !== "1") storePackage(app);
  }
} else if (process.platform === "darwin") {
  // One app for Apple silicon and Intel, macOS 13 or newer, as the Electron one.
  const kinds = ["aarch64-apple-darwin", "x86_64-apple-darwin"];
  for (const target of kinds) {
    run("rustup", ["target", "add", target]);
    run("cargo", ["build", "--release", "--locked", "-p", "storm-central", "--target", target, ...features], { MACOSX_DEPLOYMENT_TARGET: "13.0" });
  }
  const app = path.join(out, "StormCentral.app"), inside = path.join(app, "Contents");
  for (const d of ["MacOS", "Resources/en.lproj", "Resources/es.lproj"]) mkdirSync(path.join(inside, d), { recursive: true });
  run("lipo", ["-create", ...kinds.map((k) => path.join(shell, "target", k, "release", "StormCentral")), "-output", path.join(inside, "MacOS", "StormCentral")]);
  copyFileSync(path.join(root, "desktop", "resources", "icon.icns"), path.join(inside, "Resources", "icon.icns"));
  const place = { en: "Storm Central uses your location to show the weather and warnings where you are.", es: "Storm Central usa tu ubicación para mostrar el tiempo y los avisos donde estás." };
  for (const [lang, why] of Object.entries(place)) writeFileSync(path.join(inside, "Resources", `${lang}.lproj`, "InfoPlist.strings"), `"NSLocationWhenInUseUsageDescription" = "${why}";\n"NSLocationUsageDescription" = "${why}";\n`);
  /** @param {unknown} v @returns {string} */
  const plist = (v) => (v === true ? "<true/>" : Array.isArray(v) ? `<array>${v.map(plist).join("")}</array>` : typeof v === "object" && v ? `<dict>${Object.entries(v).map(([k, x]) => `<key>${k}</key>${plist(x)}`).join("\n")}</dict>` : `<string>${String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</string>`);
  const info = {
    CFBundleIdentifier: "io.github.kingcreeper531.stormcentral", CFBundleName: "Storm Central", CFBundleDisplayName: "Storm Central", CFBundleExecutable: "StormCentral", CFBundleIconFile: "icon.icns", CFBundlePackageType: "APPL",
    CFBundleShortVersionString: version, CFBundleVersion: version, CFBundleInfoDictionaryVersion: "6.0", CFBundleDevelopmentRegion: "en", CFBundleLocalizations: ["en", "es"], LSMinimumSystemVersion: "13.0", LSApplicationCategoryType: "public.app-category.weather",
    NSHighResolutionCapable: true, NSSupportsAutomaticGraphicsSwitching: true, NSHumanReadableCopyright: "© 2026 KingCreeper531 · MIT License", NSLocationWhenInUseUsageDescription: place.en, NSLocationUsageDescription: place.en,
    CFBundleURLTypes: [{ CFBundleURLName: "Storm Central", CFBundleURLSchemes: ["stormcentral"] }],
  };
  writeFileSync(path.join(inside, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${plist(info)}</plist>\n`);
  // Ad hoc: no certificate, but Apple silicon runs it.
  run("codesign", ["--force", "--sign", "-", "--timestamp=none", app]);
  const folder = path.join(out, "dmg");
  mkdirSync(folder);
  run("cp", ["-R", app, folder]);
  run("ln", ["-s", "/Applications", path.join(folder, "Applications")]);
  run("hdiutil", ["create", "-volname", `Storm Central ${version}`, "-srcfolder", folder, "-format", "ULFO", "-ov", path.join(out, `StormCentral-${version}.dmg`)]);
  rmSync(folder, { recursive: true });
} else {
  run("cargo", ["build", "--release", "--locked", "-p", "storm-central", ...features]);
  copyFileSync(path.join(shell, "target", "release", "StormCentral"), path.join(out, "StormCentral"));
}
console.log(`✓ ${out}`);
