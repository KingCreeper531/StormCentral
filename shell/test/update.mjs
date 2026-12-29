// @ts-check
/**
 * Windows: the real 0.10.0, with somebody's places and settings, updates itself to the installer that was just built. For a
 * computer that's thrown away.   node shell/test/update.mjs <folder with the new installer and latest.yml> <its version>
 */
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [dist = "", version = ""] = process.argv.slice(2);
const home = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "stormcentral-desktop"), exe = path.join(home, "StormCentral.exe"), PORT = 9361, SITE = "https://app.stormcentralwx.com";
const log = path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log");
const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const size = () => Number(spawnSync("powershell", ["-NoProfile", "-Command", `(Get-ChildItem -Recurse -File '${home}' | Measure-Object Length -Sum).Sum`], { encoding: "utf8" }).stdout) / 1048576;
const login = () => /StormCentral/.test(spawnSync("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"], { encoding: "utf8" }).stdout ?? "");
const start = () => spawn(exe, [`--remote-debugging-port=${PORT}`], { stdio: "ignore", detached: true });
const page = () => until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
/** @param {string} expression */
async function say(expression) {
  const t = await page();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  const got = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data))); setTimeout(() => ok(null), 60_000); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  ws.close();
  return got?.result?.result?.value;
}
const has = () => say(`document.readyState === "complete" && JSON.stringify([JSON.parse(localStorage.getItem("stormcentral:v1")).state, JSON.parse(localStorage.getItem("stormcentral:alerts:v1")).state, document.cookie])`);
const brief = (/** @type {any} */ v) => { const [a, b, c] = JSON.parse(String(v)); return JSON.stringify([a.location.name, a.units.temp, b.places?.map((/** @type {any} */ x) => x.name), b.rules?.length, /tried=yes/.test(c)]); };
const stop = async () => { spawnSync("taskkill", ["/T", "/IM", "StormCentral.exe"]); await wait(2000); spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]); await wait(3000); };

const files = http.createServer((q, r) => {
  const f = path.join(dist, path.basename(decodeURIComponent(new URL(q.url ?? "/", "http://x").pathname)));
  if (!existsSync(f)) return void ((r.statusCode = 404), r.end());
  const all = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? "");
  const from = m ? Number(m[1]) : 0, to = m?.[2] ? Number(m[2]) : all - 1;
  r.writeHead(m ? 206 : 200, { "content-length": to - from + 1, "accept-ranges": "bytes", ...(m && { "content-range": `bytes ${from}-${to}/${all}` }) });
  createReadStream(f, { start: from, end: to }).pipe(r);
}).listen(8123, "127.0.0.1");

