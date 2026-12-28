import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cellPath, packPath, readCurrent, tilePath, type Cell } from "../../src/lib/own-map/cells";
import { readTile, writeTile, type Kind, type Props } from "../../src/lib/own-map/mvt";
import { idsUnder, tileId, tileOf } from "../../src/lib/own-map/pmtiles";
import { build, check, clean, goBack, KEEP_OLD_MS, readJson, steps, storedTile, type Known, type Order, type Progress, type Tools } from "./build";
import { isTimeToTell, isWaiting, KNOWN, monthAhead, monthFor, monthOfRun, notAMonth } from "./main";
import { pack, packFar } from "./pack";
import { squaresOf, usSquares } from "./squares";
import { inFolder, r2Store, signed, type Store } from "./store";

const CELLS: Cell[] = [[233, 403], [234, 403], [300, 380]];
const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 20);
const layer = (name: string, type: Kind, props: Props) => ({ name, extent: 4096, features: [{ type, props, shape: Uint8Array.of(9, 50, 34) }] });
const PUBLIC = JSON.stringify([{ license: "LicenseRef-Public-Domain-US" }]);

function memory(): Store & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    put: async ({ path, data }) => void files.set(path, data),
    get: async (p) => files.get(p) ?? null,
    list: async (prefix) => [...files].filter(([p]) => p.startsWith(prefix)).map(([path, d]) => ({ path, size: d.length })),
    remove: async (paths) => paths.forEach((p) => files.delete(p)),
  };
}

/** Big files with a tile everywhere, but only two of each square's zoom, so a test stays quick. */
function setup(how: { broken?: (z: number, under: readonly number[]) => boolean; more?: number } = {}) {
  const store = memory();
  const clock = { now: START };
  const lines: string[] = [];
  const tools: Tools = {
    store,
    packers: { run: async (job) => pack(job) },
    log: (l) => void lines.push(l),
    now: () => clock.now,
    open: async (url) => ({
      under: async (z, under) => {
        if (how.broken?.(z, under)) throw new Error("503 for the big file");
        const [from, to] = idsUnder(z, under);
        const tile = url === "map" ? writeTile([layer("places", 1, { kind: "locality", kind_detail: "city", name: `Town ${z}` }), layer("earth", 3, {})]) : url === "buildings" ? writeTile([layer("building", 3, {})]) : writeTile([layer("address", 1, { number: "12", sources: PUBLIC })]);
        const data = new Uint8Array(gzipSync(tile));
        const step = Math.max(1, Math.floor((to - from) / (z > 10 ? 64 : to - from)) / (how.more ?? 1));
        return Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => ({ id: from + i * step, data })).filter((t) => z > 8 || t.id % 800 === 0 || z < 5);
      },
    }),
  };
  const known: Known[] = [{ name: "the town", z: 10, x: 233, y: 403, layer: "places", has: (p) => p.name === "Town 10" }];
  const order: Order = { month: "2026-12", cells: CELLS, world: true, known, sources: { map: "map", buildings: "buildings", addresses: "addresses" }, until: START + DAY };
  return { store, clock, lines, tools, order };
}
/** One of the tiles in the big files: the first of the first square. */
const first = (z: number) => tileOf(idsUnder(z, [10, 233, 403])[0]);
const progress = (store: Store, month = "2026-12") => readJson<Progress>(store, `${month}/build.json`);

