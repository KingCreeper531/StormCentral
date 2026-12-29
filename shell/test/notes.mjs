// @ts-check
/**
 * Real notifications of the installed app on Windows and the Mac: shown, pressed, taken down, told of by the page and by the
 * watcher. With a site and a weather service of its own.   node shell/test/notes.mjs <program> <its data folder>
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const [program = "", data = ""] = process.argv.slice(2);
const WIN = process.platform === "win32", ID = "io.github.kingcreeper531.stormcentral", PORT = 9444;
const tmp = mkdtempSync(path.join(tmpdir(), "notes-")), log = WIN ? path.join(data, "logs", "main.log") : path.join(process.env.HOME ?? "", "Library", "Logs", "StormCentral", "main.log");
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"), "-out", path.join(tmp, "c.pem"), "-days", "30", "-subj", "/CN=storm.test"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
/** @type {{ alerts: object[] }} */
const web = { alerts: [] };
const tornado = (/** @type {string} */ id) => { const at = (/** @type {number} */ m) => new Date(Date.now() + m * 60_000).toISOString(); return { id, type: "Feature", geometry: null, properties: { id, areaDesc: "Tulsa, OK", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert", sent: at(-1), effective: at(-1), onset: at(-1), expires: at(40), ends: at(40), headline: "", description: "A tornado.", instruction: "Take cover now.", senderName: "NWS Tulsa OK", affectedZones: [], references: [], parameters: { VTEC: [`/O.NEW.KTSA.TO.W.00${id.slice(-2)}.261228T2210Z-271228T2250Z/`] } } }; };
https.createServer({ key: readFileSync(path.join(tmp, "k.pem")), cert: readFileSync(path.join(tmp, "c.pem")) }, (q, r) => {
  const u = new URL(q.url ?? "/", "https://x");
  if (q.headers.host?.startsWith("api.weather.gov")) {
    if (!u.searchParams.get("point")) return void ((r.statusCode = 404), r.end("{}"));
    r.setHeader("content-type", "application/geo+json");
    return void r.end(JSON.stringify({ type: "FeatureCollection", updated: new Date(Date.now() - 15_000).toISOString(), features: web.alerts }));
  }
  if (u.pathname.startsWith("/api") || !q.headers.host?.startsWith("app.storm")) return void ((r.statusCode = 503), r.end("{}"));
  if (u.pathname.startsWith("/_next")) return void r.end("");
  r.setHeader("content-type", "text/html");
  r.end(`<title>Storm Central</title><script src="/_next/static/x.js"></script><h1>App</h1><script>localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note()))})</script>`);
}).listen(8443);

const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const ps = (/** @type {string} */ s) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", s], { encoding: "utf8", timeout: 60_000 });
const osa = (/** @type {string} */ s) => spawnSync("osascript", ["-e", s], { encoding: "utf8", timeout: 40_000 });
/** @type {import("node:child_process").ChildProcess} */
let child;
const switches = ["--ignore-certificate-errors", "--host-resolver-rules=MAP * 127.0.0.1:8443, EXCLUDE 127.0.0.1", `--remote-debugging-port=${PORT}`];
const run = (/** @type {string[]} */ ...more) => spawn(program, more, { stdio: "ignore", env: { ...process.env, STORMCENTRAL_REST_AFTER_MS: "1500" } });
const pages = () => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.filter((/** @type {any} */ x) => x.type === "page")).catch(() => []);
const app = () => pages().then((l) => l.find((/** @type {any} */ x) => x.url.startsWith("https://app.storm")));
/** @param {string} expression */
async function say(expression) {
  const t = await until(app, (x) => x, 40);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  const got = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data))); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  ws.close();
  return got.result?.result?.value;
}
function closeWindow() {
  if (WIN) return ps(`(Get-Process -Id ${child.pid}).CloseMainWindow()`);
  return osa(`tell application "System Events" to tell (first process whose unix id is ${child.pid})\nset frontmost to true\nkeystroke "w" using command down\nend tell`);
}
/** What the system itself has of the app's notifications. */
function there() {
  if (WIN) return ps(`[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('${ID}') | % { ($_.Content.GetElementsByTagName('text') | % { $_.InnerText }) -join ' / ' }`).stdout.trim();
  // Where the Mac keeps what lies in its notification center: a property list for each.
  const dir = spawnSync("getconf", ["DARWIN_USER_DIR"], { encoding: "utf8" }).stdout.trim();
  const db = [path.join(process.env.HOME ?? "", "Library/Group Containers/group.com.apple.usernoted/db2/db"), path.join(dir, "com.apple.notificationcenter/db2/db")].find(existsSync);
  if (!db) return "no list found";
  const r = spawnSync("sqlite3", ["-readonly", db, `select hex(r.data) from record r join app a on a.app_id = r.app_id where lower(a.identifier) = '${ID}'`], { encoding: "utf8" });
  if (r.status) return `can't be read: ${r.stderr}`;
  return r.stdout.trim().split("\n").filter(Boolean).map((h) => { const t = Buffer.from(h, "hex"); return /Tornado Warning/.test(t.toString("latin1") + t.toString("utf16le")) ? "Tornado Warning" : "another"; }).join(" / ");
}
/** As a person presses it, on the screen. */
function press() {
  if (!WIN) {
    const r = osa(`tell application "System Events" to tell (first process whose bundle identifier is "com.apple.notificationcenterui")\nrepeat with w in windows\nrepeat with e in (entire contents of w)\ntry\nif (role of e is "AXGroup") and ((subrole of e) starts with "AXNotificationCenter") then\nperform action "AXPress" of e\nreturn "pressed"\nend if\nend try\nend repeat\nend repeat\nreturn "nothing to press"\nend tell`);
    return (r.stdout || r.stderr).trim();
  }
  return ps(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; Add-Type 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e); [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e); }'
