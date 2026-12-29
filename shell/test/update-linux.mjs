// @ts-check
/** Linux: an AppImage of the version before, with somebody's places, finds the new one on GitHub and updates itself.   node shell/test/update-linux.mjs <folder> <old> <new> */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [dir = "", old = "", next = ""] = process.argv.slice(2);
const PORT = 9362, SITE = "https://app.stormcentralwx.com", log = path.join(process.env.HOME ?? "", ".config", "StormCentral", "logs", "main.log");
const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const file = () => path.join(dir, readdirSync(dir).filter((f) => f.endsWith(".AppImage")).sort().at(-1) ?? "");
const start = () => spawn(file(), [`--remote-debugging-port=${PORT}`], { stdio: "ignore", detached: true });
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
async function quit() {
  await ask((await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json())).webSocketDebuggerUrl, "Browser.close");
  await until(async () => running(), (is) => !is, 40);
  await wait(2000);
}
const has = async () => { const v = await say(`document.readyState === "complete" && JSON.stringify([JSON.parse(localStorage.getItem("stormcentral:v1")).state.location.name, JSON.parse(localStorage.getItem("stormcentral:v1")).state.units.temp, JSON.parse(localStorage.getItem("stormcentral:alerts:v1")).state.places.map((p) => p.name), /tried=yes/.test(document.cookie)])`); return v || null; };
const WANT = JSON.stringify(["Tulsa, OK", "C", ["Moore, OK"], true]);

start();
await until(() => say(`!!localStorage.getItem("stormcentral:v1") && !!localStorage.getItem("stormcentral:alerts:v1")`), (v) => v, 60);
await wait(5000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" }; s.state.placeAsked = true; s.state.units.temp = "C"; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); const a = JSON.parse(localStorage.getItem("stormcentral:alerts:v1")); a.state.places = [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" }]; localStorage.setItem("stormcentral:alerts:v1", JSON.stringify(a)); document.cookie = "tried=yes; max-age=864000; path=/; secure"; location.reload(); })()`);
await wait(35_000);
await quit();
const from = logged().length;
start();
await wait(10_000);
const before = await until(has, (v) => v, 60);
check(before === WANT, `${old} has somebody's places`, before);
const ready = await until(() => say(`stormcentralDesktop.checkForUpdates().then((s) => s.state + " " + s.latest)`), (v) => /^ready/.test(String(v)), 300);
check(ready === `ready ${next}`, "it found the new version on GitHub and has it", [ready, logged().slice(from).split("\n").slice(-8)]);
console.log(`installs: ${await say(`stormcentralDesktop.installUpdate()`)}`);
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
console.log(failures() ? `${failures()} failed` : "all passed");
spawnSync("pkill", ["-f", "storm-central"]);
process.exit(0);
