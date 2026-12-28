import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { covers, readWorld, type Cell } from "../../src/lib/own-map/cells";
import { readTile, writeTile, type Kind, type Props } from "../../src/lib/own-map/mvt";
import { idsUnder, readEntries, readHeader, tileId, tileOf } from "../../src/lib/own-map/pmtiles";
import { OwnTiles } from "../../src/lib/own-map/tiles";
import { readJson } from "./build";
import { pack } from "./pack";
import type { Store } from "./store";
import { areaOf, buildShare, checkWorld, cleanWorld, finishWorld, KEEP_WORLD_MS, planWorld, shareOf, type Plan, type WorldTools } from "./world";

const layer = (name: string, type: Kind, props: Props) => ({ name, extent: 4096, features: [{ type, props, shape: Uint8Array.of(9, 50, 34) }] });
const packed = (...l: ReturnType<typeof layer>[]) => new Uint8Array(gzipSync(writeTile(l)));
/** Four towns abroad, one of them just desert, and one in the US. */
const TOWNS: Cell[] = [[547, 320], [548, 320], [600, 500], [233, 403]];
/** The zooms a file has. */
const tilesOf = (b: Uint8Array) => {
  const h = readHeader(b);
  return [...new Set(readEntries(gunzipSync(b.subarray(h.rootOffset, h.rootOffset + h.rootLength))).map((e) => tileOf(e.id)[0]))].sort((a, c) => a - c);
};
const DESERT: Cell = [560, 440];
const F = "world-2026-12";

function setup(broken: { step?: string } = {}) {
  const files = new Map<string, Uint8Array>();
  const store: Store = {
    put: async ({ path, data }) => void files.set(path, data),
    get: async (p) => files.get(p) ?? null,
    list: async (prefix) => [...files].filter(([p]) => p.startsWith(prefix)).map(([path, d]) => ({ path, size: d.length })),
    remove: async (paths) => paths.forEach((p) => files.delete(p)),
  };
  const clock = { now: Date.UTC(2026, 11, 26) };
  const has = (cells: readonly Cell[], id: number) => {
    const [z, x, y] = tileOf(id);
    const f = 2 ** (z - 10);
    return cells.some(([cx, cy]) => (z >= 10 ? Math.floor(x / f) === cx && Math.floor(y / f) === cy : cx >> 1 === x && cy >> 1 === y));
  };
  const tools: WorldTools = {
    store,
    packers: { run: async (job) => pack(job) },
    log: () => {},
    now: () => clock.now,
    open: async (url) => {
      const cells = url === "map" ? [...TOWNS, DESERT] : TOWNS;
      const data = url === "map" ? packed(layer("roads", 2, { kind: "major_road", kind_detail: "primary" })) : packed(layer("building", 3, { height: 12 }));
      return {
        under: async (z, under) => {
          if (`${under[1] >> (under[0] - 6)}-${under[2] >> (under[0] - 6)}` === broken.step) throw new Error("503");
          const [from, to] = idsUnder(z, under);
          return Array.from({ length: to - from }, (_, i) => from + i).filter((id) => has(cells, id)).map((id) => ({ id, data }));
        },
        there: async (z, under) => {
          const [from, to] = idsUnder(z, under);
          const mine = cells.map(([x, y]) => (z === 10 ? tileId(10, x, y) : tileId(14, x * 16 + 3, y * 16 + 5))).filter((id) => id >= from && id < to);
          // The rest is one tile of open sea.
          return [...mine.map((id) => ({ from: id, to: id + 1, offset: id, length: 1000 })), ...(z === 10 ? [{ from, to: from + 60, offset: 1, length: 9 }] : [])];
        },
      };
    },
  };
  const plan = (area?: readonly [number, number, number, number]) => planWorld(F, { map: "map", buildings: "buildings", addresses: "addresses" }, [[233, 403]], tools, area);
  const share = (i: number, n: number) => buildShare(F, i, n, Infinity, tools);
  return { files, store, clock, tools, plan, share };
}