console.log(`## ${process.argv[4] ?? "0.10.0"} installed: ${Math.round(size())} MB, server inside: ${existsSync(path.join(home, "resources", "server"))}`);
// It looks as soon as it's started, and what it has found is put in place when it's closed: so it's told where before that, and isn't closed in between.
const yml = path.join(home, "resources", "app-update.yml");
if (dist === "github") console.log(`## ${readFileSync(yml, "utf8").trim().replace(/\r?\n/g, ", ")}`);
else writeFileSync(yml, "provider: generic\nurl: http://127.0.0.1:8123/\nupdaterCacheDirName: stormcentral-desktop-updater\n");
const from = 0;
start();
await until(() => say(`!!localStorage.getItem("stormcentral:v1") && !!localStorage.getItem("stormcentral:alerts:v1")`), (v) => v, 60);
await wait(5000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" }; s.state.placeAsked = true; s.state.units.temp = "C"; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); const a = JSON.parse(localStorage.getItem("stormcentral:alerts:v1")); a.state.settings.enabled = true; a.state.places = [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" }]; a.state.rules = [{ id: "r1", placeId: "p1", metric: "temp", op: "above", value: 45, hours: 24, enabled: true }]; localStorage.setItem("stormcentral:alerts:v1", JSON.stringify(a)); document.cookie = "tried=yes; max-age=864000; path=/; secure"; location.reload(); })()`);
await wait(8000);
const asked = await say(`stormcentralDesktop.setSettings({ closeToTray: true, launchAtLogin: true }).then(JSON.stringify)`);
console.log(`its settings: ${asked}`);
await wait(35_000);
console.log(`set: ${brief(await has())}`);
const ready = await until(() => say(`stormcentralDesktop.checkForUpdates().then((s) => s.state + " " + s.latest)`), (v) => /^ready/.test(String(v)), 240);
check(ready === `ready ${version}`, "it has got the new version", ready);
// As a person does it: "Restart now" in the box that came by itself.
if (process.argv[5] === "box") {
  await wait(5000);
  let said = "";
  for (const pid of spawnSync("powershell", ["-NoProfile", "-Command", "Get-Process StormCentral | ? { $_.MainWindowHandle -ne 0 } | % { $_.Id }"], { encoding: "utf8" }).stdout.split(/\s+/).filter(Boolean)) {
    said = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $A=[System.Windows.Automation.AutomationElement]; $p=New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty,${pid}); $all=[System.Windows.Automation.Condition]::TrueCondition
Add-Type 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); }'
[void][M]::SetProcessDPIAware(); $walk=[System.Windows.Automation.TreeWalker]::RawViewWalker
foreach($w in $A::RootElement.FindAll('Descendants',$p)) { if($w.Current.Name -eq 'Restart now' -and $w.Current.ClassName -match '^CC') { $up=$w; while($up -and $up.Current.ClassName -ne '#32770') { $up=$walk.GetParent($up) }; if($up) { [void][M]::SetForegroundWindow([IntPtr]$up.Current.NativeWindowHandle) }; Start-Sleep -Milliseconds 400; $r=$w.Current.BoundingRectangle; [void][M]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 300; [M]::mouse_event(2,0,0,0,0); Start-Sleep -Milliseconds 80; [M]::mouse_event(4,0,0,0,0); 'pressed'; exit } }
'none: ' + (($A::RootElement.FindAll('Descendants',$p) | % { $_.Current.ClassName + ':' + $_.Current.Name } | select -First 40) -join ', ')`], { encoding: "utf8", timeout: 60_000 }).stdout.trim();
    if (/^pressed/.test(said)) break;
  }
  check(/^pressed/.test(said), "Restart now is pressed in its box", said.slice(0, 600));
} else console.log(`installs: ${await say(`stormcentralDesktop.installUpdate()`)}`);
const began = Date.now();
check(await until(async () => logged().slice(from).includes(`Storm Central ${version} starting`), (v) => v, 240), "the new version is installed and has started by itself", logged().slice(from).split("\n").slice(-12));
console.log(`## after ${Math.round((Date.now() - began) / 1000)} s; ${Math.round(size())} MB installed`);
await wait(10_000);
await stop();
start();
await wait(8000);
const now = String(await until(has, (v) => v, 60));
console.log(`## after it: ${brief(now)}`);
const [app, alerts, cookie] = JSON.parse(now);
check(app.location.name === "Tulsa, OK" && app.units.temp === "C", "the place and the units are there", app.location);
check(alerts.places?.[0]?.name === "Moore, OK" && alerts.rules?.length === 1, "the saved place and the custom alert too", [alerts.places, alerts.rules]);
check(/tried=yes/.test(cookie), "and the cookies, with them the sign-in");
const settings = JSON.parse(String(await say(`stormcentralDesktop.getSettings().then(JSON.stringify)`)));
check(settings.closeToTray === true && settings.launchAtLogin === true && login(), "the app's settings, and opening at sign-in", settings);
check(typeof settings.notificationsBlocked === "boolean", "Windows' switch for notifications is read", settings);
check(!existsSync(path.join(home, "resources", "server")), "the old server is gone");
check((await say(`typeof stormcentralDesktop.notifications.show`)) === "function", "the page can leave its notifications to the app");
const at = logged().length;
spawnSync("powershell", ["-NoProfile", "-Command", "Get-Process StormCentral | ? { $_.MainWindowHandle -ne 0 } | % { $_.CloseMainWindow() }"], { stdio: "ignore" });
await wait(200_000);
console.log(`## closed to the tray with the site as it is: ${logged().slice(at).split("\n").filter((l) => /rest:|watch:/.test(l)).map((l) => l.slice(25)).join(" / ") || "nothing"}`);
check(/looked for warnings(?!: not)/.test(logged().slice(at)), "the watcher looked, with alerts on", logged().split("\n").slice(-6));
check(spawnSync("tasklist", ["/FI", "IMAGENAME eq StormCentral.exe"], { encoding: "utf8" }).stdout.includes("StormCentral.exe"), "still running");
await stop();
files.close();
console.log(failures() ? `${failures()} failed` : "all passed");
process.exit(0);
