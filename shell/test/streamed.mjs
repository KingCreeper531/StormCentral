// @ts-check
/**
 * Windows: whether Radar goes on in the desktop app while another window lies over all of it, as for somebody who streams that
 * window. With the page from this computer in the site's place.   node shell/test/streamed.mjs <program> <port of the page> [minutes]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [program = "", from = "3000", minutes = "10"] = process.argv.slice(2);
const SITE = "https://app.stormcentralwx.com", PORT = 9378, dir = mkdtempSync(path.join(tmpdir(), "streamed-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem"), "-days", "3", "-subj", "/CN=test"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
https.createServer({ key: readFileSync(path.join(dir, "k.pem")), cert: readFileSync(path.join(dir, "c.pem")) }, (q, r) => {
  const on = http.request({ host: "127.0.0.1", port: Number(from), path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode ?? 500, a.headers); a.pipe(r); });
  on.on("error", () => r.destroy());
  q.pipe(on);
}).listen(8443);

const file = path.join(dir, "w.ps1");
writeFileSync(file, `param([string]$do,[int]$id,[int]$x,[int]$y,[int]$w,[int]$h)
Add-Type -ReferencedAssemblies System.Drawing @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Threading; using System.Runtime.InteropServices;
public class W { delegate bool F(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool p);
  struct R { public int a, b, c, d; }
  public static IntPtr Of(uint pid) { IntPtr found = IntPtr.Zero; EnumWindows((h, p) => { uint id; R r; GetWindowThreadProcessId(h, out id); if (id == pid && IsWindowVisible(h) && GetWindowRect(h, out r) && (r.c - r.a > 200 || r.a < -20000)) found = h; return true; }, IntPtr.Zero); return found; }
  static int[] Shot(IntPtr h, out int w, out int t) { R r; GetWindowRect(h, out r); w = r.c - r.a; t = r.d - r.b; var b = new Bitmap(w, t, PixelFormat.Format32bppArgb); using (var g = Graphics.FromImage(b)) { var dc = g.GetHdc(); PrintWindow(h, dc, 2); g.ReleaseHdc(dc); } var d = b.LockBits(new Rectangle(0, 0, w, t), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); var px = new int[w * t]; Marshal.Copy(d.Scan0, px, 0, px.Length); b.UnlockBits(d); b.Dispose(); return px; }
  public static string Two(IntPtr h, int ms) { int w, t, w2, t2; var one = Shot(h, out w, out t); Thread.Sleep(ms); var two = Shot(h, out w2, out t2); if (w != w2 || t != t2) return "other size"; int map = 0, rest = 0; var colors = new System.Collections.Generic.HashSet<int>(); for (int i = 0; i < one.Length; i++) { if (i % 97 == 0) colors.Add(one[i]); if (one[i] == two[i]) continue; if (i / w < t * 0.7) map++; else rest++; } return w + "x" + t + ", " + colors.Count + " colors; changed: " + map + " px in the upper 70 %, " + rest + " below"; } }
'@
if ($do -eq 'cover') { Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.Form; $f.StartPosition='Manual'; $f.FormBorderStyle='None'; $f.BackColor='Gray'; $f.SetBounds($x,$y,$w,$h); $f.TopMost=$true; [void]$f.ShowDialog(); exit }
$win=[W]::Of($id)
if ($do -eq 'place') { [void][W]::ShowWindow($win,9); [void][W]::MoveWindow($win,$x,$y,$w,$h,$true) }
if ($do -eq 'minimize') { [void][W]::ShowWindow($win,6) }
if ($do -eq 'two') { [W]::Two($win,2300); [W]::Two($win,3700) }
`);
const args = (/** @type {(string|number)[]} */ ...a) => ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, ...a.map(String)];
const ps = (/** @type {(string|number)[]} */ ...a) => { const r = spawnSync("powershell", args(...a), { encoding: "utf8" }); return (r.stdout || r.stderr).trim().replace(/\r?\n/g, " | "); };
const child = spawn(program, [`--remote-debugging-port=${PORT}`, "--ignore-certificate-errors", "--host-resolver-rules=MAP app.stormcentralwx.com:443 127.0.0.1:8443"], { stdio: "ignore" });
const root = child.pid ?? 0;
const page = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let n = 0;
const send = (/** @type {string} */ method, /** @type {object} */ params) => new Promise((ok) => { const id = ++n; const on = (/** @type {any} */ e) => { const m = JSON.parse(String(e.data)); if (m.id !== id) return; ws.removeEventListener("message", on); ok(m.result); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => ok(undefined), 20_000); });
const say = async (/** @type {string} */ expression) => /** @type {any} */ (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
await until(() => say(`!!localStorage.getItem("stormcentral:v1")`), (v) => v, 40);
await wait(3000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.mode = "severe"; s.state.location = { lat: 38.5, lon: -96, name: "Emporia, KS", source: "search", country: "US" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); location.href = "/?mode=severe"; })()`);
await wait(6000);
ps("place", root, 0, 0, 1000, 700);
await until(() => say(`document.querySelectorAll("canvas.maplibregl-canvas").length`), (v) => v, 60);
await wait(10_000);
// Farther out, where it's raining somewhere.
for (let i = 0; i < 6; i++) { await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 450, y: 250, deltaX: 0, deltaY: 400 }); await wait(400); }
await wait(20_000);
console.log(`## play: ${await say(`(() => { const b = document.querySelector('button[aria-label="Play radar loop"]'); b?.click(); return b ? "pressed" : document.querySelector('button[aria-label="Pause radar loop"]') ? "plays already" : "no button"; })()`)}`);
await wait(25_000);
await say(`(() => { window.h = []; let frames = 0; const count = () => { frames++; requestAnimationFrame(count); }; count(); const s = () => document.querySelector('[role=slider][aria-label="Radar frame"]'); setInterval(() => { h.push([Math.round(performance.now()), document.hidden, document.querySelectorAll("canvas.maplibregl-canvas").length, s()?.getAttribute("aria-valuetext") ?? "", Number(s()?.getAttribute("aria-valuenow") ?? 0), Number(s()?.getAttribute("aria-valuemax") ?? 0), frames]); frames = 0; }, 1000); })()`);
const newest = (/** @type {any[]} */ h) => { const past = h.filter((x) => x[3] && !/estimate|forecast/.test(x[3])).sort((a, b) => b[4] - a[4])[0]; return past?.[3] ?? "none"; };
/** @param {string} what @param {any[]} h */
function report(what, h) {
  const changes = h.filter((x, i) => i && x[3] !== h[i - 1][3]).length;
  console.log(`## ${what} | ${h.length} looks in ${Math.round((h.at(-1)?.[0] - h[0]?.[0]) / 1000)} s | hidden in ${h.filter((x) => x[1]).length} | without a map in ${h.filter((x) => !x[2]).length} | the loop's time changed ${changes} times, ${new Set(h.map((x) => x[3])).size} different | frames a second: ${Math.round(h.reduce((s, x) => s + x[6], 0) / h.length)} | newest scan at the start: ${newest(h.slice(0, 45))}; at the end: ${newest(h.slice(-45))}`);
}
const heard = async () => JSON.parse(String(await say(`JSON.stringify(h.splice(0))`)));
await wait(45_000);
console.log(`## seen | the window from outside: ${ps("two", root)}`);
report("seen", await heard());
const over = spawn("powershell", args("cover", 0, -10, -10, 3000, 2000), { stdio: "ignore" });
await wait(5000);
await heard();
/** @type {any[]} */
const all = [];
for (let m = 1; m <= Number(minutes); m++) {
  await wait(55_000);
  all.push(...(await heard()));
  if (m === 1 || m % 3 === 0 || m === Number(minutes)) console.log(`## covered, minute ${m} (${new Date().toISOString().slice(11, 19)} UTC) | from outside: ${ps("two", root)}`);
}
report("covered", all);
spawnSync("taskkill", ["/F", "/T", "/PID", String(over.pid)]);
await heard();
ps("minimize", root);
await wait(80_000);
report("minimized", await heard());
console.log(`## minimized | from outside: ${ps("two", root)}`);
spawnSync("taskkill", ["/F", "/T", "/PID", String(root)]);
process.exit(0);
