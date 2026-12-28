/** Pictures of the radar page from recorded answers: node shots.mjs <checkout with a build> <out> record|replay [views]. See README.md. */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Not one of the app's packages: the one installed on the machine.
const { chromium } = createRequire(import.meta.url)("playwright");
const [, , dir, out, how, only] = process.argv;
const PORT = Number(process.env.PORT ?? 3700);
const REC = path.resolve(process.env.REC ?? path.join(path.dirname(path.resolve(out)), "rec"));
const load = async (file) => (await import(pathToFileURL(path.resolve(file)).href)).default;
const views = process.env.VIEWS ? await load(process.env.VIEWS) : (await import("./views.mjs")).default;
const steps = process.env.STEPS ? await load(process.env.STEPS) : null;
fs.mkdirSync(REC, { recursive: true });
fs.mkdirSync(out, { recursive: true });
const clock = path.join(REC, "now");
if (!fs.existsSync(clock)) {
  if (how !== "record") throw new Error(`Nothing is recorded in ${REC}`);
  fs.writeFileSync(clock, String(Date.now()));
}
const NOW = Number(fs.readFileSync(clock));

// Somebody else's answer here would be a picture of the wrong version, and no difference at all.
if (await fetch(`http://localhost:${PORT}/`).then(() => true, () => false)) throw new Error(`Something already answers on port ${PORT}, maybe left over from a run that was stopped. End it, or take another PORT.`);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: dir, env: { ...process.env, NODE_ENV: "production" }, stdio: "ignore" });
for (let i = 0; i < 60 && !(await fetch(`http://localhost:${PORT}/api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 300));
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

/** The same question at another time or on another port is the same one. */
const fileOf = (r) => path.join(REC, crypto.createHash("sha1").update(`${r.url().replace(`:${PORT}`, "").replace(/[?&](t|_|ts|now)=\d+/g, "")}|${r.headers().range ?? ""}`).digest("hex"));
const asked = new Map();
let missing = 0;
async function answer(route, log) {
  const r = route.request();
  const url = new URL(r.url());
  if (url.hostname === "localhost" && !url.pathname.startsWith("/api/")) return route.continue();
  if (r.method() !== "GET") return route.abort();
  const file = fileOf(r);
  if (fs.existsSync(`${file}.json`)) {
    const { status, headers } = JSON.parse(fs.readFileSync(`${file}.json`, "utf8"));
    return route.fulfill({ status, headers, body: fs.readFileSync(file) }).catch(() => {});
  }
  if (how !== "record") {
    missing++;
    return route.abort();
  }
  const ask = async () => {
    const a = await route.fetch({ timeout: 25_000 });
    const body = await a.body();
    const headers = Object.fromEntries(Object.entries(a.headers()).filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|set-cookie)$/.test(k)));
    if (a.status() < 500) {
      fs.writeFileSync(file, body);
      fs.writeFileSync(`${file}.json`, JSON.stringify({ status: a.status(), headers, url: r.url() }));
    }
    return { status: a.status(), headers, body };
  };
  if (!asked.has(file)) asked.set(file, ask());
  try {
    await route.fulfill(await asked.get(file));
  } catch (e) {
    log.add(`NET ${url.hostname} ${String(e).split("\n")[0].slice(0, 60)}`);
    await route.abort().catch(() => {});
  }
}

/** Runs in the page before anything of it: the clock, the place, the settings, the view. */
function prepare({ v, now }) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) {
      super(...(a.length ? a : [now]));
    }
    static now() {
      return now;
    }
  };
  const location = { lat: v.at[0], lon: v.at[1], name: "Here", source: "search" };
  localStorage["stormcentral:v1"] ??= JSON.stringify({ state: { mode: "severe", location, theme: v.style?.basemap === "light" ? "light" : "dark", placeAsked: true, professional: !!v.pro, radar: v.radar ?? {} }, version: 1 });
  localStorage["stormcentral:map-style:v1"] ??= JSON.stringify({ state: { style: { ...v.style }, presets: [], lent: {} }, version: 1 });
  sessionStorage["stormcentral:view"] = JSON.stringify({ at: now, view: { open: !v.phone, tab: null, detent: "peek", map: { center: [v.at[1], v.at[0]], zoom: v.z, bearing: v.bearing ?? 0, pitch: v.pitch ?? 0 } } });
}
/** The page keeps its map to itself: it is found in what React remembers. */
function findMap() {
  const el = document.querySelector(".maplibregl-map");
  const key = el && Object.keys(el).find((k) => k.startsWith("__reactFiber"));
  if (!key) return null;
  for (let f = el[key]; f; f = f.return)
    for (let h = f.memoizedState; h && typeof h === "object"; h = h.next) for (const x of [h.memoizedState, h.memoizedState?.current]) if (typeof x?.getZoom === "function") return x;
  return null;
}

/** Professional mode has no slider: on to the newest scan, "6/6", or every picture has another one. */
async function toNewest(page) {
  const loop = page.locator('[data-tour="loop"]');
  for (let i = 0; i < 40; i++) {
    const [, at, all] = (await loop.innerText().catch(() => "")).match(/(\d+)\/(\d+)/) ?? [];
    if (at && at === all) return true;
    await loop.getByRole("button", { name: "Next frame" }).click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(250);
  }
  return false;
}

async function shoot(name) {
  const v = views[name];
  const log = new Set();
  const from = Date.now();
  const context = await browser.newContext({
    viewport: v.phone ? { width: 412, height: 915 } : { width: 1280, height: 800 },
    deviceScaleFactor: Number(process.env.SCALE ?? 1),
    isMobile: !!v.phone,
    hasTouch: !!v.phone,
    serviceWorkers: "block",
    timezoneId: "America/Chicago",
    locale: "en-US",
    reducedMotion: "reduce",
  });
  await context.route("**/*", (route) => answer(route, log));
  await context.addInitScript(prepare, { v, now: NOW });
  const page = await context.newPage();
  page.on("pageerror", (e) => log.add(`ERR ${String(e).slice(0, 200)}`));
  const query = new URLSearchParams({ mode: v.pro ? "professional" : "severe", lat: v.at[0], lon: v.at[1], name: "Here", ...(v.old && { at: v.old }) });
  await page.goto(`http://localhost:${PORT}${v.path ?? "/"}?${query}`);
  await page.waitForTimeout(4000);
  // Who asks for less motion, as this browser does, gets a loop that stands still already: newer versions only have "Play" here.
  const pause = page.getByRole("button", { name: /^Pause/ }).first();
  const play = page.getByRole("button", { name: /^Play/ }).first();
  await pause.or(play).first().waitFor({ timeout: 22_000 }).then(
    async () => (await pause.isVisible()) && pause.click({ timeout: 15_000 }),
    () => log.add("the loop has no button"),
  ).catch(() => log.add("the loop couldn't be paused"));
  if (!v.pro) await page.getByRole("slider").first().press("End", { timeout: 3000 }).catch(() => log.add("the loop has no slider"));
  await page.evaluate(`globalThis.__find = ${findMap}`);
  let calm = 0;
  for (const until = Date.now() + 30_000; Date.now() < until && calm < 4; ) {
    await page.waitForTimeout(700);
    const still = await page.evaluate(() => {
      const map = (globalThis.__m ??= globalThis.__find());
      return !!map && map.loaded() && map.areTilesLoaded();
    }).catch(() => false);
    calm = still ? calm + 1 : 0;
  }
  if (v.pro && !(await toNewest(page))) log.add("the loop isn't at its newest scan");
  if (steps) await steps(page, name, out);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, `${name}.png`), timeout: 40_000 }).catch((e) => log.add(String(e).slice(0, 90)));
  console.log(name, `${Math.round((Date.now() - from) / 1000)} s`, calm >= 4 ? "" : "NOT CALM", [...log].slice(0, 6).join(" | "));
  await context.close();
}
const names = only ? only.split(",") : Object.keys(views);
await Promise.all(Array.from({ length: Number(process.env.N ?? 3) }, async () => {
  for (let name; (name = names.shift()); ) await shoot(name);
}));
if (missing) console.log(`${missing} questions had no recorded answer`);
await browser.close();
app.kill();
process.exit(0);