describe("building a month", () => {
  it("never deletes a month that another run has put in use in the meantime", async () => {
    const { store, tools, order } = setup();
    const slow: Tools = { ...tools, open: async (url) => { const big = await tools.open(url); return { under: async (z, under) => { const tiles = await big.under(z, under); await new Promise((r) => setTimeout(r, 5)); return tiles.map((t) => ({ ...t, data: new Uint8Array(gzipSync(writeTile([layer("places", 1, { kind: "locality", name: "Another day's map" })]))) })); } }; } };
    const second = build(order, slow);
    await new Promise((r) => setTimeout(r, 20));
    expect(await build(order, tools)).toBe("in use");
    await second;
    expect([...store.files.keys()].filter((p) => p.includes("/m/"))).toHaveLength(3);
  });

  it("deletes an older month that was never finished", async () => {
    const { store, clock, tools, order } = setup();
    await store.put({ path: "2026-11/m/1-1.bin", type: "file", data: Uint8Array.of(1) });
    await build(order, tools);
    await clean(tools);
    expect(store.files.has("2026-11/m/1-1.bin")).toBe(true);
    clock.now += KEEP_OLD_MS;
    expect(await clean(tools)).toEqual(["2026-11"]);
    expect([...store.files.keys()].some((p) => p.startsWith("2026-11"))).toBe(false);
  });

  it("stops before the storage gets bigger than agreed", async () => {
    const { store, tools, order } = setup();
    // Also when somebody has said yes to another size than last month's: this is about money.
    for (const accept of [false, true]) expect(await build({ ...order, most: 20_000, accept }, tools)).toBe("not finished");
    expect((await progress(store))!.trouble).toContain("more than agreed");
    expect(store.files.has("current.json")).toBe(false);
  });

  it("has room for the old month beside the new one, not for a third", async () => {
    const { store, clock, tools, order } = setup();
    await build({ ...order, month: "2026-10" }, tools);
    const size = (await store.list("2026-10/")).reduce((n, f) => n + f.size, 0);
    // One of them fits, and so do two.
    expect(await build({ ...order, month: "2026-11", most: size * 1.1 }, tools)).toBe("in use");
    expect(await build(order, tools)).toBe("not finished");
    expect((await progress(store))!.trouble).toBe("2026-10 and 2026-11 are still there, and only two months may be");
    expect(readCurrent(await readJson(store, "current.json"))!.month).toBe("2026-11");
    clock.now += KEEP_OLD_MS;
    await clean(tools, "2026-12");
    expect(await build({ ...order, until: clock.now + DAY }, tools)).toBe("in use");
  });

  it("isn't held up for good by a month that was begun and never finished", async () => {
    const { store, clock, tools, order } = setup();
    await build({ ...order, month: "2026-10" }, tools);
    await store.put({ path: "2026-11/m/1-1.bin", type: "file", data: Uint8Array.of(1) });
    expect(await clean(tools, "2026-11")).toEqual([]);
    clock.now += KEEP_OLD_MS;
    expect(await clean(tools, "2026-11")).toEqual([]);
    expect(await clean(tools, "2026-12")).toEqual([]);
    clock.now += KEEP_OLD_MS;
    expect(await clean(tools, "2026-12")).toEqual(["2026-11"]);
    expect(await build({ ...order, until: clock.now + DAY }, tools)).toBe("in use");
  });

  it("says beside the tiles whose they are, and under which license", async () => {
    const { store, tools, order } = setup();
    await build(order, tools);
    const notice = new TextDecoder().decode(store.files.get("notice.txt"));
    for (const word of ["© OpenStreetMap contributors", "Open Database License", "© Overture Maps Foundation"]) expect(notice).toContain(word);
  });

  it("covers all squares, one time each, by the bigger square they are in", () => {
    const all = steps(CELLS);
    expect(all.filter((s) => s.id.startsWith("world"))).toHaveLength(17);
    expect(all.filter((s) => s.cells.length).map((s) => [s.id, s.cells.length])).toEqual([["14-25", 2], ["18-23", 1]]);
    expect(steps(CELLS, false)).toHaveLength(2);
    // The tiles of zoom 8 with the US in them know where to find its highways' numbers.
    expect(all.flatMap((s) => s.tiles.flatMap((t) => t.numbered ?? [])).map((t) => t.join("-")).sort()).toEqual(["6-14-25", "6-18-23"]);
    // Oklahoma is in the trial's part of the world, Paris isn't.
    const near = steps(CELLS, "near")[0]!.tiles.at(-1)!.only!;
    expect([near.has(tileId(8, 58, 100)), near.has(tileId(8, 129, 88))]).toEqual([true, false]);
  });

  it("writes tiles the app can read, and puts the month in use at the end", async () => {
    const { store, tools, order } = setup();
    expect(await build(order, tools)).toBe("in use");
    const current = readCurrent(await readJson(store, "current.json"))!;
    expect(current.month).toBe("2026-12");
    expect(readTile((await storedTile(store, "2026-12", "map", 9, 116, 201))!)[0]!.features[0]!.props.name).toBe("Town 9");
    expect(readTile((await storedTile(store, "2026-12", "map", ...first(15)))!).map((l) => l.name)).toEqual(["places"]);
    expect(readTile((await storedTile(store, "2026-12", "houses", ...first(14)))!).map((l) => l.name)).toEqual(["buildings"]);
    expect(readTile((await storedTile(store, "2026-12", "numbers", ...first(14)))!).map((l) => l.name)).toEqual(["housenumber"]);
    // Only the squares with streets have tiles of zoom 10.
    expect(await storedTile(store, "2026-12", "map", 10, 235, 403)).toBeNull();
    // To zoom 6 each tile is a file, and the four zooms after it are two for each square of zoom 6.
    expect(current.packs).toBe(true);
    expect([packPath("2026-12", 9, 116, 201), packPath("2026-12", 8, 58, 100)]).toEqual(["2026-12/n/14-25.bin", "2026-12/w/14-25.bin"]);
    expect([...store.files.keys()].filter((p) => p.includes("/n/")).sort()).toEqual(["2026-12/n/14-25.bin", "2026-12/n/18-23.bin"]);
    expect([...store.files.keys()].filter((p) => p.includes("/t/")).every((p) => Number(p.split("/")[2]) <= 6)).toBe(true);
    expect(store.files.has(tilePath("2026-12", 0, 0, 0))).toBe(true);
    const total = Object.values((await progress(store))!.done).reduce((n, c) => n + c.files, 0);
    expect([...store.files.keys()].filter((p) => p.startsWith("2026-12/") && !p.endsWith(".json"))).toHaveLength(total);
  });

  it("goes on where a run stopped, and does only what's missing", async () => {
    let down = true;
    const { store, tools, order, lines } = setup({ broken: (z, u) => down && z === 13 && u[1] === 75 });
    expect(await build(order, tools)).toBe("not finished");
    expect(store.files.has("current.json")).toBe(false);
    expect(await progress(store)).toMatchObject({ troubles: 1, trouble: "Not done: 18-23", started: START });
    down = false;
    lines.length = 0;
    expect(await build(order, tools)).toBe("in use");
    expect(lines[0]).toBe("2026-12: 1 of 19 squares to do");
  });

  it("stops in time, without calling that trouble", async () => {
    const { store, clock, tools, order } = setup();
    const put = store.put;
    store.put = async (f) => { if (f.path.endsWith("build.json")) clock.now += 3_600_000; return put(f); };
    expect(await build({ ...order, until: START + 5 * 3_600_000 }, tools)).toBe("not finished");
    const p = (await progress(store))!;
    expect(Object.keys(p.done).length).toBeGreaterThan(2);
    expect(Object.keys(p.done).length).toBeLessThan(8);
    expect(p.troubles).toBe(0);
  });

  it("never touches a month that's in use", async () => {
    const { store, tools, order } = setup();
    await build(order, tools);
    const before = new Map(store.files);
    store.put = async () => { throw new Error("written over"); };
    expect(await build(order, tools)).toBe("in use");
    expect(store.files).toEqual(before);
  });
});

