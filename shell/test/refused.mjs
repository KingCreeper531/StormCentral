// @ts-check
/**
 * What a page hears of a notification that Windows won't show: by its switches for everybody's and for this app's. And whether
 * the app's watcher, with the page put away, takes such a one for told.   node shell/test/refused.mjs <name> <program> [--edge] [--away]
 * Changes this PC's settings, so only for a computer that's thrown away.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const [name = "", program = ""] = process.argv.slice(2);
const edge = process.argv.includes("--edge"), away = process.argv.includes("--away");
const PORT = 9391, SITE = "https://app.stormcentralwx.com", ID = edge ? "MSEdge" : "io.github.kingcreeper531.stormcentral";
const reg = (/** @type {string[]} */ ...a) => spawnSync("reg", a, { encoding: "utf8" });
const all = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications", one = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\${ID}`;
const set = (/** @type {string} */ k, /** @type {string} */ n, /** @type {number} */ v) => reg("add", k, "/v", n, "/t", "REG_DWORD", "/d", String(v), "/f");
const log = path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log");
const said = () => (existsSync(log) ? readFileSync(log, "utf8") : "");

async function one_() {
  const dir = mkdtempSync(path.join(tmpdir(), "refused-"));
  const args = [`--remote-debugging-port=${PORT}`, ...(edge ? [`--user-data-dir=${dir}`, "--no-first-run", SITE] : [])];
  const from = said().length;
  const child = spawn(program, args, { stdio: "ignore", env: { ...process.env, STORM_BROWSER_ARGS: args[0], STORMCENTRAL_REST_AFTER_MS: "2000", STORM_REST_AFTER_MS: "2000" } });
  const list = () => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ x) => x.type === "page" && x.url.startsWith(SITE))).catch(() => null);
  const t = await until(list, (x) => x, 60);
  const browser = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
  /** @param {string} url @param {string} method @param {object} params */
  const send = async (url, method, params) => {
    const ws = new WebSocket(url);
    await new Promise((ok) => (ws.onopen = ok));
    const got = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data))); setTimeout(() => ok("no answer"), 30_000); ws.send(JSON.stringify({ id: 1, method, params })); });
    ws.close();
    return got?.result?.result?.value ?? JSON.stringify(got);
  };
  if (edge) {
    // Held open: what's granted ends with the one who granted it.
    const ws = new WebSocket(browser.webSocketDebuggerUrl);
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ id: 1, method: "Browser.grantPermissions", params: { origin: SITE, permissions: ["notifications"] } }));
  }
  await wait(4000);
  const js = `new Promise((ok) => { const at = performance.now(), heard = [], say = (w) => heard.push(w + " " + Math.round(performance.now() - at) + " ms"); try { const n = new Notification("Try", { body: "x", tag: "try", requireInteraction: true }); for (const w of ["show", "error", "close"]) n.addEventListener(w, () => say(w)); say("made"); } catch (e) { say("thrown: " + e); } setTimeout(() => ok("permission " + Notification.permission + ": " + heard.join(", ")), 12000); })`;
  console.log(`## ${name} | ${state} | page: ${await send(t.webSocketDebuggerUrl, "Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true })}`);
  if (edge) {
    const worker = `navigator.serviceWorker.getRegistration().then(async (r) => { if (!r) return "no worker"; try { await r.showNotification("Try", { tag: "w" }); } catch (e) { return "refused: " + e; } await new Promise((k) => setTimeout(k, 4000)); return "taken; in its list: " + (await r.getNotifications()).length; })`;
    console.log(`## ${name} | ${state} | worker: ${await send(t.webSocketDebuggerUrl, "Runtime.evaluate", { expression: worker, awaitPromise: true, returnByValue: true })}`);
  }
  if (!edge) console.log(`## ${name} | ${state} | the app says of it: ${await send(t.webSocketDebuggerUrl, "Runtime.evaluate", { expression: "window.stormcentralDesktop.getSettings().then((s) => String(s.notificationsBlocked))", awaitPromise: true, returnByValue: true })}`);
  if (away) {
    await send(t.webSocketDebuggerUrl, "Runtime.evaluate", { expression: `localStorage.removeItem("stormcentral:alerts:kv:fired-rules"), localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note({ sure: true })))})` });
    spawnSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${child.pid}).CloseMainWindow()`], { stdio: "ignore" });
    await until(async () => said().slice(from), (l) => /page is put away/.test(l), 30);
    await wait(25_000);
    const file = [path.join(process.env.APPDATA ?? "", "StormCentral", "told.json"), ...["WebView", "EBWebView"].map((d) => path.join(process.env.LOCALAPPDATA ?? "", "StormCentral", d, "told.json"))].find(existsSync);
    const told = file ? JSON.parse(readFileSync(file, "utf8"))["stormcentral:alerts:kv:fired-rules"] : "no file";
    console.log(`## ${name} | ${state} | watcher: noted as told: ${told}; log: ${said().slice(from).split("\n").filter((l) => /notif|tells|failed|looked/.test(l)).map((l) => l.slice(25, 160)).join(" / ") || "nothing"}`);
  }
  spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
  spawnSync("taskkill", ["/F", "/T", "/IM", path.basename(program)], { stdio: "ignore" });
  await wait(3000);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
let state = "all on";
set(all, "ToastEnabled", 1);
reg("delete", one, "/v", "Enabled", "/f");
await one_();
state = "off for this app";
set(one, "Enabled", 0);
await one_();
state = "off for everything";
reg("delete", one, "/v", "Enabled", "/f");
set(all, "ToastEnabled", 0);
await one_();
process.exit(0);
