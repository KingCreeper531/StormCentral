/**
 * Does the live app say the same as the weather service, right now? Opens it for places where something is in effect and
 * some where nothing is, on a screen of a phone's size, and holds what stands there against api.weather.gov's own list for
 * the same point, asked in the same moment: every alert, none that isn't, its name and river, from when and until when,
 * and that no statement stands above an advisory, a watch or a warning.
 *
 *   node scripts/live-check.mjs [places with something, 40] [address, https://app.stormcentralwx.com]
 *
 * 10 to 15 minutes: it opens a page every 10 seconds at most. CHROME names a browser, else Playwright's own. Open-Meteo is
 * blocked in it: warnings don't need it. Ends with 1 when something differs. The places are in live-check.txt.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const MOST = Number(process.argv[2] ?? 40);
const CALM = 10;
const APP = process.argv[3] ?? "https://app.stormcentralwx.com";
const EVERY_MS = 10_500;
const NWS = "https://api.weather.gov";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(url) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { headers: { "User-Agent": "live-check", Accept: "application/geo+json" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res?.ok) return res.json();
    await sleep(1500);
  }
  throw new Error(`No answer: ${url}`);
}
const alertsAt = async (at) => (await ask(`${NWS}/alerts/active?status=actual&point=${at}`)).features.map((f) => ({ ...f.properties, outlined: !!f.geometry }));

/* ---------- Where ---------- */

/** Just inside and just outside of outlined warnings, 400 m from their eastern edge. */
function edges(features) {
  const out = [];
  for (const f of features) {
    if (out.length >= 6 || f.geometry?.type !== "Polygon" || !/^(Tornado|Severe Thunderstorm|Flash Flood|Flood) Warning$/.test(f.properties.event)) continue;
    const ring = f.geometry.coordinates[0];
    const lat = ring.reduce((n, p) => n + p[1], 0) / ring.length;
    const crossings = ring.slice(1).flatMap(([x, y], i) => (y > lat !== ring[i][1] > lat ? [((ring[i][0] - x) * (lat - y)) / (ring[i][1] - y) + x] : []));
    const step = 0.4 / 111.2 / Math.cos((lat * Math.PI) / 180);
    const name = `${f.properties.event} in ${f.properties.areaDesc.split(";")[0].replace(",", "")}`;
    for (const [side, by] of [["just inside", -step], ["just outside", step]]) out.push({ name: `${side}: ${name}`, at: `${lat.toFixed(4)},${(Math.max(...crossings) + by).toFixed(4)}` });
  }
  return out;
}

async function choose() {
  const towns = readFileSync(path.join(import.meta.dirname, "live-check.txt"), "utf8").trim().split("\n").map((l) => ({ name: l.split("|")[0], at: l.split("|")[1] }));
  const all = (await ask(`${NWS}/alerts/active?status=actual`)).features;
  for (const t of towns) t.kinds = (await alertsAt(t.at)).map((a) => a.event);
  // The rarest kinds first, then the places with the most at once.
  const seen = {};
  const chosen = edges(all);
  const left = towns.filter((t) => t.kinds.length);
  while (chosen.length < MOST && left.length) {
    const worth = (t) => t.kinds.reduce((n, k) => n + 1 / (1 + (seen[k] ?? 0)) ** 2, 0);
    left.sort((a, b) => worth(b) - worth(a));
    const next = left.shift();
    for (const k of next.kinds) seen[k] = (seen[k] ?? 0) + 1;
    chosen.push(next);
  }
  return [...chosen, ...towns.filter((t) => !t.kinds.length).slice(-CALM)];
}

/* ---------- The same? ---------- */

/** "until Sat 6:00 PM", worked out anew from the weather service's own times. */
function times(a, timeZone, now) {
  const words = (at, from) => {
    const part = (o, d) => new Intl.DateTimeFormat("en-US", { timeZone, ...o }).format(d);
    const clock = part({ hour: "numeric", minute: "2-digit" }, at).replace(/\s/g, " ");
    if (clock === "12:00 AM") return "midnight";
    const day = { year: "numeric", month: "numeric", day: "numeric" };
    return part(day, at) === part(day, from) ? clock : `${part({ weekday: "short" }, at)} ${clock}`;
  };
  const begins = a.onset && Date.parse(a.onset) > now ? new Date(a.onset) : null;
  const open = !a.ends && /-0{6}T0{4}Z/.test(a.parameters.VTEC?.join(" ") ?? "");
  return [...(begins ? [`from ${words(begins, now)}`] : []), open ? "until further notice" : `until ${words(new Date(a.ends ?? a.expires), begins ?? now)}`];
}
const riverOf = (a) => (a.event === "Flood Warning" ? /\* WHERE\.\.\.((?:(?!\.\.\.)[^.*,])*?(?:River|Creek|Brook) (?:at|near|above|below) \w+)/i.exec(a.description.replace(/\s+/g, " "))?.[1] : undefined);

