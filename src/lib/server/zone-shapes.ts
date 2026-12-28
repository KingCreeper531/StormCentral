import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { upstreamJson } from "../feeds/upstream";
import { setZoneFinder, type ZoneFinder } from "../feeds/zone-finder";
import { reader, readShapes, type Shapes } from "../zones/format";
import type { ZoneBook } from "../zones/pack";

/**
 * The zones' shapes on our server (scripts/zones/build.py makes them), and which zone a row of the hazard map is.
 *
 * The service draws an alert as one outline for each of its zones and doesn't say which they are, but it cuts every zone
 * the same way: most rows have, corner for corner, the outline its map of all zones gives for that zone, whose key
 * the builder noted. The others begin their rings at another corner, so the cut comes out a little different: those are
 * held against the zone's exact borders. What fits none, because it's new, changed, or an area of the alert's own, has no
 * zone, and its own outline is sent and drawn as before there were any.
 */
const DATA = path.join(process.cwd(), "src/lib/zones/data/zones.gz");
const CLOSE = path.join(process.cwd(), "public/zones");

interface Head {
  /** The files of the weather service it was made from, by layer of its map. */
  sources: Record<string, string>;
  names: string[];
  keys: string[][];
  boxes: [number, number, number, number][];
  chunks: string[];
  chunkOf: number[];
}
export interface Zones extends ZoneBook {
  names: readonly string[];
  find: ZoneFinder["find"];
  /** What the service's map is made of now: a layer made from another file than ours only counts where the outline is the very same. */
  now(sources: Record<string, string>): boolean;
}

type Ring = readonly (readonly number[])[];
type Outline = { type: string; coordinates: unknown };
const ringsOf = (g: Outline): Ring[] => (g.type === "Polygon" ? (g.coordinates as Ring[]) : g.type === "MultiPolygon" ? (g.coordinates as Ring[][]).flat() : []);

/** The corners in hundredths of a degree, whatever ring or corner it begins with: `outline_key` in build.py. */
export function outlineKey(g: Outline): string {
  const rings = ringsOf(g).map((r) =>
    r
      .slice(0, -1)
      .map(([x, y]) => `${Math.round(x! * 100) || 0},${Math.round(y! * 100) || 0}`)
      .sort()
      .join(";"),
  );
  return createHash("sha1").update(rings.sort().join("|")).digest("hex").slice(0, 12);
}

/** Rings smaller than this (degrees) are islets that one of two outlines may lack. */
const ISLET = 0.03;
/** No exact border lies farther from the cut outline of its zone, nor that from it, for any of the 11,651 of 2026 (km). */
const OFF_KM = 1.75;
const boxOf = (rings: readonly Ring[]) => {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rings)
    for (const [x, y] of r) {
      if (x! < box[0]) box[0] = x!;
      if (y! < box[1]) box[1] = y!;
      if (x! > box[2]) box[2] = x!;
      if (y! > box[3]) box[3] = y!;
    }
  return box;
};
const large = (rings: readonly Ring[]) => {
  const all = rings.map((r) => [r, boxOf([r])] as const);
  const some = all.filter(([, b]) => Math.max(b[2] - b[0], b[3] - b[1]) >= ISLET);
  return (some.length ? some : all).map(([r]) => r);
};

/** Whether every corner of one lies within `OFF_KM` of the other's edges. */
function lies(on: readonly Ring[], edges: readonly Ring[], squeeze: number): boolean {
  const e: number[] = [];
  for (const r of edges) for (let i = 1; i < r.length; i++) e.push(r[i - 1]![0]! * squeeze, r[i - 1]![1]!, r[i]![0]! * squeeze, r[i]![1]!);
  const near = (OFF_KM / 111.2) ** 2;
  let last = 0;
  for (const r of on)
    corner: for (const p of r) {
      const [x, y] = [p[0]! * squeeze, p[1]!];
      // The next corner is mostly near the same edge.
      for (let n = 0, j = last; n < e.length; n += 4, j = (j + 4) % e.length) {
        const [ax, ay, dx, dy] = [e[j]! - x, e[j + 1]! - y, e[j + 2]! - e[j]!, e[j + 3]! - e[j + 1]!];
        const long = dx * dx + dy * dy;
        const f = long ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / long)) : 0;
        if ((ax + f * dx) ** 2 + (ay + f * dy) ** 2 <= near) {
          last = j;
          continue corner;
        }
      }
      return false;
    }
  return true;
}
const areaOf = (rings: readonly Ring[]) =>
  rings.reduce((all, r) => {
    let sum = 0;
    for (let i = 1; i < r.length; i++) sum += (r[i - 1]![0]! - r[0]![0]!) * (r[i]![1]! - r[0]![1]!) - (r[i]![0]! - r[0]![0]!) * (r[i - 1]![1]! - r[0]![1]!);
    return all + sum / 2;
  }, 0);

/** A zone's rings close up, from its file. */
function closeRings(shapes: Shapes, zone: number): Ring[] {
  return shapes.zones.get(zone)!.flatMap((c) => shapes.cells[c]!.rings.map((r) => r.flatMap((l, i) => (l & 1 ? shapes.lines[l >> 1]!.toReversed() : shapes.lines[l >> 1]!).slice(i ? 1 : 0).map(([x, y]) => [x / shapes.scale, y / shapes.scale]))));
}

