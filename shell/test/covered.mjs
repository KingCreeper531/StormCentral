// @ts-check
/**
 * Windows: whether the page keeps its map while somebody can see any of it, and lets it go when nobody can. In a browser, or in
 * the app.   node shell/test/covered.mjs <name> <program> <address> [switches...]
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [name = "", program = "", site = "", ...switches] = process.argv.slice(2);
const PORT = 9377, dir = mkdtempSync(path.join(tmpdir(), "covered-"));
const file = path.join(dir, "w.ps1");
writeFileSync(file, `param([string]$do,[int]$id,[int]$x,[int]$y,[int]$w,[int]$h)
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class W { delegate bool F(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool p);
  struct R { public int a, b, c, d; }
  public static IntPtr Of(uint pid) { IntPtr found = IntPtr.Zero; EnumWindows((h, p) => { uint id; R r; GetWindowThreadProcessId(h, out id); if (id == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && (r.c - r.a > 200 || r.a < -20000)) found = h; return true; }, IntPtr.Zero); return found; } }
'@
if ($do -eq 'cover') { Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.Form; $f.Text='cover'; $f.StartPosition='Manual'; $f.FormBorderStyle='None'; $f.BackColor='Gray'; $f.SetBounds($x,$y,$w,$h); $f.TopMost=$true; [void]$f.ShowDialog(); exit }
if ($do -eq 'screen') { Add-Type -AssemblyName System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "$($b.Width) $($b.Height)"; exit }
if ($do -eq 'memory') { $m=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | % { $m[[int]$_.IDProcess]=$_.WorkingSetPrivate }; Get-CimInstance Win32_Process | % { "$($_.ProcessId)|$($_.ParentProcessId)|$($m[[int]$_.ProcessId])|$($_.CommandLine -replace '\\|',' ')" }; exit }
$win=[W]::Of($id)
if ($do -eq 'place') { [void][W]::ShowWindow($win,9); [void][W]::MoveWindow($win,$x,$y,$w,$h,$true) }
if ($do -eq 'minimize') { [void][W]::ShowWindow($win,6) }
if ($do -eq 'restore') { [void][W]::ShowWindow($win,9) }
`);
const args = (/** @type {(string|number)[]} */ ...a) => ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...a.map(String)];
const ps = (/** @type {(string|number)[]} */ ...a) => spawnSync("powershell", args(...a), { encoding: "utf8" }).stdout.trim();
const [W, H] = ps("screen").split(" ").map(Number);
console.log(`## ${name}: a screen of ${W} x ${H}`);
const child = spawn(program, [`--remote-debugging-port=${PORT}`, ...switches], { stdio: "ignore" });
const page = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(site))).catch(() => null), (t) => t, 90);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let n = 0;
const say = (/** @type {string} */ expression) => new Promise((ok) => { const id = ++n; const on = (/** @type {any} */ e) => { const m = JSON.parse(String(e.data)); if (m.id !== id) return; ws.removeEventListener("message", on); ok(m.result?.result?.value); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); setTimeout(() => ok(undefined), 20_000); });
// A place in the country without anything out for it: with a warning the map stays on purpose.
let place;
for (const [lat, lon, town] of [[36.154, -95.9928, "Tulsa, OK"], [33.749, -84.388, "Atlanta, GA"], [39.739, -104.99, "Denver, CO"], [32.776, -96.797, "Dallas, TX"], [40.713, -74.006, "New York, NY"], [27.95, -82.457, "Tampa, FL"], [33.448, -112.074, "Phoenix, AZ"]]) {
  const l = await fetch(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, { headers: { "User-Agent": "map test", Accept: "application/geo+json" } }).then((r) => r.json()).catch(() => null);
  if (l?.features?.length === 0) { place = { lat, lon, name: town, source: "search", country: "US" }; break; }
}
console.log(`## ${name}: ${place?.name ?? "no quiet place found"}`);
await until(() => say(`!!localStorage.getItem("stormcentral:v1")`), (v) => v, 40);
await wait(3000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.mode = "severe"; s.state.location = ${JSON.stringify(place)}; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); location.href = "/?mode=severe"; })()`);
const maps = () => say(`document.querySelectorAll("canvas.maplibregl-canvas").length`);
await wait(6000);
const root = child.pid ?? 0;
ps("place", root, 0, 0, Math.round((W ?? 0) / 2), (H ?? 0) - 60);
await until(maps, (v) => v, 60);
await wait(30_000);
const spot = () => say(`JSON.stringify([location.search, [...document.querySelectorAll("canvas.maplibregl-canvas")].map((c) => c.width + "x" + c.height), document.querySelector(".maplibregl-ctrl-scale")?.textContent ?? ""])`);
function memory() {
  const all = ps("memory").split(/\r?\n/).map((l) => l.split("|")).map(([pid, parent, mb, line = ""]) => ({ pid: Number(pid), parent: Number(parent), mb: Number(mb) / 1048576, line }));
  const mine = new Set([root]);
  for (let grew = true; grew; ) { grew = false; for (const p of all) if (!mine.has(p.pid) && mine.has(p.parent)) { mine.add(p.pid); grew = true; } }
  const of = (/** @type {RegExp} */ k) => Math.round(all.filter((p) => mine.has(p.pid) && k.test(p.line)).reduce((t, p) => t + p.mb, 0));
  return `pages ${of(/--type=renderer/)} MB, graphics ${of(/--type=gpu-process/)} MB, all ${of(/./)} MB`;
}
/** @param {string} what @param {() => (() => void)} make */
async function state(what, make, seconds = 85) {
  const before = await spot(), had = memory();
  await say(`window.h = []; window.hi = setInterval(() => h.push([document.hidden, document.querySelectorAll("canvas.maplibregl-canvas").length]), 1000)`);
  const undo = make();
  await wait(seconds * 1000);
  const h = JSON.parse(String(await say(`JSON.stringify(h)`))), now = memory();
  const gone = h.findIndex((/** @type {any[]} */ x) => x[1] === 0);
  await say(`window.t0 = 0; window.back = new Promise((ok) => { const i = setInterval(() => { if (!window.t0 && !document.hidden) window.t0 = performance.now(); if (window.t0 && document.querySelector("canvas.maplibregl-canvas")) { clearInterval(i); ok(Math.round(performance.now() - window.t0)); } }, 50); })`);
  undo();
  const back = await say(`Promise.race([window.back, new Promise((r) => setTimeout(r, 15000, "not within 15 s"))])`);
  await wait(6000);
  await say(`clearInterval(window.hi)`);
  const after = await spot();
  console.log(`## ${name} | ${what} | hidden ${h.filter((/** @type {any[]} */ x) => x[0]).length} of ${h.length} s; map ${gone < 0 ? "never gone" : `gone after ${gone} s, back after ${back} ms`} | before: ${had}; then: ${now}${after === before ? " | the same place and size" : ` | before ${before}, after ${after}`}`);
}
const cover = (/** @type {number[]} */ ...at) => () => { const c = spawn("powershell", args("cover", 0, ...at), { stdio: "ignore" }); return () => void spawnSync("taskkill", ["/F", "/T", "/PID", String(c.pid)]); };
const half = Math.round((W ?? 0) / 2), tall = H ?? 0;
await state("nothing over it, another window has the keyboard", cover(half + 20, 100, half - 60, 300));
await state("half covered", cover(Math.round(half / 2), 0, half, tall));
await state("covered but for a strip of 40 px", cover(40, 0, W ?? 0, tall));
await state("covered completely", cover(0, 0, W ?? 0, tall));
await state("minimized", () => { ps("minimize", root); return () => void ps("restore", root); });
spawnSync("taskkill", ["/F", "/T", "/PID", String(root)]);
process.exit(0);
