/**
 * Storm Central's own US forecast: loads NOAA's National Blend every three hours, and its next day and a half every hour,
 * and answers one place at a time.
 *
 *   node serve.mjs              the server (settings: README.md)
 *   node serve.mjs load <time>  loads that run and ends; the server starts this itself, so that loading has a process
 *                               of its own, at the lowest priority, and its memory is free again afterwards
 *   node serve.mjs update <time> the first 36 hours of that run
 *   node serve.mjs past <time>  the first hours of the runs before that one, where they are missing: a new server
 *                               knows about yesterday that way
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { constants, setPriority } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import zoneOf from "@photostructure/tz-lookup";
import { in48States } from "../src/lib/us-outline";
import { Heights, loadHeights } from "./heights";
import { FIRST, HRRR_SHORT, hrrrIsOut, hrrrReach, isOut, loadRun, runName, runsIn, updateIsOut } from "./load";
import { clockAt, makeForecast, type Part } from "./place";
import { loadSky, Sky } from "./sky";
import { around, Run } from "./store";
import { loadTerrain, Terrain } from "./terrain";

const DIR = process.env.FORECAST_DIR ?? "./forecast-data";
const PORT = Number(process.env.FORECAST_PORT ?? 8090);
const HOST = process.env.FORECAST_HOST ?? "127.0.0.1";
const HOUR = 3_600_000;
/** The Blend runs every hour; these are loaded whole, in UTC. */
const EVERY_H = 3;
/** The GFS's runs, and the HRRR's that go two days. */
const LONG_H = 6;
/** The Blend is out about 70 minutes after its hour, the HRRR about 85 or 110: that one is waited for until `NOT_LATER`. */
const OUT_AFTER = 65 * 60_000;
const NOT_LATER = 150 * 60_000;
/** The first 36 hours of any hour's Blend are out after 45 minutes, that hour's HRRR after about 85: later than this it's done without. */
const UPDATE_AFTER = 80 * 60_000;
const UPDATE_NOT_LATER = 120 * 60_000;
/** Older than this, nothing is served: the National Weather Service's forecast may be nearer by then (proof/README.md). When it's too old to be the first choice is the app's to say (src/lib/own-forecast.ts). */
const OLDEST = 14 * HOUR;
/** Whole runs that are kept: the one in use and the one before it. */
const WHOLE = 2;
/** How the files are laid out. Others are thrown away and loaded again. */
const FORMAT = "2";
/** The first hours of older ones, for yesterday. */
const PAST = 54 * HOUR;
const CHECK_EVERY = 5 * 60_000;
/** After a failed load, how long until the next try. */
const AGAIN_AFTER = 15 * 60_000;

const self = fileURLToPath(import.meta.url);
const say = (s: string) => console.log(`${new Date().toISOString()} ${s}`);
const terrainFile = path.join(DIR, "terrain");
const skyFile = path.join(DIR, "sky");
const heightsDir = path.join(DIR, "heights");
const heights = new Heights(heightsDir);

async function loadJob(began: number) {
  setPriority(constants.priority.PRIORITY_LOW);
  await mkdir(DIR, { recursive: true });
  if (!existsSync(terrainFile)) await loadTerrain(terrainFile);
  await loadHeights(heightsDir);
  if (!existsSync(path.join(DIR, runName(began)))) await loadRun(began, DIR, self, say);
  // The forecast is good without it; the GFS is out later than the Blend, so it's the run before.
  const have = await Sky.open(skyFile);
  for (const back of [0, LONG_H, 2 * LONG_H]) {
    const run = Math.floor(began / (LONG_H * HOUR)) * LONG_H * HOUR - back * HOUR;
    if (have && have.began >= run) break;
    try {
      await loadSky(run, skyFile);
      say(`GFS of ${new Date(run).toISOString()} loaded`);
      break;
    } catch (err) {
      say(String(err));
    }
  }
}

async function loadUpdate(began: number) {
  setPriority(constants.priority.PRIORITY_LOW);
  // Only the last line, with how much and how long: this happens every hour.
  await loadRun(began, DIR, self, (line) => line.startsWith(runName(began)) && say(line), "update");
}

