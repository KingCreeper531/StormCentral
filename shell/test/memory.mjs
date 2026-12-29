// @ts-check
/**
 * Windows: what an app takes of the memory and the processor, all its processes together: open on Radar, minimized, closed to
 * the tray. From outside, as a person has it, without a debugging port while it's measured. Changes this PC's app data, so
 * only for a computer that's thrown away.
 *   node shell/test/memory.mjs <name> <program> [--electron] [--minutes n] [--only open] [--note] [-- switches for the browser]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const cut = process.argv.indexOf("--");
const args = process.argv.slice(2, cut < 0 ? undefined : cut), switches = cut < 0 ? [] : process.argv.slice(cut + 1);
const [name = "", program = ""] = args;
const electron = args.includes("--electron");
const minutes = Number(args.includes("--minutes") ? args[args.indexOf("--minutes") + 1] : 10);
/** The page leaves what the app's watcher goes by, so an app that has one puts the page away in the tray. */
const leaves = args.includes("--note");
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const onlyOpen = only === "open";
const exe = path.resolve(program), PORT = 9350, SITE = "https://app.stormcentralwx.com";

const dir = mkdtempSync(path.join(tmpdir(), "storm-memory-"));
const script = path.join(dir, "look.ps1");
writeFileSync(script, `param([int]$root,[string]$do)
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public class W {
  delegate bool F(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr a, IntPtr b);
  struct R { public int a, b, c, d; }
  public static List<IntPtr> Of(uint pid) { var l = new List<IntPtr>(); EnumWindows((h, p) => { uint id; R r; GetWindowThreadProcessId(h, out id); if (id == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && (r.c - r.a > 200 || r.a < -20000)) l.Add(h); return true; }, IntPtr.Zero); return l; }
}
'@
if ($do -eq 'windows') { [W]::Of($root).Count; exit }
if ($do -eq 'minimize') { [W]::Of($root) | % { [void][W]::ShowWindow($_, 6) }; exit }
if ($do -eq 'close') { [W]::Of($root) | % { [void][W]::PostMessage($_, 0x10, 0, 0) }; exit }
$m=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | % { $m[[int]$_.IDProcess]=$_ }
Get-CimInstance Win32_Process | % { $p=$m[[int]$_.ProcessId]; "$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)|$($p.WorkingSetPrivate)|$($p.PrivateBytes)|$([double]$_.KernelModeTime+[double]$_.UserModeTime)|$($_.CommandLine -replace '\\|',' ')" }
`);
const look = (/** @type {number} */ root, /** @type {string} */ what) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, String(root), what], { encoding: "utf8", maxBuffer: 1e8 }).trim();

/** All of the app's processes, by what they do. @param {number} root */
function ours(root) {
  const all = look(root, "all").split(/\r?\n/).map((l) => l.split("|")).map(([pid, parent, n, ws, bytes, time, line = ""]) => ({ pid: Number(pid), parent: Number(parent), name: n ?? "", mb: Number(ws) / 1048576, commit: Number(bytes) / 1048576, seconds: Number(time) / 1e7, line }));
  const mine = new Set([root]);
  for (let grew = true; grew; ) { grew = false; for (const p of all) if (!mine.has(p.pid) && mine.has(p.parent)) { mine.add(p.pid); grew = true; } }
  return all.filter((p) => mine.has(p.pid)).map((p) => ({ ...p, kind: p.pid === root ? "app" : (/--utility-sub-type=\S*?([A-Za-z]+Service)/.exec(p.line)?.[1] ?? /--type=([\w-]+)/.exec(p.line)?.[1] ?? "browser") }));
}
const sum = (/** @type {any[]} */ l, /** @type {string} */ k) => Math.round(l.reduce((n, p) => n + p[k], 0));
const middle = (/** @type {number[]} */ l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0;

const start = (/** @type {string[]} */ ...more) => spawn(exe, electron ? [...switches, ...more] : [], { stdio: "ignore", env: { ...process.env, STORM_BROWSER_ARGS: [...switches, ...more].join(" ") } });
// Radar, with somebody's place, as the app opens the next time.
let child = start(`--remote-debugging-port=${PORT}`);
const target = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
if (!target) throw new Error("the app's page never came");
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
const say = (/** @type {string} */ expression) => new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data)).result?.result?.value); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } })); setTimeout(() => ok(null), 10_000); });
await until(() => say(`!!localStorage.getItem("stormcentral:v1")`), (t) => t, 40);
await wait(5000);
console.log(`${name}: set ${await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.mode = "severe"; s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); ${leaves ? `localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note()))});` : ""} const a = JSON.parse(localStorage.getItem("stormcentral:alerts:v1") ?? "null"); if (a) { a.state.settings.enabled = true; a.state.places = [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" }]; a.state.rules = [{ id: "r1", placeId: "p1", metric: "temp", op: "above", value: -90, hours: 24, enabled: true }]; localStorage.setItem("stormcentral:alerts:v1", JSON.stringify(a)); } return s.state.mode + ", alerts " + (a ? "on" : "missing"); })()`)}`);
console.log(`## ${name} | the page is of ${await say(`[...document.scripts].map((x) => /[?&]dpl=(\\w+)/.exec(x.src)?.[1]).find(Boolean) ?? "unknown"`)}`);
if (electron) ws.send(JSON.stringify({ id: 2, method: "Browser.close" })); else spawnSync(exe, ["--quit"], { stdio: "ignore" });
await until(async () => child.exitCode, (c) => c !== null, 30);
await wait(3000);

