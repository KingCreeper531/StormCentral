/**
 * Storm Central's own US forecast: loads NOAA's National Blend four times a day and answers one place at a time.
 *
 *   node serve.mjs              the server (settings: README.md)
 *   node serve.mjs load <time>  loads that run and ends; the server starts this itself, so that loading has a process
 *                               of its own, at the lowest priority, and its memory is free again afterwards
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { constants, setPriority } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import zoneOf from "@photostructure/tz-lookup";
import { offsetIn } from "../src/lib/nws-forecast";
import { in48States } from "../src/lib/us-outline";
import { FIRST, isOut, loadRun, runName, runsIn } from "./load";
import { makeForecast, type Part, type Place } from "./place";
import { loadSky, Sky } from "./sky";
import { Run } from "./store";
import { loadTerrain, Terrain } from "./terrain";

const DIR = process.env.FORECAST_DIR ?? "./forecast-data";
const PORT = Number(process.env.FORECAST_PORT ?? 8090);
const HOST = process.env.FORECAST_HOST ?? "127.0.0.1";
const HOUR = 3_600_000;
/** The Blend runs every hour; these are loaded, in UTC. */
const EVERY_H = 6;
/** A run is out about 70 minutes after its hour. */
const OUT_AFTER = 65 * 60_000;
/** Older than this, nothing is served and the app asks elsewhere: two runs in a row are missing. */
const OLDEST = 14 * HOUR;
/** Whole runs that are kept: the one in use and the one before it. */
const WHOLE = 2;
/** The first hours of older ones, for yesterday. */
const PAST = 54 * HOUR;
const CHECK_EVERY = 5 * 60_000;
/** After a failed load, how long until the next try. */
const AGAIN_AFTER = 15 * 60_000;

const self = fileURLToPath(import.meta.url);
const say = (s: string) => console.log(`${new Date().toISOString()} ${s}`);
const terrainFile = path.join(DIR, "terrain");
const skyFile = path.join(DIR, "sky");

async function loadJob(began: number) {
  setPriority(constants.priority.PRIORITY_LOW);
  await mkdir(DIR, { recursive: true });
  if (!existsSync(terrainFile)) await loadTerrain(terrainFile);
  if (!existsSync(path.join(DIR, runName(began)))) await loadRun(began, DIR, self, say);
  // The forecast is good without it; the GFS is out later than the Blend, so it's the run before.
  const have = await Sky.open(skyFile);
  for (const back of [0, EVERY_H, 2 * EVERY_H]) {
    const run = began - back * HOUR;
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

interface Loaded {
  newest: Run;
  /** The first hours of the runs before it, newest first. */
  before: Run[];
  sky: Sky | null;
  terrain: Terrain;
}
let now: Loaded | null = null;
let trouble: string | null = null;

/** Opens what is on the disk; what can't be opened isn't used. */
async function openAll(): Promise<void> {
  const terrain = await Terrain.open(terrainFile);
  if (!terrain) return;
  let newest: Run | null = null;
  const before: Run[] = [];
  for (const name of await runsIn(DIR)) {
    try {
      if (!newest) newest = await Run.open(path.join(DIR, name));
      else before.push(await Run.open(path.join(DIR, name, FIRST)));
    } catch (err) {
      say(`${name} can't be used: ${String(err)}`);
    }
  }
  if (!newest) return;
  const old = now;
  now = { newest, before, sky: await Sky.open(skyFile), terrain };
  // Answers on their way still read from the old ones.
  if (old) setTimeout(() => void Promise.all([old.newest, ...old.before].map((r) => r.close())), 30_000);
}

/** Of old runs only the first hours stay, and after two days nothing. */
async function tidy(): Promise<void> {
  for (const [k, name] of (await runsIn(DIR)).entries()) {
    if (k < WHOLE) continue;
    const folder = path.join(DIR, name);
    const began = Date.UTC(+name.slice(0, 4), +name.slice(4, 6) - 1, +name.slice(6, 8), +name.slice(8, 10));
    if (Date.now() - began > PAST) await rm(folder, { recursive: true, force: true });
    else for (const f of await readdir(folder)) if (f !== FIRST) await rm(path.join(folder, f), { force: true });
  }
}

let busy = false;
let notBefore = 0;
async function check(): Promise<void> {
  if (busy || Date.now() < notBefore) return;
  busy = true;
  try {
    const began = Math.floor((Date.now() - OUT_AFTER) / (EVERY_H * HOUR)) * EVERY_H * HOUR;
    if ((now?.newest.info.began ?? 0) >= began || !(await isOut(began))) return;
    await new Promise<void>((resolve, reject) => {
      const job = spawn(process.execPath, ["--max-old-space-size=256", self, "load", new Date(began).toISOString()], { stdio: "inherit" });
      job.on("error", reject);
      job.on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`Loading ended with ${signal ?? code}`))));
    });
    await openAll();
    await tidy();
    trouble = null;
  } catch (err) {
    trouble = String(err);
    say(trouble);
    notBefore = Date.now() + AGAIN_AFTER;
  } finally {
    busy = false;
  }
}

/** Local midnights from yesterday's on: one more than the eleven days. */
function midnights(zone: string, nowS: number): number[] {
  const today = Math.floor((nowS + offsetIn(zone, nowS)) / 86_400);
  return Array.from({ length: 12 }, (_, k) => {
    const wall = (today + k - 1) * 86_400;
    return wall - offsetIn(zone, wall - offsetIn(zone, nowS));
  });
}

const partOf = async (run: Run, lat: number, lon: number): Promise<Part> => ({ began: run.info.began / 1000, fields: (await run.at(lat, lon)) ?? new Map() });

export async function answerFor(lat: number, lon: number, { newest, before, sky, terrain }: Loaded, at = Date.now()) {
  const timezone = zoneOf(lat, lon);
  const place: Place = { lat, lon, elevation: terrain.at(lat, lon), timezone, utcOffsetSeconds: offsetIn(timezone, at / 1000), midnights: midnights(timezone, at / 1000) };
  const runs = await Promise.all([newest, ...before].map((r) => partOf(r, lat, lon)));
  return makeForecast(place, runs, sky && { began: sky.began / 1000, fields: await sky.at(lat, lon) }, at);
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
      return send(res, ok ? 200 : 503, { ok, run: began && new Date(began).toISOString(), ageHours: age && age / HOUR, loaded: now && new Date(now.newest.info.loaded).toISOString(), gfs: now?.sky ? new Date(now.sky.began).toISOString() : null, loading: busy, trouble });
    }
    if (url.pathname !== "/forecast") return send(res, 404, { error: "Not here" });
    const [lat, lon] = ["lat", "lon"].map((k) => Number(url.searchParams.get(k) || NaN)) as [number, number];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return send(res, 400, { error: "lat and lon are needed" });
    if (!in48States(lat, lon)) return send(res, 404, { error: "Only for the 48 contiguous states" });
    if (!now || age == null || age > OLDEST) return send(res, 503, { error: "No recent run" });
    answerFor(lat, lon, now).then(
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
  if (process.argv[2] === "load") {
    loadJob(Date.parse(process.argv[3] ?? "")).then(
      () => process.exit(0),
      (err) => {
        say(String(err));
        process.exit(1);
      },
    );
  } else void start();
}
