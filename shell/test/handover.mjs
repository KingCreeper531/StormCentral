// @ts-check
/**
 * Windows: from the real Electron app of an earlier release to this one, the way it happens to people, and what's still there
 * afterwards. Changes this PC's installed app, so only for a computer that's thrown away.
 *   node shell/test/handover.mjs <old installer.exe> <new installer.exe> <newer installer.exe> <broken installer.exe>
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [old, next, newer, broken] = process.argv.slice(2).map((f) => path.resolve(f));
const local = process.env.LOCALAPPDATA ?? "", roaming = path.join(process.env.APPDATA ?? "", "StormCentral");
const dir = path.join(local, "Programs", "stormcentral-desktop"), exe = path.join(dir, "StormCentral.exe");
const SITE = "https://app.stormcentralwx.com";
const PRODUCT = "67d129fe-a9d9-5861-a0ca-0ed6824af137";
const RUN = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const ps = (/** @type {string} */ code) => execFileSync("powershell", ["-NoProfile", "-Command", code], { encoding: "utf8" }).trim();
const reg = (/** @type {string} */ key) => spawnSync("reg", ["query", key, "/s"], { encoding: "utf8" }).stdout.trim();
const running = () => ps(`@(Get-Process StormCentral -ErrorAction SilentlyContinue | ? { $_.Path -like '${dir}\\*' }).Count`);
const isElectron = () => existsSync(path.join(dir, "resources", "app.asar"));
const mb = (/** @type {string} */ d) => Math.round(readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((n, e) => n + statSync(path.join(e.parentPath, e.name)).size, 0) / 1048576);
const log = () => readFileSync(path.join(roaming, "logs", "main.log"), "utf8");

/** The page, over Chromium's debugging port: the same for both apps. @param {number} port */
async function page(port) {
  const target = await until(() => fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 60);
  if (!target) return null;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let id = 0;
  /** @type {Map<number, (r: any) => void>} */
  const asked = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); asked.get(m.id)?.(m.result ?? m.error); };
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  const send = (method, params = {}) => new Promise((ok) => { asked.set(++id, ok); setTimeout(() => ok(null), 30_000); ws.send(JSON.stringify({ id, method, params })); });
  /** @param {string} expression */
  const say = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
  await until(() => say("document.readyState === 'complete' && !!window.stormcentralDesktop"), (t) => t, 60);
  return { send, say, close: () => ws.close() };
}

console.log("The Electron app of an earlier release");
check(spawnSync(old, ["/S"], { stdio: "ignore" }).status === 0 && isElectron(), "it's installed");
console.log(`  ${mb(dir)} MB on the disk`);
// Its own updater, with a feed of this computer's in place of GitHub's.
/** @type {string} */
let offered = next;
const feedOf = (/** @type {string} */ f, /** @type {string} */ v) => { const b = readFileSync(f), n = `StormCentral-Setup-${v}.exe`, s = createHash("sha512").update(b).digest("base64"); return `version: ${v}\nfiles:\n  - url: ${n}\n    sha512: ${s}\n    size: ${b.length}\npath: ${n}\nsha512: ${s}\nreleaseDate: '2027-01-01T00:00:00.000Z'\n`; };
const versionOf = (/** @type {string} */ f) => /Setup-([\d.]+)\.exe/.exec(f)?.[1] ?? "";
const server = http.createServer((q, r) => {
  console.log(`  > ${q.method} ${q.url}`);
  if (q.url?.startsWith("/latest.yml")) return void r.end(feedOf(offered, versionOf(offered)));
  if (q.url?.endsWith(".exe")) { const b = readFileSync(offered); r.setHeader("content-length", b.length); return void r.end(q.method === "HEAD" ? undefined : b); }
  r.statusCode = 404;
  r.end();
});
await new Promise((ok) => server.listen(8123, "127.0.0.1", () => ok(null)));
const feedFile = path.join(dir, "resources", "app-update.yml");
console.log(readFileSync(feedFile, "utf8").trim().replace(/^/gm, "  | "));
writeFileSync(feedFile, "provider: generic\nurl: http://127.0.0.1:8123\nupdaterCacheDirName: stormcentral-desktop-updater\n");
offered = broken;