function compare(alerts, rows, zone, now) {
  const wrong = [];
  // What isn't the place's own says so.
  const own = rows.filter((r) => !/right beside your area|Its edge is|Show it on the map|^No warnings for/.test(r));
  const quiet = rows.some((r) => /^No warnings for/.test(r));
  if (quiet && alerts.length) wrong.push("says there are none");
  if (!quiet && !alerts.length && rows.length === 0) wrong.push("doesn't say that there are none");
  // By their places: at sea the same advisory can stand there twice, in the same words.
  const left = new Set(own.keys());
  const order = [];
  for (const a of alerts) {
    const when = times(a, zone, now);
    const river = riverOf(a);
    const named = [...left].filter((i) => own[i].includes(a.event) && (!river || own[i].toLowerCase().includes(river.toLowerCase())));
    const row = named.find((i) => when.every((w) => own[i].includes(w))) ?? named[0];
    if (row === undefined) wrong.push(`missing: ${a.event}${river ? ` (${river})` : ""} ${when.join(" ")}`);
    else {
      left.delete(row);
      if (!when.every((w) => own[row].includes(w))) wrong.push(`time: ${a.event} ${when.join(" ")}, ours "${own[row].slice(0, 90)}"`);
      order.push([row, a]);
    }
  }
  for (const i of left) wrong.push(`not theirs: "${own[i].slice(0, 90)}"`);
  const least = (a) => / Statement$/.test(a.event) && !a.outlined;
  if (order.some(([i, a]) => least(a) && order.some(([j, b]) => j > i && / (Advisory|Watch|Warning)$/.test(b.event)))) wrong.push("order: a statement above something more serious");
  return wrong;
}

const started = Date.now();
const places = await choose();
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let differ = 0;
for (const { name, at } of places) {
  const begun = Date.now();
  const [lat, lon] = at.split(",").map(Number);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "en-US", serviceWorkers: "block" });
  try {
    const zone = (await ask(`${NWS}/points/${at}`)).properties.timeZone;
    await context.route(/open-meteo\.com|bigdatacloud/, (r) => r.abort());
    await context.addInitScript((location) => localStorage.setItem("stormcentral:v1", JSON.stringify({ version: 1, state: { location, placeAsked: true, exampleWatched: false } })), { lat, lon, name, source: "search", country: "US" });
    const page = await context.newPage();
    await page.goto(APP, { waitUntil: "commit", timeout: 30_000 });
    const look = () => page.evaluate(() => [...document.querySelectorAll("[data-warning-line]")].map((e) => e.innerText.replace(/\s+/g, " ").trim()));
    let [before] = await Promise.all([alertsAt(at), page.waitForTimeout(8000)]);
    let wrong = compare(before, await look(), zone, Date.now());
    // A list that changes just then, or a slow answer: once more.
    if (wrong.length) {
      await page.waitForTimeout(65_000);
      before = await alertsAt(at);
      wrong = compare(before, await look(), zone, Date.now());
    }
    if (wrong.length) differ++;
    console.log(`${wrong.length ? "DIFFERS" : "same   "} | ${name} | ${before.map((a) => a.event).join(", ") || "nothing"}${wrong.map((w) => `\n        ${w}`).join("")}`);
  } catch (err) {
    differ++;
    console.log(`FAILED  | ${name} | ${err.message.split("\n")[0]}`);
  }
  await context.close();
  await sleep(Math.max(0, EVERY_MS - (Date.now() - begun)));
}
await browser.close();
console.log(`${places.length} places, ${differ} differ, ${Math.round((Date.now() - started) / 60_000)} minutes`);
process.exit(differ ? 1 : 0);