describe("what isn't put in use", () => {
  it("a month with files missing: it's cleared and made again", async () => {
    const { store, tools, order } = setup();
    const put = store.put;
    let lost = 1;
    store.put = async (f) => (f.path.includes("/m/") && lost-- > 0 ? undefined : put(f));
    expect(await build(order, tools)).toBe("not good");
    expect(store.files.has("current.json")).toBe(false);
    expect((await progress(store))!.trouble).toContain("the storage has");
    expect(await build(order, tools)).toBe("in use");
  });

  it("a month without a place everybody knows", async () => {
    const { store, tools, order } = setup();
    const gone: Known = { ...order.known[0]!, name: "Atlantis", has: (p) => p.name === "Atlantis" };
    expect(await build({ ...order, known: [gone] }, tools)).toBe("not good");
    expect((await progress(store))!.trouble).toContain("Atlantis isn't on it");
  });

  it("a map without the houses' heights, or without the rivers' names from zoom 9", async () => {
    const [river, house] = ["the Mississippi's name at zoom 9", "a house in Moore with its height"].map((n) => KNOWN.find((k) => k.name === n)!) as [Known, Known];
    expect([river.z, house.z]).toEqual([9, 14]);
    // Cut as the build cuts them, so a rule of trim.ts that drops one of the two is found here too.
    const wrong = async (water: Props, building: Props) => {
      const store = memory();
      const tile = (k: Known, l: ReturnType<typeof layer>) => ({ id: tileId(k.z, k.x, k.y), data: new Uint8Array(gzipSync(writeTile([l]))) });
      const cell: Cell = [house.x >> 4, house.y >> 4];
      const put = async (path: string, data: Uint8Array) => store.put({ path, type: "tile", data });
      await put(packPath("2027-02", river.z, river.x, river.y), packFar(pack({ kind: "tiles", tiles: [tile(river, layer("water", 2, water))] }).files));
      await put(cellPath("2027-02", "h", cell), pack({ kind: "houses", cell, tiles: [tile(house, layer("building", 3, building))], addresses: [] }).files[0]!.data);
      const bytes = [...store.files.values()].reduce((n, f) => n + f.length, 0);
      const done = { all: { files: 2, bytes, tiles: 2, houses: 1, numbers: 0, left: 0 } };
      return check({ month: "2027-02", sources: { map: "", buildings: "", addresses: "" }, started: START, done, houses: [], troubles: 0 }, [], [river, house], null, store);
    };
    const mississippi = { kind: "river", name: "Mississippi River" };
    expect(await wrong(mississippi, { height: 5 })).toEqual([]);
    expect(await wrong({ kind: "river" }, { height: 5 })).toEqual([`${river.name} isn't on it`]);
    expect(await wrong(mississippi, {})).toEqual([`${house.name} isn't on it`]);
  });

  it("a month much smaller than the last, until somebody has looked: the old one stays", async () => {
    const { store, tools, order } = setup({ more: 2 });
    await build({ ...order, month: "2026-11" }, tools);
    const small = { ...setup().tools, store };
    expect(await build(order, small)).toBe("not good");
    expect(readCurrent(await readJson(store, "current.json"))!.month).toBe("2026-11");
    expect((await progress(store))!.trouble).toMatch(/houses: \d+, last month \d+/);
    expect(await build({ ...order, accept: true }, small)).toBe("in use");
  });

  it("compares nothing with a trial of one state", async () => {
    const { tools, order } = setup();
    await build({ ...order, month: "2026-11", cells: CELLS.slice(0, 1), world: "near", trial: true }, tools);
    expect(await build(order, tools)).toBe("in use");
  });
});

