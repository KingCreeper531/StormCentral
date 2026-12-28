// @ts-check
/**
 * What the page and a person can do with the shell, on the computer this runs on (`cargo build --features tests` first):
 *   node shell/test/shell.mjs <program>
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { check, failures, site, start, until, wait } from "./lib.mjs";

const program = path.resolve(process.argv[2] ?? "shell/target/debug/StormCentral");
const s = await site();
const loaded = (/** @type {Awaited<ReturnType<typeof start>>} */ a) => until(() => a.say("document.querySelector('h1')?.textContent"), (t) => t === "App", 60);
const env = { STORM_TRAY: "1", STORM_ASK: "no" };

let a = await start({ program, site: s.url, env });
check((await loaded(a)) === "App", "the app's page is there", a.said().slice(-1500) + a.log());

console.log("The bridge");
check((await a.say("stormcentralDesktop.platform")) === process.platform, "it says which system this is");
check((await a.say("Object.isFrozen(stormcentralDesktop) && (() => { try { window.stormcentralDesktop = {} } catch {} ; return stormcentralDesktop.pictureWindow === true })()")) === true, "the page can't change it");
const first = (await a.later("stormcentralDesktop.getSettings()"))?.v;
check(first?.closeToTray === true && typeof first.launchAtLogin === "boolean" && typeof first.launchAtLoginSupported === "boolean" && typeof first.closeToTraySupported === "boolean", "it gives the settings", first);
check((await a.later("stormcentralDesktop.setSettings({ closeToTray: false })"))?.v?.closeToTray === false, "it changes one");
check(JSON.parse(readFileSync(path.join(a.dir, "settings.json"), "utf8")).closeToTray === false, "and keeps it in the file the old app has");
await a.later("stormcentralDesktop.setSettings({ closeToTray: true })");
for (const bad of ["5", "{ closeToTray: 'x' }"]) check((await a.later(`stormcentralDesktop.setSettings(${bad})`))?.e?.startsWith("TypeError"), `it refuses ${bad}`);
check((await a.later("stormcentralDesktop.setSettings({ other: true })"))?.v?.closeToTray === true, "what it doesn't know changes nothing");
check(typeof (await a.later("stormcentralDesktop.checkForUpdates()"))?.v?.state === "string", "it looks for updates");
check((await a.later("stormcentralDesktop.installUpdate()"))?.v === false, "without one there's nothing to install");
await a.say("stormcentralDesktop.setTrayStatus({ text: '76°F', tooltip: 'Norman, OK: 76°F' })");

console.log("Who isn't the app's page");
await until(() => a.say("heard.length"), (n) => n > 0);
check((await a.say("heard[0]"))?.bridge === "undefined", "a frame of another site has no bridge", await a.say("heard[0]"));
await wait(500);
check((await a.later("stormcentralDesktop.getSettings()"))?.v?.closeToTray === true, "and what it sends changes nothing");
await a.say(`(location.href = ${JSON.stringify(s.stranger)}, 1)`);
await wait(1500);
check((await a.say("location.origin")) === s.url, "a link to another site doesn't take the window along");

console.log("Notifications");
await a.say(`(window.seen = [], window.n = new Notification("Tornado Warning", { body: "Take cover", tag: "stormcentral-5", requireInteraction: true }), n.onshow = () => seen.push("show"), n.onclose = () => seen.push("close"), n.onerror = () => seen.push("error"), 1)`);
const shown = await until(() => a.say("seen"), (v) => v.length > 0, 10);
check(shown[0] === "show", "one is shown", [shown, a.log().split("\n").slice(-4)]);
check((await a.say("[Notification.permission, n.title, n.body, n.tag, n instanceof Notification]")).join() === "granted,Tornado Warning,Take cover,stormcentral-5,true", "it's what the web's are");
check((await a.later("navigator.permissions.query({ name: 'notifications' }).then((p) => p.state)"))?.v === "granted", "they're allowed");
await a.say("(n.close(), 1)");
check((await until(() => a.say("seen"), (v) => v.includes("close"), 10)).includes("close"), "it goes when the page says so");

console.log("The place");
const at0 = await a.later("new Promise((ok) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude }), (e) => ok({ code: e.code, why: e.message }), { timeout: 8000 }))");
console.log(`  ${JSON.stringify(at0)}`);
// A test computer mostly doesn't know where it is. Refused (1) would be the shell's doing on Windows; a Mac asks its person.
check(at0?.v && (process.platform !== "win32" || (at0.v.code !== 1 && (await a.later("navigator.permissions.query({ name: 'geolocation' }).then((p) => p.state)"))?.v === "granted")), "the page may ask for it, and is never told that it was refused", [at0, a.log().split("\n").filter((l) => /permission/.test(l))]);

