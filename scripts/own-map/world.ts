/**
 * The world outside the US, for many machines at once (.github/workflows/own-map-world.yml): one writes the plan, each
 * machine does its share of the squares and notes what it has done in a file of its own, and a last one checks that
 * nothing is missing and only then puts it in use (world.json). A run that stopped is taken up again: what any machine
 * has noted as done stays done. The layout is in src/lib/own-map/cells.ts, the US has its own build (./build).
 */
import { CELL_ZOOM, cellPath, coverOf, FAR_ZOOM, FAR_ZOOMS, HOUSE_ZOOM, NEAR_ZOOMS, readWorld, WORLD_FOLDER, type Cell, type WorldNote } from "../../src/lib/own-map/cells";
import { tileId, tileOf } from "../../src/lib/own-map/pmtiles";
import { each, inside, json, NOTHING, NOTICE, plus, readJson, type Count, type Sources, type Tools } from "./build";
import type { Source } from "./source";
import type { Put, Store } from "./store";

/** The most the world may weigh. More would cost more than was agreed to. */
export const MOST_WORLD_BYTES = 85e9;
/** An open app looks for a new world every half an hour, and when a file is gone. */
export const KEEP_WORLD_MS = 86_400_000;
/** Land and coast have tiles of their own; what so many squares share is open sea or ice. */
const SHARED = 50;
const STEP_ZOOM = 6;
const N = 2 ** CELL_ZOOM;

export interface WorldStep {
  /** The square of zoom 6 it is, "33-20". */
  id: string;
  far: Cell[];
  near: Cell[];
  /** Bytes of houses in the source, by which the work is shared out. */
  weight: number;
}
export interface Plan {
  sources: Sources;
  steps: WorldStep[];
}
/** What one machine has done. */
interface Share {
  done: Record<string, Count>;
  /** Squares of `near` where one of the two files is missing, "m/547-320": the source has no streets or no houses to draw. */
  none: string[];
}
export type WorldTools = Omit<Tools, "open"> & { open: (url: string) => Promise<Pick<Source, "under" | "there">> };

const parts = (folder: string) => `${folder}/parts/`;

/** Which squares there are, from the lists of the big files alone. `area`: west, south, east, north in squares of zoom 10. */
export async function planWorld(folder: string, sources: Sources, us: readonly Cell[], tools: Pick<WorldTools, "store" | "open" | "log">, area?: readonly [number, number, number, number]): Promise<Plan> {
  const { store, open, log } = tools;
  const had = await readJson<Plan>(store, `${folder}/plan.json`);
  if (had) {
    // The big files of the first run may be gone by now; what is left comes from today's.
    const plan = { ...had, sources };
    await store.put(json(`${folder}/plan.json`, plan));
    return plan;
  }
  const [map, buildings] = await Promise.all([open(sources.map), open(sources.buildings)]);
  const own = new Set(us.map(([x, y]) => y * N + x));
  const wanted = (x: number, y: number) => !own.has(y * N + x) && (!area || (x >= area[0] && y >= area[3] && x <= area[2] && y <= area[1]));
  const land = new Map<number, number>();
  const at: { x: number; y: number; offset: number }[] = [];
  const houses = new Map<number, number>();
  const corners = Array.from({ length: 256 }, (_, i) => [4, i % 16, i >> 4] as const);
  await each(corners, 12, async (under) => {
    for (const { from, to, offset } of await map.there(CELL_ZOOM, under)) {
      land.set(offset, (land.get(offset) ?? 0) + to - from);
      if (to - from <= SHARED) for (let id = from; id < to; id++) at.push({ x: tileOf(id)[1], y: tileOf(id)[2], offset });
    }
    for (const { from, to, length } of await buildings.there(HOUSE_ZOOM, under)) for (let id = from; id < to; id++) {
      const [, x, y] = tileOf(id);
      const key = (y >> 4) * N + (x >> 4);
      houses.set(key, (houses.get(key) ?? 0) + length);
    }
  });
  const steps = new Map<string, WorldStep & { seen: Set<string> }>();
  const stepOf = (x: number, y: number) => {
    const id = `${x >> 4}-${y >> 4}`;
    let s = steps.get(id);
    if (!s) steps.set(id, (s = { id, far: [], near: [], weight: 0, seen: new Set() }));
    return s;
  };
  for (const { x, y, offset } of at) {
    if (land.get(offset)! > SHARED || !wanted(x, y)) continue;
    const s = stepOf(x, y);
    const square = [x >> 2, y >> 2] as const;
    if (!s.seen.has(square.join("-"))) s.far.push(square);
    s.seen.add(square.join("-"));
  }
  for (const [key, weight] of houses) {
    const [x, y] = [key % N, Math.floor(key / N)];
    if (!wanted(x, y)) continue;
    const s = stepOf(x, y);
    s.near.push([x, y]);
    s.weight += weight;
  }
  const plan: Plan = { sources, steps: [...steps.values()].map(({ id, far, near, weight }) => ({ id, far, near, weight })).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)) };
  await store.put(json(`${folder}/plan.json`, plan));
  log(`${plan.steps.length} parts, ${plan.steps.reduce((n, s) => n + s.far.length, 0)} squares far out and ${plan.steps.reduce((n, s) => n + s.near.length, 0)} close in`);
  return plan;
}

