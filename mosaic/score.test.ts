import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { deflateSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadedScan, type LoadedScan } from "@/lib/radar/joined-view";
import { PIECE_MAX_AGE_MS, type Piece } from "@/lib/radar/joined";
import { emptyOf, scoreOf, sureOf, type ScoreRow, type Tally } from "@/lib/radar/own-map-scores";
import { forecastCell } from "./forecast";
import { readGrib } from "./grib";
import { CELLS, KMS } from "./likely";
import { cellAt, HEIGHT, levelOf, mapAt, placeOf, readMap, WIDTH } from "./noaa";
import { compare } from "./score";
import { fellAt, stationsAt } from "./stations";
import { getTables, packTables, readTable, tableOf, writeTable, type Table } from "./tables";

const MIN = 60_000;
const NOON = Date.UTC(2026, 4, 17, 12, 0);

describe("what fell at a station", () => {
  const report = (min: number, text: string) => ({ time: NOON + min * MIN, text });
  it("comes from the report before, and from when the next one says it began and ended", () => {
    const rain = [report(-7, "KAAA 171153Z 10SM CLR RMK AO2 SLP1"), report(53, "KAAA 171253Z 5SM -RA BKN010 RMK AO2 RAB05E20B41")];
    expect(fellAt(rain, NOON)).toBe("nothing");
    expect(fellAt(rain, NOON + 10 * MIN)).toBe("other");
    expect(fellAt(rain, NOON + 30 * MIN)).toBe("nothing");
    expect(fellAt(rain, NOON + 45 * MIN)).toBe("other");
  });
  it("knows snow, and that blowing snow isn't falling", () => {
    expect(fellAt([report(-7, "KAAA -SN RMK AO2"), report(53, "KAAA -SN RMK AO2")], NOON)).toBe("snow");
    expect(fellAt([report(-7, "KAAA BLSN RMK AO2"), report(53, "KAAA BLSN RMK AO2")], NOON)).toBe("nothing");
  });
  it("isn't known without a sensor, with a broken one, or without reports on both sides", () => {
    expect(fellAt([report(-7, "KAAA -RA"), report(53, "KAAA -RA")], NOON)).toBeNull();
    expect(fellAt([report(-7, "KAAA RMK AO2 PWINO"), report(53, "KAAA RMK AO2")], NOON)).toBeNull();
    expect(fellAt([report(-7, "KAAA RMK AO2")], NOON)).toBeNull();
    expect(fellAt([report(-90, "KAAA RMK AO2"), report(53, "KAAA RMK AO2")], NOON)).toBeNull();
  });
  it("is read from the archive's list, commas and all, for the mainland only", async () => {
    const line = (id: string, lon: number, lat: number, at: string, text: string) => `${id},2026-05-17 ${at},${lon},${lat},${text}`;
    const body = ["station,valid,lon,lat,metar", line("AAA", -95, 38, "11:53", "KAAA -RA RMK AO2"), line("AAA", -95, 38, "12:53", 'KAAA -RA RMK AO2 "a,b"'), line("PANC", -150, 61, "11:53", "PANC -SN RMK AO2"), line("HNL", -158, 21, "11:53", "PHNL RMK AO2"), ""].join("\n");
    const urls: string[] = [];
    const load = (async (u: string) => (urls.push(u), new Response(body))) as typeof fetch;
    expect(await stationsAt(NOON, load)).toEqual([{ lat: 38, lon: -95, fell: "other" }]);
    expect(urls[0]).toContain("hour1=10&minute1=45");
    await expect(stationsAt(NOON, (async () => new Response("", { status: 429 })) as typeof fetch)).rejects.toThrow("429");
  });
});

/** NOAA's file, made from dBZ by cell. */
function noaaFile(cells: Map<number, number>): Uint8Array {
  const raw = Buffer.alloc((WIDTH * 2 + 1) * HEIGHT);
  // Values are tenths over -99.
  for (const [c, dbz] of cells) raw.writeUInt16BE((dbz + 99) * 10, Math.floor(c / WIDTH) * (WIDTH * 2 + 1) + 1 + (c % WIDTH) * 2);
  const chunk = (type: string, data: Buffer) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length);
    b.write(type, 4, "latin1");
    data.copy(b, 8);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(WIDTH);
  head.writeUInt32BE(HEIGHT, 4);
  head[8] = 16;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
  const section = (n: number, length: number, fill: (b: Buffer) => void) => {
    const b = Buffer.alloc(length);
    b.writeUInt32BE(length);
    b[4] = n;
    fill(b);
    return b;
  };
  return gzipSync(
    Buffer.concat([
      Buffer.from("GRIB".padEnd(16, "\0"), "latin1"),
      section(3, 72, (b) => (b.writeUInt32BE(WIDTH, 30), b.writeUInt32BE(HEIGHT, 34))),
      section(5, 21, (b) => (b.writeUInt16BE(41, 9), b.writeFloatBE(-990, 11), b.writeUInt16BE(0, 15), b.writeUInt16BE(1, 17))),
      section(7, 5 + png.length, (b) => png.copy(b, 5)),
      Buffer.from("7777"),
    ]),
    { level: 1 },
  );
}

