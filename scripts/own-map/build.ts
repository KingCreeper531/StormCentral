/**
 * Builds a month of our own background map: takes the world's map (Protomaps, from OpenStreetMap) and Overture's houses
 * and addresses apart, one square of zoom 6 after the other, trims them and writes them to a folder of their own
 * (src/lib/own-map/cells.ts has the layout). At most a few hundred MB are in memory and nothing is on disk.
 *
 * What is done is written down in the month's build.json, so a run that stops, for whatever reason, is taken up again
 * by the next. Only a finished and checked month gets into current.json, which is what the app reads; the month before
 * it is deleted two days later.
 */
import { gunzipSync } from "node:zlib";
import { CELL_ZOOM, cellPath, coverOf, HOUSE_ZOOM, MONTH, packPath, readCurrent, SINGLE_ZOOM, STREET_ZOOMS, tilePath, WORLD_ZOOM, type Cell, type Current, numbersId } from "../../src/lib/own-map/cells";
import { readTile } from "../../src/lib/own-map/mvt";
import { findEntry, idsUnder, readEntries, readHeader, tileId, tileOf } from "../../src/lib/own-map/pmtiles";
import { FILLED_ZOOM } from "../../src/lib/own-map/trim";
import { creeksIn } from "./creeks";
import { PLATE_ZOOMS } from "./plates";
import { packFar, type Packed, type Packers } from "./pack";
import type { Source, SourceTile } from "./source";
import type { Put, Store } from "./store";

const DAY = 86_400_000;
/** How long the old month stays. An open app looks for a new one every six hours, and when a file is gone. */
export const KEEP_OLD_MS = 2 * DAY;
/** The most one month may weigh, in bytes. Two of them may lie side by side for the days the old one stays, never more. Above that it costs more than was agreed to, so nothing here goes past it, --accept neither. */
export const MOST_BYTES = 14e9;
/** A month this much smaller or bigger than the last isn't put in use by itself. */
export const SMALLEST = 0.93;
export const BIGGEST = 1.2;

export interface Sources {
  /** The world's map. */
  map: string;
  buildings: string;
  addresses: string;
}

export interface Count {
  files: number;
  bytes: number;
  tiles: number;
  houses: number;
  numbers: number;
  /** House numbers left out for their license. */
  left: number;
}
export const NOTHING: Count = { files: 0, bytes: 0, tiles: 0, houses: 0, numbers: 0, left: 0 };
export const plus = (a: Count, b: Count): Count => Object.fromEntries(Object.keys(NOTHING).map((k) => [k, a[k as keyof Count] + b[k as keyof Count]])) as unknown as Count;

/** The month's build.json. */
export interface Progress {
  month: string;
  sources: Sources;
  /** When the first run began. */
  started: number;
  /** What is finished, by square. */
  done: Record<string, Count>;
  /** Only a part of the country, to try things out: nothing to compare the next month with. */
  trial?: boolean;
  /** Squares with a file of houses, "x-y". */
  houses: string[];
  /** Runs that ended without finishing or passing the checks, and why the last did. */
  troubles: number;
  trouble?: string;
}

/** What a month's current.json was, kept in its folder. */
const OWN_NOTE = "current.json";

export const NOTICE = `The background map of Storm Central, https://app.stormcentralwx.com

Contains information from OpenStreetMap, © OpenStreetMap contributors, https://www.openstreetmap.org/copyright,
which is made available here under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/
It was cut from the builds of Protomaps, https://protomaps.com, with the script in
https://github.com/KingCreeper531/StormCentral/tree/main/scripts/own-map

Small creeks in the United States: U.S. Geological Survey, National Hydrography Dataset (public domain).

Buildings and house numbers (the files in the folders named h): © Overture Maps Foundation,
https://docs.overturemaps.org/attribution/. The buildings are under the ODbL too, the house numbers are public domain.
`;

const monthOf = (path: string) => path.split("/")[0]!;