console.log("Pop-outs");
await a.say(`(window.w1 = window.open("/pro-window?view=p2&ws=1", "stormcentral-pro-1-p2", "popup,width=960,height=720"), 1)`);
let w = await until(a.windows, (w) => w.panes?.length === 1);
check(w.panes?.length === 1 && w.panes[0].visible, "a panel opens in a window of its own", w);
check(await until(() => a.say("!!w1 && !w1.closed && w1.document.querySelector('h1')?.textContent"), (t) => t === "?view=p2&ws=1") === "?view=p2&ws=1", "the page that opened it can reach it");
await a.say(`(new BroadcastChannel("t").postMessage("who"), 1)`);
const who = (await until(() => a.say("said.filter((m) => m.opener !== undefined)"), (v) => v.length > 0))[0];
check(who?.bridge === "undefined" && who?.opener === true, "it has no bridge, and knows who opened it", who);
await a.say(`(window.open("/pro-window?view=p2&ws=1", "stormcentral-pro-1-p2", "popup,width=960,height=720"), 1)`);
await wait(1000);
check((await a.windows()).panes.length === 1, "the same one again is the same window");
await a.say(`(window.pic = window.open("/broadcast?desk=abc", "picture", "popup,width=400,height=720"), 1)`);
w = await until(a.windows, (w) => w.panes?.length === 2);
const pic = w.panes?.find((/** @type {any} */ p) => p.picture);
check(pic && (pic.at[3] > pic.at[2] || process.platform === "linux"), "the picture opens, in the shape that's asked for", w.panes);
check((await until(a.windows, (w) => w.panes?.some((/** @type {any} */ p) => p.title === "/broadcast"), 5)).panes?.some((/** @type {any} */ p) => p.title === "/broadcast"), "a window has its page's name", w.panes);

console.log("Out of sight");
await a.ask({ do: "close" });
w = await a.windows();
check(w.main && !w.main.visible, "closing the window puts it out of sight");
check(w.panes.find((/** @type {any} */ p) => !p.picture)?.visible === false && w.panes.find((/** @type {any} */ p) => p.picture)?.visible === true, "the panel goes with it, the picture on air stays", w.panes);
check((await a.say("document.visibilityState")) === "visible" || process.platform === "linux", "the page doesn't take itself for hidden", await a.say("document.visibilityState"));
check((await a.again()) === 0, "a second start ends at once");
w = await until(a.windows, (w) => w.main?.visible);
check(w.main?.visible && w.panes.every((/** @type {any} */ p) => p.visible), "and brings all of it back", w);
await a.ask({ do: "close" });
await a.again(["--hidden"]);
await wait(500);
check(!(await a.windows()).main.visible, "one that starts at login doesn't");
await a.say("(stormcentralDesktop.showWindow(), 1)");
check((await until(a.windows, (w) => w.main?.visible)).main.visible, "the page can");

console.log("Closing");
const at = (await a.windows()).panes.findIndex((/** @type {any} */ p) => p.picture);
await a.say("(window.onair = true, 1)", at);
await a.ask({ do: "close", in: at });
await wait(1500);
check((await a.windows()).panes.length === 2, "a picture on air asks, and stays");
await a.say("(window.onair = false, 1)", at);
await a.ask({ do: "close", in: at });
check((await until(a.windows, (w) => w.panes.length === 1)).panes.length === 1, "one that isn't goes");
await (process.platform === "linux" ? a.ask({ do: "close", in: 0 }) : a.say("(w1.close(), 1)"));
check((await until(a.windows, (w) => w.panes.length === 0)).panes.length === 0, "the page closes its panel");
check(existsSync(path.join(a.dir, "popout-p2.json")), "its place is remembered");

console.log("Another site's page");
check((await a.later("stormcentralDesktop.openOutsidePage('http://127.0.0.1:1/', {})"))?.v === false, "nothing of this computer");
check((await a.later("stormcentralDesktop.openOutsidePage('https://example.com/a', { bar: '#101c34', lang: 'es' })"))?.v === true, "an https page opens");
check((await until(a.windows, (w) => w.outside)).outside === "example.com - Storm Central", "with its address", (await a.windows()).outside);

console.log("Without the server");
await s.down();
await a.say("(location.reload(), 1)");
const off = await until(() => a.say("document.querySelector('h1')?.textContent"), (t) => /reach Storm|conectar con Storm/.test(t ?? ""), 40);
check(/Can't reach|No se puede/.test(off), "it says so", off);
check((await a.say("typeof stormcentralDesktop")) === "undefined", "that page has no bridge");
await s.up();
check((await until(() => a.say("document.querySelector('h1')?.textContent"), (t) => t === "App", 40)) === "App", "and comes back by itself");
check((await a.later("stormcentralDesktop.getSettings()"))?.v?.closeToTray === true, "with its bridge");

if (process.platform === "win32") {
  s.sick(true);
  await a.say("(location.reload(), 1)");
  check(/reach Storm|conectar con Storm/.test((await until(() => a.say("document.querySelector('h1')?.textContent"), (t) => /reach Storm|conectar con Storm/.test(t ?? ""), 20)) ?? ""), "a server that only answers with an error counts as gone");
  s.sick(false);
  await until(() => a.say("document.querySelector('h1')?.textContent"), (t) => t === "App", 40);
}

console.log("The next start");
const last = (await a.windows()).main;
await a.say(`(localStorage.setItem("kept", "yes"), 1)`);
await wait(1500);
check((await a.quit()) === 0, "it quits", a.ended());
a = await start({ program, site: s.url, data: a.dir, env });
await loaded(a);
check((await a.say(`localStorage.getItem("kept")`)) === "yes", "what the page kept is there");
const now = (await a.windows()).main;
check(last.at.every((/** @type {number} */ n, /** @type {number} */ i) => Math.abs(n - now.at[i]) <= 40), "the window is where it was", [last, now]);
await a.quit();
a = await start({ program, site: s.url, data: a.dir, env, args: ["--hidden"] });
await loaded(a);
check(!(await a.windows()).main.visible, "at login it starts out of sight");
await a.quit();
a.forget();
s.end();
console.log(failures() ? `${failures()} failed` : "All of it works.");
process.exit(failures() ? 1 : 0);