describe("NOAA's own map", () => {
  it("is read cell by cell", async () => {
    const [a, b] = [cellAt(38, -95), cellAt(40, -80)];
    const g = await readMap(noaaFile(new Map([[a, 47.5], [b, 3]])));
    expect(g[a]).toBe(levelOf(47.5));
    expect(g[b]).toBe(0);
    expect(g.reduce((n, v) => n + (v ? 1 : 0), 0)).toBe(1);
    expect(placeOf(a).lat).toBeCloseTo(38, 1);
    expect(cellAt(60, -95)).toBe(-1);
    await expect(readMap(gzipSync(Buffer.from("something else")))).rejects.toThrow();
  });
  it("is the newest one that was there then", async () => {
    const asked: string[] = [];
    const load = (async (u: string) => {
      asked.push(u);
      const name = "CONUS/MergedBaseReflectivityQC_00.50/20260517/MRMS_MergedBaseReflectivityQC_00.50_20260517-";
      const row = (hhmm: string, there: string) => `<Contents><Key>${name}${hhmm}00.grib2.gz</Key><LastModified>2026-05-17T${there}.000Z</LastModified></Contents>`;
      if (u.includes("list-type")) return new Response(u.includes("-12") ? row("1156", "11:57:10") + row("1158", "11:59:10") + row("1200", "12:01:10") : "");
      return new Response(noaaFile(new Map()) as Uint8Array<ArrayBuffer>);
    }) as typeof fetch;
    await mapAt("base", NOON, load);
    expect(asked.at(-1)).toContain("-115800.grib2.gz");
  });
});

describe("a moment's score", () => {
  /** A radar in Kansas whose pieces lie on the ground: rain of a strength around a place. */
  const site = { id: "TOP", lat: 39, lon: -96.2, heightKm: 0.4, maxAge: PIECE_MAX_AGE_MS };
  const scan = (levels: (az: number, km: number) => number, motion: Piece["motion"] = null): LoadedScan => {
    const nGates = 860;
    const piece: Piece = {
      ...{ site: "TOP", time: NOON - 4 * MIN, area: 1, elevation: 0, firstGateKm: 0.125, gateKm: 0.25, motion, nRadials: 720, nGates },
      azimuths: Uint16Array.from({ length: 720 }, (_, d) => d * 5),
      ends: new Uint16Array(720).fill(nGates),
      data: Uint8Array.from({ length: 720 * nGates }, (_, i) => levels((Math.floor(i / nGates) + 0.5) / 2, ((i % nGates) + 0.5) / 4)),
    };
    return loadedScan({ site, time: piece.time, area: 1, key: "TOP" }, piece);
  };
  async function* only(...s: LoadedScan[]) {
    yield* s;
  }
  const empty = () => new Uint8Array(WIDTH * HEIGHT);
  const box = (lat: number, lon: number, dbz: number, g = empty()) => {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) g[cellAt(lat + y / 100, lon + x / 100)] = levelOf(dbz);
    return g;
  };
  /** Due east, 60 km. */
  const EAST = { lat: 38.997, lon: -95.506 };
  const storm = (dbz: number) => (az: number, km: number) => (Math.abs(az - 90) < 6 && Math.abs(km - 60) < 6 ? levelOf(dbz) : 0);

  it("counts wet and dry stations for all three maps, and NOAA's map where ours says nothing", async () => {
    const far = { lat: 33, lon: -110 };
    const row = await compare(NOON, only(scan(storm(12))), box(far.lat, far.lon, 20), box(EAST.lat, EAST.lon, 30), [
      { ...EAST, fell: "snow" },
      { ...far, fell: "other" },
      { lat: 38.7, lon: -95.5, fell: "nothing" },
      { lat: 41, lon: -96, fell: "nothing" },
    ]);
    expect(row.all).toMatchObject({ wet: 2, dry: 2, seen: [[2, 1], [1, 1], [1, 1]], false: [[0, 0], [0, 0], [0, 0]] });
    expect(row.snow).toMatchObject({ wet: 1, seen: [[1, 0], [0, 0], [1, 1]] });
    expect(row.west).toMatchObject({ wet: 1, seen: [[1, 1], [1, 1], [0, 0]] });
    // 33 km from rain; the other one is 220 km away.
    expect(row.near.dry).toBe(1);
    expect(row.age).toBe(4);
  });
  it("finds false storms, and storms that are missing", async () => {
    const nobody = await compare(NOON, only(scan(storm(60))), empty(), empty(), []);
    expect(nobody.strange.km2).toBeGreaterThan(80);
    expect(nobody.strange.worst[0]![2]).toBe(60);
    expect(nobody.strange.worst[0]![1]).toBeCloseTo(-95.5, 0);
    // The same storm 8 km behind, as NOAA's maps have it when it moves fast.
    const behind = box(EAST.lat, EAST.lon - 8 / 86.4, 50);
    expect((await compare(NOON, only(scan(storm(60))), behind, behind, [])).strange.km2).toBe(0);
    const real = await compare(NOON, only(scan(storm(60))), box(EAST.lat, EAST.lon, 50), box(EAST.lat, EAST.lon, 48), []);
    expect(real.storms.km2).toBeGreaterThan(50);
    expect(real.storms.missing).toBe(0);
    const lost = await compare(NOON, only(scan(storm(20))), box(EAST.lat, EAST.lon, 50), box(EAST.lat, EAST.lon, 48), []);
    expect(lost.storms.missing).toBe(lost.storms.km2);
    // Where none of our radars looks NOAA's map shows its storm itself.
    expect((await compare(NOON, only(), box(EAST.lat, EAST.lon, 50), box(EAST.lat, EAST.lon, 48), [])).storms.km2).toBe(0);
  });
  it("goes by where the storms are by then", async () => {
    // 4 minutes at 50 m/s: 12 km to the north of where the radar saw it.
    const north = { lat: EAST.lat + 12 / 111.2, lon: EAST.lon };
    const row = await compare(NOON, only(scan(storm(60), { east: 0, north: 50 })), box(north.lat, north.lon, 50), box(north.lat, north.lon, 50), [{ ...north, fell: "other" }]);
    expect(row.all.seen[0]).toEqual([1, 1]);
    expect(row.storms.missing).toBe(0);
  });
});

