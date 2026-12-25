import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN, maxAge, pieceName, readPiece, type JoinedList, type Piece } from "@/lib/radar/joined";
import { NEXRAD_SITES } from "@/lib/radar/sites";
import type { Site } from "./area";
import { Bucket, keyOf } from "./bucket";
import type { Forecast } from "./forecast";
import { ALIKE, CLASSES, file, levelOf, SCAN, TOPS } from "./fixtures/level3";
import { Store } from "./store";
import { CELLS, KMS, type Forest } from "./likely";
import { writeTable } from "./tables";
import { Watch, type WatchOptions } from "./watch";

/** A disk that's full, while it's set. */
const disk = vi.hoisted(() => ({ full: false }));
vi.mock(import("node:fs/promises"), async (real) => {
  const fs = await real();
  return {
    ...fs,
    open: (async (...of: Parameters<typeof fs.open>) => {
      const f = await fs.open(...of);
      if (disk.full) f.writeFile = () => Promise.reject(new Error("ENOSPC: no space left on device, write"));
      return f;
    }) as typeof fs.open,
  };
});

const MIN = 60_000;
const START = Date.UTC(2026, 11, 23, 20, 0, 0);
/** Kentucky and around it. One of five may go off without it looking like the bucket's fault. */
const sites: Site[] = ["JKL", "LVX", "RLX", "MRX", "ILN"].map((id) => {
  const [, , , lat, lon, heightM] = NEXRAD_SITES.find((s) => s[0] === `K${id}`)!;
  return { id, lat, lon, heightM };
});

/** Files are the same for every scan: rain from 20 to 60 km all around. */
const rain = (level: number) => (_: number, km: number) => (km > 20 && km < 60 ? level : 0);
/** 40 km to the northeast: no mountain there for any of them. */
const rainAt = (p: Piece) => Math.floor((p.nRadials * 50) / 360) * p.nGates + 160;
const made = new Map<string, Uint8Array>();
const content = (site: Site, product: string) => {
  const key = `${site.id}${product}`;
  if (!made.has(key)) made.set(key, product === "N0B" || product === "N1B" ? file(SCAN, site, rain(levelOf(35))) : product === "N0H" ? file(CLASSES, site, rain(60)) : product === "N0C" ? file(ALIKE, site, () => 98) : file(TOPS, site, () => 32));
  return made.get(key)!;
};

/** A bucket that fills up by the clock of the test: a scan every 5 minutes, its classes 30 seconds after it. */
class World {
  now = START;
  log: string[] = [];
  gone = false;
  silent = new Set<string>();
  /** What a file holds instead. */
  other = new Map<string, Uint8Array>();
  /** How much later classes come, and other products. */
  later = 0;
  late: Record<string, number> = {};
  gets: string[] = [];
  /** Radars that take longer for a scan than 5 minutes, and until it's in the bucket (ms). */
  slow: Record<string, { step: number; put: number }> = {};

  private files(site: Site, product: string) {
    const out: { key: string; put: number }[] = [];
    const nth = sites.indexOf(site) * 20_000;
    const slow = this.slow[site.id];
    for (let t = START - 60 * MIN + nth; t < this.now; t += slow?.step ?? 5 * MIN) {
      const put = t + (slow?.put ?? 40_000) + (product === "N0H" ? 30_000 + this.later : product === "EET" ? 4 * MIN : (this.late[product] ?? 0));
      if (put <= this.now && !(this.silent.has(site.id) && t > this.silentFrom)) out.push({ key: keyOf(site.id, product, t), put });
    }
    return out;
  }
  silentFrom = 0;
  silence(...ids: string[]) {
    this.silentFrom = this.now;
    this.silent = new Set(ids);
  }