process.env.STORM_BROWSER_ARGS = "--remote-debugging-port=9444";
const start = (/** @type {string[]} */ ...args) => spawn(exe, args, { detached: true, stdio: "ignore" }).unref();
/** Milliseconds from the start until a window is on the screen, and until the app's page has drawn something: three starts, the middle one. @param {number} port @param {string[]} args */
async function speed(port, ...args) {
  /** @type {[number, number][]} */
  const all = [];
  for (let i = 0; i < 3; i++) {
    spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
    await wait(3000);
    const r = ps(`$t=[Diagnostics.Stopwatch]::StartNew(); $at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); Start-Process '${exe}' ${args.length ? `-ArgumentList '${args.join(" ")}'` : ""}; while (-not (Get-Process StormCentral -EA 0 | ? { $_.MainWindowHandle -ne 0 })) { Start-Sleep -Milliseconds 15 }; "$at $($t.ElapsedMilliseconds)"`).split(" ").map(Number);
    const q = await page(port);
    const drawn = await until(() => q?.say("(() => { const p = performance.getEntriesByName('first-contentful-paint')[0]; return p ? performance.timeOrigin + p.startTime : 0 })()") ?? Promise.resolve(0), (t) => t, 20);
    q?.close();
    all.push([r[1] ?? 0, Math.round(drawn - (r[0] ?? 0))]);
  }
  const middle = (/** @type {0 | 1} */ n) => all.map((a) => a[n]).sort((a, b) => a - b)[1];
  return `window after ${middle(0)} ms, page after ${middle(1)} ms (${JSON.stringify(all)})`;
}
const place = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" };
start("--remote-debugging-port=9333");
let p = await page(9333);
check(p, "its page is there");
if (!p) process.exit(1);
console.log(`  ${await p.say("navigator.userAgent")}`);
// The page writes its settings down a moment after it's there; changed before that, nothing would be.
console.log(`  its settings are there at once: ${await p.say(`!!localStorage.getItem("stormcentral:v1")`)}`);
await until(() => p.say(`!!localStorage.getItem("stormcentral:v1")`), (t) => t, 30);
await p.say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = ${JSON.stringify(place)}; s.state.placeAsked = true; s.state.clock = "24"; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); localStorage.setItem("stormcentral:note", "niño ✓ 🌪"); })()`);
check((await p.say(`JSON.parse(localStorage.getItem("stormcentral:v1") ?? "null")?.state.location.name`)) === "Tulsa, OK", "somebody has chosen a place");
if (failures()) process.exit(1);
// A sign-in like the server's, though nobody's.
await p.send("Network.setCookie", { name: "__Host-sc_session", value: "pretend-0123456789", url: `${SITE}/`, path: "/", secure: true, httpOnly: true, sameSite: "Lax", expires: Date.now() / 1000 + 86_400 * 30 });
await p.say("stormcentralDesktop.setSettings({ launchAtLogin: true })");
console.log(`  opens at login: ${JSON.stringify(reg(RUN))}`);
console.log(`  settings: ${readFileSync(path.join(roaming, "settings.json"), "utf8").replace(/\s+/g, " ")}`);
const links = [path.join(process.env.APPDATA ?? "", "Microsoft\\Windows\\Start Menu\\Programs\\Storm Central.lnk"), path.join(ps("[Environment]::GetFolderPath('Desktop')"), "Storm Central.lnk")];
check(links.every(existsSync), "it has its shortcuts", links);
console.log(`  ${reg(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT}`).replace(/\s*\n\s*/g, "\n  ")}`);

/** Lets the app that's running take the update that's offered, as "Restart now" does. */
async function take() {
  const said = await until(() => /** @type {any} */ (p).say("stormcentralDesktop.checkForUpdates()"), (s) => s?.state === "ready", 120);
  check(said?.state === "ready", "the running app has the update", said);
  // The answer can be cut off by the app's end.
  check((await /** @type {any} */ (p).say("stormcentralDesktop.installUpdate()")) !== false, "and starts it");
  p?.close();
}