describe("the numbers on the page", () => {
  const tally = (wet: number, dry: number, seen: number, wrong: number): Tally => ({ wet, dry, seen: [[seen, 0], [seen - 5, 0], [0, 0]], false: [[wrong, 0], [wrong, 0], [0, 0]] });
  it("weigh dry stations by how much it rained", () => {
    expect(scoreOf([tally(100, 1000, 80, 50)], 0, 0)).toEqual({ score: 87.5, seen: 80, empty: 95 });
    expect(scoreOf([tally(100, 1000, 80, 0), tally(300, 1000, 240, 100)], 0, 0)!.empty).toBeCloseTo(92.5);
    expect(scoreOf([tally(10, 1000, 8, 50)], 0, 0)).toBeNull();
    expect(emptyOf([tally(0, 200, 0, 50)], 0, 0)).toBe(75);
    expect(emptyOf([], 0, 0)).toBeNull();
  });
  it("say how sure a lead is, the same every time", () => {
    const rows = Array.from({ length: 8 }, (_, d) => ({ time: NOON + d * 86_400_000, all: tally(100, 1000, 80, 50) }) as ScoreRow);
    expect(sureOf(rows, 1, 0)).toBe(100);
    expect(sureOf(rows.slice(0, 3), 1, 0)).toBeNull();
  });
});

describe("the tables", () => {
  let dir: string;
  beforeEach(async () => void (dir = await mkdtemp(path.join(tmpdir(), "tables-"))));
  afterEach(() => rm(dir, { recursive: true, force: true }));
  const table = (n: number): Table => ({
    ...(Object.fromEntries(["hidden", "cut", "often", "strong", "usual", "oftenAbove"].map((k, i) => [k, new Uint8Array(720 * KMS).fill(n + i)])) as Omit<Table, "ground">),
    ground: Int16Array.from({ length: CELLS }, (_, i) => (i % 5000) - 50 + n),
  });

  /** As bytes: comparing a million numbers one by one takes minutes. */
  const same = (t: Table | null, n: number) => !!t && Buffer.compare(writeTable(t), writeTable(table(n))) === 0;

  it("come back as they went in", () => {
    const back = readTable(writeTable(table(3)));
    expect(same(back, 3)).toBe(true);
    expect([back.hidden[0], back.often[5], back.oftenAbove[9], back.ground[0], back.ground[4999]]).toEqual([3, 5, 8, -47, 4952]);
    expect(() => readTable(new Uint8Array(100))).toThrow();
  });
  it("are fetched once, checked, and never taken from a wrong file", async () => {
    const from = path.join(dir, "from");
    const file = path.join(dir, "packed.gz");
    await mkdir(from);
    for (const [i, id] of ["JKL", "LVX", "RLX"].entries()) await writeFile(path.join(from, `${id}.bin`), writeTable(table(i)));
    const wanted = { version: 2, url: "https://tables.test/x", ...(await packTables(from, file)) };
    expect(wanted.radars).toBe(3);
    let asked = 0;
    const load = (async () => (asked++, new Response(await readFile(file)))) as unknown as typeof fetch;
    const to = path.join(dir, "to");
    await expect(getTables(to, { ...wanted, sha256: "0".repeat(64) }, load)).rejects.toThrow("right one");
    expect(await readdir(to)).toEqual([]);
    const ready = await getTables(to, wanted, load);
    expect(same(await tableOf(ready, "LVX"), 1)).toBe(true);
    expect(await tableOf(ready, "ILN")).toBeNull();
    expect(await tableOf(null, "LVX")).toBeNull();
    expect(await getTables(to, wanted, load)).toBe(ready);
    expect(asked).toBe(2);
    // The next version takes the place of this one.
    expect(await getTables(to, { ...wanted, version: 3 }, load)).toBe(path.join(to, "3"));
    expect(await readdir(to)).toEqual(["3"]);
  });
});