child = start();
const root = child.pid ?? 0;
await wait(20_000);
console.log(`${name}: ${look(root, "windows")} window`);
/** @type {Record<string, any>} */
const table = {};
/** @param {string} phase */
async function phase(phase) {
  const before = new Map(ours(root).map((p) => [p.pid, p.seconds])), began = Date.now();
  /** @type {any[][]} */
  const seen = [];
  /** Those that come and go too. @type {Map<number, number>} */
  const spent = new Map();
  const often = phase === "tray";
  while (Date.now() - began < minutes * 60_000) { await wait(often ? 1000 : Math.min(55_000, minutes * 15_000)); const now = ours(root); seen.push(now); for (const p of now) spent.set(p.pid, p.seconds - (before.get(p.pid) ?? 0)); }
  const last = often ? seen : seen.slice(-5), one = last.at(-1) ?? [];
  if (!one.length) throw new Error("the app has ended");
  table[phase] = { mb: middle(last.map((l) => sum(l, "mb"))), commit: middle(last.map((l) => sum(l, "commit"))), cpu: Math.round([...spent.values()].reduce((n, s) => n + s, 0) * 10) / 10, ...(often && { mean: Math.round(seen.reduce((n, l) => n + sum(l, "mb"), 0) / seen.length), most: Math.max(...seen.map((l) => sum(l, "mb"))), looks: seen.length }) };
  console.log(`${name}, ${phase}: ${JSON.stringify(table[phase])} ${one.map((p) => `${p.kind} ${Math.round(p.mb)}/${Math.round(p.commit)}`).join(", ")}`);
}
if (only !== "tray") await phase("open");
if (!onlyOpen) {
  if (only !== "tray") {
    look(root, "minimize");
    await phase("minimized");
  }
  spawnSync(exe, [], { stdio: "ignore", timeout: 20_000 });
  await wait(5000);
  look(root, "close");
  await wait(3000);
  console.log(`${name}: ${look(root, "windows")} windows after closing it to the tray`);
  // Until the page is put away.
  if (only === "tray") await wait(75_000);
  await phase("tray");
  const told = path.join(process.env.APPDATA ?? "", "StormCentral", "told.json");
  console.log(`## ${name} | kept for the page: ${existsSync(told) ? Object.entries(JSON.parse(readFileSync(told, "utf8"))).map(([k, v]) => `${k.replace("stormcentral:alerts:", "")} ${String(v).slice(0, 60)}`).join("; ") : "nothing"}`);
  const seen = readFileSync(path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log"), "utf8").split("\n").filter((l) => /watch: looked/.test(l)).map((l) => Date.parse(l.split(" ")[0] ?? ""));
  console.log(`## ${name} | looked for warnings ${seen.length} times, at most ${Math.round(Math.max(0, ...seen.slice(1).map((t, i) => t - (seen[i] ?? 0))) / 1000)} s apart`);
  // From the tray, as a second start opens it.
  const began = Date.now();
  spawnSync(exe, [], { stdio: "ignore", timeout: 20_000 });
  await until(async () => Number(look(root, "windows")), (n) => n > 0, 20);
  console.log(`${name}: a window ${Date.now() - began} ms after opening it from the tray (looking takes about a second itself)`);
  await wait(30_000);
  console.log(`## ${name} | back half a minute later: ${ours(root).map((p) => `${p.kind} ${Math.round(p.mb)}`).join(", ")}`);
}
console.log(`## ${name} | ${Object.entries(table).map(([k, v]) => `${k} ${v.mb} MB (commit ${v.commit}), ${v.cpu} s of processor${v.mean ? `, on average ${v.mean}, at most ${v.most} of ${v.looks} looks` : ""}`).join(" | ")}`);
if (only === "tray") console.log(readFileSync(path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log"), "utf8").split("\n").filter((l) => /starting|rest:|where:|moved|broken|fail|watch:/.test(l)).slice(-24).join("\n"));
spawnSync("taskkill", ["/F", "/T", "/PID", String(root)]);
await wait(1000);
rmSync(dir, { recursive: true, force: true });
process.exit(0);
