// @ts-check
/** Puts this checkout's desktop/ into an installed Electron app: node shell/test/with-ours.mjs <its folder, or its .app>. For tests. */
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, readdirSync, renameSync } from "node:fs";
import path from "node:path";

const at = process.argv[2] ?? "", mac = at.endsWith(".app");
const resources = mac ? path.join(at, "Contents", "Resources") : path.join(at, "resources");
const app = path.join(resources, "app");
execFileSync(process.execPath, ["node_modules/@electron/asar/bin/asar.js", "extract", path.join(resources, "app.asar"), app], { stdio: "inherit" });
renameSync(path.join(resources, "app.asar"), path.join(resources, "app.asar.before"));
for (const f of readdirSync("desktop")) if (/^(assets|.*\.(mjs|cjs|js|html))$/.test(f)) cpSync(path.join("desktop", f), path.join(app, f), { recursive: true });
console.log("this checkout's shell is in it");
// The site's own page may not leave the note that this app goes by yet: `--note` puts one there, `--follow` for a place that moves with the computer.
if (process.argv.includes("--note")) {
  const { note } = await import("./note.mjs");
  const left = { ...note(), follows: process.argv.includes("--follow") };
  if (left.follows) (Object.assign(left.watch.settings, { watchCurrent: true }), (left.watch.places = [{ ...left.tray.place, id: "current" }]), (left.tray.place.source = "gps"));
  appendFileSync(path.join(app, "preload.cjs"), `\nif (location.protocol === "https:") setInterval(() => localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(left))}), 500);\n`);
}
// Changed, it needs a signature of its own again, and mustn't expect the file that was there.
if (mac) execFileSync("sh", ["-c", `/usr/libexec/PlistBuddy -c "Delete :ElectronAsarIntegrity" "$1/Contents/Info.plist"; codesign --force --deep -s - "$1"`, "sh", at], { stdio: "inherit" });