/** Months no longer in use and since when, in retired.json. */
type Retired = Record<string, number>;

export const json = (path: string, value: unknown): Put => ({ path, type: "json", data: new TextEncoder().encode(JSON.stringify(value)) });
export async function readJson<T>(store: Pick<Store, "get">, path: string): Promise<T | null> {
  const bytes = await store.get(path);
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as T) : null;
}

/** One step: a square's worth of work. */
export interface Step {
  id: string;
  /** Tiles by themselves and in packs: every tile of these zooms inside a tile farther out, and with `only` just those. `numbered`: the squares of zoom 6 in it with highways of the US, whose plates come from zoom 10 (./plates). */
  tiles: { zooms: number[]; under: [number, number, number]; only?: Set<number>; numbered?: [number, number, number][] }[];
  cells: Cell[];
}

/** True: all of it. "near": only the tiles the lower 48 states are in, for a trial. */
export type World = boolean | "near";

function tilesAround(): Set<number> {
  const ids = new Set<number>();
  for (let z = 0; z <= WORLD_ZOOM; z++) {
    const f = 2 ** z / 256;
    for (let x = Math.floor(38 * f); x <= 81 * f; x++) for (let y = Math.floor(84 * f); y <= 111 * f; y++) ids.add(tileId(z, x, y));
  }
  return ids;
}

/** All the work: the world's tiles, then the US square by square of zoom 6. */
export function steps(cells: readonly Cell[], world: World = true): Step[] {
  const out: Step[] = [];
  const numbered = (z: number, x: number, y: number) => [...new Set(cells.map(([cx, cy]) => tileId(SINGLE_ZOOM, cx >> 4, cy >> 4)))].map(tileOf).filter(([, sx, sy]) => sx >> (SINGLE_ZOOM - z) === x && sy >> (SINGLE_ZOOM - z) === y);
  if (world === "near") {
    out.push({ id: "world-near", cells: [], tiles: [
      { zooms: [0, 1, 2, 3, 4], under: [0, 0, 0], only: tilesAround() },
      { zooms: [5, 6, 7, WORLD_ZOOM], under: [2, 0, 1], only: tilesAround(), numbered: numbered(2, 0, 1) },
      { zooms: [5, 6, 7, WORLD_ZOOM], under: [2, 1, 1], only: tilesAround(), numbered: numbered(2, 1, 1) },
    ] });
  } else if (world) {
    out.push({ id: "world", tiles: [{ zooms: [0, 1, 2, 3, 4], under: [0, 0, 0] }], cells: [] });
    for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) out.push({ id: `world-${x}-${y}`, tiles: [{ zooms: [5, 6, 7, WORLD_ZOOM], under: [2, x, y], numbered: numbered(2, x, y) }], cells: [] });
  }
  const squares = new Map<string, Cell[]>();
  for (const [x, y] of cells) {
    const key = `${x >> 4}-${y >> 4}`;
    squares.set(key, [...(squares.get(key) ?? []), [x, y]]);
  }
  for (const [key, mine] of [...squares].sort(([a], [b]) => a.localeCompare(b))) {
    const under: [number, number, number] = [6, mine[0]![0] >> 4, mine[0]![1] >> 4];
    const only = new Set(mine.flatMap(([x, y]) => [tileId(CELL_ZOOM, x, y), tileId(CELL_ZOOM - 1, x >> 1, y >> 1)]));
    out.push({ id: key, tiles: [{ zooms: [CELL_ZOOM - 1, CELL_ZOOM], under, only }], cells: mine });
  }
  return out;
}

export interface Tools {
  store: Store;
  packers: Pick<Packers, "run">;
  open: (url: string) => Promise<Pick<Source, "under">>;
  log: (line: string) => void;
  now: () => number;
}

/** At most `n` at a time. */
export async function each<T>(list: readonly T[], n: number, what: (item: T) => Promise<void>) {
  const left = [...list];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => { for (let item = left.shift(); item !== undefined; item = left.shift()) await what(item); }));
}

