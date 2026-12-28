/**
 * Our own background map, once a month (.github/workflows/own-map.yml runs it every day; most days there's nothing to do).
 *
 *   node own-map.mjs                      take up or begin this month's map, delete the old one two days after
 *   node own-map.mjs --out DIR            into a folder, to try it out (scripts/own-map/serve.ts serves it)
 *     --states 40,48                      only these states (FIPS codes: 40 is Oklahoma)
 *     --cells 233-403,…                   only these squares of zoom 10
 *     --no-world                          without the world's tiles
 *   --accept                              the size may differ from last month's: somebody has looked
 *
 *     --near                              the world only around the US: for a trial
 *   --use 2026-11                         go back to a month that is still there (the old one stays two days)
 *   --world plan | 3/10 | finish | clean  the world outside the US (./world, .github/workflows/own-map-world.yml): what there
 *                                         is to do, the share of machine 3 (counted from 0) of 10, the check at the end
 *     --folder world-2027-01              where; --area 8,54.5,15.3,57.8 plans only that, and a trial isn't put in use
 * It writes to R2 with OWN_MAP_ACCOUNT, OWN_MAP_BUCKET, OWN_MAP_KEY_ID and OWN_MAP_KEY_SECRET, everything into the
 * bucket's folder "map". For a trial OWN_MAP_API_TOKEN does instead of the last two (slow, one state at most).
 * It ends with an error, which is what GitHub sends mail about, only when a month still isn't there after PATIENCE_DAYS.
 */
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import { build, clean, goBack, readJson, type Known, type Progress, type Sources } from "./build";
import { again, ask, Refused } from "./net";
import { Packers } from "./pack";
import { Source } from "./source";
import { usSquares } from "./squares";
import { areaOf, buildShare, cleanWorld, finishWorld, planWorld } from "./world";
import { apiStore, folderStore, inFolder, r2Store, type Store } from "./store";
import { readCurrent, type Cell } from "../../src/lib/own-map/cells";
import { PLATES } from "../../src/lib/own-map/style";
import { isMainThread } from "node:worker_threads";

const MAPS = "https://build.protomaps.com";
const OVERTURE = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com";
/** Everything of the map is in here, other things may share the bucket. */
const FOLDER = "map";
/** Overture's month is out by then. */
const FIRST_DAY = 18;
/** So long it goes on trying by itself, day after day. */
const PATIENCE_DAYS = 5;
const DAY = 86_400_000;
/** GitHub ends a job after six hours: this leaves the last square and the checks half an hour. */
const HOURS = Number(process.env.OWN_MAP_HOURS ?? 5.4);

const there = (url: string) =>
  again(() => ask(url, { method: "HEAD" })).then(
    () => true,
    (err: unknown) => (err instanceof Refused ? false : Promise.reject(err)),
  );

/** The newest of both: Protomaps makes a map a day and keeps a week of them, Overture one a month. */
export async function newest(now: number): Promise<Sources> {
  let map = "";
  for (let back = 0; back < 7 && !map; back++) {
    const url = `${MAPS}/${new Date(now - back * DAY).toISOString().slice(0, 10).replaceAll("-", "")}.pmtiles`;
    if (await there(url)) map = url;
  }
  if (!map) throw new Error("No map of the world from the last week");
  const list = await again(async () => (await ask(`${OVERTURE}/?list-type=2&prefix=tiles/&delimiter=/`)).text());
  const releases = [...list.matchAll(/<Prefix>tiles\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)].map((m) => m[1]!).sort().reverse();
  for (const r of releases) {
    const [buildings, addresses] = ["buildings", "addresses"].map((t) => `${OVERTURE}/tiles/${r}/${t}.pmtiles`) as [string, string];
    if ((await there(buildings)) && (await there(addresses))) return { map, buildings, addresses };
  }
  throw new Error("No houses from Overture");
}

/** The month a run on this day works on: from the 18th this one, before that the last, in case it isn't finished. */
export function monthFor(now: number): string {
  const d = new Date(now);
  if (d.getUTCDate() < FIRST_DAY) d.setUTCDate(0);
  return d.toISOString().slice(0, 7);
}

/** After PATIENCE_DAYS, and from then on every so many days: one mail, not one a day. */
export const isTimeToTell = (days: number) => days >= PATIENCE_DAYS && Math.floor(days) % PATIENCE_DAYS === 0;