  fetch = (async (url: string) => {
    if (this.gone) throw new Error("fetch failed", { cause: new Error("nobody there") });
    const headers = { date: new Date(this.now).toUTCString() };
    const { searchParams, pathname } = new URL(url);
    const [id, product] = (searchParams.get("prefix") ?? pathname.slice(1)).split("_") as [string, string];
    const site = sites.find((s) => s.id === id)!;
    const files = this.files(site, product);
    if (searchParams.has("prefix")) {
      const after = searchParams.get("start-after")!;
      const rows = files.filter((f) => f.key > after).map((f) => `<Contents><Key>${f.key}</Key><LastModified>${new Date(f.put).toISOString()}</LastModified></Contents>`);
      return new Response(`<ListBucketResult>${rows.join("")}</ListBucketResult>`, { headers });
    }
    const found = files.find((f) => f.key === pathname.slice(1));
    if (!found) return new Response(null, { status: 404, headers });
    this.gets.push(found.key);
    return new Response((this.other.get(found.key) ?? content(site, product)) as Uint8Array<ArrayBuffer>, { headers: { ...headers, "last-modified": new Date(found.put).toUTCString() } });
  }) as typeof fetch;
}

describe("the process", { timeout: 60_000 }, () => {
  let dir: string;
  let world: World;
  let stop: () => Promise<void> = async () => {};
  let until = 0;
  let reached = () => {};

  /** The clock stands still while there's work, and otherwise goes as fast as it can, up to `until`. */
  const start = async (rain?: WatchOptions["rain"]) => {
    const store = new Store(dir, sites, () => world.now - START);
    await store.start();
    const watch: Watch = new Watch({
      sites,
      store,
      rain,
      bucket: new Bucket("https://bucket.test", () => world.now - START, world.fetch),
      ticks: () => world.now - START,
      log: (line) => world.log.push(line),
      sleep: async (ms) => {
        await new Promise((r) => setImmediate(r));
        while (world.now >= until && !watch["stopped"]) {
          reached();
          await new Promise((r) => setTimeout(r, 1));
        }
        if (!watch["running"]) world.now += ms;
      },
    });
    const run = watch.run();
    stop = async () => {
      watch.stop();
      await run;
      stop = async () => {};
    };
  };
  const minutes = async (n: number) => {
    const at = new Promise<void>((r) => (reached = r));
    until = world.now + n * MIN;
    await at;
  };
  const list = async () => JSON.parse(await readFile(path.join(dir, "latest.json"), "utf8")) as JoinedList;
  const piece = async (id: string, [time, area]: [number, number]) => readPiece(gunzipSync(await readFile(path.join(dir, id, pieceName(time, area)))));
  const newest = async (id: string) => {
    const scan = (await list()).radars[id]!.scans.at(-1)!;
    return { time: scan[0], area: scan[1], piece: await piece(id, scan) };
  };
  /** How far the area goes, on average. */
  const reach = async (id: string) => {
    const { ends, gateKm } = (await newest(id)).piece;
    return (ends.reduce((a, b) => a + b, 0) / ends.length) * gateKm;
  };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mosaic-"));
    world = new World();
    until = 0;
  });
  afterEach(async () => {
    until = Infinity;
    disk.full = false;
    await stop();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it("turns every scan into a piece as soon as its classes are there", async () => {
    await start();
    await minutes(16);
    const { time, radars } = await list();
    expect(world.now - time).toBeLessThan(35_000);
    expect(Object.keys(radars).sort()).toEqual(sites.map((s) => s.id).sort());
    for (const [id, r] of Object.entries(radars)) {
      expect(r.state).toBe("ok");
      expect(r.scans.length).toBeGreaterThanOrEqual(3);
      for (const scan of r.scans) {
        const p = await piece(id, scan);
        expect(p).toMatchObject({ site: id, time: scan[0], area: scan[1] });
        expect(p.data[rainAt(p)]).toBe(levelOf(35));
        expect(scan[1] % 2).toBe(1);
      }
      expect(world.now - r.scans.at(-1)![0]).toBeLessThan(6.5 * MIN);
    }
    // Each file once.
    expect(new Set(world.gets).size).toBe(world.gets.length);
    expect(world.log).toEqual(["5 of 5 radars work.", expect.stringMatching(/^\d+ scans in 10 min \(0 without/)]);
  });

  it("doesn't wait long for classes, and says what it can't tell without them", async () => {
    world.later = 2 * MIN;
    await start();
    await minutes(12.2);
    const first = (await list()).radars.JKL!;
    expect(first.scans.at(-1)![1] % 2).toBe(0);
    expect(first.state).toBe("no classes");
    await minutes(1.5);
    const then = (await list()).radars.JKL!;
    const scan = then.scans.find((s) => s[0] === first.scans.at(-1)![0])!;
    expect(scan[1]).toBe(first.scans.at(-1)![1] + 1);
    // Whoever has the first list still gets its file.
    await piece("JKL", first.scans.at(-1)!);
  });

  it("without classes and tops a scan stays out, and echo that may be rain is marked", async () => {
    world.later = 60 * MIN;
    // Tops of 5,000 ft: rain can't be told from birds.
    for (let t = START - 60 * MIN; t < START + 60 * MIN; t += 5 * MIN) world.other.set(keyOf("JKL", "EET", t), file(TOPS, sites[0]!, () => 7));
    for (let t = START - 60 * MIN + 20_000; t < START + 60 * MIN; t += 5 * MIN) world.other.set(keyOf("LVX", "EET", t), new Uint8Array(200));
    await start();
    await minutes(8);
    const { piece: p } = await newest("JKL");
    expect(p.data[rainAt(p)]).toBe(HIDDEN);
    expect((await list()).radars.LVX?.scans ?? []).toEqual([]);
  });

  it("goes by the tables and the trees where a radar has them, and by the simple rules where it doesn't", async () => {
    const plane = () => new Uint8Array(720 * KMS);
    const tables = path.join(dir, "tables");
    await mkdir(tables);
    // Mountains hide the lowest beam in the west. The other radars have no table, or a broken one.
    const hidden = plane();
    for (let d = 500; d < 580; d++) hidden.fill(1, d * KMS + 30, d * KMS + 80);
    await writeFile(path.join(tables, "JKL.bin"), writeTable({ hidden, cut: plane(), often: plane(), strong: plane(), usual: plane(), oftenAbove: plane(), ground: new Int16Array(CELLS) }));
    await writeFile(path.join(tables, "LVX.bin"), "half a table");
    // It's rain from 20 dBZ on.
    const tree: Forest = { features: ["m1"], base: 0, roots: [0], f: [0, -1, -1], t: [20, -9, 9], l: [1, 0, 0], r: [2, 0, 0], m: [0, 0, 0], from: 0.5, weak: 0.5, weakNearRain: 0.5, lift: new Array<number>(2001).fill(5) };
    let asked = 0;
    await start({ model: { withForecast: tree, without: tree }, tables, version: 7, forecast: { at: async () => (asked++, null) } as unknown as Forecast });
    await minutes(12);
    const { radars } = await list();
    expect(radars.JKL!.mountains).toBe(true);
    expect(radars.LVX!.mountains).toBeUndefined();
    const { piece: p } = await newest("JKL");
    // On the ground, whichever beam it's from.
    expect([p.nRadials, p.elevation, p.gateKm]).toEqual([720, 0, 0.25]);
    expect(p.data[100 * p.nGates + 160]).toBe(levelOf(35));
    // Behind the mountains it's from the next beam.
    expect(p.data[540 * p.nGates + 160]).toBe(levelOf(35));
    expect(p.data[100 * p.nGates + 320]).toBe(0);
    expect(world.gets.some((k) => k.startsWith("JKL_N1B"))).toBe(true);
    expect(world.gets.some((k) => k.startsWith("LVX_N1B"))).toBe(false);
    expect(asked).toBeGreaterThan(0);
    const { piece: other } = await newest("LVX");
    expect(other.elevation).toBe(0.5);
    expect(other.data[rainAt(other)]).toBe(levelOf(35));
  });

  it("uses no higher beam of a round in which the radar showed the ground, nor of one that nobody can tell", async () => {
    const plane = () => new Uint8Array(720 * KMS);
    const tables = path.join(dir, "tables");
    await mkdir(tables);
    const hidden = plane();
    for (let d = 500; d < 580; d++) hidden.fill(1, d * KMS + 30, d * KMS + 80);
    for (const id of ["JKL", "LVX", "RLX"]) await writeFile(path.join(tables, `${id}.bin`), writeTable({ hidden, cut: plane(), often: plane(), strong: plane(), usual: plane(), oftenAbove: plane(), ground: new Int16Array(CELLS) }));
    const tree: Forest = { features: ["m1"], base: 0, roots: [0], f: [0, -1, -1], t: [20, -9, 9], l: [1, 0, 0], r: [2, 0, 0], m: [0, 0, 0], from: 0.5, weak: 0.5, weakNearRain: 0.5, lift: new Array<number>(2001).fill(5) };
    // The newest higher beam is always from the round before; its lowest scan showed hills at one radar, and has no correlation at another.
    world.late.N1B = 4 * MIN;
    const jkl = sites[0]!;
    const hills = file(SCAN, jkl, (_, km) => (km > 20 && km < 90 ? levelOf(50) : 0));
    for (let t = START - 60 * MIN; t < START; t += 5 * MIN) {
      world.other.set(keyOf("JKL", "N0B", t), hills);
      world.other.set(keyOf("JKL", "N0C", t), file(ALIKE, jkl, () => 60));
      world.other.set(keyOf("RLX", "N0C", t + 40_000), new Uint8Array(20));
    }
    await start({ model: { withForecast: tree, without: tree }, tables, version: 7, forecast: null });
    await minutes(4);
    const west = async (id: string) => {
      const { piece: p } = await newest(id);
      return [p.data[100 * p.nGates + 160], p.data[540 * p.nGates + 160]];
    };
    expect(await west("JKL")).toEqual([levelOf(35), HIDDEN]);
    expect(await west("LVX")).toEqual([levelOf(35), levelOf(35)]);
    expect(await west("RLX")).toEqual([levelOf(35), HIDDEN]);
    // The next round is well again, and so are its beams.
    await minutes(8);
    expect(await west("JKL")).toEqual([levelOf(35), levelOf(35)]);
  });

  it("neighbours take over from a radar that's off, and give back when it works again", async () => {
    await start();
    await minutes(11);
    const before = { jkl: await reach("JKL"), lvx: await reach("LVX") };
    world.silence("JKL");
    await minutes(22);
    expect((await list()).radars.JKL!.state).toBe("off");
    expect(world.log).toContain("Radars that went off or came back: JKL off.");
    expect(await reach("LVX")).toBeGreaterThan(before.lvx + 5);
    world.silence();
    await minutes(8);
    expect((await list()).radars.JKL!.state).toBe("ok");
    expect(await reach("LVX")).toBeCloseTo(before.lvx, 5);
    expect(await reach("JKL")).toBeCloseTo(before.jkl, 5);
  });

  it("a radar that scans slowly doesn't come and go", async () => {
    // Springfield, Missouri, in clear weather.
    world.slow.JKL = { step: 12.8 * MIN, put: 4.2 * MIN };
    await start();
    await minutes(5);
    const lvx = await reach("LVX");
    for (let n = 0; n < 40; n++) {
      await minutes(1);
      const { JKL, RLX } = (await list()).radars;
      expect(world.now - JKL!.scans.at(-1)![0], `after ${n} minutes`).toBeLessThan(maxAge(JKL!));
      expect(RLX!.slow).toBeUndefined();
    }
    expect((await list()).radars.JKL!.slow).toBe(20 * MIN);
    expect(world.log.some((l) => l.includes("went off"))).toBe(false);
    expect(await reach("LVX")).toBe(lvx);
    // When it does go off that's still known, only later.
    world.silence("JKL");
    await minutes(27);
    expect((await list()).radars.JKL!.state).toBe("off");
  });

  it("a full disk: the oldest scans go, it's said once an hour, and everything goes on when there's room", async () => {
    await start();
    await minutes(16);
    const all = async () => (await Promise.all(sites.map((s) => readdir(path.join(dir, s.id))))).flat();
    const had = (await all()).length;
    const since = world.now;
    disk.full = true;
    await minutes(10);
    expect((await list()).time).toBeLessThanOrEqual(since);
    expect((await all()).filter((f) => f.endsWith(".new"))).toEqual([]);
    await minutes(53);
    // Of the last half hour there's nothing, and what was there before is gone.
    expect(had).toBeGreaterThan(10);
    expect(await all()).toEqual([]);
    expect(world.log.filter((l) => !/^\d+ scans in/.test(l))).toEqual(["5 of 5 radars work.", ...Array(2).fill(expect.stringMatching(/^Couldn't write \(ENOSPC/))]);
    disk.full = false;
    await minutes(3);
    const after = await list();
    expect(world.now - after.time).toBeLessThan(2 * MIN);
    for (const { id } of sites) expect(world.now - after.radars[id]!.scans.at(-1)![0]).toBeLessThan(7 * MIN);
    // It takes this long because a full disk is tried again every half minute, each time with a whole scan, for over an
    // hour of the test's clock: half a minute by itself, several times that beside other work. Out of time here once,
    // beside 12 busy programs on 4 cores: a slow computer may need longer, and then nothing is wrong with the disk's part.
  }, 180_000);

  it("nobody takes over when many go silent at once: that's the bucket", async () => {
    await start();
    await minutes(11);
    const before = await reach("ILN");
    world.silence("JKL", "LVX", "RLX");
    await minutes(25);
    // The first one can still be a radar on its own.
    expect(world.log.filter((l) => l.includes("went off"))).toEqual(["Radars that went off or came back: JKL off."]);
    expect(world.log.filter((l) => l.includes("the bucket, not the radars"))).toHaveLength(1);
    world.silence();
    await minutes(8);
    expect(world.log).toContain("The radars are back.");
    expect(await reach("ILN")).toBeCloseTo(before, 5);
  });

  it("the list stops when the bucket is gone, says so once, and goes on after it", async () => {
    await start();
    await minutes(11);
    world.gone = true;
    const since = world.now;
    await minutes(20);
    const { time } = await list();
    expect(time).toBeLessThanOrEqual(since + 1_000);
    expect(world.log.filter((l) => l.startsWith("The bucket doesn't answer"))).toHaveLength(1);
    expect(world.log.some((l) => l.includes("went off"))).toBe(false);
    world.gone = false;
    await minutes(3);
    const after = await list();
    // With five radars there's less to ask than with all.
    expect(world.now - after.time).toBeLessThan(2 * MIN);
    expect(world.now - after.radars.JKL!.scans.at(-1)![0]).toBeLessThan(7 * MIN);
  });

  it("a broken file, or one from another radar, is left out; the next is used", async () => {
    const at = (n: number) => START + n * 5 * MIN;
    world.other.set(keyOf("JKL", "N0B", at(0)), content(sites[0]!, "N0B").slice(0, 5_000));
    world.other.set(keyOf("JKL", "N0B", at(1)), content(sites[1]!, "N0B"));
    await start();
    await minutes(13);
    const times = (await list()).radars.JKL!.scans.map((s) => s[0]);
    expect(times).not.toContain(at(0));
    expect(times).not.toContain(at(1));
    expect(times).toContain(at(2));
    expect(world.log.filter((l) => l.includes("can't be used"))).toHaveLength(2);
  });

  it("storm tops that are cut off don't take the place of the last good ones", async () => {
    const at = (n: number) => keyOf("JKL", "EET", START + n * 5 * MIN);
    const good = content(sites[0]!, "EET");
    for (const n of [0, 1]) world.other.set(at(n), good.slice(0, 9_000));
    // No classes: what's left of the rain shows whether the tops were there.
    world.later = 60 * MIN;
    await start();
    await minutes(13);
    const { time, piece: p } = await newest("JKL");
    expect(time).toBeGreaterThanOrEqual(START + 5 * MIN);
    expect(p.data[rainAt(p)]).toBe(levelOf(35));
    // Each is looked at once.
    expect(world.log.filter((l) => l.includes("JKL: the storm tops of"))).toHaveLength(2);
    expect(world.gets.filter((k) => k === at(0))).toHaveLength(1);
  });

  it("goes by the bucket's clock, and picks up where it was after a restart", async () => {
    vi.spyOn(Date, "now").mockReturnValue(START + 3 * 86_400_000);
    await start();
    await minutes(11);
    const before = await list();
    until = Infinity;
    await stop();
    const had = world.gets.length;
    until = world.now;
    await start();
    await minutes(1);
    const after = await list();
    expect(world.now - after.time).toBeLessThan(35_000);
    for (const [id, r] of Object.entries(before.radars)) expect(after.radars[id]!.scans.slice(0, r.scans.length)).toEqual(r.scans);
    // None of the scans that were in the map already.
    const done = Object.entries(before.radars).flatMap(([id, r]) => r.scans.map((s) => keyOf(id, "N0B", s[0])));
    expect(world.gets.slice(had).filter((k) => done.includes(k))).toEqual([]);
  });
});
