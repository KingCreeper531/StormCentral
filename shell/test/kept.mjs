// @ts-check
/**
 * Windows: once the app has been open, it opens without our server too (public/sw.js), with its bridge and its places.
 *   node shell/test/kept.mjs <program>
 */
import path from "node:path";
import { check, failures, start, until, wait } from "./lib.mjs";

const program = path.resolve(process.argv[2] ?? "");
const env = { STORM_ASK: "no" };
let a = await start({ program, env });
await until(() => a.say("document.body?.innerText.length > 300 && !!window.stormcentralDesktop"), (t) => t === true, 90);
await until(() => a.say(`!!localStorage.getItem("stormcentral:v1")`), (t) => t, 30);
await a.say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); return 1; })()`);
check((await until(() => a.later("navigator.serviceWorker.getRegistration().then((r) => r?.active?.state)"), (r) => r?.v === "activated", 40))?.v === "activated", "the app's worker is there");
// Its files are kept once the page is quiet (src/lib/tell-files.ts).
await wait(45_000);
console.log(`  kept: ${JSON.stringify((await a.later("caches.keys().then((all) => Promise.all(all.map(async (k) => [k, (await (await caches.open(k)).keys()).length])))"))?.v)}`);
await a.quit();
a = await start({ program, data: a.dir, env: { ...env, STORM_BROWSER_ARGS: `--host-resolver-rules="MAP app.stormcentralwx.com ~NOTFOUND"` } });
const text = await until(() => a.say("document.body?.innerText.slice(0, 3000)"), (t) => /Tulsa/.test(t ?? ""), 60);
check(/Tulsa/.test(text), "without the server the app opens, with its place", String(text).slice(0, 300));
check((await a.later("fetch('/manifest.webmanifest?' + Math.random(), { cache: 'no-store' }).then((r) => r.status, () => 'gone')"))?.v !== 200, "the server really is out of reach");
check((await a.later("stormcentralDesktop.getSettings()"))?.v?.closeToTray === true, "with its bridge");
await a.quit();
a.forget();
process.exit(failures() ? 1 : 0);