// Its browser writes its storage down late: ended the hard way (speed) it would lose the place by itself.
void p.send("Browser.close");
await until(async () => Number(running()), (n) => n === 0, 20);
console.log(`## Electron: ${await speed(9333, "--remote-debugging-port=9333")}`);
p = await page(9333);
if (!p) process.exit(1);

/** Asked at every step: which one lost it, if it's lost. */
const hasPlace = async () => (await p?.say(`JSON.parse(localStorage.getItem("stormcentral:v1") ?? "null")?.state.location.name`)) === place.name;
check(await hasPlace(), "the Electron app still has its place after being ended the hard way (this test's doing)");

console.log("\nAn update that doesn't start on this PC");
await take();
await wait(12_000);
// It says why, and waits for somebody to press OK.
ps("$w = New-Object -ComObject WScript.Shell; if ($w.AppActivate('Storm Central')) { Start-Sleep -Milliseconds 500; $w.SendKeys('{ENTER}') }");
await wait(6000);
check(isElectron() && existsSync(exe), "the old app is where it was");
check(Number(running()) > 0, "and runs again");
// Ended the soft way first: what follows is about the app, not about what a hard end loses.
spawnSync("taskkill", ["/IM", "StormCentral.exe"]);
await wait(3000);
spawnSync("taskkill", ["/F", "/IM", path.basename(broken)]);
spawnSync("taskkill", ["/F", "/IM", "StormCentral.exe"]);
await wait(2000);

console.log("\nThe real one");
offered = next;
start("--remote-debugging-port=9333");
p = await page(9333);
check(p, "the old app starts");
if (!p) process.exit(1);
check((await p.say(`JSON.parse(localStorage.getItem("stormcentral:v1")).state.location.name`)) === place.name, "with its place");
const t0 = Date.now();
await take();
const came = await until(async () => existsSync(exe) && !isElectron(), (is) => is, 90);
check(came, `the new app is in its place after ${Math.round((Date.now() - t0) / 1000)} s`);
p = await page(9444);
check(p, "and has started by itself", log().slice(-2500));
if (p) {
  console.log(`  ${await p.say("navigator.userAgent")}`);
  const state = JSON.parse((await p.say(`localStorage.getItem("stormcentral:v1")`)) ?? "{}").state;
  check(state?.location?.name === place.name && state?.clock === "24" && state?.placeAsked === true, "the saved place and settings came along", state?.location);
  check((await p.say(`localStorage.getItem("stormcentral:note")`)) === "niño ✓ 🌪", "in any letters");
  check((await until(() => /** @type {any} */ (p).say("document.body.innerText.includes('Tulsa')"), (t) => t, 30)) === true, "the app shows that place");
  const jar = (await p.send("Network.getCookies", { urls: [`${SITE}/`] }))?.cookies?.find((/** @type {any} */ c) => c.name === "__Host-sc_session");
  check(jar?.value === "pretend-0123456789" && jar.secure && jar.httpOnly && jar.path === "/" && jar.domain === "app.stormcentralwx.com" && jar.sameSite === "Lax", "the sign-in came along as it was", jar && { ...jar, value: jar.value.length });
  check((await p.say("document.cookie.includes('sc_session')")) === false, "pages' scripts still can't read it");
  const s = await p.say("stormcentralDesktop.getSettings()");
  check(s?.launchAtLogin === true && s.closeToTray === true, "it still opens at login", s);
}
check(!/pretend-0123456789/.test(log()), "the sign-in isn't in the log");
check(reg(RUN).toLowerCase().includes(`"${exe.toLowerCase()}" --hidden`) || reg(RUN).toLowerCase().includes(`${exe.toLowerCase()} --hidden`), "by the same entry", reg(RUN));
check(links.every((l) => existsSync(l) && ps(`(New-Object -ComObject WScript.Shell).CreateShortcut('${l}').TargetPath`).toLowerCase() === exe.toLowerCase()), "the shortcuts lead to it");
console.log(`  ${reg(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT}`).replace(/\s*\n\s*/g, "\n  ")}`);
check(existsSync(`${dir}.previous`), "the old app waits beside it, for a day");
check(!/RunOnce/.test(reg("HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce")) || !/StormCentral/.test(reg("HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce")), "nothing is left to do at the next sign-in");
console.log(`  ${(statSync(exe).size / 1048576).toFixed(1)} MB on the disk, installer ${(statSync(next).size / 1048576).toFixed(1)} MB`);
console.log(log().trim().split("\n").slice(-14).join("\n").replace(/^/gm, "  | "));

console.log("\nThe update after that, with the app in the tray");
if (p) { await p.say(`localStorage.setItem("stormcentral:later", "kept")`); p.close(); }
await wait(7000);
// Without pipes: the app it starts would hold them, and this would wait for the app to end.
const r = spawnSync(newer, ["--updated", "/S", "--force-run"], { stdio: "ignore" });
check(r.status === 0, "it goes in", [r.status, log().split("\n").slice(-6)]);
p = await page(9444);
check(p && (await p.say(`localStorage.getItem("stormcentral:later")`)) === "kept" && JSON.parse(await p.say(`localStorage.getItem("stormcentral:v1")`)).state.location.name === place.name, "everything is still there");
check(new RegExp(`"?${versionOf(newer)}"?`).test(reg(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT}`)), "Windows knows its version");
p?.close();