describe("the old month", () => {
  it("stays two days and is deleted then, never the one in use", async () => {
    const { store, clock, tools, order } = setup();
    await build({ ...order, month: "2026-11" }, tools);
    await build(order, tools);
    clock.now += KEEP_OLD_MS - 1000;
    expect(await clean(tools)).toEqual([]);
    expect((await store.list("2026-11/")).length).toBeGreaterThan(5);
    clock.now += 2000;
    expect(await clean(tools)).toEqual(["2026-11"]);
    expect(await store.list("2026-11/")).toEqual([]);
    expect((await store.list("2026-12/")).length).toBeGreaterThan(5);
    expect(await clean(tools)).toEqual([]);
  });
  it("isn't deleted when somebody goes back to it at the last moment", async () => {
    const { store, clock, tools, order } = setup();
    await build({ ...order, month: "2026-11" }, tools);
    await build(order, tools);
    clock.now += KEEP_OLD_MS;
    const list = store.list;
    store.list = async (prefix) => {
      if (!prefix) await goBack("2026-11", tools);
      return list(prefix);
    };
    await clean(tools);
    expect(readCurrent(await readJson(store, "current.json"))!.month).toBe("2026-11");
    expect((await list("2026-11/")).length).toBeGreaterThan(5);
  });

  it("can be gone back to by hand, and the one turned down doesn't come back, but the next month does", async () => {
    const { store, clock, tools, order } = setup();
    await build({ ...order, month: "2026-11" }, tools);
    await build(order, tools);
    await goBack("2026-11", tools);
    const back = readCurrent(await readJson(store, "current.json"))!;
    expect([back.month, back.skip]).toEqual(["2026-11", "2026-12"]);
    await build(order, tools);
    expect(readCurrent(await readJson(store, "current.json"))!.month).toBe("2026-11");
    await clean(tools, "2026-12");
    clock.now += KEEP_OLD_MS;
    expect(await clean(tools, "2026-12")).toEqual(["2026-12"]);
    expect(await build({ ...order, month: "2027-01", until: clock.now + DAY }, tools)).toBe("in use");
    expect(readCurrent(await readJson(store, "current.json"))).toMatchObject({ month: "2027-01" });
    expect(readCurrent(await readJson(store, "current.json"))!.skip).toBeUndefined();
    await expect(goBack("2026-12", tools)).rejects.toThrow("isn't there anymore");
  });

  it("is left alone when nothing is in use, and a month that came back isn't deleted", async () => {
    const { store, clock, tools, order } = setup();
    await store.put({ path: "retired.json", type: "json", data: new TextEncoder().encode('{"2026-12":0}') });
    expect(await clean(tools)).toEqual([]);
    await build(order, tools);
    clock.now += 30 * DAY;
    expect(await clean(tools)).toEqual([]);
    expect((await store.list("2026-12/")).length).toBeGreaterThan(5);
  });
});