export const inside = (tiles: readonly SourceTile[], z: number, cell: Cell, zoom: number = CELL_ZOOM) => {
  const [from, to] = idsUnder(z, [zoom, ...cell]);
  return tiles.filter((t) => t.id >= from && t.id < to);
};

/** The tile of zoom `z` that one farther in lies in. */
const above = (id: number, z: number) => {
  const [from, x, y] = tileOf(id);
  return tileId(z, x >> (from - z), y >> (from - z));
};

async function doStep(step: Step, month: string, src: Record<keyof Sources, Pick<Source, "under">>, { store, packers }: Tools): Promise<{ count: Count; houses: string[] }> {
  let count = NOTHING;
  const houses: string[] = [];
  const add = (p: Packed, files: Put[]) => {
    count = plus(count, { files: files.length, bytes: files.reduce((n, f) => n + f.data.length, 0), tiles: p.tiles, houses: p.houses, numbers: p.numbers, left: p.left });
  };
  for (const { zooms, under, only, numbered } of step.tiles) {
    let next: SourceTile[] | null = null;
    const packs = new Map<string, SourceTile[]>();
    for (const z of zooms) {
      const all: SourceTile[] = next ?? (await src.map.under(z, under));
      next = z === FILLED_ZOOM || z === CELL_ZOOM - 1 ? await src.map.under(z + 1, under) : null;
      const below = new Map(z === FILLED_ZOOM ? next?.map((t) => [t.id, t]) : []);
      const near: SourceTile[] = z === CELL_ZOOM - 1 ? [...next!] : [];
      if (z === WORLD_ZOOM && numbered) await each(numbered, 6, async (square) => void near.push(...(await src.map.under(CELL_ZOOM, square))));
      const plated = Map.groupBy(PLATE_ZOOMS.includes(z) ? near : [], (t) => above(t.id, z));
      const tiles = all.filter((t) => !only || only.has(t.id));
      const batches = Array.from({ length: Math.ceil(tiles.length / 64) }, (_, i) => tiles.slice(i * 64, i * 64 + 64));
      await each(batches, 6, async (batch) => {
        const p = await packers.run({
          kind: "tiles",
          tiles: batch,
          ...(plated.size && { numbered: batch.flatMap((t) => plated.get(t.id) ?? []) }),
          ...(below.size && {
            below: batch.flatMap((t) => {
              const [from] = idsUnder(z + 1, tileOf(t.id));
              return [0, 1, 2, 3].flatMap((i) => below.get(from + i) ?? []);
            }),
          }),
        });
        if (z > SINGLE_ZOOM)
          for (const f of p.files) {
            const path = packPath(month, ...tileOf(f.id));
            packs.set(path, [...(packs.get(path) ?? []), f]);
          }
        const files = z > SINGLE_ZOOM ? [] : p.files.map((f): Put => ({ path: tilePath(month, ...tileOf(f.id)), data: f.data, type: "tile" }));
        await each(files, 16, (f) => store.put(f));
        add(p, files);
      });
    }
    await each([...packs], 8, async ([path, tiles]) => {
      const data = packFar(tiles);
      await store.put({ path, data, type: "file" });
      count = plus(count, { ...NOTHING, files: 1, bytes: data.length });
    });
  }
  const creeks = step.cells[0] ? await creeksIn(store, step.cells[0]) : {};
  // Close in, 16 squares are fetched together: their tiles lie next to each other in the big files.
  const parts = new Map<string, Cell[]>();
  for (const c of step.cells) parts.set(`${c[0] >> 2}-${c[1] >> 2}`, [...(parts.get(`${c[0] >> 2}-${c[1] >> 2}`) ?? []), c]);
  await each([...parts.values()], 3, async (cells) => {
    const under: [number, number, number] = [CELL_ZOOM - 2, cells[0]![0] >> 2, cells[0]![1] >> 2];
    const streets = await Promise.all(STREET_ZOOMS.map(async (z) => [z, await src.map.under(z, under)] as const));
    const [buildings, addresses] = await Promise.all([src.buildings.under(HOUSE_ZOOM, under), src.addresses.under(HOUSE_ZOOM, under)]);
    await each(cells, 6, async (cell) => {
      const jobs = [
        ["m", { kind: "streets", cell, tiles: streets.flatMap(([z, tiles]) => inside(tiles, z, cell)), creeks: creeks[cell.join("-")] }],
        ["h", { kind: "houses", cell, tiles: inside(buildings, HOUSE_ZOOM, cell), addresses: inside(addresses, HOUSE_ZOOM, cell) }],
      ] as const;
      for (const [what, job] of jobs) {
        const p = await packers.run(job);
        const files = p.files.map((f): Put => ({ path: cellPath(month, what, cell), data: f.data, type: "file" }));
        for (const f of files) await store.put(f);
        if (what === "h" && files.length) houses.push(cell.join("-"));
        add(p, files);
      }
    });
  });
  return { count, houses };
}