describe("the short forecast's files", () => {
  /** 6 x 2 values in two groups, with differences of differences: what NOAA packs. */
  function packed(values: number[]): Uint8Array {
    const d = values.map((v, i) => (i < 2 ? 0 : v - 2 * values[i - 1]! + values[i - 2]!));
    const least = Math.min(...d.slice(2));
    const x = d.map((v, i) => (i < 2 ? 0 : v - least));
    const bits: number[] = [];
    const put = (v: number, n: number) => {
      for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1);
    };
    const even = () => {
      while (bits.length % 8) bits.push(0);
    };
    for (const g of [0, 0]) put(g, 8);
    even();
    for (const w of [8, 8]) put(w, 4);
    even();
    for (const l of [1, 1]) put(l, 4);
    even();
    for (const v of x) put(v, 8);
    even();
    const body = Buffer.from(Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0)));
    const sign = (v: number) => {
      const b = Buffer.alloc(2);
      b.writeUInt16BE(v < 0 ? 0x8000 | -v : v);
      return b;
    };
    const section = (n: number, content: Buffer) => {
      const b = Buffer.alloc(5 + content.length);
      b.writeUInt32BE(b.length);
      b[4] = n;
      content.copy(b, 5);
      return b;
    };
    const grid = Buffer.alloc(60);
    grid.writeUInt32BE(6, 25);
    grid.writeUInt32BE(2, 29);
    const rep = Buffer.alloc(44);
    rep.writeUInt32BE(12, 0);
    rep.writeUInt16BE(3, 4);
    rep.writeFloatBE(100, 6);
    rep.writeUInt16BE(1, 12);
    rep[14] = 8;
    rep.writeUInt32BE(2, 26);
    rep[31] = 4;
    rep.writeUInt32BE(4, 32);
    rep[36] = 2;
    rep.writeUInt32BE(6, 37);
    rep[41] = 4;
    rep[42] = 2;
    rep[43] = 2;
    return Buffer.concat([Buffer.from("GRIB".padEnd(16, "\0"), "latin1"), section(3, grid), section(5, rep), section(6, Buffer.from([255])), section(7, Buffer.concat([sign(values[0]!), sign(values[1]!), sign(least), body])), Buffer.from("7777")]);
  }
  it("are unpacked as NOAA packed them", () => {
    const values = [5, 7, 4, 4, 4, 60, 61, 30, 0, 2, 9, 9];
    const f = readGrib(packed(values));
    expect([f.width, f.height]).toEqual([6, 2]);
    expect([...f.values].map((v) => +v.toFixed(4))).toEqual(values.map((v) => +((100 + v) / 10).toFixed(4)));
  });
  it("aren't read when they're something else, or cut off", () => {
    const whole = packed([5, 7, 4, 4, 4, 60, 61, 30, 0, 2, 9, 9]);
    expect(() => readGrib(new Uint8Array(100))).toThrow();
    expect(() => readGrib(whole.subarray(0, 60))).toThrow();
  });
  it("have their places on the map: the grid's own corners", () => {
    const rad = Math.PI / 180;
    expect(forecastCell(21.138123 * rad, -122.719528 * rad)).toBe(0);
    // Its middle: 38.5 north on 97.5 west.
    const cell = forecastCell(38.5 * rad, -97.5 * rad);
    expect(cell % 1799).toBe(899);
    expect(Math.floor(cell / 1799)).toBe(529);
    expect(forecastCell(60 * rad, -97 * rad)).toBe(-1);
  });
});
