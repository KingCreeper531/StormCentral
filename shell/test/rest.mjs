// @ts-check
/**
 * The page put away while the window is closed to the tray (desktop/rest.mjs), with the released app's own pages:
 *   node shell/test/rest.mjs <electron program> <its data folder> [more arguments for it]
 * Changes that app's data, so only for a computer that's thrown away.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const [program = "", data = "", ...more] = process.argv.slice(2);
const PORT = 9351;
const env = { ...process.env, STORMCENTRAL_REST_AFTER_MS: "3000" };
const child = spawn(program, [`--remote-debugging-port=${PORT}`, ...more], { stdio: "ignore", env });
const pages = () => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.filter((/** @type {any} */ t) => t.type === "page"), () => null);
const logged = () => [path.join(data, "logs", "main.log"), path.join(process.env.HOME ?? "", ".config/StormCentral/logs/main.log"), path.join(process.env.HOME ?? "", "Library/Logs/StormCentral/main.log")].map((f) => (existsSync(f) ? readFileSync(f, "utf8") : "")).join("");
/** Linux and Mac: what all its processes take, in MB (Linux: with their share of what's shared; Mac: resident, which counts that several times). */
function takes() {
  const all = spawnSync("ps", ["-axo", "pid=,ppid=,rss="], { encoding: "utf8" }).stdout.trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const mine = new Set([child.pid]);
  for (let grew = true; grew; ) { grew = false; for (const [pid = 0, parent = 0] of all) if (!mine.has(pid) && mine.has(parent)) { mine.add(pid); grew = true; } }
  const mb = (/** @type {number[]} */ [pid = 0, , rss = 0]) => {
    try { return Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"))?.[1]) / 1024; } catch { return rss / 1024; }
  };
  const ours = all.filter(([pid]) => mine.has(pid));
  const kind = (/** @type {number | undefined} */ pid) => (pid === child.pid ? "app" : (/--utility-sub-type=\S*?([A-Za-z]+Service)|--type=([\w-]+)/.exec(spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout)?.slice(1).find(Boolean) ?? "?"));
  return `${Math.round(ours.reduce((n, p) => n + mb(p), 0))} MB: ${ours.map((p) => `${kind(p[0])} ${Math.round(mb(p))}`).join(", ")}`;
}
/** @param {any} page @param {string} expression */
async function say(page, expression) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  return new Promise((ok) => {
    ws.onmessage = (e) => (ok(JSON.parse(String(e.data)).result?.result?.value), ws.close());
    ws.onclose = () => ok(null);
    ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
  });
}
const app = async () => (await pages())?.find((/** @type {any} */ t) => /^https?:/.test(t.url));

const first = await until(app, (t) => t, 60);
check(first, "the page is there");
await wait(4000);
if (process.platform !== "win32") console.log(`## open: ${takes()}`);
await say(first, `localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note({ sure: true })))})`);
await say(first, "history.replaceState(null, '', '/?mode=daily')");
await say(first, `window.stormcentralDesktop.setSettings({ closeToTray: true })`);
await wait(500);
// As a person closes it: a page's own window.close() goes past the app.
function closeWindow() {
  if (process.platform === "win32")
    spawnSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${child.pid}).CloseMainWindow()`], { stdio: "ignore" });
  else if (process.platform === "darwin")
    spawnSync("osascript", ["-e", `tell application "System Events" to tell (first process whose unix id is ${child.pid})\nset frontmost to true\nkeystroke "w" using command down\nend tell`], { stdio: "inherit" });
  else spawnSync("wmctrl", ["-c", "Storm"], { stdio: "inherit" });
}
closeWindow();
check(/page is put away/.test(await until(async () => logged(), (l) => /page is put away/.test(l), 30)) && (await until(pages, (l) => l?.length === 0, 5))?.length === 0, "closed to the tray, the page is put away", await pages());
check((await until(async () => logged(), (l) => /watch: looked for warnings/.test(l), 60)).includes("watch: looked for warnings"), "the app looks for warnings itself");
for (const s of [0, 45]) {
  await wait(s * 1000);
  if (process.platform !== "win32") console.log(`## put away, ${s} s later: ${takes()}`);
}
/** So long the page stays away, in minutes. */
const minutes = Number(process.env.MINUTES ?? 0);
await wait(20_000 + minutes * 60_000);
if (minutes) {
  const at = logged().split("\n").filter((l) => l.includes("watch: looked for warnings")).map((l) => Date.parse(l.split(" ")[0] ?? ""));
  const gap = Math.max(...[...at, Date.now()].slice(1).map((t, i) => t - (at[i] ?? 0)));
  console.log(`## Electron, the page put away for ${minutes} min: looked ${at.length} times, the longest pause ${Math.round(gap / 1000)} s`);
  check(gap < 150_000 && at.length >= minutes * 0.4, "it looked every two minutes, all the time");
}
check(!/has to watch itself|not every place/.test(logged()), "without trouble", logged().split("\n").filter((l) => /rest|watch/.test(l)));
const began = Date.now();
spawnSync(program, more, { stdio: "ignore", timeout: 20_000, env });
const back = await until(app, (t) => t, 30);
check(back, "started again, the page is back");
const kept = await until(() => say(back, `document.readyState === "complete" && JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith("stormcentral:alerts:kv:")).map((k) => [k.slice(23), localStorage[k].length]))`), (v) => v, 30);
console.log(`  loaded after ${Date.now() - began} ms: ${kept}`);
check(String(kept).includes("seen-alerts") && String(kept).includes("fired-rules"), "and knows what was told meanwhile", kept);
check(/mode=daily|daily/.test(back?.url ?? ""), "where it was", back?.url);
// Something in the note that the checks can't go on with: the page has to be back by itself, out of sight.
await say(back, `localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify({ ...note(), watch: { ...note().watch, places: "none" } }))})`);
closeWindow();
check(/has to watch itself/.test(await until(async () => logged(), (l) => /has to watch itself/.test(l), 40)), "a watcher that can't go on says so");
check(await until(app, (t) => t, 30), "and the page is back by itself");
await wait(6000);
check((await pages())?.length === 1, "to stay");
console.log(logged().split("\n").slice(-25).join("\n"));
spawnSync(process.platform === "win32" ? "taskkill" : "kill", process.platform === "win32" ? ["/F", "/T", "/PID", String(child.pid)] : [String(child.pid)]);
console.log(failures() ? `${failures()} failed` : "all passed");
process.exit(failures() ? 1 : 0);