# Off the screen after some seconds, it lies in the notification center: Windows and N.
[M]::keybd_event(0x5B,0,0,0); [M]::keybd_event(0x4E,0,0,0); [M]::keybd_event(0x4E,0,2,0); [M]::keybd_event(0x5B,0,2,0); Start-Sleep 3
$root=[System.Windows.Automation.AutomationElement]::RootElement; $all=[System.Windows.Automation.Condition]::TrueCondition
foreach($w in $root.FindAll('Children',$all)) { if($w.Current.ClassName -match 'CASCADIA|Progman') { continue }
  foreach($e in $w.FindAll('Descendants',$all)) { if($e.Current.Name -like '*Tornado Warning*') { $r=$e.Current.BoundingRectangle; [void][M]::SetCursorPos([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2)); Start-Sleep -Milliseconds 300; [M]::mouse_event(2,0,0,0,0); [M]::mouse_event(4,0,0,0,0); "pressed: $($e.Current.Name)"; exit } } }
'nothing to press; windows: ' + (($root.FindAll('Children',$all) | % { $_.Current.ClassName + ':' + $_.Current.Name }) -join ', ')`).stdout.trim();
}
const visible = () => (WIN ? ps(`(Get-Process -Id ${child.pid}).MainWindowHandle`).stdout.trim() !== "0" : /true/.test(osa(`tell application "System Events" to (count of windows of (first process whose unix id is ${child.pid})) > 0`).stdout));
const away = (/** @type {number} */ n) => until(async () => (logged().match(/page is put away/g) ?? []).length >= n, (v) => v, 40);

rmSync(data, { recursive: true, force: true });
rmSync(log, { force: true });
mkdirSync(data, { recursive: true });
writeFileSync(path.join(data, "settings.json"), JSON.stringify({ closeToTray: true, trayHintShown: true }));
child = run(...switches);
check(await until(app, (x) => x, 60), "started", await pages());
await wait(3000);
console.log("1 told of by the page, then put away, then pressed");
const shown = await say(`stormcentralDesktop.notifications.show({ tag: "stormcentral-7", title: "Tornado Warning: Tulsa, OK", body: "Until 4:45 PM.", silent: false, stays: true })`);
check(shown === true, "the page hears that it's shown", [shown, logged().split("\n").filter((l) => /notification/.test(l))]);
await until(async () => there(), (t) => /Tornado Warning/.test(t), 20);
console.log(`## the system has: ${there() || "nothing"}`);
closeWindow();
check(await away(1), "put away", logged().split("\n").slice(-4));
await wait(1000);
const still = there();
check(/Tornado Warning/.test(still), "it's still there", still);
console.log(`## failed ones in the log: ${logged().split("\\n").filter((l) => /notification failed/.test(l)).join(" / ") || "none"}`);
const pressed = press();
console.log(`## ${pressed}`);
if (/^pressed/.test(pressed)) {
  check(await until(async () => visible(), (v) => v, 15), "pressed, the window is there");
  check(!/Tornado Warning/.test(await until(async () => there(), (t) => !/Tornado Warning/.test(t), 20)), "and it's gone", there());
} else {
  console.log("## a press can't be tried on this machine");
  run();
  await until(app, (x) => x, 30);
  await wait(2500);
  await say(`stormcentralDesktop.notifications.close("stormcentral-7")`);
  check(!/Tornado Warning/.test(await until(async () => there(), (t) => !/Tornado Warning/.test(t), 20)), "told of by a page before this one, taken down by this one", there());
}
console.log("2 told of by the watcher, taken down by the page");
await until(app, (x) => x, 30);
await wait(2500);
closeWindow();
check(await away(2), "put away");
web.alerts = [tornado("urn:oid:t.21")];
check(/Tornado Warning/.test(await until(async () => there(), (t) => /Tornado Warning/.test(t), 100)), "told of", there());
console.log(`## the system has: ${there() || "nothing"}`);
run();
await until(app, (x) => x, 30);
await wait(2500);
const list = JSON.parse(String(await say(`stormcentralDesktop.notifications.showing().then(JSON.stringify)`)));
check(list.length === 1, "the page sees it", list);
await say(`stormcentralDesktop.notifications.close(${JSON.stringify(list[0]?.tag ?? "")})`);
check(!/Tornado Warning/.test(await until(async () => there(), (t) => !/Tornado Warning/.test(t), 20)), "and takes it down", there());
console.log("3 told of by the watcher, cancelled");
web.alerts = [tornado("urn:oid:t.22")];
closeWindow();
check(await away(3), "put away");
check(/Tornado Warning/.test(await until(async () => there(), (t) => /Tornado Warning/.test(t), 100)), "told of", there());
web.alerts = [];
const at = Date.now();
check(!/Tornado Warning/.test(await until(async () => there(), (t) => !/Tornado Warning/.test(t), 200)), "taken down", there());
console.log(`## after ${Math.round((Date.now() - at) / 1000)} s`);
console.log(logged().split("\n").filter((l) => /notification|rest:|fail/.test(l)).slice(-15).join("\n"));
if (WIN) spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)]);
else child.kill("SIGKILL");
console.log(failures() ? `${failures()} failed` : "all passed");
process.exit(0);
