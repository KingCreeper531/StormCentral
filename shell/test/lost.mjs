// @ts-check
/**
 * When does the Electron app lose its browser's storage? Each way several times, with what lies on the disk at every step.
 * Windows, only for a computer that's thrown away.   node shell/test/lost.mjs <old setup> <setup whose app doesn't start> [times]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [old = "", broken = "", times = "5"] = process.argv.slice(2);
const dir = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "stormcentral-desktop"), exe = path.join(dir, "StormCentral.exe");
const store = path.join(process.env.APPDATA ?? "", "StormCentral", "Local Storage", "leveldb");
const PORT = 9366, SITE = "https://app.stormcentralwx.com";
const ps = (/** @type {string} */ c) => execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8" }).trim();
const running = () => ps(`Get-CimInstance Win32_Process -Filter "Name='StormCentral.exe'" | % { "$($_.ProcessId)<$($_.ParentProcessId) $($_.CreationDate.ToString('HH:mm:ss.fff')) $(($_.CommandLine -replace '.*StormCentral.exe.?.?','' -replace '--(field|variations|enable|disable|seat|metrics|mojo|service-sandbox|standard|secure|cors|fetch|service-worker|streaming|allow|code-cache|time-ticks|launch|lang|device|num|js-flags|app-path|start-stack|crashpad|trace)\\S*','').Trim())" }`).split(/\r?\n/).filter(Boolean);
const gone = () => until(async () => running().length, (n) => n === 0, 20);
/** What's on the disk: is the place in it, and which files of when. */
function disk() {
  if (!existsSync(store)) return "no folder";
  const files = readdirSync(store).map((f) => { try { const s = statSync(path.join(store, f)); return { f, s, has: readFileSync(path.join(store, f), "latin1").includes("Tulsa") }; } catch (e) { return { f, s: null, has: String(e).includes("EBUSY") ? "locked" : false }; } });
  return `made ${statSync(store).birthtime.toISOString().slice(11, 23)}: ${files.filter((x) => !/^(LOCK|CURRENT)$/.test(x.f)).map(({ f, s, has }) => `${f} ${s?.size} ${s?.mtime.toISOString().slice(11, 23)}${has ? ` [${has === true ? "place" : has}]` : ""}`).join(", ")}`;
}
async function page() {
  const t = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ x) => x.type === "page" && x.url.startsWith(SITE))).catch(() => null), (x) => x, 60);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  const heard = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); heard.get(m.id)?.(m.result?.result?.value); };
  const send = (/** @type {string} */ method, params = {}) => new Promise((ok) => { heard.set(++id, ok); setTimeout(() => ok("no answer"), 10_000); ws.send(JSON.stringify({ id, method, params })); });
  const say = (/** @type {string} */ expression) => send("Runtime.evaluate", { expression, returnByValue: true });
  await until(() => say("document.readyState + !!localStorage.getItem('stormcentral:v1')"), (r) => r === "completetrue", 30);
  return { say, end: async () => { void send("Browser.close"); await gone(); await wait(500); } };
}
const start = (/** @type {string[]} */ ...a) => spawn(exe, a, { detached: true, stdio: "ignore" }).unref();
const hard = () => spawnSync("taskkill", ["/F", "/IM", "StormCentral.exe"], { stdio: "ignore" });
const PLACE = `(JSON.parse(localStorage.getItem("stormcentral:v1") ?? "null")?.state.location.name) + ", entries " + Object.keys(localStorage).length`;

/** @type {Record<string, (step: (s: string) => void) => Promise<void>>} */
const ways = {
  "started and ended hard after 7 s": async (step) => { start(); await wait(7000); step("before the end"); hard(); },
  "started with --updated and ended hard": async (step) => { start("--updated"); await wait(7000); step("before the end"); hard(); },
  "brought back by the installer and ended hard": async (step) => {
    spawn(broken, ["--updated", "--force-run"], { stdio: "ignore" });
    await wait(6000);
    ps("$w = New-Object -ComObject WScript.Shell; if ($w.AppActivate('Storm Central')) { Start-Sleep -Milliseconds 500; $w.SendKeys('{ENTER}') }");
    await wait(7000); step("before the end"); hard();
  },
  "brought back unasked while the old one is still ending": async (step) => {
    start(); await wait(7000);
    spawnSync("taskkill", ["/IM", "StormCentral.exe"], { stdio: "ignore" });
    spawnSync(broken, ["--updated", "/S", "--force-run"], { stdio: "ignore" });
    await wait(7000); step("before the end"); hard();
  },
  "ended hard, all with their children, 2 s after its page came": async (step) => { start(`--remote-debugging-port=${PORT}`); await page(); await wait(2000); step("before the end"); spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"], { stdio: "ignore" }); },
};

spawnSync(old, ["/S"], { stdio: "ignore" });
/** @type {Record<string, string[]>} */
const came = {};
for (let n = 0; n < Number(times); n++)
  for (const [name, way] of Object.entries(ways)) {
    const steps = /** @type {string[]} */ ([]);
    const step = (/** @type {string} */ s) => void steps.push(`    ${new Date().toISOString().slice(11, 23)} ${s}: ${disk()}\n      ${running().join("\n      ")}`);
    start(`--remote-debugging-port=${PORT}`);
    let p = await page();
    await p.say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); })()`);
    await p.end();
    step("set, and quit");
    await way(step);
    await gone();
    await wait(2000);
    step("after it");
    start(`--remote-debugging-port=${PORT}`);
    p = await page();
    const is = String(await p.say(PLACE));
    await p.end();
    (came[name] ??= []).push(is);
    console.log(`${n + 1}. ${name}: ${is}`);
    if (!is.startsWith("Tulsa")) console.log(steps.join("\n"));
  }
for (const [name, all] of Object.entries(came)) console.log(`## ${name}: kept ${all.filter((a) => a.startsWith("Tulsa")).length} of ${all.length}`);
process.exit(0);
