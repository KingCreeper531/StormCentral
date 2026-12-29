/**
 * Storm Central's own US forecast, in two processes that share a folder:
 *
 *   node serve.mjs          answers one place at a time from what is there (settings: README.md)
 *   node serve.mjs loader   loads NOAA's National Blend every three hours, and its next day and a half once in between
 *
 * The loader starts `load`, `update` and `past` itself, with a run's time: one load each, in a process that ends with it.
 */
import { readFile, stat } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { constants, setPriority } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import zoneOf from "@photostructure/tz-lookup";
import { haveOutline } from "../src/lib/us-outline";
import { insideOutline } from "../src/lib/us-outline-exact";
import airports from "../record/airports.json";
import { Heights } from "./heights";
import { FIRST, runsIn } from "./load";
import { heightsIn, type Job, keepLoaded, LONG_H, runJob, say, skyIn, type State, stateIn, terrainIn } from "./loader";
import { dueToday, hoursOf, note, saidOf, saveSaid } from "./log";
import { clockAt, makeForecast, type Part } from "./place";
import { Sky } from "./sky";
import { around, Run } from "./store";
import { Terrain } from "./terrain";

const DIR = path.resolve(process.env.FORECAST_DIR ?? "./forecast-data");
const PORT = Number(process.env.FORECAST_PORT ?? 8090);
const HOST = process.env.FORECAST_HOST ?? "127.0.0.1";
const HOUR = 3_600_000;
/** Older than this, nothing is served: the National Weather Service's forecast may be nearer by then (proof/README.md). When it's too old to be the first choice is the app's to say (src/lib/own-forecast.ts). */
const OLDEST = 14 * HOUR;
/** How often it looks for something new. */
const LOOK_EVERY = 10_000;

// Everything that asks whether a place is in the 48 states knows it from the start.
haveOutline(insideOutline);

const self = fileURLToPath(import.meta.url);
const heights = new Heights(heightsIn(DIR));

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
let seen = "";

/** Opens what is on the disk, when it has changed. What can't be opened isn't used; the loader throws it away. */
async function look(): Promise<void> {
  const [runs, updates] = [await runsIn(DIR), await runsIn(DIR, "update")];
  const sign = [...runs, ...updates, (await stat(skyIn(DIR)).catch(() => null))?.mtimeMs].join();
  if (sign === seen) return;
  const terrain = await Terrain.open(terrainIn(DIR));
  if (!terrain) return;
  const open = (...folder: string[]) => Run.open(path.join(DIR, ...folder)).catch(() => null);
  let newest: Run | null = null;
  const before: Run[] = [];
  for (const name of runs) {
    if (!newest) newest = await open(name);
    else {
      const whole = !before.length && newest.info.began % (LONG_H * HOUR) !== 0 ? await open(name) : null;
      const run = whole ?? (await open(name, FIRST));
      if (run) before.push(run);
    }
  }
  if (!newest) return;
  let update = updates[0] ? await open(updates[0]) : null;
  if (update && update.info.began <= newest.info.began) {
    await update.close();
    update = null;
  }
  const old = now;
  now = { newest, update, before, sky: await Sky.open(skyIn(DIR)), terrain };
  seen = sign;
  // Answers on their way still read from the old ones.
  if (old) setTimeout(() => void Promise.all([old.newest, old.update, ...old.before].map((r) => r?.close())), 30_000);
}

const partOf = async (run: Run, lat: number, lon: number): Promise<Part> => ({ began: run.info.began / 1000, fields: (await run.at(lat, lon)) ?? new Map() });

async function answerFor(lat: number, lon: number, { newest, update, before, sky, terrain }: Loaded, at = Date.now()) {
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
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", Vary: "Accept-Encoding", ...headers, ...(zip && { "Content-Encoding": "gzip" }) });
  res.end(zip ? gzipSync(text, { level: 5 }) : text);
}

