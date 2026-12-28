import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseWwa } from "../feeds/hazards";
import { setZoneFinder } from "../feeds/zone-finder";
import { distanceToEdgeKm, geometryContains, type PolygonalGeometry } from "../geo";
import { outlineOf, reader, readShapes } from "../zones/format";
import { partsOf } from "../zones/parts";
import sources from "../zones/data/sources.json";
import samples from "../zones/fixtures/rows.json";
import { zonesFrom } from "./zone-shapes";

/**
 * With the shapes as they are in the repository, and rows of the hazard map as the service sent them on December 28,
 * 2026 (fixtures/rows.json: each with the zones the alert itself names).
 */
const ROOT = path.resolve(import.meta.dirname, "../../..");
const file = gunzipSync(readFileSync(path.join(ROOT, "src/lib/zones/data/zones.gz")));
const close = (build: string, n: number) => new Uint8Array(readFileSync(path.join(ROOT, "public/zones", build, `${n}.bin`)));
const book = zonesFrom(file, close);
/** Once the shapes are made anew from later files (workflow "Zone shapes"), a zone of those rows may be another by now. */
const SAME_FILES = sources["8"] === "z_16ap26" && sources["2"] === "c_16ap26" && sources["9"] === "fz16ap26" && sources["5"] === "mz16ap26" && sources["6"] === "oz16ap26";
const all = samples as { zone: string; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: never } }[];
const rows = SAME_FILES ? all : all.filter((r) => book.names.includes(r.zone) && book.find(r.geometry) !== null);
/** Zones of different files can be the very same area. */
const sameArea = (a: number, name: string) => {
  const b = book.names.indexOf(name);
  return book.shapes.zones.get(a)!.join() === book.shapes.zones.get(b)!.join();
};

describe("which zone a row of the hazard map is", () => {
  it("is found for each, by its corners or by its borders", () => {
    // Without the notes of what the service cuts, only the borders are left to go by.
    const n = file.readUInt32BE(0);
    const head = JSON.parse(file.toString("utf8", 4, 4 + n)) as { keys: string[][] };
    const text = Buffer.from(JSON.stringify({ ...head, keys: head.keys.map(() => []) }));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(text.length);
    const unnoted = zonesFrom(Buffer.concat([length, text, file.subarray(4 + n)]), close);
    expect(rows.length).toBeGreaterThan(20);
    if (SAME_FILES) expect(rows).toHaveLength(all.length);
    for (const r of rows)
      for (const b of [book, unnoted]) {
        const zone = b.find(r.geometry);
        expect(zone, r.zone).not.toBeNull();
        expect(sameArea(zone!, r.zone), r.zone).toBe(true);
      }
  });

  it("is none when the area isn't that of a zone: moved, cut short, half of one, or a storm's polygon", () => {
    for (const r of rows.slice(0, 12)) {
      const move = (f: (p: [number, number]) => [number, number]) => JSON.parse(JSON.stringify(r.geometry), (_, v) => (Array.isArray(v) && typeof v[0] === "number" ? f(v as [number, number]) : v)) as typeof r.geometry;
      expect(book.find(move(([x, y]) => [Math.round((x + 0.08) * 100) / 100, y])), `${r.zone} moved`).toBeNull();
      const middle = book.shapes.zones.get(book.find(r.geometry)!)!.flatMap((c) => book.shapes.cells[c]!.edge.map((l) => book.shapes.lines[l >> 1]![0]![0] / book.shapes.scale));
      const x0 = (Math.min(...middle) + Math.max(...middle)) / 2;
      expect(book.find(move(([x, y]) => [Math.min(x, x0), y])), `${r.zone} cut`).toBeNull();
    }
    expect(book.find({ type: "Polygon", coordinates: [[[-97.5, 35.2], [-97.2, 35.2], [-97.2, 35.4], [-97.5, 35.2]]] })).toBeNull();
    expect(book.find({ type: "Polygon", coordinates: [] })).toBeNull();
  });

  it("counts only for the very same outline once the service has other files than ours", () => {
    const b = zonesFrom(file, close);
    const noted = rows.filter((r) => b.find(r.geometry) !== null);
    expect(b.now(sources)).toBe(false);
    expect(b.now({ 8: "z_other", 2: "c_other", 9: "fz_other", 5: "mz_other", 6: "oz_other" })).toBe(true);
    const still = noted.filter((r) => b.find(r.geometry) !== null);
    // Most rows are, corner for corner, what was noted; a changed zone would not be.
    expect(still.length).toBeGreaterThan(5);
    expect(still.length).toBeLessThan(noted.length);
    const [x] = still;
    const changed = JSON.parse(JSON.stringify(x!.geometry), (_, v) => (Array.isArray(v) && typeof v[0] === "number" ? [Math.round((v[0] + 0.01) * 100) / 100, v[1]] : v)) as (typeof x & object)["geometry"];
    expect(b.find(changed)).toBeNull();
  });

  it("has no file: every alert keeps its own outline", () => {
    expect(() => zonesFrom(gzipSync("no"), close)).toThrow();
    const broken = zonesFrom(file, () => new Uint8Array([1, 2]));
    expect(() => broken.find({ type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })).not.toThrow();
  });
});

