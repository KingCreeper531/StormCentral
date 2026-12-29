// @ts-check
/**
 * Every box of the installed app, on Windows, the Mac and Linux: whether the app goes on while it's up, whether one ever
 * stands without a window that's seen, and whether a warning rings in time after ten minutes in the tray with a new version there.
 * With a site, a weather service and a list of versions of its own.   node shell/test/boxes.mjs <name> <program> <its data folder> [minutes]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const [name = "", program = "", data = "", minutes = "10"] = process.argv.slice(2);
const WIN = process.platform === "win32", MAC = process.platform === "darwin", PORT = 9446, INSPECT = 9447;
const log = MAC ? path.join(process.env.HOME ?? "", "Library", "Logs", "StormCentral", "main.log") : path.join(data, "logs", "main.log");
const tmp = mkdtempSync(path.join(tmpdir(), "boxes-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "30", "-subj", "/CN=storm.test"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
const web = { alerts: /** @type {object[]} */ ([]), version: "0.99.0" };
const tornado = (/** @type {string} */ id) => { const at = (/** @type {number} */ m) => new Date(Date.now() + m * 60_000).toISOString(); return { id, type: "Feature", geometry: null, properties: { id, areaDesc: "Tulsa, OK", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert", sent: at(0), effective: at(0), onset: at(0), expires: at(40), ends: at(40), headline: "", description: "A tornado.", instruction: "Take cover now.", senderName: "NWS Tulsa OK", affectedZones: [], references: [], parameters: { VTEC: [`/O.NEW.KTSA.TO.W.00${id.slice(-2)}.261228T2210Z-271228T2250Z/`] } } }; };
https.createServer({ key: readFileSync(path.join(tmp, "k.pem")), cert: readFileSync(path.join(tmp, "c.pem")) }, (q, r) => {
  const u = new URL(q.url ?? "/", "https://x"), host = q.headers.host ?? "";
  if (host.startsWith("api.github.com")) return void r.end(JSON.stringify({ tag_name: `v${web.version}`, assets: [".dmg", "-linux-amd64.deb", "-linux-arm64.deb", "-linux-x86_64.AppImage"].map((e) => ({ name: `StormCentral-${web.version}${e}`, browser_download_url: `https://github.com/x/${e}` })) }));
  if (host.startsWith("api.weather.gov")) {
    if (!u.searchParams.get("point")) return void ((r.statusCode = 404), r.end("{}"));
    r.setHeader("content-type", "application/geo+json");
    return void r.end(JSON.stringify({ type: "FeatureCollection", updated: new Date(Date.now() - 15_000).toISOString(), features: web.alerts }));
  }
  if (u.pathname.startsWith("/api") || !host.startsWith("app.storm")) return void ((r.statusCode = 503), r.end("{}"));
  if (u.pathname.startsWith("/_next")) return void r.end("");
  r.setHeader("content-type", "text/html");
  if (u.pathname === "/broadcast") return void r.end(`<title>Picture</title><h1>On air</h1><script>addEventListener("beforeunload", (e) => e.preventDefault())</script>`);
  r.end(`<title>Storm Central</title><script src="/_next/static/x.js"></script><h1>App</h1><script>localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note()))})</script>`);
}).listen(8443);

const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
/** @type {import("node:child_process").ChildProcess} */
let child;
/** @type {number | string | null} */
let ended = null;
// Linux without a desktop: a stand-in for the answer to whether there is a tray.
if (process.platform === "linux") { mkdirSync(path.join(tmp, "bin")); writeFileSync(path.join(tmp, "bin/gdbus"), "#!/bin/sh\necho \"(<true>,)\"\n", { mode: 0o755 }); process.env.PATH = `${path.join(tmp, "bin")}:${process.env.PATH}`; }
const args = ["--ignore-certificate-errors", "--host-resolver-rules=MAP * 127.0.0.1:8443, EXCLUDE 127.0.0.1", `--remote-debugging-port=${PORT}`, `--inspect=${INSPECT}`, ...(process.platform === "linux" ? ["--no-sandbox"] : [])];
/** @param {string[]} more */
async function start(...more) {
  ended = null;
  // Started from a terminal that is closed then: nobody reads what it prints.
  setTimeout(() => child.stdout?.destroy(), 1000);
  child = spawn(program, [...args, ...more], { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, HTTPS_PROXY: "", https_proxy: "", HTTP_PROXY: "", http_proxy: "", STORMCENTRAL_REST_AFTER_MS: "4000" } });
  child.on("exit", (code, signal) => (ended = code ?? signal));
  await until(async () => fetch(`http://127.0.0.1:${INSPECT}/json/list`).then((r) => r.json()).then((l) => l[0], () => null), (t) => t, 30);
  await until(() => main("process.getBuiltinModule('module') && 1"), (v) => v === 1, 20);
  // What the app shows and says from here on, and its menus.
  await main(`(() => { const { app, dialog, Menu, Notification } = globalThis.E = process.getBuiltinModule("module").createRequire(process.resourcesPath + "/app/x.js")("electron");
    const T = globalThis.T = { boxes: [], told: [], tray: null };
    for (const kind of ["showMessageBox", "showMessageBoxSync", "showErrorBox"]) { const real = dialog[kind]; dialog[kind] = (...a) => { const win = a.length > 1 && typeof a[0] === "object" ? a[0] : null, o = a.at(-1); const b = { kind, message: o.message ?? String(o), window: win ? (win.isVisible() ? "seen" : "hidden") : "none", title: win?.getTitle() }; T.boxes.push(b); const r = real(...a); if (r?.then) r.then((x) => (b.response = x.response)); else b.response = r ?? 0; return r; }; }
    const build = Menu.buildFromTemplate; Menu.buildFromTemplate = (t) => { if (t.some((i) => i.label === "Open Storm Central")) T.tray = t; return build.call(Menu, t); };
    const show = Notification.prototype.show; Notification.prototype.show = function () { const t = [Date.now(), this.title, "asked for"]; T.told.push(t); T.note = this; this.once("show", () => (t[2] = "shown by the system")); this.once("failed", (_e, why) => (t[2] = "failed: " + why)); return show.call(this); }; })()`);
}
/** In the app's main process. "held" when it doesn't answer. @param {string} expression @returns {Promise<any>} */
async function main(expression, patience = 5000) {
  const t = await fetch(`http://127.0.0.1:${INSPECT}/json/list`, { signal: AbortSignal.timeout(patience) }).then((r) => r.json()).then((l) => l[0], () => null);
  return t ? evaluate(t.webSocketDebuggerUrl, expression, patience) : "held";
}
/** @param {string} url @param {string} expression @param {number} patience */
async function evaluate(url, expression, patience) {
  const ws = new WebSocket(url);
  const got = await Promise.race([wait(patience).then(() => "held"), new Promise((ok) => { ws.onerror = () => ok("held"); ws.onmessage = (e) => ok(JSON.parse(String(e.data)).result); ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); })]);
  ws.close();
  if (got?.exceptionDetails) console.log(`## ${name} | error: ${got.exceptionDetails.exception?.description ?? got.exceptionDetails.text}`);
  return got === "held" ? got : got?.result?.value;
}
const pages = () => fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).then((l) => l.filter((/** @type {any} */ x) => x.type === "page"), () => []);
const ours = (at = "https://app.storm") => pages().then((l) => l.find((/** @type {any} */ x) => x.url.startsWith(at)));
/** In the page. @param {string} expression */
const page = async (expression, at = "https://app.storm", patience = 5000) => { const t = await until(() => ours(at), (x) => x, 40); return t ? evaluate(t.webSocketDebuggerUrl, expression, patience) : "no page"; };
const seen = () => main(`E.BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => w.getTitle())`);
const boxes = async () => /** @type {{ kind: string, message: string, window: string, title: string, response?: number }[]} */ (await main("T.boxes"));
const last = async () => { const b = await boxes(); return Array.isArray(b) ? b.at(-1) : undefined; };
/** The app's own doing while the box is up: its main process for 20 s, and what it looks for. */
async function goesOn(/** @type {string} */ what) {
  let yes = 0;
  for (let i = 0; i < 8; i++) { if ((await main("1", 1500)) === 1) yes++; await wait(1000); }
  check(yes === 8, `${what}: the app goes on`, `${yes} of 8`);
}
/** As a person answers: the button with that name. @param {string} label @param {string[]} keys */
async function answer(label, ...keys) {
  const n = (await boxes()).length - 1;
  const done = async (s = 6) => until(async () => (ended !== null ? "ended" : (await boxes())?.[n]?.response), (v) => v !== undefined, s);
  if (WIN) {
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $A=[System.Windows.Automation.AutomationElement]; $p=New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty,${child.pid}); $all=[System.Windows.Automation.Condition]::TrueCondition
Add-Type 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); }'
[void][M]::SetProcessDPIAware(); $walk=[System.Windows.Automation.TreeWalker]::RawViewWalker
foreach($w in $A::RootElement.FindAll('Descendants',$p)) { if($w.Current.Name -eq '${label.replaceAll("'", "''")}' -and $w.Current.ClassName -match '^CC') { $up=$w; while($up -and $up.Current.ClassName -ne '#32770') { $up=$walk.GetParent($up) }; if($up) { [void][M]::SetForegroundWindow([IntPtr]$up.Current.NativeWindowHandle) }; Start-Sleep -Milliseconds 400; $r=$w.Current.BoundingRectangle; [void][M]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 300; [M]::mouse_event(2,0,0,0,0); Start-Sleep -Milliseconds 80; [M]::mouse_event(4,0,0,0,0); 'pressed'; exit } }
'none: ' + (($A::RootElement.FindAll('Descendants',$p) | % { $_.Current.ClassName + ':' + $_.Current.Name } | select -First 40) -join ', ')`], { encoding: "utf8", timeout: 60_000 });
    if (!/^pressed/.test(r.stdout)) console.log(`## ${name} | ${(r.stdout || r.stderr).trim().slice(0, 700)}`);
  } else if (MAC) {
    const r = spawnSync("osascript", ["-e", `tell application "System Events" to tell (first process whose unix id is ${child.pid})\nset out to ""\nrepeat with w in windows\nrepeat with s in sheets of w\nset out to out & "[" & (description of every button of s) & "|" & (name of every button of s) & "]"\nrepeat with e in buttons of s\nif (name of e is "${label}") or (title of e is "${label}") then\nclick e\nreturn "pressed"\nend if\nend repeat\nend repeat\nend repeat\nreturn "none: " & (count of windows) & out\nend tell`], { encoding: "utf8", timeout: 60_000 });
    if (!/^pressed/.test(r.stdout)) console.log(`## ${name} | ${(r.stdout || r.stderr).trim().slice(0, 700)}`);
  } else for (const k of keys) { spawnSync("xdotool", ["key", k]); await wait(300); }
  return done();
}
/** The notification, as a person presses it on the screen. */
async function press() {
  if (MAC) return (spawnSync("osascript", ["-e", `tell application "System Events" to tell (first process whose bundle identifier is "com.apple.notificationcenterui")\nrepeat with w in windows\nrepeat with e in (entire contents of w)\ntry\nif (role of e is "AXGroup") and ((subrole of e) starts with "AXNotificationCenter") then\nperform action "AXPress" of e\nreturn "pressed"\nend if\nend try\nend repeat\nend repeat\nreturn "nothing to press"\nend tell`], { encoding: "utf8", timeout: 40_000 }).stdout ?? "").trim();
  if (!WIN) return "no notifications to press here";
  return spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; Add-Type 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e); }'