/**
 * The month of this run. By hand it's the calendar's, except when the one the daily runs are at was begun and isn't in
 * use (`waiting`): that one comes first, also after the 1st. Two unfinished months would stand in each other's way.
 */
export const monthOfRun = (now: number, byHand: boolean, waiting: boolean): string => (byHand && !waiting ? new Date(now).toISOString().slice(0, 7) : monthFor(now));

/**
 * Why a month can't be built, or null. One far ahead would be in use from then on, and every run until then would find
 * nothing to do and say so in green.
 */
export function notAMonth(month: string, now: number): string | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return `Not a month: ${month}`;
  const d = new Date(now);
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
  return month > next ? `${month} is too far ahead: ${next} is the last that can be built now` : null;
}

/** Whether a month was begun, and is neither in use nor turned down nor older than the one in use. */
export async function isWaiting(store: Pick<Store, "get">, month: string): Promise<boolean> {
  const current = readCurrent(await readJson(store, "current.json"));
  if (current && (current.month >= month || (current.skip ?? "") >= month)) return false;
  return !!(await readJson<Progress>(store, `${month}/build.json`));
}

/** A month that was begun by hand ahead of its time and isn't finished: the daily runs go on with it when there is nothing else to do. */
export async function monthAhead(now: number, store: Pick<Store, "get">): Promise<string | null> {
  const d = new Date(now);
  for (const n of [0, 1]) {
    const month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 7);
    if (month > monthFor(now) && (await isWaiting(store, month))) return month;
  }
  return null;
}

const at = (z: number, lat: number, lon: number) => {
  const n = 2 ** z;
  return { z, x: Math.floor(((lon + 180) / 360) * n), y: Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n) };
};
const named = (name: string) => (p: Record<string, unknown>) => p.name === name || p["name:en"] === name;
export const KNOWN: Known[] = [
  { name: "Oklahoma", ...at(5, 35.4, -97.5), layer: "places", has: named("Oklahoma") },
  { name: "Oklahoma City", ...at(12, 35.468, -97.521), layer: "places", has: named("Oklahoma City") },
  { name: "I-35 in Moore", ...at(12, 35.33, -97.49), layer: "roads", has: (p) => p.shield_text === "35" && p.network === "US:I" },
  // Where it shares the road with US 160, whose number is the one the world's map gives.
  { name: "US 54's number in Kansas", ...at(10, 37.4, -100.4), layer: "roads", has: (p) => p.shield_text === "54" && p.network === "US:US" },
  // The build itself goes through without the creeks and the plates (./creeks, ./plates): only the survey knows this creek,
  // and the world's map has no number for this road so far out.
  { name: "Big Reedy Creek in Kentucky", ...at(12, 37.3, -86.4), layer: "water", has: named("Big Reedy Creek") },
  { name: "US 281's plate at zoom 8", ...at(8, 38.36, -98.76), layer: PLATES, has: (p) => p.shield_text === "281" && p.network === "US:US" },
  // Nobody sees these two missing on the flat map, and a build comes only once a month: a warning's river is found by its
  // name from zoom 9, and buildings in 3D stand as high as is written here.
  { name: "the Mississippi's name at zoom 9", ...at(9, 35.13, -90.08), layer: "water", has: (p) => p.kind === "river" && p.name === "Mississippi River" },
  { name: "a house in Moore with its height", ...at(14, 35.337, -97.487), layer: "buildings", has: (p) => Number(p.h) > 0 && !p.g },
  { name: "a house number in Moore", ...at(14, 35.337, -97.487), layer: "housenumber", has: (p) => /^\d+/.test(String(p.n)) },
  { name: "Chicago", ...at(10, 41.88, -87.63), layer: "places", has: named("Chicago") },
  { name: "Chicago's river", ...at(14, 41.888, -87.63), layer: "water", has: (p) => p.kind === "river" || p.kind === "water" },
  { name: "Anchorage", ...at(10, 61.2, -149.9), layer: "places", has: named("Anchorage") },
  { name: "San Juan", ...at(11, 18.44, -66.06), layer: "places", has: named("San Juan") },
  { name: "Honolulu", ...at(10, 21.31, -157.86), layer: "places", has: named("Honolulu") },
];