/** The parts of machine `i` of `n`: the heaviest are dealt out first, each to whoever has least. */
export function shareOf(steps: readonly WorldStep[], i: number, n: number): WorldStep[] {
  const loads = new Array<number>(n).fill(0);
  const mine: WorldStep[] = [];
  for (const s of steps) {
    const least = loads.indexOf(Math.min(...loads));
    // Each square also has streets, and each part some work of its own.
    loads[least]! += s.weight + s.near.length * 200_000 + 5_000_000;
    if (least === i) mine.push(s);
  }
  return mine;
}

async function allShares(folder: string, store: Store): Promise<Share> {
  const all: Share = { done: {}, none: [] };
  for (const f of await store.list(parts(folder))) {
    const s = await readJson<Share>(store, f.path);
    if (s) {
      Object.assign(all.done, s.done);
      all.none.push(...s.none);
    }
  }
  return all;
}

async function doPart(step: WorldStep, folder: string, src: Record<keyof Sources, Pick<Source, "under">>, { store, packers }: Pick<WorldTools, "store" | "packers">): Promise<{ count: Count; none: string[] }> {
  let count = NOTHING;
  const none: string[] = [];
  const write = async (job: Parameters<WorldTools["packers"]["run"]>[0], path: string) => {
    const p = await packers.run(job);
    const files = p.files.map((f): Put => ({ path: `${folder}/${path}`, data: f.data, type: "file" }));
    for (const f of files) await store.put(f);
    if (!files.length) none.push(path);
    count = plus(count, { files: files.length, bytes: files.reduce((n, f) => n + f.data.length, 0), tiles: p.tiles, houses: p.houses, numbers: p.numbers, left: p.left });
    return p;
  };
  const name = (what: "m" | "h" | "f", square: Cell) => cellPath("", what, square).slice(1);
  const [sx, sy] = step.id.split("-").map(Number) as [number, number];
  if (step.far.length) {
    const tiles = await Promise.all(FAR_ZOOMS.map(async (z) => [z, await src.map.under(z, [STEP_ZOOM, sx, sy])] as const));
    await each(step.far, 4, async (square) => void (await write({ kind: "streets", cell: square, zoom: FAR_ZOOM, tiles: tiles.flatMap(([z, t]) => inside(t, z, square, FAR_ZOOM)) }, name("f", square))));
  }
  // 16 squares are fetched together: their tiles lie next to each other in the big files.
  const groups = new Map<string, Cell[]>();
  for (const c of step.near) groups.set(`${c[0] >> 2}-${c[1] >> 2}`, [...(groups.get(`${c[0] >> 2}-${c[1] >> 2}`) ?? []), c]);
  await each([...groups.values()], 3, async (cells) => {
    const under: [number, number, number] = [FAR_ZOOM, cells[0]![0] >> 2, cells[0]![1] >> 2];
    const [streets, buildings] = await Promise.all([Promise.all(NEAR_ZOOMS.map(async (z) => [z, await src.map.under(z, under)] as const)), src.buildings.under(HOUSE_ZOOM, under)]);
    await each(cells, 6, async (cell) => {
      // Overture's addresses outside the US aren't public domain.
      const towns = new Set((await write({ kind: "houses", cell, tiles: inside(buildings, HOUSE_ZOOM, cell), addresses: [] }, name("h", cell))).towns);
      // The closest zoom is a third of it all, and only where many houses are it has much that zoom 14 hasn't: elsewhere the app draws zoom 14 larger.
      const kept = ({ id }: { id: number }, z: number) => z < 15 || towns.has(tileId(14, ...(tileOf(id).slice(1).map((v) => v >> 1) as [number, number])));
      const tiles = streets.flatMap(([z, t]) => inside(t, z, cell).filter((q) => kept(q, z)));
      await write({ kind: "streets", cell, tiles, last: tiles.flatMap(({ id }) => (tileOf(id)[0] === 14 && !towns.has(id) ? [id] : [])) }, name("m", cell));
    });
  });
  return { count, none };
}