describe("the world outside the US, on many machines", () => {
  it("plans every town abroad once and leaves out the US and the open sea", async () => {
    const { plan } = setup();
    const { steps } = await plan();
    expect(steps.flatMap((s) => s.near).map(String).sort()).toEqual(["547,320", "548,320", "600,500"]);
    expect(steps.flatMap((s) => s.far).map(String).sort()).toEqual(["136,80", "137,80", "140,110", "150,125"]);
    for (const n of [1, 3, 10]) expect(Array.from({ length: n }, (_, i) => shareOf(steps, i, n)).flat().map((s) => s.id).sort()).toEqual(steps.map((s) => s.id).sort());
  });

  it("is put in use only when all machines are done, and the app finds its tiles there", async () => {
    const { plan, share, tools, store, files } = setup();
    await plan();
    expect(await share(0, 3)).toBe(true);
    expect(await finishWorld(F, tools)).toBe(false);
    expect(files.has("world.json")).toBe(false);
    await Promise.all([share(1, 3), share(2, 3)]);
    expect(await finishWorld(F, tools)).toBe(true);
    const note = readWorld(await readJson(store, "world.json"))!;
    expect([covers(note.near, [547, 320]), covers(note.near, DESERT), covers(note.far, [140, 110])]).toEqual([true, false, true]);
    files.set("current.json", new TextEncoder().encode(JSON.stringify({ version: 1, month: "2026-12", cover: {}, houses: {} })));
    const tiles = new OwnTiles({
      base: "https://map.example",
      carto: async () => "https://carto.example/{z}",
      fetch: async (url, init) => {
        const f = files.get(url.slice("https://map.example/".length));
        if (!f) return new Response("carto", { status: 404 });
        const range = /(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "");
        return range ? new Response(f.slice(Number(range[1]), Number(range[2]) + 1), { status: 206 }) : new Response(f as BodyInit);
      },
    });
    const from = async (what: "map" | "houses", z: number, [x, y]: Cell) => (await tiles.get(what, z, x, y)).from;
    expect(await from("map", 10, [547, 320])).toBe("own");
    expect(await from("map", 12, [560 * 4, 440 * 4])).toBe("own");
    // Hardly a house: zoom 15 isn't stored, and zoom 14 is drawn larger.
    expect(await from("map", 15, [547 * 32, 320 * 32])).toBe("own");
    expect(readTile(new Uint8Array((await tiles.get("map", 15, 547 * 32, 320 * 32)).data)).map((l) => l.name)).toEqual(["roads"]);
    expect(tilesOf(files.get(`${F}/m/547-320.bin`)!)).toEqual([13, 14]);
    expect(await from("houses", 14, [547 * 16, 320 * 16])).toBe("own");
    // Close in on the desert it's CARTO's, who has nothing here.
    expect(await from("map", 14, [560 * 16, 440 * 16])).toBe("none");
  });

  it("is taken up again where a machine stopped, also with another number of machines", async () => {
    const broken: { step?: string } = { step: "37-31" };
    const { plan, share, tools, files } = setup(broken);
    await plan();
    expect((await Promise.all([share(0, 2), share(1, 2)])).filter((ok) => !ok)).toHaveLength(1);
    expect((await checkWorld(F, tools.store)).wrong).toEqual(["1 of 3 parts aren't done"]);
    const before = files.get(`${F}/m/547-320.bin`);
    broken.step = undefined;
    for (let i = 0; i < 5; i++) await share(i, 5);
    expect(files.get(`${F}/m/547-320.bin`)).toBe(before);
    expect(await finishWorld(F, tools)).toBe(true);
    await expect(share(0, 1)).rejects.toThrow("in use");
  });

  it("finds a file that's gone or cut off, and more than was agreed", async () => {
    const { plan, share, tools, files } = setup();
    await plan();
    await share(0, 1);
    const path = `${F}/h/600-500.bin`;
    const whole = files.get(path)!;
    files.delete(path);
    expect((await checkWorld(F, tools.store)).wrong[0]).toContain("h/600-500.bin");
    files.set(path, whole.slice(1));
    expect((await checkWorld(F, tools.store)).wrong[0]).toContain("bytes instead of");
    files.set(path, whole);
    expect((await checkWorld(F, tools.store)).wrong).toEqual([]);
    expect(await finishWorld(F, tools, false, 100)).toBe(false);
  });

  it("deletes the world before it a day later, never the one in use", async () => {
    const { plan, share, tools, files, store, clock } = setup();
    files.set("world.json", new TextEncoder().encode(JSON.stringify({ version: 1, folder: "world-2026-09", far: {}, near: {} })));
    files.set("world-2026-09/m/1-1.bin", Uint8Array.of(1));
    await plan();
    await share(0, 1);
    await finishWorld(F, tools);
    expect(await cleanWorld(tools)).toBe(false);
    clock.now += KEEP_WORLD_MS;
    expect(await cleanWorld(tools)).toBe(true);
    expect([...files.keys()].some((k) => k.startsWith("world-2026-09"))).toBe(false);
    expect((await store.list(`${F}/`)).length).toBeGreaterThan(5);
    expect(await cleanWorld(tools)).toBe(false);
  });

  it("never deletes anything of the US, the world in use, or when it can't tell which that is", async () => {
    const { tools, files } = setup();
    const put = (path: string, v: unknown) => files.set(path, new TextEncoder().encode(JSON.stringify(v)));
    for (const p of ["2026-12/m/1-1.bin", "current.json", "world-2026-12/m/1-1.bin", "world-2026-09/m/1-1.bin"]) files.set(p, Uint8Array.of(1));
    const inUse = { version: 1, folder: "world-2026-12", far: {}, near: {} };
    for (const [folder, world] of [["2026-12", inUse], ["", inUse], ["world-", inUse], ["world-2026-12", inUse], ["world-2026-09", null], ["world-2026-09", {}]] as const) {
      put("world-retired.json", { folder, since: 0 });
      if (world) put("world.json", world);
      else files.delete("world.json");
      expect(await cleanWorld(tools)).toBe(false);
    }
    put("world-retired.json", { folder: "world-2026-09" });
    put("world.json", inUse);
    expect(await cleanWorld(tools)).toBe(false);
    put("world-retired.json", { folder: "world-2026-09", since: 0 });
    expect(await cleanWorld(tools)).toBe(true);
    expect([...files.keys()].sort()).toEqual(["2026-12/m/1-1.bin", "current.json", "world-2026-12/m/1-1.bin", "world.json"]);
  });

  it("keeps the closest zoom where many houses are", () => {
    const many = new Uint8Array(gzipSync(writeTile([{ name: "building", extent: 4096, features: Array.from({ length: 100 }, () => ({ type: 3 as Kind, props: {}, shape: Uint8Array.of(9, 50, 34) })) }])));
    const tiles = [{ id: tileId(14, 8752, 5120), data: many }, { id: tileId(14, 8753, 5120), data: packed(layer("building", 3, {})) }];
    expect(pack({ kind: "houses", cell: [547, 320], tiles, addresses: [] }).towns).toEqual([tileId(14, 8752, 5120)]);
  });

  it("knows an area", async () => {
    const [w, s, e, n] = areaOf("8,54.5,15.3,57.8");
    expect([w, s, e, n]).toEqual([534, 326, 555, 309]);
    const { plan } = setup();
    expect(((await plan([540, 326, 547, 308])) as Plan).steps.flatMap((q) => q.near)).toEqual([[547, 320]]);
  });
});