/** A place everybody would miss, what its tile must have, and whether its houses and numbers must be there. */
export interface Known {
  name: string;
  z: number;
  x: number;
  y: number;
  layer: string;
  has: (props: Record<string, unknown>) => boolean;
}

/** A tile as the app would get it from what is stored, unpacked. */
export async function storedTile(store: Store, month: string, what: "map" | "houses" | "numbers", z: number, x: number, y: number): Promise<Uint8Array | null> {
  if (what === "map" && z <= SINGLE_ZOOM) {
    const t = await store.get(tilePath(month, z, x, y));
    // Over the network a tile by itself comes unpacked already.
    return t && (t[0] === 0x1f && t[1] === 0x8b ? gunzipSync(t) : t);
  }
  const f = 2 ** (z - CELL_ZOOM);
  const file = await store.get(what === "map" && z <= CELL_ZOOM ? packPath(month, z, x, y) : cellPath(month, what === "map" ? "m" : "h", [Math.floor(x / f), Math.floor(y / f)]));
  if (!file) return null;
  const h = readHeader(file);
  const id = tileId(z, x, y);
  const e = findEntry(readEntries(gunzipSync(file.subarray(h.rootOffset, h.rootOffset + h.rootLength))), what === "numbers" ? numbersId(id) : id);
  return e && gunzipSync(file.subarray(h.dataOffset + e.offset, h.dataOffset + e.offset + e.length));
}

/** What speaks against putting a month in use; nothing: it's good. */
export async function check(progress: Progress, all: readonly Step[], known: readonly Known[], last: Progress | null, store: Store): Promise<string[]> {
  const wrong: string[] = [];
  const missing = all.filter((s) => !progress.done[s.id]);
  if (missing.length) return [`${missing.length} squares aren't done`];
  const total = Object.values(progress.done).reduce(plus, NOTHING);
  const files = (await store.list(`${progress.month}/`)).filter((f) => !f.path.endsWith(".json"));
  const bytes = files.reduce((n, f) => n + f.size, 0);
  if (files.length !== total.files || bytes !== total.bytes) wrong.push(`the storage has ${files.length} files with ${bytes} bytes instead of ${total.files} with ${total.bytes}`);
  if (last) {
    const before = Object.values(last.done).reduce(plus, NOTHING);
    for (const k of ["bytes", "tiles", "houses", "numbers"] as const) {
      const ratio = total[k] / Math.max(1, before[k]);
      if (before[k] && (ratio < SMALLEST || ratio > BIGGEST)) wrong.push(`${k}: ${total[k]}, last month ${before[k]}`);
    }
  }
  for (const k of known) {
    const tile = await storedTile(store, progress.month, k.layer === "buildings" ? "houses" : k.layer === "housenumber" ? "numbers" : "map", k.z, k.x, k.y).catch(() => null);
    if (!tile || !readTile(tile).some((l) => l.name === k.layer && l.features.some((f) => k.has(f.props)))) wrong.push(`${k.name} isn't on it`);
  }
  return wrong;
}

