// Runs an app with probe.js in its page, and says how fast it's there, what it can do and how much memory all of it takes.
//   node try.mjs <name> <program> [--electron] [--minutes n] [--hide seconds]
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const [name, program, ...rest] = process.argv.slice(2);
const electron = rest.includes("--electron");
const opt = (n, d) => (rest.includes(n) ? Number(rest[rest.indexOf(n) + 1]) : d);
const minutes = opt("--minutes", 4), hide = opt("--hide", 0);
const here = import.meta.dirname, dir = mkdtempSync(path.join(tmpdir(), "trial-")), out = path.join(dir, "said.txt");
writeFileSync(out, "");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const probe = readFileSync(path.join(here, "probe.js"), "utf8");

/** Every process: number, parent, name, its own memory in MB. */
function processes() {
  if (process.platform === "win32") {
    const s = execFileSync("powershell", ["-NoProfile", "-Command", "$m=@{};Get-CimInstance Win32_PerfRawData_PerfProc_Process|%{$m[[int]$_.IDProcess]=$_.WorkingSetPrivate};Get-CimInstance Win32_Process|%{\"$($_.ProcessId)|$($_.ParentProcessId)|$($_.Name)|$($m[[int]$_.ProcessId])\"}"], { encoding: "utf8", maxBuffer: 1e8 });
    return s.trim().split(/\r?\n/).map((l) => l.split("|")).map(([p, pp, n, m]) => ({ pid: +p, parent: +pp, name: n, mb: +m / 1048576 }));
  }
  if (process.platform === "darwin") {
    const s = execFileSync("top", ["-l", "1", "-stats", "pid,ppid,mem,command"], { encoding: "utf8", maxBuffer: 1e8 });
    return s.split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+([\d.]+)([BKMG])[+-]?\s+(.*)$/.exec(l)).filter(Boolean).map(([, p, pp, m, u, n]) => ({ pid: +p, parent: +pp, name: n.trim(), mb: +m * { B: 1e-6, K: 1 / 1024, M: 1, G: 1024 }[u] }));
  }
  return readdirSync("/proc").filter((d) => /^\d+$/.test(d)).flatMap((d) => { try { const st = readFileSync(`/proc/${d}/stat`, "utf8"); const pss = Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${d}/smaps_rollup`, "utf8"))?.[1]); return [{ pid: +d, parent: +st.slice(st.lastIndexOf(")") + 2).split(" ")[1], name: st.slice(st.indexOf("(") + 1, st.lastIndexOf(")")), mb: pss / 1024 }]; } catch { return []; } });
}
const before = new Set(process.platform === "darwin" ? processes().map((p) => p.pid) : []);
const began = Date.now();
const url = "https://app.stormcentralwx.com/";
const child = electron
  ? spawn(program, ["--remote-debugging-port=9333", `--user-data-dir=${path.join(dir, "data")}`], { stdio: ["ignore", "pipe", "pipe"] })
  : spawn(program, [url, out, path.join(here, "probe.js"), path.join(dir, "data"), ...(hide ? [String(hide)] : [])], { stdio: ["ignore", "inherit", "inherit"] });
let ended = null; child.on("exit", (c, s) => (ended = c ?? s)); child.on("error", (e) => (ended = String(e)));
let log = ""; child.stdout?.on("data", (d) => (log += d)); child.stderr?.on("data", (d) => (log += d));

/** All of the app's processes. The Mac's web view starts its own beside the app, not under it: those that came since. */
function ours() {
  const all = processes(), mine = new Set([child.pid]);
  for (let grew = true; grew; ) { grew = false; for (const p of all) if (!mine.has(p.pid) && mine.has(p.parent)) { mine.add(p.pid); grew = true; } }
  return all.filter((p) => mine.has(p.pid) || (process.platform === "darwin" && !before.has(p.pid) && /com\.apple\.We|WebKit/.test(p.name)));
}
let ask = null;
async function connect() {
  for (let i = 0; i < 240 && ended === null; i++, await wait(250)) {
    const all = await fetch("http://127.0.0.1:9333/json/list").then((r) => r.json()).catch(() => []);
    const page = all.find((t) => t.type === "page" && t.url.startsWith(url)); if (!page) continue;
    const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok)); let id = 0; const asked = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); asked.get(m.id)?.(m.result); };
    const send = (method, params = {}) => new Promise((ok) => { asked.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    await send("Page.enable"); await send("Page.addScriptToEvaluateOnNewDocument", { source: probe }); await send("Runtime.evaluate", { expression: probe });
    ask = () => Promise.race([send("Runtime.evaluate", { expression: "(window.__said||[]).splice(0).join('\\n')", returnByValue: true }).then((r) => r?.result?.value ?? ""), wait(5000).then(() => "")]);
    return;
  }
}
if (electron) void connect();
/** What's on the screen, small enough for the log. */
function screen(what) {
  const f = path.join(dir, "screen.png"), j = path.join(dir, "screen.jpg");
  try {
    if (process.platform === "win32") execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -A System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);$s=New-Object Drawing.Bitmap $i,640,([int](640*$b.Height/$b.Width));$s.Save('${j}',[Drawing.Imaging.ImageFormat]::Jpeg)`]);
    else if (process.platform === "darwin") { execFileSync("screencapture", ["-x", "-t", "jpg", f]); execFileSync("sips", ["-Z", "640", "-s", "format", "jpeg", "-s", "formatOptions", "50", f, "--out", j]); }
    else execFileSync("bash", ["-c", `import -window root -resize 640x -quality 60 ${j}`]);
    console.log(`##PICTURE ${name} screen-${what} data:image/jpeg;base64,${readFileSync(j).toString("base64")}`);
  } catch (e) { console.log(`no picture: ${String(e).slice(0, 200)}`); }
}
let seen = 0; const results = {}; const until = began + minutes * 60000; let sampled = 0; let peak = 0;
while (Date.now() < until && ended === null) {
  await wait(1000);
  let lines;
  if (electron) lines = ask ? (await ask()).split("\n").filter(Boolean) : []; else { const all = readFileSync(out, "utf8").split("\n").filter(Boolean); lines = all.slice(seen); seen = all.length; }
  for (const l of lines) { let o; try { o = JSON.parse(l); } catch { continue; }
    if (o.jpg) { console.log(`##PICTURE ${name} ${o.what} ${o.jpg}`); delete o.jpg; }
    if (o.what === "first") { o.pageAskedAfter = Math.round(o.origin - began); o.paintedAfter = o.painted && Math.round(o.painted - began); }
    results[o.what ?? "engine"] = o; if (o.what === "flat" || o.what === "tilted") screen(o.what); console.log(`${name}: ${JSON.stringify(o)}`); }
  if (Date.now() - sampled > 60000) { sampled = Date.now(); const p = ours(); const sum = p.reduce((n, x) => n + x.mb, 0); peak = Math.max(peak, sum); console.log(`${name}: memory after ${Math.round((Date.now() - began) / 1000)} s: ${Math.round(sum)} MB in ${p.length}: ${p.map((x) => `${x.name} ${Math.round(x.mb)}`).join(", ")}`); }
}
if (ended !== null) console.log(`${name}: ENDED ${ended}\n${log.slice(-3000)}`);
const p = ours(); console.log(`## ${name} | asked ${results.first?.pageAskedAfter} ms | painted ${results.first?.paintedAfter} ms | memory ${Math.round(p.reduce((n, x) => n + x.mb, 0))} MB, highest seen ${Math.round(peak)} MB | loop ${JSON.stringify(results.radar?.frames)} | drag ${JSON.stringify(results.dragged?.frames)} | 3D ${JSON.stringify(results["3d"]?.frames)} | colors ${results.flat?.colors}/${results.tilted?.colors}`);
if (process.platform === "win32") spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)]); else child.kill("SIGKILL");
await wait(2000);
process.exit(0);