describe("which month a day works on", () => {
  it("is this one from the 18th, when the houses are out, else the last", () => {
    expect(["2026-12-18", "2026-12-17", "2027-01-05", "2027-03-31", "2027-03-01"].map((d) => monthFor(Date.parse(d)))).toEqual(["2026-12", "2026-11", "2026-12", "2027-03", "2027-02"]);
  });
});

describe("a run by hand", () => {
  const jan5 = Date.UTC(2027, 0, 5);
  it("on January 5 finishes a December that waits for a yes, and only then begins January", async () => {
    const { store, tools, order } = setup({ more: 2 });
    await build({ ...order, month: "2026-11" }, tools);
    const small = { ...setup().tools, store };
    expect(await build(order, small)).toBe("not good");
    const run = async () => monthOfRun(jan5, true, await isWaiting(store, monthFor(jan5)));
    expect(await run()).toBe("2026-12");
    expect(await build({ ...order, month: await run(), accept: true }, small)).toBe("in use");
    expect(await run()).toBe("2027-01");
  });
  it("takes the calendar's month where nothing waits, and by itself the last one until the 18th", async () => {
    const { store, tools, order } = setup();
    expect(await isWaiting(store, "2026-12")).toBe(false);
    expect([monthOfRun(jan5, true, false), monthOfRun(jan5, false, false), monthOfRun(jan5, false, true)]).toEqual(["2027-01", "2026-12", "2026-12"]);
    // Turned down by hand: it doesn't wait either.
    await build({ ...order, month: "2026-11" }, tools);
    await build(order, tools);
    await goBack("2026-11", tools);
    expect(await isWaiting(store, "2026-12")).toBe(false);
  });
});

describe("how often a run fails, which sends a mail", () => {
  it("is every fifth day, from the fifth on", () => {
    expect(Array.from({ length: 13 }, (_, d) => d + 0.3).filter(isTimeToTell).map(Math.floor)).toEqual([5, 10]);
    expect(isTimeToTell(-3)).toBe(false);
  });
});

describe("the squares of the US", () => {
  it("has the states, Alaska and the islands, and not the middle of the sea", () => {
    const all = new Set(usSquares().map((c) => c.join("-")));
    const at = (lat: number, lon: number) => `${Math.floor(((lon + 180) / 360) * 1024)}-${Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 1024)}`;
    for (const [lat, lon] of [[35.4, -97.5], [61.2, -149.9], [21.3, -157.9], [18.4, -66.1], [13.45, 144.75], [24.56, -81.78], [47.6, -122.3], [44.8, -66.95], [39.5, -99], [51.88, -176.65]] as const) expect(all.has(at(lat, lon)), `${lat}, ${lon}`).toBe(true);
    for (const [lat, lon] of [[30, -60], [52, 13], [55, -100], [19.4, -99.1]] as const) expect(all.has(at(lat, lon)), `${lat}, ${lon}`).toBe(false);
    expect(all.size).toBeGreaterThan(14_000);
    expect(usSquares(["40"]).length).toBeLessThan(300);
  });
  it("fills the inside, but not a hole", () => {
    const box = (w: number, s: number, e: number, n: number) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
    const at = (lon: number, lat: number) => squaresOf([[box(-100, 30, -90, 40), box(-98, 32, -92, 38)]]).some(([x, y]) => x === Math.floor(((lon + 180) / 360) * 1024) && y === Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 1024));
    expect([at(-99, 35), at(-95, 35), at(-91, 31), at(-80, 35)]).toEqual([true, false, true, false]);
  });
});

