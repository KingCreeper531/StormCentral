// @ts-check
/**
 * Windows: the Microsoft Store's version, from the Electron one of an earlier release to this one. The Store itself can't be
 * asked here; Windows takes both packages unpacked, as it does from a developer, under the same identity and over each other.
 *   node shell/test/store.mjs <old .appx> <new .appx built with --probe>
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [old = "", next = ""] = process.argv.slice(2).map((f) => path.resolve(f));
const ps = (/** @type {string} */ code) => { const r = spawnSync("powershell", ["-NoProfile", "-Command", `$ErrorActionPreference='Stop'; ${code}`], { encoding: "utf8" }); if (r.status !== 0) console.log(`  ${code}: ${r.stderr.trim().slice(0, 900)}`); return r.stdout.trim(); };
const kits = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
const kit = readdirSync(kits).filter((d) => existsSync(path.join(kits, d, "x64", "makeappx.exe"))).sort().at(-1) ?? "";
const unpack = (/** @type {string} */ f, /** @type {string} */ to) => { mkdirSync(to, { recursive: true }); execFileSync(path.join(kits, kit, "x64", "makeappx.exe"), ["unpack", "/p", f, "/d", to, "/o"], { stdio: "ignore" }); return path.join(to, "AppxManifest.xml"); };
const SITE = "https://app.stormcentralwx.com";

spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
await wait(2000);
spawnSync("reg", ["add", "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\AppModelUnlock", "/v", "AllowDevelopmentWithoutDevLicense", "/t", "REG_DWORD", "/d", "1", "/f"]);
// The system starts the app, with the person's own environment.
spawnSync("setx", ["STORM_BROWSER_ARGS", "--remote-debugging-port=9446"]);

/** @param {number} port */
async function page(port) {
  const target = await until(() => fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 60);
  if (!target) return null;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  /** @type {Map<number, (r: any) => void>} */
  const asked = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); asked.get(m.id)?.(m.result); };
  /** @param {string} method @param {object} params @returns {Promise<any>} */
  const send = (method, params) => new Promise((ok) => { asked.set(++id, ok); setTimeout(() => ok(null), 20_000); ws.send(JSON.stringify({ id, method, params })); });
  const say = async (/** @type {string} */ expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
  await until(() => say("document.readyState === 'complete' && !!window.stormcentralDesktop"), (t) => t, 60);
  return { send, say };
}
const start = (/** @type {string} */ args) => ps(`$p = Get-AppxPackage StormCentral.8571E95C8232; Invoke-CommandInDesktopPackage -PackageFamilyName $p.PackageFamilyName -AppId StormCentral -Command (Join-Path $p.InstallLocation 'app\\StormCentral.exe') ${args ? `-Args '${args}'` : ""}`);
const stop = async () => { spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]); await wait(2500); };

// A PC that has only the Store's version: Windows shows a package the person's own folders too.
for (const d of [path.join(process.env.APPDATA ?? "", "StormCentral"), path.join(process.env.LOCALAPPDATA ?? "", "StormCentral")]) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
ps(`Add-AppxPackage -Register '${unpack(old, "C:\\store-old")}'`);
const was = ps("(Get-AppxPackage StormCentral.8571E95C8232 | select Name,Version,PackageFamilyName | ConvertTo-Json -Compress)");
check(was, "the Electron one is there", was);
start("--remote-debugging-port=9336");
let p = await page(9336);
check(p, "and starts");
if (!p) process.exit(1);
// The page writes its settings down a moment after it's there; changed before that, nothing would be.
console.log(`  its settings are there at once: ${await p.say(`!!localStorage.getItem("stormcentral:v1")`)}`);
await until(() => p.say(`!!localStorage.getItem("stormcentral:v1")`), (t) => t, 30);
await p.say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); })()`);
check((await p.say(`JSON.parse(localStorage.getItem("stormcentral:v1") ?? "null")?.state.location.name`)) === "Tulsa, OK", "somebody has chosen a place");
if (failures()) process.exit(1);
await p.send("Network.setCookie", { name: "__Host-sc_session", value: "pretend-0123456789", url: `${SITE}/`, path: "/", secure: true, httpOnly: true, sameSite: "Lax", expires: Date.now() / 1000 + 86_400 * 30 });
await wait(8000);
await p.send("Browser.close", {});
await wait(3000);
await stop();

ps(`Add-AppxPackage -ForceUpdateFromAnyVersion -Register '${unpack(next, "C:\\store-new")}'`);
const is = JSON.parse(ps("(Get-AppxPackage StormCentral.8571E95C8232 | select Name,Version,PackageFamilyName,InstallLocation | ConvertTo-Json -Compress)") || "{}");
console.log(`  ${JSON.stringify(is)}`);
check(is.InstallLocation === "C:\\store-new" && was.includes(is.PackageFamilyName), "this one takes its place under the same identity");
start("");
p = await page(9446);
const log = path.join(process.env.LOCALAPPDATA ?? "", "Packages", is.PackageFamilyName ?? "", "LocalCache", "Roaming", "StormCentral", "logs", "main.log");
check(p, "and starts", existsSync(log) && readFileSync(log, "utf8").slice(-1500));
if (p) {
  check((await until(() => /** @type {any} */ (p).say(`JSON.parse(localStorage.getItem("stormcentral:v1") ?? "{}").state?.location?.name`), (t) => t === "Tulsa, OK", 20)) === "Tulsa, OK", "the place came along");
  const c = (await p.send("Network.getCookies", { urls: [`${SITE}/`] }))?.cookies?.find((/** @type {any} */ c) => c.name === "__Host-sc_session");
  check(c?.value === "pretend-0123456789" && c.httpOnly && c.secure, "the sign-in too");
  const s = await p.say("stormcentralDesktop.getSettings()");
  check(s?.launchAtLoginSupported === false, "it doesn't offer to open at login, as before", s);
  check((await p.say("stormcentralDesktop.checkForUpdates()"))?.state === "store", "the Store updates it");
  await p.say(`(window.seen = [], window.n = new Notification("Test", { body: "x" }), n.onshow = () => seen.push("show"), n.onerror = () => seen.push("error"))`);
  check((await until(() => /** @type {any} */ (p).say("seen"), (v) => v?.length, 10))?.[0] === "show", "its notifications are shown");
}
if (existsSync(log)) console.log(readFileSync(log, "utf8").trim().split("\n").slice(-8).join("\n").replace(/^/gm, "  | "));
await stop();
ps("Get-AppxPackage StormCentral.8571E95C8232 | Remove-AppxPackage");
process.exit(failures() ? 1 : 0);
