// @ts-check
/** Linux: the installed .deb of the version before says that there's a new one and where; that one is installed over it.   node shell/test/deb.mjs <old> <new> <file name of the new one> */
import { spawn, spawnSync } from "node:child_process";
import { check, failures, until, wait } from "./lib.mjs";

const [old = "", next = "", file = ""] = process.argv.slice(2);
const PORT = 9367, SITE = "https://app.stormcentralwx.com";
const start = () => spawn("/usr/bin/storm-central", [`--remote-debugging-port=${PORT}`], { stdio: "ignore", detached: true });
const page = () => until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
async function ask(/** @type {string} */ url, /** @type {string} */ method, /** @type {object} */ params = {}) {
  const ws = new WebSocket(url);
  await new Promise((ok) => (ws.onopen = ok));
  const got = await new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data))); ws.onclose = () => ok(null); setTimeout(() => ok(null), 60_000); ws.send(JSON.stringify({ id: 1, method, params })); });
  ws.close();
  return /** @type {any} */ (got)?.result;
}
const say = async (/** @type {string} */ expression) => (await ask((await page()).webSocketDebuggerUrl, "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
const has = () => say(`document.readyState === "complete" && JSON.stringify([JSON.parse(localStorage.getItem("stormcentral:v1")).state.location.name, JSON.parse(localStorage.getItem("stormcentral:alerts:v1")).state.places.map((p) => p.name), /tried=yes/.test(document.cookie)])`);
const WANT = JSON.stringify(["Tulsa, OK", ["Moore, OK"], true]);
const version = () => spawnSync("dpkg-query", ["-W", "-f", "${Version}", "storm-central"], { encoding: "utf8" }).stdout;

console.log(`## .deb ${version()} installed`);
start();
await until(() => say(`!!localStorage.getItem("stormcentral:v1") && !!localStorage.getItem("stormcentral:alerts:v1")`), (v) => v, 60);
await wait(5000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); const a = JSON.parse(localStorage.getItem("stormcentral:alerts:v1")); a.state.places = [{ id: "p1", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" }]; localStorage.setItem("stormcentral:alerts:v1", JSON.stringify(a)); document.cookie = "tried=yes; max-age=864000; path=/; secure"; location.reload(); })()`);
await wait(35_000);
const said = JSON.parse(String(await say(`stormcentralDesktop.checkForUpdates().then(JSON.stringify)`)));
console.log(`## ${old} says: ${JSON.stringify(said)}`);
check(said.state === "available" && said.latest === next, "it knows of the new version", said);
const at = await fetch(said.downloadUrl, { method: "HEAD", redirect: "follow" });
check(at.ok && String(said.downloadUrl).endsWith(file), "and gives the right file, which is there", [at.status, said.downloadUrl]);
await ask((await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json())).webSocketDebuggerUrl, "Browser.close");
await wait(5000);
spawnSync("curl", ["-sfL", "-o", "/tmp/new.deb", said.downloadUrl]);
const put = spawnSync("sudo", ["dpkg", "-i", "/tmp/new.deb"], { encoding: "utf8" });
check(put.status === 0 && version() === next, "it's installed over the old one", [put.stderr?.slice(-300), version()]);
start();
await wait(10_000);
const after = await until(has, (v) => v, 60);
check(after === WANT, "everything is there", after);
console.log(failures() ? `${failures()} failed` : "all passed");
spawnSync("pkill", ["-f", "storm-central"]);
process.exit(0);