export interface Order {
  month: string;
  sources: Sources;
  cells: readonly Cell[];
  world: World;
  known: readonly Known[];
  /** Stop beginning squares after this moment. */
  until: number;
  /** Only a part of the country. */
  trial?: boolean;
  /** Somebody looked and says a size that differs this much from last month's is right. */
  accept?: boolean;
  /** Instead of MOST_BYTES, for tests. */
  most?: number;
}

export type Result = "in use" | "not finished" | "not good";

/** Does what is left of a month, checks it and puts it in use. */
export async function build(order: Order, tools: Tools): Promise<Result> {
  const { store, log, now } = tools;
  const was = readCurrent(await readJson(store, "current.json"));
  // What people are looking at is never written over, and a month somebody turned down isn't put back.
  if (was && (was.month === order.month || (was.skip && order.month <= was.skip))) return "in use";
  const all = steps(order.cells, order.world);
  const at = `${order.month}/build.json`;
  const progress: Progress = (await readJson<Progress>(store, at)) ?? { month: order.month, sources: order.sources, started: now(), done: {}, houses: [], troubles: 0, ...(order.trial && { trial: true }) };
  // The big files of the last run may be gone by now; what is left comes from today's.
  progress.sources = order.sources;
  const save = () => store.put(json(at, progress));
  const src = Object.fromEntries(await Promise.all(Object.entries(order.sources).map(async ([k, url]) => [k, await tools.open(url)]))) as Record<keyof Sources, Pick<Source, "under">>;

  const trouble = async (why: string): Promise<void> => {
    progress.troubles++;
    progress.trouble = why;
    await save();
    log(why);
  };

  const left = all.filter((s) => !progress.done[s.id]);
  log(`${order.month}: ${left.length} of ${all.length} squares to do`);
  const failed: string[] = [];
  let slowest = 0;
  const others = (await store.list("")).filter((f) => !f.path.startsWith(`${order.month}/`) && MONTH.test(monthOf(f.path)));
  const months = new Set(others.map((f) => monthOf(f.path)));
  const besides = others.reduce((n, f) => n + f.size, 0);
  const most = order.most ?? MOST_BYTES;
  /** Why it can't go on, if the storage would hold more than agreed. */
  const tooMuch = (): string | null => {
    const mine = Object.values(progress.done).reduce((n, c) => n + c.bytes, 0);
    if (months.size > 1) return `${[...months].join(" and ")} are still there, and only two months may be`;
    if (mine > most || mine + besides > 2 * most) return `The storage would hold more than agreed: ${(mine / 1e9).toFixed(1)} GB this month, ${(besides / 1e9).toFixed(1)} GB of another`;
    return null;
  };
  for (const [i, step] of left.entries()) {
    const stop = tooMuch();
    if (stop) {
      await trouble(stop);
      return "not finished";
    }
    const began = now();
    if (began + slowest > order.until) {
      log(`Time is up with ${left.length - i} squares to go`);
      break;
    }
    try {
      const { count, houses } = await doStep(step, order.month, src, tools);
      progress.done[step.id] = count;
      progress.houses = [...new Set([...progress.houses, ...houses])];
      await save();
      slowest = Math.max(slowest, now() - began);
      log(`${i + 1}/${left.length} ${step.id}: ${count.tiles} tiles, ${(count.bytes / 1e6).toFixed(1)} MB, ${Math.round((now() - began) / 1000)} s`);
    } catch (err) {
      // The others don't have to wait for this one: the next run does it.
      failed.push(step.id);
      log(`${step.id} didn't work: ${String((err as Error)?.message ?? err)}`);
      if (failed.length >= 5) break;
    }
  }

  if (all.some((s) => !progress.done[s.id])) {
    if (failed.length) await trouble(`Not done: ${failed.join(", ")}`);
    return "not finished";
  }
  const over = tooMuch();
  if (over) {
    await trouble(over);
    return "not good";
  }
  // Another run may have finished this month in the meantime: then nothing of it may be deleted or written over.
  const inUse = async () => readCurrent(await readJson(store, "current.json"))?.month === order.month;
  if (await inUse()) return "in use";
  const last = was ? await readJson<Progress>(store, `${was.month}/build.json`) : null;
  const wrong = await check(progress, all, order.known, order.accept || last?.trial ? null : last, store);
  if (wrong.length) {
    // Files that aren't what was counted are made again; a size nobody expected needs somebody to look.
    if (await inUse()) return "in use";
    if (wrong.some((w) => w.startsWith("the storage"))) {
      await store.remove((await store.list(`${order.month}/`)).map((f) => f.path).filter((f) => !f.endsWith(".json")));
      progress.done = {};
      progress.houses = [];
    }
    await trouble(`Not put in use: ${wrong.join("; ")}`);
    return "not good";
  }
  const current: Current = { version: 1, month: order.month, packs: true, cover: coverOf(order.cells), houses: coverOf(progress.houses.map((c) => c.split("-").map(Number) as unknown as Cell)) };
  await store.put({ path: "notice.txt", type: "text", data: new TextEncoder().encode(NOTICE) });
  // For going back to it by hand.
  await store.put(json(`${order.month}/${OWN_NOTE}`, current));
  // First written down as retired: if this run ends here, the old month is still known.
  if (was) await store.put(json("retired.json", { ...((await readJson<Retired>(store, "retired.json")) ?? {}), [was.month]: now() }));
  await store.put(json("current.json", current));
  log(`${order.month} is in use`);
  return "in use";
}