/** One machine's share. True when all of it is done. */
export async function buildShare(folder: string, i: number, n: number, until: number, tools: WorldTools, most = MOST_WORLD_BYTES): Promise<boolean> {
  const { store, open, log, now } = tools;
  const plan = await readJson<Plan>(store, `${folder}/plan.json`);
  if (!plan) throw new Error(`${folder} has no plan`);
  if ((await readJson<WorldNote>(store, "world.json"))?.folder === folder) throw new Error(`${folder} is in use: it's never written over`);
  const mine = `${parts(folder)}${i}.json`;
  const share = (await readJson<Share>(store, mine)) ?? { done: {}, none: [] };
  const before = (await allShares(folder, store)).done;
  const left = shareOf(plan.steps, i, n).filter((s) => !before[s.id]);
  log(`Machine ${i + 1} of ${n}: ${left.length} parts to do`);
  const src = Object.fromEntries(await Promise.all(Object.entries(plan.sources).map(async ([k, url]) => [k, await open(url)]))) as Record<keyof Sources, Pick<Source, "under">>;
  let bytes = Object.values(before).reduce((a, c) => a + c.bytes, 0) / n;
  let slowest = 0;
  let failed = 0;
  for (const [k, step] of left.entries()) {
    const began = now();
    if (began + slowest > until) {
      log(`Time is up with ${left.length - k} parts to go`);
      return false;
    }
    if (bytes > (most / n) * 1.25) throw new Error(`More than this machine's share of what the world may weigh: ${(bytes / 1e9).toFixed(1)} GB`);
    try {
      const { count, none } = await doPart(step, folder, src, tools);
      share.done[step.id] = count;
      share.none.push(...none);
      bytes += count.bytes;
      await store.put(json(mine, share));
      slowest = Math.max(slowest, now() - began);
      log(`${k + 1}/${left.length} ${step.id}: ${count.files} files, ${(count.bytes / 1e6).toFixed(1)} MB, ${Math.round((now() - began) / 1000)} s`);
    } catch (err) {
      log(`${step.id} didn't work: ${String((err as Error)?.message ?? err)}`);
      if (++failed >= 5) return false;
    }
  }
  return !failed;
}