async function loadPast(began: number) {
  setPriority(constants.priority.PRIORITY_LOW);
  for (let run = (Math.ceil(began / (LONG_H * HOUR)) - 1) * LONG_H * HOUR; run > began - PAST + LONG_H * HOUR; run -= LONG_H * HOUR) {
    if (!existsSync(path.join(DIR, runName(run))) && (await isOut(run))) await loadRun(run, DIR, self, () => {}, "first");
  }
}

interface Loaded {
  newest: Run;
  /** The first 36 hours of a run after that one. */
  update: Run | null;
  /** The first hours of the runs before it, newest first; all of the last one while only that has the HRRR's second day. */
  before: Run[];
  sky: Sky | null;
  terrain: Terrain;
}
let now: Loaded | null = null;
let trouble: string | null = null;

/** Opens what is on the disk; what can't be opened is thrown away. */
async function openAll(): Promise<void> {
  const terrain = await Terrain.open(terrainFile);
  if (!terrain) return;
  let newest: Run | null = null;
  const before: Run[] = [];
  for (const name of await runsIn(DIR)) {
    const whole = existsSync(path.join(DIR, name, "run.json"));
    try {
      if (!newest && !whole) continue;
      if (!newest) newest = await Run.open(path.join(DIR, name));
      else before.push(await Run.open(whole && !before.length && newest.info.began % (LONG_H * HOUR) ? path.join(DIR, name) : path.join(DIR, name, FIRST)));
    } catch (err) {
      say(`${name} can't be used: ${String(err)}`);
      // Out of the way, so that it's loaded again.
      await rm(path.join(DIR, name), { recursive: true, force: true });
    }
  }
  if (!newest) return;
  let update: Run | null = null;
  for (const name of await runsIn(DIR, "update")) {
    const opened: Run | null | void = update ? null : await Run.open(path.join(DIR, name)).catch((err) => void say(`${name} can't be used: ${String(err)}`));
    if (opened && opened.info.began > newest.info.began) update = opened;
    else {
      await opened?.close();
      await rm(path.join(DIR, name), { recursive: true, force: true });
    }
  }
  const old = now;
  now = { newest, update, before, sky: await Sky.open(skyFile), terrain };
  // Answers on their way still read from the old ones.
  if (old) setTimeout(() => void Promise.all([old.newest, old.update, ...old.before].map((r) => r?.close())), 30_000);
}

/** Of old runs only the first hours stay, and after two days nothing. */
async function tidy(): Promise<void> {
  for (const [k, name] of (await runsIn(DIR)).entries()) {
    if (k < WHOLE) continue;
    const folder = path.join(DIR, name);
    const began = Date.UTC(+name.slice(0, 4), +name.slice(4, 6) - 1, +name.slice(6, 8), +name.slice(8, 10));
    if (Date.now() - began > PAST || began % (LONG_H * HOUR)) await rm(folder, { recursive: true, force: true });
    else for (const f of await readdir(folder)) if (f !== FIRST) await rm(path.join(folder, f), { force: true });
  }
}

const job = (what: "load" | "update" | "past", began: number) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=256", self, what, new Date(began).toISOString()], { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`Loading ended with ${signal ?? code}`))));
  });

let busy = false;
let notBefore = 0;
async function check(): Promise<void> {
  if (busy || Date.now() < notBefore) return;
  busy = true;
  try {
    const began = Math.floor((Date.now() - OUT_AFTER) / (EVERY_H * HOUR)) * EVERY_H * HOUR;
    const due = (now?.newest.info.began ?? 0) < began && (await isOut(began)) && (Date.now() - began >= NOT_LATER || (await hrrrIsOut(began, hrrrReach(began))));
    if (!due) {
      const hour = Math.floor((Date.now() - UPDATE_AFTER) / HOUR) * HOUR;
      if (!now || hour <= Math.max(now.newest.info.began, now.update?.info.began ?? 0) || !(await updateIsOut(hour))) return;
      if (Date.now() - hour < UPDATE_NOT_LATER && !(await hrrrIsOut(hour, HRRR_SHORT))) return;
      await job("update", hour);
      await openAll();
      trouble = null;
      return;
    }
    await job("load", began);
    await openAll();
    trouble = null;
    await job("past", began);
    await tidy();
    await openAll();
  } catch (err) {
    trouble = String(err);
    say(trouble);
    notBefore = Date.now() + AGAIN_AFTER;
  } finally {
    busy = false;
  }
}

const partOf = async (run: Run, lat: number, lon: number): Promise<Part> => ({ began: run.info.began / 1000, fields: (await run.at(lat, lon)) ?? new Map() });