function storeFor(out: string | undefined): Store | null {
  if (out) return folderStore(out);
  const { OWN_MAP_ACCOUNT: account, OWN_MAP_BUCKET: bucket, OWN_MAP_KEY_ID: id, OWN_MAP_KEY_SECRET: secret } = process.env;
  if (!account || !bucket) return null;
  if (id && secret) return inFolder(r2Store(account, bucket, { id, secret }), FOLDER);
  const token = process.env.OWN_MAP_API_TOKEN;
  return token ? inFolder(apiStore(account, bucket, token), FOLDER) : null;
}

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { out: { type: "string" }, states: { type: "string" }, cells: { type: "string" }, month: { type: "string" }, "no-world": { type: "boolean" }, near: { type: "boolean" }, accept: { type: "boolean" }, use: { type: "string" }, world: { type: "string" }, folder: { type: "string" }, area: { type: "string" }, trial: { type: "boolean" } } });
  const store = storeFor(values.out);
  const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
  if (!store) {
    log("Without the keys to the storage there's nothing to do");
    return 0;
  }
  const now = Date.now();
  if (values.world) return world(values.world, values.folder ?? `world-${new Date(now).toISOString().slice(0, 7)}`, store, log, values.area, values.trial);
  const waiting = await isWaiting(store, monthFor(now));
  const month = values.month ?? ((!waiting && (await monthAhead(now, store))) || monthOfRun(now, !!process.env.OWN_MAP_BY_HAND, waiting));
  const wrong = notAMonth(month, now);
  if (wrong) throw new Error(wrong);
  if (values.use) {
    await goBack(values.use, { store, log, now: Date.now });
    return 0;
  }
  await clean({ store, log, now: Date.now }, month);
  const current = readCurrent(await readJson(store, "current.json"));
  if (current && (current.month >= month || (current.skip ?? "") >= month)) {
    log(`${current.month} is in use, nothing to do`);
    return 0;
  }
  const some = values.cells?.split(",").map((c) => c.split("-").map(Number) as unknown as Cell);
  const cells = some ?? usSquares(values.states?.split(","));
  const part = !!(some ?? values.states) || !!values["no-world"] || !!values.near;
  const packers = new Packers(availableParallelism(), new URL(import.meta.url));
  let trouble: unknown;
  try {
    const result = await build(
      { month, cells, sources: await newest(now), world: values["no-world"] ? false : values.near ? "near" : true, known: part ? [] : KNOWN, until: now + HOURS * 3_600_000, accept: values.accept, trial: part },
      { store, packers, open: (url) => Source.open(url), log, now: Date.now },
    );
    if (result === "in use") return 0;
  } catch (err) {
    trouble = err;
    log(`Stopped: ${String((err as Error)?.stack ?? err)}`);
  } finally {
    await packers.close();
  }
  // Tomorrow's run goes on where this one ended. Until then the app has last month's map.
  const progress = await readJson<Progress>(store, `${month}/build.json`).catch(() => null);
  // Without a start (the big files can't be had at all) it counts from the month's first day of trying.
  const days = (now - (progress?.started ?? Date.parse(`${month}-${FIRST_DAY}T00:00:00Z`))) / DAY;
  if (!isTimeToTell(days) && !values.out) {
    log(`::notice::${month} isn't finished${progress?.trouble ? ` (${progress.trouble})` : ""}. The next run goes on from here.`);
    return 0;
  }
  console.error(`::error::${month} isn't finished after ${Math.floor(days)} days: ${progress?.trouble ?? String(trouble)}`);
  return 1;
}

/** One job of the world's build. */
async function world(what: string, folder: string, store: Store, log: (line: string) => void, area?: string, trial?: boolean): Promise<number> {
  const open = (url: string) => Source.open(url);
  if (what === "clean") {
    await cleanWorld({ store, log, now: Date.now });
    return 0;
  }
  if (what === "plan") {
    await planWorld(folder, await newest(Date.now()), usSquares(), { store, open, log }, area ? areaOf(area) : undefined);
    return 0;
  }
  if (what === "finish") return (await finishWorld(folder, { store, log, now: Date.now }, trial)) ? 0 : 1;
  const [i, n] = what.split("/").map(Number) as [number, number];
  if (!(n > 0 && i >= 0 && i < n)) throw new Error(`Not a share: ${what}`);
  const packers = new Packers(availableParallelism(), new URL(import.meta.url));
  try {
    return (await buildShare(folder, i, n, Date.now() + HOURS * 3_600_000, { store, packers, open, log, now: Date.now })) ? 0 : 1;
  } finally {
    await packers.close();
  }
}

// Not in a worker (./pack), nor when a test reads monthFor from here.
if (isMainThread && !process.env.VITEST) process.exitCode = await main();