export function zonesFrom(bytes: Uint8Array, close: (file: string) => Uint8Array): Zones {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as Head;
  const shapes = readShapes(reader(bytes, 4 + length));
  const byKey = new Map<string, number>();
  head.keys.forEach((keys, z) => keys.forEach((k) => byKey.has(k) || byKey.set(k, z)));
  const letters: Record<string, string> = { 8: "Z", 2: "C", 9: "F", 5: "M", 6: "M" };
  let changed = "";
  /** By an outline's key: the same one comes with every alert for the zone. */
  const found = new Map<string, number | null>();

  function search(g: Outline): number | null {
    const rings = large(ringsOf(g));
    if (!rings.length) return null;
    const box = boxOf(rings);
    const squeeze = Math.cos((((box[1] + box[3]) / 2) * Math.PI) / 180);
    const mine = Math.abs(areaOf(rings));
    let best: { zone: number; off: number } | null = null;
    // The box may be off by as much as a border, and once more by the islets.
    const [dy, dx] = [OFF_KM / 111.2 + ISLET, OFF_KM / 111.2 / squeeze + ISLET];
    head.boxes.forEach((b, zone) => {
      if (Math.abs(b[0] - box[0]) > dx || Math.abs(b[2] - box[2]) > dx || Math.abs(b[1] - box[1]) > dy || Math.abs(b[3] - box[3]) > dy || changed.includes(head.names[zone]![0]!)) return;
      const cells = closeRings(readShapes(reader(close(head.chunks[head.chunkOf[zone]!]!))), zone);
      const theirs = large(cells);
      const off = Math.abs(Math.abs(areaOf(cells)) - mine);
      if ((!best || off < best.off) && off < mine * 0.2 && lies(rings, theirs, squeeze)) best = { zone, off };
    });
    return (best as { zone: number } | null)?.zone ?? null;
  }

  return {
    build: createHash("sha1").update(bytes).digest("hex").slice(0, 10),
    names: head.names,
    shapes,
    fileOf: (z) => head.chunks[head.chunkOf[z]!]!,
    find(g) {
      const key = outlineKey(g);
      let zone = byKey.get(key) ?? found.get(key);
      if (zone === undefined) {
        if (found.size > 5_000) found.clear();
        found.set(key, (zone = search(g)));
      }
      return zone;
    },
    now(sources) {
      const next = Object.entries(letters).flatMap(([layer, letter]) => (sources[layer] && sources[layer] !== head.sources[layer] ? [letter] : [])).join("");
      if (next === changed) return false;
      changed = next;
      found.clear();
      return true;
    },
  };
}

/* ---------- On the server that runs ---------- */

/** One for the process: Next.js makes a copy of a module for each route. */
const kept = globalThis as { __stormcentralZoneBook?: Zones | null };
export const zoneBook = (): Zones | null => kept.__stormcentralZoneBook ?? null;

const MAPS = "https://mapservices.weather.noaa.gov/static/rest/services/nws_reference_maps/nws_reference_map/MapServer";
const LOOK_EVERY_MS = 6 * 3_600_000;
/** After a look that failed. */
const AGAIN_MS = 20 * 60_000;

async function madeOf(layer: string): Promise<string> {
  const { features } = await upstreamJson<{ features?: { attributes?: { idp_source?: string } }[] }>(`${MAPS}/${layer}/query?where=1%3D1&outFields=idp_source&returnDistinctValues=true&returnGeometry=false&f=json`, { timeoutMs: 20_000 });
  const names = [...new Set((features ?? []).flatMap((f) => f.attributes?.idp_source ?? []))];
  if (!names.length) throw new Error("The map of zones doesn't say what it's made of");
  // Half changed: it's no longer only ours.
  return names.sort().join("+");
}

/**
 * Reads the shapes when the server starts (ready.ts), before anything asks for the hazard map. Without the file, or with a
 * broken one, there are no zones and every alert has its own outline. From then on it looks a few times a day whether
 * the weather service has other files now: the workflow "Zone shapes" makes ours anew from those, and until then only zones
 * whose outline is still the very same count.
 */
export function keepZones(): void {
  if (kept.__stormcentralZoneBook !== undefined) return;
  try {
    kept.__stormcentralZoneBook = zonesFrom(gunzipSync(readFileSync(DATA)), (file) => readFileSync(path.join(CLOSE, `${file}.bin`)));
  } catch (err) {
    kept.__stormcentralZoneBook = null;
    console.error("[zones] no shapes of zones, so alerts are drawn as the weather service cuts them:", err instanceof Error ? err.message : err);
    return;
  }
  const book = kept.__stormcentralZoneBook!;
  setZoneFinder({
    build: book.build,
    find: (g) => {
      try {
        return book.find(g);
      } catch {
        return null; // a file for close up that isn't there
      }
    },
  });
  const look = async () => {
    let next = LOOK_EVERY_MS;
    try {
      const layers = ["2", "5", "6", "8", "9"];
      const names = await Promise.all(layers.map(madeOf));
      if (book.now(Object.fromEntries(layers.map((l, i) => [l, names[i]!])))) console.error(`[zones] the weather service's zones are made of ${names.join(", ")} now: what changed is drawn as it cuts it until ours are made anew`);
    } catch {
      next = AGAIN_MS;
    }
    setTimeout(() => void look(), next).unref?.();
  };
  setTimeout(() => void look(), 30_000).unref?.();
}