export async function answerFor(lat: number, lon: number, { newest, update, before, sky, terrain }: Loaded, at = Date.now()) {
  const ground = terrain.at(lat, lon);
  const place = { lat, lon, elevation: (await heights.at(lat, lon)) ?? ground.blend, ground, ...clockAt(zoneOf(lat, lon), at / 1000) };
  const runs = await Promise.all([...(update ? [update] : []), newest, ...before].map((r) => partOf(r, lat, lon)));
  return makeForecast(place, runs, sky && { began: sky.began / 1000, fields: await sky.at(lat, lon) }, at);
}

/** Answers worked on at a time, and how many may wait: each needs a few MB, and more at once aren't done any sooner. */
const AT_ONCE = 4;
const WAITING = 400;
let working = 0;
const queue: (() => void)[] = [];
async function inLine<T>(run: () => Promise<T>): Promise<T> {
  if (working >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  else working++;
  try {
    return await run();
  } finally {
    // Whoever is next takes this one's place.
    const next = queue.shift();
    if (next) next();
    else working--;
  }
}

/** Enough digits for every page; the rest only makes the answer longer. */
const short = (_: string, v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? Number(v.toFixed(v < 1 && v > -1 ? 3 : 2)) : v);

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}, zip = false) {
  const text = JSON.stringify(body, short);
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-Forecast-Run", "Cache-Control": "no-store", Vary: "Accept-Encoding", ...headers, ...(zip && { "Content-Encoding": "gzip" }) });
  res.end(zip ? gzipSync(text, { level: 5 }) : text);
}

async function start() {
  await mkdir(DIR, { recursive: true });
  const format = path.join(DIR, "format");
  if ((await readFile(format, "utf8").catch(() => null)) !== FORMAT) {
    for (const f of await readdir(DIR)) if (/^\d{10}|^(terrain|sky)$/.test(f)) await rm(path.join(DIR, f), { recursive: true, force: true });
    await writeFile(format, FORMAT);
  }
  // Left over from a load that was stopped.
  for (const f of await readdir(DIR)) if (f.endsWith(".part")) await rm(path.join(DIR, f), { recursive: true, force: true });
  await openAll();
  createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const zip = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    const began = now?.newest.info.began ?? null;
    const age = began == null ? null : Date.now() - began;
    if (url.pathname === "/status") {
      const ok = age != null && age <= OLDEST;
      return send(res, ok ? 200 : 503, { ok, run: began && new Date(began).toISOString(), ageHours: age && age / HOUR, update: now?.update ? new Date(now.update.info.began).toISOString() : null, loaded: now && new Date(now.newest.info.loaded).toISOString(), gfs: now?.sky ? new Date(now.sky.began).toISOString() : null, loading: busy, trouble });
    }
    if (url.pathname !== "/forecast") return send(res, 404, { error: "Not here" });
    const [lat, lon] = ["lat", "lon"].map((k) => Number(url.searchParams.get(k) || NaN)) as [number, number];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return send(res, 400, { error: "lat and lon are needed" });
    if (!in48States(lat, lon) || !around(lat, lon)) return send(res, 404, { error: "Only for the 48 contiguous states" });
    if (!now || age == null || age > OLDEST) return send(res, 503, { error: "No recent run" });
    if (queue.length >= WAITING) return send(res, 503, { error: "Too many at once" });
    const from = now;
    inLine(() => answerFor(lat, lon, from)).then(
      (f) => send(res, 200, { ...f, run: began }, { "Cache-Control": "public, max-age=300", "X-Forecast-Run": new Date(began!).toISOString() }, zip),
      (err) => {
        // Without the place: where people look is nobody's business.
        say(`An answer failed: ${String(err)}`);
        send(res, 500, { error: "Something went wrong" });
      },
    );
  }).listen(PORT, HOST, () => say(`Listening on ${HOST}:${PORT}`));
  void check();
  setInterval(() => void check(), CHECK_EVERY);
}

if (isMainThread) {
  const what = process.argv[2];
  if (what === "load" || what === "update" || what === "past") {
    ({ load: loadJob, update: loadUpdate, past: loadPast })[what](Date.parse(process.argv[3] ?? "")).then(
      () => process.exit(0),
      (err) => {
        say(String(err));
        process.exit(1);
      },
    );
  } else void start();
}
