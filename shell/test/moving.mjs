// @ts-check
/**
 * What somebody has in the Electron app of an earlier release is there in this one: places, settings, the sign-in. (On Windows
 * handover.mjs goes the whole way, through its updater.)
 *   node shell/test/moving.mjs <Electron app> <program built with --features tests>
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, failures, start, until, wait } from "./lib.mjs";

const [old = "", program = ""] = process.argv.slice(2).map((f) => path.resolve(f));
const SITE = "https://app.stormcentralwx.com";
const dir = path.join(mkdtempSync(path.join(tmpdir(), "storm-moving-")), "StormCentral");
const child = spawn(old, ["--remote-debugging-port=9335", `--user-data-dir=${dir}`, ...(process.env.OLD_ARGS?.split(" ") ?? [])], { stdio: "ignore" });
const target = await until(() => fetch("http://127.0.0.1:9335/json/list").then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 60);
check(target, "the old app's page is there");
if (!target) process.exit(1);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let id = 0;
/** @type {Map<number, (r: any) => void>} */
const asked = new Map();
ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); asked.get(m.id)?.(m.result); };
/** @param {string} method @param {object} params @returns {Promise<any>} */
const send = (method, params) => new Promise((ok) => { asked.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
const say = async (/** @type {string} */ expression) => (await send("Runtime.evaluate", { expression, returnByValue: true }))?.result?.value;
await until(() => say(`!!localStorage.getItem("stormcentral:v1")`), (t) => t, 30);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); localStorage.setItem("stormcentral:note", "niño ✓ 🌪"); })()`);
await send("Network.setCookie", { name: "__Host-sc_session", value: "pretend-0123456789", url: `${SITE}/`, path: "/", secure: true, httpOnly: true, sameSite: "Lax", expires: Date.now() / 1000 + 86_400 * 30 });
await wait(7000);
void send("Browser.close", {});
await until(async () => child.exitCode !== null || child.signalCode !== null, (t) => t, 15);
child.kill("SIGKILL");

let a = await start({ program, data: dir, env: { STORM_ASK: "no" } });
const place = await until(() => a.say(`JSON.parse(localStorage.getItem("stormcentral:v1") ?? "{}").state?.location?.name`), (t) => t === "Tulsa, OK", 60);
check(place === "Tulsa, OK", "the place came along", place);
check((await a.say(`localStorage.getItem("stormcentral:note")`)) === "niño ✓ 🌪", "in any letters");
check((await until(() => a.say("document.body?.innerText.includes('Tulsa')"), (t) => t, 40)) === true, "the app shows it");
check((await a.say("document.cookie.includes('sc_session')")) === false, "scripts can't read the sign-in");
const jar = await a.ask({ do: "cookies", url: `${SITE}/` });
const c = Array.isArray(jar) ? jar.find((/** @type {any} */ c) => c.name === "__Host-sc_session") : null;
check(c?.value === "pretend-0123456789" && c.secure && c.httpOnly && c.path === "/" && !String(c.domain).startsWith("."), "the sign-in came along as it was", c ?? jar);
await until(async () => existsSync(path.join(dir, "WebView", "moved.json")) && JSON.parse(readFileSync(path.join(dir, "WebView", "moved.json"), "utf8")).done, (t) => t);
check(!a.log().includes("pretend-0123456789"), "it isn't in the log");
check(!/TELL/.test(a.said()), "nothing had to be said", a.said().slice(-500));
await a.say(`(localStorage.setItem("stormcentral:note", "changed since"), 1)`);
await wait(3000);
await a.quit();
a = await start({ program, data: dir, env: { STORM_ASK: "no" } });
check((await until(() => a.say(`localStorage.getItem("stormcentral:note")`), (t) => t, 60)) === "changed since", "the next start doesn't bring old things back");
await a.quit();

console.log("With an old storage that can't be read");
rmSync(path.join(dir, "WebView", "moved.json"), { force: true });
rmSync(path.join(dir, "WebView"), { recursive: true, force: true });
writeFileSync(path.join(dir, "Local Storage", "leveldb", "CURRENT"), "MANIFEST-999999\n");
a = await start({ program, data: dir, env: { STORM_ASK: "no" }, args: ["--hidden"] });
check(await until(async () => /TELL (Please choose your place again|Vuelve a elegir tu lugar)/.test(a.said()), (t) => t, 60), "it says that the place has to be chosen again", a.said().slice(-500));
check((await a.windows()).main?.visible, "on a window that's there to be seen");
await a.quit();
rmSync(path.dirname(dir), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
process.exit(failures() ? 1 : 0);