/** What is missing or not as counted. Nothing: it's whole. */
export async function checkWorld(folder: string, store: Store, most = MOST_WORLD_BYTES): Promise<{ wrong: string[]; note: WorldNote; total: Count }> {
  const plan = await readJson<Plan>(store, `${folder}/plan.json`);
  if (!plan) throw new Error(`${folder} has no plan`);
  const { done, none } = await allShares(folder, store);
  const wrong: string[] = [];
  const missing = plan.steps.filter((s) => !done[s.id]);
  if (missing.length) wrong.push(`${missing.length} of ${plan.steps.length} parts aren't done`);
  const total = plan.steps.reduce((n, s) => plus(n, done[s.id] ?? NOTHING), NOTHING);
  const there = new Map((await store.list(`${folder}/`)).filter((f) => f.path.endsWith(".bin")).map((f) => [f.path.slice(folder.length + 1), f.size]));
  const bytes = [...there.values()].reduce((a, b) => a + b, 0);
  const without = new Set(none);
  const far = plan.steps.flatMap((s) => s.far);
  const near = plan.steps.flatMap((s) => s.near);
  if (!missing.length) {
    const should = [...far.map((c) => `f/${c.join("-")}.bin`), ...near.flatMap((c) => [`m/${c.join("-")}.bin`, `h/${c.join("-")}.bin`])].filter((p) => !without.has(p));
    const gone = should.filter((p) => !there.has(p));
    if (gone.length) wrong.push(`${gone.length} files aren't there, ${gone[0]} for one`);
    if (there.size !== total.files || bytes !== total.bytes) wrong.push(`the storage has ${there.size} files with ${bytes} bytes instead of ${total.files} with ${total.bytes}`);
  }
  if (bytes > most) wrong.push(`${(bytes / 1e9).toFixed(1)} GB are more than agreed`);
  // Without its streets a square isn't ours; without houses it's just a map without houses.
  return { wrong, total, note: { version: 1, folder, far: coverOf(far.filter((c) => !without.has(`f/${c.join("-")}.bin`))), near: coverOf(near.filter((c) => !without.has(`m/${c.join("-")}.bin`) && !without.has(`h/${c.join("-")}.bin`))) } };
}

/** The last step: checks, puts it in use, and deletes the world before it a day later (the next run does). `trial`: only checks. */
export async function finishWorld(folder: string, { store, log, now }: Pick<WorldTools, "store" | "log" | "now">, trial = false, most = MOST_WORLD_BYTES): Promise<boolean> {
  const { wrong, note, total } = await checkWorld(folder, store, most);
  log(`${folder}: ${total.files} files, ${(total.bytes / 1e9).toFixed(3)} GB, ${total.tiles} tiles, ${total.houses} houses`);
  if (wrong.length || !readWorld(note)) {
    log(`Not put in use: ${wrong.join("; ")}`);
    return false;
  }
  await store.put({ path: `${folder}/notice.txt`, type: "text", data: new TextEncoder().encode(NOTICE) });
  await store.put(json(`${folder}/world.json`, note));
  if (trial) return true;
  const was = await readJson<WorldNote>(store, "world.json");
  if (was && was.folder !== folder) await store.put(json("world-retired.json", { folder: was.folder, since: now() }));
  await store.put(json("world.json", note));
  log(`${folder} is in use`);
  return true;
}

/** Deletes the one folder noted as the world that went out of use, a day after. Never the one in use, nor when that can't be told; the US' folders have other names. */
export async function cleanWorld({ store, log, now }: Pick<WorldTools, "store" | "log" | "now">): Promise<boolean> {
  const old = await readJson<{ folder: string; since: number }>(store, "world-retired.json");
  const used = readWorld(await readJson(store, "world.json"))?.folder;
  if (!old || !WORLD_FOLDER.test(old.folder) || !(now() - old.since >= KEEP_WORLD_MS) || !used || used === old.folder) return false;
  await store.remove((await store.list(`${old.folder}/`)).map((f) => f.path));
  await store.remove(["world-retired.json"]);
  log(`${old.folder} is deleted`);
  return true;
}

/** Zoom 10 squares of an area given as "west,south,east,north" in degrees. */
export function areaOf(text: string): [number, number, number, number] {
  const [w, s, e, n] = text.split(",").map(Number) as [number, number, number, number];
  if (![w, s, e, n].every(Number.isFinite) || w >= e || s >= n) throw new Error(`Not an area: ${text}`);
  const x = (lon: number) => Math.floor(((lon + 180) / 360) * N);
  const y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N);
  return [x(w), y(s), x(e), y(n)];
}