describe("Cloudflare's storage", () => {
  // Amazon's own examples, from "Authenticating Requests: Using the Authorization Header".
  const keys = { id: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
  const when = new Date("2013-05-24T00:00:00Z");
  it("signs like Amazon's examples", () => {
    const get = signed("GET", new URL("https://examplebucket.s3.amazonaws.com/test.txt"), { range: "bytes=0-9" }, "", keys, when, "us-east-1");
    expect(get.authorization).toMatch(/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
    const list = signed("GET", new URL("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J"), {}, "", keys, when, "us-east-1");
    expect(list.authorization).toMatch(/Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
  });
  it("stays in its own folder of a bucket others may use", async () => {
    const all = memory();
    await all.put({ path: "photos/2026-12/a", type: "file", data: Uint8Array.of(1) });
    const map = inFolder(all, "map");
    await map.put({ path: "2026-12/a", type: "file", data: Uint8Array.of(2, 3) });
    expect([...all.files.keys()]).toEqual(["photos/2026-12/a", "map/2026-12/a"]);
    expect(await map.list("2026-12/")).toEqual([{ path: "2026-12/a", size: 2 }]);
    await map.remove(["2026-12/a"]);
    expect([...all.files.keys()]).toEqual(["photos/2026-12/a"]);
    for (const bad of ["", "..", "a/b"]) expect(() => inFolder(all, bad)).toThrow();
  });
  it("reads a list of several pages and writes with the right headers", async () => {
    const { createServer } = await import("node:http");
    const got: string[] = [];
    const server = createServer((req, res) => {
      got.push(`${req.method} ${req.url} ${req.headers["content-type"] ?? ""} ${req.headers["content-encoding"] ?? "as it is"}`);
      const second = req.url!.includes("continuation-token=a%2Bb");
      if (req.url!.includes("list-type")) res.end(second ? "<R><IsTruncated>false</IsTruncated><Contents><Key>m/2&amp;</Key><Size>7</Size></Contents></R>" : "<R><IsTruncated>true</IsTruncated><Contents><Key>m/1</Key><Size>5</Size></Contents><NextContinuationToken>a+b</NextContinuationToken></R>");
      else res.writeHead(req.method === "GET" ? 404 : 200).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const store = r2Store("acc", "maps", keys, `http://127.0.0.1:${(server.address() as { port: number }).port}`);
    expect(await store.list("m/")).toEqual([{ path: "m/1", size: 5 }, { path: "m/2&", size: 7 }]);
    expect(await store.get("nothing.json")).toBeNull();
    await store.put({ path: "m/t/1.mvt", data: Uint8Array.of(1), type: "tile" });
    expect(got.at(-1)).toBe("PUT /maps/m/t/1.mvt application/vnd.mapbox-vector-tile as it is");
    server.close();
  });
  it("gives the check a tile it can read, though the network has unpacked it", async () => {
    const { createServer } = await import("node:http");
    const tile = gzipSync(writeTile([layer("places", 1, { name: "Moore" })]));
    const server = createServer((_, res) => void res.writeHead(200, { "content-encoding": "gzip" }).end(tile));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const store = r2Store("acc", "maps", keys, `http://127.0.0.1:${(server.address() as { port: number }).port}`);
    expect(readTile((await storedTile(store, "2026-12", "map", 5, 7, 12))!)[0]!.features[0]!.props.name).toBe("Moore");
    server.close();
  });
});

describe("the month a run is told to build", () => {
  const dec25 = Date.UTC(2026, 11, 25);
  it("may be this one or the next", () => {
    for (const m of ["2026-11", "2026-12", "2027-01"]) expect(notAMonth(m, dec25)).toBeNull();
    // On the 31st, too: February has no 31st.
    expect(notAMonth("2027-02", Date.UTC(2027, 0, 31))).toBeNull();
  });
  it("is refused when it's further ahead or none at all: once in use, every run until then would do nothing", () => {
    for (const m of ["2027-02", "2072-01", "2027-13", "2027-00", "2027-1", "world-2027-01"]) expect(notAMonth(m, dec25), m).not.toBeNull();
  });
  it("is gone on with by the daily runs when it was begun ahead and isn't finished, also after the 1st", async () => {
    const files: Record<string, unknown> = { "current.json": { version: 1, month: "2026-12", cover: {}, houses: {} }, "2027-01/build.json": { done: {} } };
    const store = { get: async (p: string) => (files[p] ? new TextEncoder().encode(JSON.stringify(files[p])) : null) };
    expect([await monthAhead(dec25, store), await monthAhead(Date.UTC(2027, 0, 5), store)]).toEqual(["2027-01", "2027-01"]);
    files["current.json"] = { version: 1, month: "2027-01", cover: {}, houses: {} };
    expect([await monthAhead(dec25, store), await monthAhead(Date.UTC(2027, 0, 20), store)]).toEqual([null, null]);
  });
});
