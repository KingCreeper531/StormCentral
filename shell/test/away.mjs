// @ts-check
/**
 * The page put away while the window is closed to the tray, and the app watching in its place (app/src/rest.rs, shell/watch),
 * with a site and a weather service of its own:   node shell/test/away.mjs <program, --features tests> [--minutes n]
 * `--minutes`: so long nothing happens before the warning comes, and every question is counted.
 */
import http from "node:http";
import path from "node:path";
import { readdirSync } from "node:fs";
import { check, failures, site, start, until, wait } from "./lib.mjs";
import { note } from "./note.mjs";

const program = path.resolve(process.argv[2] ?? "");
const app = await site();
/** @type {any[]} */
let warnings = [];
let asked = 0;
/** When it asked. @type {number[]} */
const times = [];
const minutes = process.argv.includes("--minutes") ? Number(process.argv[process.argv.indexOf("--minutes") + 1]) : 0;
const weather = http.createServer((_, r) => (asked++, times.push(Date.now()), r.setHeader("content-type", "application/geo+json"), r.end(JSON.stringify({ type: "FeatureCollection", updated: new Date(Date.now() - 20_000).toISOString(), features: warnings }))));
const port = await new Promise((ok) => weather.listen(0, "127.0.0.1", () => ok(/** @type {any} */ (weather.address()).port)));
const tornado = () => {
  const [id, at] = ["urn:oid:2.49.0.1.840.0.away.001.1", (/** @type {number} */ min) => new Date(Date.now() + min * 60_000).toISOString()];
  const box = [[[-96.2, 36], [-95.8, 36], [-95.8, 36.3], [-96.2, 36.3], [-96.2, 36]]];
  return { id, type: "Feature", geometry: { type: "Polygon", coordinates: box }, properties: { id, areaDesc: "Tulsa, OK", event: "Tornado Warning", severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert", sent: at(-0.2), effective: at(-0.2), onset: at(-0.2), expires: at(40), ends: at(40), headline: "Tornado Warning", description: "A tornado was seen near Tulsa.", instruction: "Take cover now.", senderName: "NWS Tulsa OK", affectedZones: [], references: [], parameters: {} } };
};
const env = { STORM_REST_AFTER_MS: "4000", STORM_WEATHER: `http://127.0.0.1:${port}` };
const s = await start({ program, site: app.url, env });
const there = () => until(() => s.say("document.querySelector('h1')?.textContent"), (t) => t === "App", 30);
const told = () => s.log().split("\n").filter((l) => /watch: tells/.test(l));

console.log("A page that leaves no note");
check((await there()) === "App", "the page is there");
await s.ask({ do: "close" });
await until(async () => s.log(), (l) => /the page stays/.test(l), 15);
check(/the page stays/.test(s.log()) && (await s.ask({ do: "windows" })).main?.visible === false, "stays, out of sight");
check((await s.say("1 + 1")) === 2, "and goes on");
await s.again();

console.log("One that does");
await s.say(`(localStorage.setItem("stormcentral:alerts:watching", ${JSON.stringify(JSON.stringify(note()))}), history.replaceState(null, "", "/?mode=daily"), 1)`);
await s.say("(window.turns = [], document.addEventListener('visibilitychange', () => turns.push(document.visibilityState)), 1)");
await s.ask({ do: "close" });
check((await until(() => s.say("turns"), (t) => t?.at(-1) === "hidden", 3))?.at(-1) === "hidden", "hears that nobody sees it");
await s.again();
check((await until(() => s.say("turns"), (t) => t?.at(-1) === "visible", 5))?.at(-1) === "visible" && (await s.say("document.hidden")) === false, "and that it's seen again");
await s.ask({ do: "close" });
check((await until(() => s.ask({ do: "windows" }), (w) => w.main === null, 20)).main === null, "is put away");
await until(async () => asked, (n) => n > 0, 20);
check(asked > 0, "the app asks for warnings itself");
await wait(2000);
check(told().length === 0, "and tells of none while there's none", told());
if (minutes) {
  times.length = 0;
  const from = Date.now();
  for (let m = 0; m < minutes; m++) {
    await wait(60_000);
    if (m % 5 === 4) console.log(`${m + 1} min: asked ${times.length} times`);
  }
  const gap = Math.max(...[...times, Date.now()].map((t, i) => t - (times[i - 1] ?? from)));
  console.log(`## the page put away for ${minutes} min: asked ${times.length} times, the longest pause ${Math.round(gap / 1000)} s`);
  check(gap < 75_000 && times.length >= minutes * 0.9, "it asked every minute, all the time");
  check((await s.ask({ do: "windows" })).main === null && !/has to watch itself/.test(s.log()), "without the page");
}
warnings = [tornado()];
const began = Date.now();
check((await until(async () => told().length, (n) => n, 75)) === 1, "it tells of a warning within a little more than a minute", s.log().split("\n").slice(-6), asked);
console.log(`  told after ${Math.round((Date.now() - began) / 1000)} s: ${told()[0]}`);
check(readdirSync(s.dir, { recursive: true }).some((f) => /told\.json$/.test(String(f))), "that's written down", readdirSync(s.dir));
// Just then our server doesn't answer: what was told mustn't be forgotten over the page that says so.
await app.down();
await s.ask({ do: "note", what: "click" });
check((await until(() => s.ask({ do: "windows" }), (w) => w.main?.visible, 20)).main?.visible === true, "pressed, the window is there, also without our server");
await wait(4000);
await app.up();
const opened = Date.now();
check((await there()) === "App" && (await s.ask({ do: "windows" })).main?.visible === true, "and the page, once our server is back");
console.log(`  page ${Date.now() - opened} ms after our server`);
check(/mode=daily/.test(await s.say("location.search")), "where it was");
check(Object.keys(JSON.parse((await s.say(`localStorage.getItem("stormcentral:alerts:kv:seen-alerts")`)) ?? "{}")).length > 0, "it knows what was told");
await s.say(`(localStorage.setItem("stormcentral:alerts:kv:seen-alerts", "mine"), location.reload(), 1)`);
await wait(1500);
await there();
check((await s.say(`localStorage.getItem("stormcentral:alerts:kv:seen-alerts")`)) === "mine", "loaded again, it keeps its own notes");

console.log("When the app's own watcher fails");
await s.say(`(localStorage.removeItem("stormcentral:alerts:kv:seen-alerts"), 1)`);
await s.ask({ do: "close" });
await until(() => s.ask({ do: "windows" }), (w) => w.main === null, 20);
await s.ask({ do: "break" });
check((await until(() => s.ask({ do: "windows" }), (w) => w.main?.visible === false, 20)).main?.visible === false && (await there()) === "App", "the page is back, out of sight");
await wait(7000);
check((await s.ask({ do: "windows" })).main?.visible === false, "and stays");
if (failures()) console.log(s.log());
await s.quit();
s.forget();
app.end();
weather.close();
console.log(failures() ? `${failures()} failed` : "all passed");
process.exit(failures() ? 1 : 0);