[void][M]::SetProcessDPIAware(); [M]::keybd_event(0x5B,0,0,0); [M]::keybd_event(0x4E,0,0,0); [M]::keybd_event(0x4E,0,2,0); [M]::keybd_event(0x5B,0,2,0); Start-Sleep 3
$root=[System.Windows.Automation.AutomationElement]::RootElement; $all=[System.Windows.Automation.Condition]::TrueCondition
foreach($w in $root.FindAll('Children',$all)) { if($w.Current.ClassName -match 'CASCADIA|Progman') { continue }
  foreach($e in $w.FindAll('Descendants',$all)) { if($e.Current.Name -like '*Tornado Warning*') { $r=$e.Current.BoundingRectangle; [void][M]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 300; [M]::mouse_event(2,0,0,0,0); [M]::mouse_event(4,0,0,0,0); "pressed: $($e.Current.Name)"; exit } } }
'nothing to press'`], { encoding: "utf8", timeout: 60_000 }).stdout.trim();
}
const closeWindow = () => main(`(E.BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Storm Central")?.close(), 1)`);
const away = (/** @type {number} */ n) => until(async () => (logged().match(/page is put away/g) ?? []).length >= n, (v) => v, 40);
const again = () => spawnSync(program, args.filter((a) => a === "--no-sandbox"), { stdio: "ignore", timeout: 15_000 });
const tray = (/** @type {RegExp} */ label) => main(`(() => { const i = T.tray?.find((x) => ${label}.test(x.label ?? "")); if (!i) return null; i.click(); return i.label; })()`);
const ready = () => main(`(() => { const u = process.getBuiltinModule("module").createRequire(E.app.getAppPath() + "/x.js")("electron-updater").autoUpdater; u.emit("update-available", { version: "0.99.0" }); u.emit("update-downloaded", { version: "0.99.0" }); return 1; })()`);
const told = async (/** @type {number} */ since) => /** @type {number} */ (await until(async () => { const t = await main("T.told"); return Array.isArray(t) ? t.find(([at, title]) => at >= since && /Tornado/.test(title))?.[0] : 0; }, (v) => v, 150));
const NOTICE = !WIN;

rmSync(data, { recursive: true, force: true });
rmSync(log, { force: true });
mkdirSync(data, { recursive: true });
writeFileSync(path.join(data, "settings.json"), JSON.stringify({ closeToTray: true, trayHintShown: true }));

console.log(`1 ${minutes} minutes in the tray, with a new version there`);
await start("--hidden");
check(await until(ours, (x) => x, 60), "started out of sight", await pages());
// A Mac isn't told by --hidden, but by its login items.
if ((await seen())?.length) await closeWindow();
check(await away(1), "the page is put away", logged().split("\n").slice(-6));
if (failures()) { child.kill("SIGKILL"); console.log(`## ${name} | ${failures()} FAILED at the start: ${JSON.stringify(logged().split("\n").slice(-6))}`); process.exit(0); }
if (WIN) await ready();
else check(await until(async () => /updates: 0\.99\.0 is available/.test(logged()), (v) => v, 30), "a new version is there", logged().split("\n").filter((l) => /updates/.test(l)));
const t0 = Date.now();
let missed = 0;
while (Date.now() - t0 < Number(minutes) * 60_000) { if ((await main("1", 3000)) !== 1) missed++; await wait(10_000); }
check(missed === 0, "it answered all the time", missed);
check((await boxes())?.length === 0, "and no box is up", await boxes());
const at = Date.now();
web.alerts = [tornado("urn:oid:t.31")];
const rang = await told(at);
check(rang && rang - at < 75_000, "a warning rings", rang ? `after ${Math.round((rang - at) / 1000)} s` : "not in 150 s");
console.log(`## ${name} | the warning rang ${rang ? `${Math.round((rang - at) / 1000)} s after it was there` : "not"}`);

await wait(3000);
console.log(`## ${name} | ${JSON.stringify(await main("T.told.map((t) => t.slice(1))"))}`);
console.log("2 a warning was just told: no question about the version by itself");
const nothing = async (/** @type {string} */ what) => { await wait(6000); check((await seen())?.length > 0 && (await count()) === 0, `${what}: the window is there, and no box`, [await seen(), await boxes()]); };
const count = async () => (await boxes()).length;
const shown = async () => { const t = await main("T.told"); return Array.isArray(t) ? t.length : 0; };
const moved = (/** @type {number} */ m) => main(`(() => { const was = Date.now; Date.now = () => was() + ${m} * 60_000; return 1; })()`);
again();
await nothing("opened from outside");
await closeWindow();
check(await away(2), "closed: put away again", logged().split("\n").slice(-4));
await tray(/^Open Storm Central/);
await nothing("opened by the tray's menu");
await closeWindow();
check(await away(3), "closed: put away again", logged().split("\n").slice(-4));
const before2 = await shown();
web.alerts = [tornado("urn:oid:t.32")];
check(await until(shown, (n) => n > before2, 150), "another warning is told by the watcher");
await wait(2000);
const pressed = await press();
console.log(`## ${name} | ${pressed}`);
if (!/^pressed/.test(pressed)) await main(`(T.note.emit("click"), 1)`);
await nothing("opened by the notification");

console.log("2b an hour and a minute later");
await closeWindow();
check(await away(4), "closed: put away again", logged().split("\n").slice(-4));
await moved(61);
again();
let b = await until(last, (x) => x, 20);
check(b && b.window === "seen" && /0\.99\.0/.test(b.message), "the question is there, held by the window", [b, await seen()]);
await goesOn("with it");
const n2 = await shown();
void page(`stormcentralDesktop.notifications.show({ tag: "stormcentral-9", title: "Tornado Warning: Norman, OK", body: "Until 4:45 PM.", silent: false, stays: true })`);
await until(shown, (n) => n > n2, 10);
b = await until(last, (x) => x?.response !== undefined, 10);
check(b?.response === 1, "a warning comes, told by the page: the question goes by itself, as with Later", b);
await tray(/^(Version|Restart)/);
await until(count, (n) => n > 1, 10);
b = await last();
check((await count()) === 2 && b?.response === undefined && /0\.99\.0/.test(b?.message ?? ""), "but the tray's line asks at once", b);
await goesOn("with it");
check((await answer("Later", "Escape")) === 1, "answered: Later", await last());
closeWindow();
check(await away(5), "and the page is put away again", logged().split("\n").slice(-4));
console.log(`## ${name} | the box then: ${JSON.stringify(await last())}`);

console.log("3 from the tray's menu, with the window closed");
console.log(`## ${name} | the tray's menu: ${JSON.stringify(await main("T.tray?.map((i) => i.label).filter(Boolean)"))}`);
const n3 = (await boxes()).length;
await tray(/Check for updates/);
await until(boxes, (l) => l.length > n3, 25);
b = (await boxes())[n3];
check(b?.window === "seen", "Check for updates: a box with its window", [b, await seen()]);
await goesOn("with it");
if (b && b.response === undefined) await answer(NOTICE ? "Later" : "OK", "Escape");
console.log(`## ${name} | ${JSON.stringify(await last())}`);

console.log("4 About, with the window closed");
// Closed with a box up: on a Mac that takes the box along.
await tray(/^(Version|Restart)/);
await wait(2500);
closeWindow();
await wait(3000);
console.log(`## ${name} | closed with the box up: ${JSON.stringify([await last(), await seen()])}`);
if ((await last())?.response === undefined) await answer("Later", "Escape");
closeWindow();
await until(seen, (v) => Array.isArray(v) && !v.length, 10);
const find = `const all = (m) => m.items.flatMap((i) => [i, ...(i.submenu ? all(i.submenu) : [])]);`;
const n4 = (await boxes()).length;
await main(`(() => { ${find} all(E.Menu.getApplicationMenu()).find((i) => /^About/.test(i.label)).click(); return 1; })()`);
await until(boxes, (l) => l.length > n4, 15);
b = (await boxes())[n4];
check(b?.window === "seen", "a box with its window", [b, await seen()]);
await goesOn("with it");
await answer("OK", "Return");

console.log("4b the tray's line about the new version, with the window minimized");
await main(`(E.BrowserWindow.getAllWindows()[0].minimize(), 1)`);
await wait(2500);
const n4b = (await boxes()).length;
const line = await tray(/^(Version|Restart)/);
await until(boxes, (l) => l.length > n4b, 10);
b = (await boxes())[n4b];
check(line && b && /0\.99\.0/.test(b.message), "the box is there", [line, b, await main(`E.BrowserWindow.getAllWindows().map((w) => [w.isVisible(), w.isMinimized(), w.isFocused()])`)]);
await goesOn("with it");
await answer("Later", "Escape");

console.log("5 a picture on air");
await page(`(window.open("/broadcast?desk=1", "picture", "width=640,height=360"), 1)`);
check(await until(() => ours("https://app.stormcentralwx.com/broadcast"), (x) => x, 15), "it's open", await pages());
await wait(1500);
await page(`(document.body.click(), 1)`, "https://app.stormcentralwx.com/broadcast");
const n5 = (await boxes()).length;
await main(`(E.BrowserWindow.getAllWindows().find((w) => /broadcast/.test(w.webContents.getURL())).close(), 1)`);
await until(boxes, (l) => l === "held" || l.length > n5, 10);
b = (await boxes())?.[n5];
check(b && /picture is on air/.test(b.message) && b.kind === "showMessageBox", "closing it asks", b);
await goesOn("with it");
check((await answer("Stay on air", "Escape")) === 0 && (await ours("https://app.stormcentralwx.com/broadcast")), "Stay on air: it's there", await last());
const PICTURE = "https://app.stormcentralwx.com/broadcast";
const onPicture = async (/** @type {string} */ what) => { await page(`(window.mark = 1, document.body.click(), 1)`, PICTURE); const n = await count(); await main(`(E.BrowserWindow.getAllWindows().find((w) => /broadcast/.test(w.webContents.getURL())).${what}, 1)`); await until(count, (c) => c > n, 10); };
await onPicture("webContents.reload()");
await answer("Close the picture", "Tab", "Return");
await wait(2500);
check((await ours(PICTURE)) && (await page("window.mark ?? 0", PICTURE)) === 0, "reloaded, asked and let go: it has loaded anew", await last());
await onPicture("close()");
await answer("Close the picture", "Tab", "Return");
check(!(await until(() => ours(PICTURE), (x) => !x, 10)), "closed, asked and let go: it's gone", await last());
await page(`(window.open("/broadcast?desk=1", "picture", "width=640,height=360"), 1)`);
await until(() => ours(PICTURE), (x) => x, 15);
await wait(1500);
await page(`(document.body.click(), 1)`, PICTURE);
void main(`(setTimeout(() => E.app.quit(), 50), 1)`);
await wait(2500);
b = await last();
check(b && /You're on air/.test(b.message) && b.window === "seen", "quitting asks", b);
await goesOn("with it");
check((await answer("Stay on air", "Escape")) === 0 && (await ours("https://app.stormcentralwx.com/broadcast")) && ended === null, "Stay on air: both are there", await last());

console.log("6 an error nobody caught, and the page's own question");
const n6 = (await boxes()).length;
await main(`(setTimeout(() => { throw new Error("made up") }, 50), 1)`);
await wait(2000);
await goesOn("after the error");
check((await boxes())?.length === n6 && /error: Error: made up/.test(logged()), "no box, and it's in the log", await last());
void page(`confirm("Delete this report?")`, "https://app.stormcentralwx.com/?", 1000).catch(() => {});
const main_ = (await pages()).find((/** @type {any} */ x) => x.url.startsWith("https://app.storm") && !/broadcast/.test(x.url));
if (main_) void evaluate(main_.webSocketDebuggerUrl, `confirm("Delete this report?")`, 1500);
await wait(2500);
console.log(`## ${name} | the page's question: ${JSON.stringify(await last())}`);
await goesOn("with the page's question");
await answer("Cancel", "Escape");
await wait(1000);

console.log("7 End the broadcast");
void main(`(setTimeout(() => E.app.quit(), 50), 1)`);
await wait(2500);
check(/You're on air/.test((await last())?.message ?? ""), "quitting asks", await last());
await answer("End the broadcast", "Tab", "Return");
if (process.platform === "linux" && (await until(async () => ended, (e) => e !== null, 4)) === null) { console.log(`## ${name} | ${JSON.stringify(await last())}`); void main(`E.app.quit()`); await wait(1500); for (const k of ["Left", "Return"]) spawnSync("xdotool", ["key", k]); }
check((await until(async () => ended, (e) => e !== null, 15)) === 0, "the app ends", ended);
check(logged().length < 100_000, "the log is short", logged().length);
const all = logged().split("\n").filter((l) => /rest:|error|fail|updates:/.test(l));
console.log(all.slice(-14).join("\n"));
if (ended === null) WIN ? spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)]) : child.kill("SIGKILL");
console.log(`## ${name} | ${failures() ? `${failures()} FAILED` : "all passed"}`);
process.exit(0);