async function status() {
  const state = await readFile(stateIn(DIR), "utf8").then((s) => JSON.parse(s) as State, () => ({ loading: null, trouble: "No loader has run here" }));
  const time = (ms?: number) => (ms ? new Date(ms).toISOString() : null);
  const age = now ? Date.now() - now.newest.info.began : null;
  return { ok: age != null && age <= OLDEST, run: time(now?.newest.info.began), ageHours: age && age / HOUR, update: time(now?.update?.info.began), loaded: time(now?.newest.info.loaded), gfs: time(now?.sky?.began), ...state };
}

/** The log (log.ts): each hour how old the data is, and once a day what it says for the record's airports. */
let hourNoted = 0;
let saving = false;
async function keepLog(at = Date.now()) {
  if (Math.floor(at / HOUR) !== hourNoted) {
    hourNoted = Math.floor(at / HOUR);
    const { run, ageHours, update, gfs, trouble } = await status();
    await note(DIR, "hours", { run, ageHours: ageHours && Math.round(ageHours * 100) / 100, update, gfs, trouble });
  }
  const from = now;
  if (saving || !from || at - from.newest.info.began > OLDEST) return;
  const file = await dueToday(DIR, at);
  if (!file) return;
  saving = true;
  try {
    const said: Record<string, unknown> = {};
    for (const { id, lat, lon } of airports) {
      // In the same line as everybody, one at a time: nobody waits longer for it.
      if (insideOutline(lat, lon) && around(lat, lon)) said[id] = saidOf(await inLine(() => answerFor(lat, lon, from, at)), at);
    }
    await saveSaid(DIR, file, { at: new Date(at).toISOString(), run: new Date(from.newest.info.began).toISOString(), update: from.update && new Date(from.update.info.began).toISOString(), said });
  } finally {
    saving = false;
  }
}

async function start() {
  await look().catch((err) => say(String(err)));
  createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/status") return void status().then((s) => send(res, s.ok ? 200 : 503, s));
    if (url.pathname === "/hours") return void hoursOf(DIR).then((hours) => send(res, 200, { hours }));
    if (url.pathname !== "/forecast") return send(res, 404, { error: "Not here" });
    const [lat, lon] = ["lat", "lon"].map((k) => Number(url.searchParams.get(k) || NaN)) as [number, number];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return send(res, 400, { error: "lat and lon are needed" });
    const outside = { error: "Only for the 48 contiguous states" };
    if (!insideOutline(lat, lon)) return send(res, 404, outside);
    const from = now;
    if (!from || Date.now() - from.newest.info.began > OLDEST) return send(res, 503, { error: "No recent run" });
    if (!around(lat, lon)) return send(res, 404, outside);
    if (queue.length >= WAITING) return send(res, 503, { error: "Too many at once" });
    inLine(() => answerFor(lat, lon, from)).then(
      (f) => send(res, 200, { ...f, run: from.newest.info.began }, { "Cache-Control": "public, max-age=300" }, /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))),
      (err) => {
        // Without the place: where people look is nobody's business.
        say(`An answer failed: ${String(err)}`);
        send(res, 500, { error: "Something went wrong" });
      },
    );
  }).listen(PORT, HOST, () => say(`Listening on ${HOST}:${PORT}`));
  setInterval(() => void look().catch((err) => say(String(err))), LOOK_EVERY);
  setInterval(() => void keepLog().catch((err) => say(`The log: ${String(err)}`)), 60_000);
}

if (isMainThread) {
  const what = process.argv[2];
  if (!what) void start();
  else {
    setPriority(constants.priority.PRIORITY_LOW);
    const work = what === "loader" ? keepLoaded(DIR, self, process.env.FORECAST_YIELD_TO ?? null) : runJob(what as Job, DIR, Date.parse(process.argv[3] ?? ""), self);
    work.then(
      () => process.exit(0),
      (err) => {
        say(String(err));
        process.exit(1);
      },
    );
  }
}