describe("the shapes", () => {
  it("are there close up for every zone, in the file that's named for it, and hold to the country's", () => {
    const files = new Map<number, ReturnType<typeof readShapes>>();
    for (let z = 0; z < book.names.length; z += 97) {
      const n = book.fileOf(z);
      const s = files.get(n) ?? readShapes(reader(close(book.build, n)));
      files.set(n, s);
      const [near, far] = [outlineOf(s, s.zones.get(z)!)!, outlineOf(book.shapes, book.shapes.zones.get(z)!)!];
      const ring = (near.type === "Polygon" ? near.coordinates : near.coordinates.reduce((a, b) => (b[0]!.length > a[0]!.length ? b : a)))[0]! as [number, number][];
      for (let i = 0; i < ring.length; i += 50) expect(distanceToEdgeKm(far, { lon: ring[i]![0], lat: ring[i]![1] }), book.names[z]).toBeLessThan(4);
    }
  });

  it("leave no gap between neighbors and lay none over the other, at both levels", () => {
    // Manhattan with the Bronx and Hudson County.
    const [a, b, c] = ["ZNY072", "ZNY073", "ZNJ006"].map((n) => book.names.indexOf(n));
    for (const s of [book.shapes, ...[a!, b!].map((z) => readShapes(reader(close(book.build, book.fileOf(z)))))]) {
      const there = [a!, b!, c!].filter((z) => s.zones.has(z));
      const cells = there.flatMap((z) => [...s.zones.get(z)!]);
      expect(new Set(cells).size).toBe(cells.length);
    }
    const whole = outlineOf(book.shapes, [a!, b!].flatMap((z) => [...book.shapes.zones.get(z)!]))!;
    const each = [a!, b!].map((z) => outlineOf(book.shapes, book.shapes.zones.get(z)!)!);
    for (let x = -74.05; x < -73.75; x += 0.0131) for (let y = 40.68; y < 40.93; y += 0.0117) expect(each.filter((g) => geometryContains(g, { lat: y, lon: x })).length).toBe(geometryContains(whole, { lat: y, lon: x }) ? 1 : 0);
  });
});

describe("an alert of the hazard map", () => {
  // Long over by the clock of whoever runs this: it doesn't count here.
  const NOW = Date.UTC(2026, 11, 28, 12);
  const props = (id: string, event: string) => ({ cap_id: id, prod_type: event, wfo: "KOKX", issuance: new Date(NOW).toISOString(), onset: null, expiration: new Date(NOW + 3_600_000).toISOString(), ends: null, url: null });

  it("knows its zones and what of it is none, and a tornado, storm or flash flood warning never has any", async () => {
    const { noteZones } = await import("../feeds/hazards");
    setZoneFinder({ build: book.build, find: book.find });
    const own = { type: "Polygon", coordinates: [[[-97.5, 35.2], [-97.2, 35.2], [-97.2, 35.4], [-97.5, 35.2]]] };
    const features = [
      ...rows.slice(0, 2).map((r) => ({ geometry: r.geometry, properties: props("both", "Flood Watch") })),
      { geometry: own, properties: props("both", "Flood Watch") },
      { geometry: own, properties: props("own", "Flood Warning") },
      ...["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"].map((e) => ({ geometry: rows[0]!.geometry, properties: props(e, e) })),
    ];
    const alerts = parseWwa({ features }, NOW);
    noteZones(alerts, features);
    const of = Object.fromEntries(alerts.map((a) => [a.id, partsOf(a)]));
    expect(of.both!.zones).toHaveLength(2);
    expect(of.both!.rest).toEqual(own as PolygonalGeometry);
    for (const id of ["own", "Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]) expect(of[id], id).toBeUndefined();
    setZoneFinder(undefined);
  });
});