/** Goes back to a month that is still there. The one that was in use, and any before it, isn't taken up again. */
export async function goBack(month: string, { store, log, now }: Pick<Tools, "store" | "log" | "now">): Promise<void> {
  const was = readCurrent(await readJson(store, "current.json"));
  if (was?.month === month) return log(`${month} is in use already`);
  const note = readCurrent(await readJson(store, `${month}/${OWN_NOTE}`));
  if (!note || note.month !== month) throw new Error(`${month} isn't there anymore, or was never finished`);
  const skip = [was?.month, was?.skip].filter((m): m is string => !!m && m > month).sort().at(-1);
  await store.put(json("retired.json", { ...((await readJson<Retired>(store, "retired.json")) ?? {}), ...(was && { [was.month]: now() }) }));
  await store.put(json("current.json", { ...note, ...(skip && { skip }) }));
  log(`${month} is in use again${skip ? `, and nothing up to ${skip} will be` : ""}`);
}

/**
 * Deletes months KEEP_OLD_MS after they went out of use, or after it was noticed that they never will be in use: those
 * left unfinished before `working`, the month that is built now. Never the one in use.
 */
export async function clean({ store, log, now }: Pick<Tools, "store" | "log" | "now">, working?: string): Promise<string[]> {
  const retired = (await readJson<Retired>(store, "retired.json")) ?? {};
  const current = readCurrent(await readJson(store, "current.json"));
  const gone: string[] = [];
  const useless = (month: string) => month !== current?.month && (month < (current?.month ?? "") || month <= (current?.skip ?? "") || month < (working ?? ""));
  for (const month of new Set((await store.list("")).map((f) => monthOf(f.path)))) if (MONTH.test(month) && useless(month)) retired[month] ??= now();
  for (const [month, since] of Object.entries(retired)) {
    if (!useless(month)) delete retired[month];
    else if (now() - since >= KEEP_OLD_MS && MONTH.test(month)) {
      // Once more, right before: somebody may have gone back to it while this ran.
      if (readCurrent(await readJson(store, "current.json"))?.month === month) continue;
      await store.remove((await store.list(`${month}/`)).map((f) => f.path));
      delete retired[month];
      gone.push(month);
      log(`${month} is deleted`);
    }
  }
  if (Object.keys(retired).length || gone.length) await store.put(json("retired.json", retired));
  return gone;
}