console.log("\nA version that never shows anything");
spawnSync("taskkill", ["/F", "/IM", "StormCentral.exe"]);
await wait(1500);
spawnSync("reg", ["delete", `HKCU\\Software\\${PRODUCT}`, "/v", "Good", "/f"]);
spawnSync("reg", ["add", `HKCU\\Software\\${PRODUCT}`, "/v", "Starts", "/t", "REG_DWORD", "/d", "3", "/f"]);
const before = createHash("sha256").update(readFileSync(path.join(`${dir}.previous`, "StormCentral.exe"))).digest("hex");
start();
await wait(12_000);
check(createHash("sha256").update(readFileSync(exe)).digest("hex") === before, "after three such starts the one before is back");
check(Number(running()) > 0, "and runs");

spawnSync(newer, ["--updated", "/S"], { stdio: "ignore" });
console.log(`## WebView2: ${await speed(9444)}`);
spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
await wait(2000);
spawnSync("cmd", ["/c", "start", "", "stormcentral://open"], { stdio: "ignore" });
check(await until(async () => Number(ps("@(Get-Process StormCentral -EA 0 | ? { $_.MainWindowHandle -ne 0 }).Count")) > 0, (is) => is, 30), "a stormcentral:// link opens it");

console.log("\nTaking it off");
spawnSync(exe, ["--uninstall", "/S"], { stdio: "ignore" });
await until(async () => existsSync(dir), (is) => !is, 30);
check(!existsSync(dir) && !existsSync(`${dir}.previous`), "its folders are gone");
check(links.every((l) => !existsSync(l)) && !/StormCentral/i.test(reg(RUN)) && !reg(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT}`), "its shortcuts and entries too");
check(existsSync(path.join(roaming, "settings.json")), "settings stay for the next time");

console.log("\nOn a PC that never had it");
check(spawnSync(newer, ["/S"], { stdio: "ignore" }).status === 0 && existsSync(exe) && links.every(existsSync), "it's installed, with shortcuts");

console.log("\nSomebody runs the new installer while the Electron app is in the tray");
spawnSync(exe, ["--uninstall", "/S"], { stdio: "ignore" });
await until(async () => existsSync(dir), (is) => !is, 30);
for (const d of [roaming, path.join(local, "StormCentral")]) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
check(spawnSync(old, ["/S"], { stdio: "ignore" }).status === 0 && isElectron(), "the Electron app is there again");
start("--hidden", "--remote-debugging-port=9333");
p = await page(9333);
await wait(20_000);
await p?.say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = ${JSON.stringify(place)}; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); localStorage.setItem("stormcentral:note", "just now"); })()`);
p?.close();
check(spawnSync(next, ["/S", "--force-run"], { stdio: "ignore" }).status === 0 && !isElectron(), "it goes in", log().split("\n").slice(-5));
p = await page(9444);
check((await p?.say(`localStorage.getItem("stormcentral:note")`)) === "just now", "even what was changed a moment before comes along");
p?.close();
server.close();
console.log(failures() ? `\n${failures()} failed` : "\nAll of it works.");
process.exit(failures() ? 1 : 0);
