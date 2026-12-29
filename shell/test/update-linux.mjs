// @ts-check
/** Linux: an AppImage of the version before, with somebody's places, finds the new one on GitHub and updates itself.   node shell/test/update-linux.mjs <folder> <old> <new> */
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [dir = "", old = "", next = "", feed = ""] = process.argv.slice(2);
/** With a folder of new files as the last word it looks there and not on GitHub: the app is unpacked for that, and still told that it runs from its AppImage. */
const unpacked = path.join(dir, "squashfs-root");
const PORT = 9362, SITE = "https://app.stormcentralwx.com", log = path.join(process.env.HOME ?? "", ".config", "StormCentral", "logs", "main.log");
const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const file = () => path.join(dir, readdirSync(dir).filter((f) => f.endsWith(".AppImage")).sort().at(-1) ?? "");
let first = !!feed;
const start = () => spawn(first ? path.join(unpacked, "AppRun") : file(), [`--remote-debugging-port=${PORT}`], { stdio: "ignore", detached: true, env: first ? { ...process.env, APPIMAGE: file(), APPDIR: unpacked } : process.env });
if (feed) {
  spawnSync(file(), ["--appimage-extract"], { cwd: dir, stdio: "ignore" });
  writeFileSync(path.join(unpacked, "resources", "app-update.yml"), "provider: generic\nurl: http://127.0.0.1:8124/\nupdaterCacheDirName: stormcentral-desktop-updater\n");
  http.createServer((q, r) => {
    const f = path.join(feed, path.basename(decodeURIComponent(new URL(q.url ?? "/", "http://x").pathname)));
    if (!existsSync(f)) return void ((r.statusCode = 404), r.end());
    const all = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? "");
    const a = m ? Number(m[1]) : 0, b = m?.[2] ? Number(m[2]) : all - 1;
    r.writeHead(m ? 206 : 200, { "content-length": b - a + 1, ...(m && { "content-range": `bytes ${a}-${b}/${all}` }) });
    createReadStream(f, { start: a, end: b }).pipe(r);
  }).listen(8124, "127.0.0.1");
}
const page = () => until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
async function ask(/** @type {string} */ url, /** @type {string} */ method, /** @type {object} */ params = {}) {
  const ws = new WebSocket(url);
  await new Promise((ok) => (ws.onopen = ok));
  const got = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data))); ws.onclose = () => ok(null); setTimeout(() => ok(null), 60_000); ws.send(JSON.stringify({ id: 1, method, params })); });
  ws.close();
  return /** @type {any} */ (got)?.result;
}
const say = async (/** @type {string} */ expression) => (await ask((await page()).webSocketDebuggerUrl, "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
const running = () => spawnSync("pgrep", ["-f", "storm-central"], { encoding: "utf8" }).stdout.trim() !== "";
const has = async () => { const v = await say(`document.readyState === "complete" && JSON.stringify([JSON.parse(localStorage.getItem("stormcentral:v1")).state.location.name, JSON.parse(localStorage.getItem("stormcentral:v1")).state.units.temp, JSON.parse(localStorage.getItem("stormcentral:alerts:v1")).state.places.map((p) => p.name), /tried=yes/.test(document.cookie)])`); return v || null; };
const WANT = JSON.stringify(["Tulsa, OK", "C", ["Moore, OK"], true]);

start();
await until(() => say(`!!localStorage.getItem("stormcentral:v1") && !!localStorage.getItem("stormcentral:alerts:v1")`), (v) => v, 60);
await wait(5000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" }; s.state.placeAsked = true; s.state.units.temp = "C"; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); const a = JSON.parse(localStorage.getItem("stormcentral:alerts:v1")); a.state.settings.enabled = true; a.state.places = [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" }]; localStorage.setItem("stormcentral:alerts:v1", JSON.stringify(a)); document.cookie = "tried=yes; max-age=864000; path=/; secure"; location.reload(); })()`);
await wait(35_000);
// Not closed here: an update that's there by now would be put in place without being asked for.
const from = 0;
const before = await until(has, (v) => v, 60);
check(before === WANT, `${old} has somebody's places`, before);
const ready = await until(() => say(`stormcentralDesktop.checkForUpdates().then((s) => s.state + " " + s.latest)`), (v) => /^ready/.test(String(v)), 300);
check(ready === `ready ${next}`, "it found the new version on GitHub and has it", [ready, logged().slice(from).split("\n").slice(-8)]);
// As a person does it: "Restart now" is the button chosen in the box that came by itself.
if (process.env.BY_BOX) {
  await wait(5000);
  // The box has no name, or another than the window.
  const all = spawnSync("sh", ["-c", `for w in $(xdotool search --onlyvisible --class storm; xdotool search --onlyvisible --class StormCentral); do echo "$w|$(xdotool getwindowname $w)|$(xdotool getwindowgeometry $w | tr '\\n' ' ')"; done | sort -u`], { encoding: "utf8" }).stdout.trim().split("\n");
  console.log(`## windows: ${all.join(" / ")}`);
  const box = all.find((l) => l && !/Open-data/.test(l))?.split("|")[0];
  check(box, "the box is there", all);
  if (box) { spawnSync("xdotool", ["windowactivate", "--sync", box], { timeout: 5000 }); await wait(500); spawnSync("xdotool", ["key", "Return"]); }
} else console.log(`installs: ${await say(`stormcentralDesktop.installUpdate()`)}`);
first = false;
check(await until(async () => logged().slice(from).includes(`Storm Central ${next} starting`), (v) => v, 120), "the new version has started by itself", logged().slice(from).split("\n").slice(-12));
console.log(`## files now: ${readdirSync(dir).join(", ")}`);
await wait(8000);
spawnSync("pkill", ["-f", "storm-central"]);
await until(async () => running(), (is) => !is, 20);
await wait(2000);
start();
await wait(8000);
const after = await until(has, (v) => v, 60);
check(after === WANT, "everything is there", after);
if (process.env.BY_BOX) {
  await say(`stormcentralDesktop.setSettings({ closeToTray: true }).then(JSON.stringify)`);
  const at = logged().length;
  spawnSync("wmctrl", ["-c", "Storm"]);
  await wait(200_000);
  const lines = logged().slice(at).split("\n").filter((l) => /rest:|watch:/.test(l)).map((l) => l.slice(25)).join(" / ");
  check(/page is put away/.test(lines) && /looked for warnings/.test(lines), "closed to the tray, the watcher looks", logged().split("\n").slice(-8));
  console.log(`## closed to the tray: ${lines}`);
}
console.log(failures() ? `${failures()} failed` : "all passed");
spawnSync("pkill", ["-f", "storm-central"]);
process.exit(0);
