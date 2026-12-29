/**
 * How alerts for whole zones are drawn: each border once, and one light wash where several alerts lie over each other,
 * the most serious one's. Zones are made of cells (lib/zones/format.ts), so that's a matter of which alert gets which
 * cell, and nothing has to be cut out of anything. From zoom 7.5 on the zones in view get their finer shapes, a file
 * for each region; until one is here, and where it can't be had, the country's shapes stay.
 */
import type { Feature, MultiLineString, Position } from "geojson";
import type { Map as MlMap } from "maplibre-gl";
import { alertCategory, isOrder, isUnknownDanger, officialOrder } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { distanceToEdgeKm, geometryContains, type PolygonalGeometry } from "../geo";
import { dangerRank, isStormWatch } from "../warning-kind";
import { around, degreesOf, outlineOf, reader, readShapes, type Shapes } from "./format";
import { packZonesOf, partsOf, together } from "./parts";
import { painted, type Painter } from "./painter";

/** From here on (MapLibre's zoom) the country's shapes, right to some 600 m, would show their corners. */
const CLOSE_ZOOM = 7.5;
/** Files kept: a view needs one to five, and somebody who travels over the map comes back. */
const KEEP = 40;

/** Finer shapes by file. */
const files = new Map<string, Shapes>();
const asked = new Map<string, Promise<void>>();
const failedAt = new Map<string, number>();
const AGAIN_MS = 60_000;

/** A zone's shapes as fine as they're here. */
function shapesFor(a: WeatherAlert, zone: number): Shapes | null {
  const pack = packZonesOf(a);
  if (!pack) return null;
  const close = files.get(pack.files.get(zone) ?? "");
  return close?.zones.has(zone) ? close : pack.shapes;
}

type Made = { key: string; features: Feature[] };
const made = new Map<string, Made>();
/** Numbers for the shapes, to tell in a word what something was made of. */
const names = new WeakMap<Shapes, number>();
let named = 0;
const nameOf = (s: Shapes) => names.get(s) ?? (names.set(s, ++named), named);

const outlines = new WeakMap<Shapes, Map<number, PolygonalGeometry | null>>();
function outline(s: Shapes, zone: number) {
  let of = outlines.get(s);
  if (!of) outlines.set(s, (of = new Map()));
  let got = of.get(zone);
  if (got === undefined) of.set(zone, (got = outlineOf(s, s.zones.get(zone)!)));
  return got;
}
const ringsOf = (g: PolygonalGeometry | null): Position[][] => (!g ? [] : g.type === "Polygon" ? (g.coordinates as Position[][]) : (g.coordinates as Position[][][]).flat());
const polygonsOf = (g: PolygonalGeometry | null): Position[][][] => (!g ? [] : g.type === "Polygon" ? [g.coordinates as Position[][]] : (g.coordinates as Position[][][]));
const pieceKey = (p: Position[][]) => p.map((r) => r.join(" ")).join("|");

const places = new Map<string, number>();
/** Its event's place in the official order, looked up once. */
function placeOf({ event }: WeatherAlert): number {
  let n = places.get(event);
  if (n === undefined) places.set(event, (n = officialOrder(event)));
  return n;
}

/**
 * How serious an area alert is where it shares the ground with others: only the first one's wash is there, and its edge
 * lies on top. The rank of the lists isn't enough for that. Orders and emergencies come first (theirs is the rank of any
 * other warning, or below an advisory's), and no warning lies under a watch, except the one for tornadoes or
 * thunderstorms, which stands above most warnings in every list.
 */
function seriousness(a: WeatherAlert): number {
  // No order, but nobody can call for help: known under any weather, without an order's bold line.
  // (A name nobody here knows is one to act on in the US only. Canada's everyday names aren't in that list, and its rank says how bad each is: a Rainfall Warning covered a Tornado Warning.)
  const order = isOrder(a.event) || a.event === "911 Telephone Outage" || ((a.source ?? "nws") === "nws" && isUnknownDanger(a.event)) || a.tags.some((t) => t.includes("EMERGENCY") || t === "PDS");
  const warning = (a.category ?? alertCategory(a.event)) === "warning" || a.event.endsWith("Warning") || isStormWatch(a);
  return (order ? 4_000 : warning ? 2_000 : 0) + dangerRank(a) - placeOf(a) / 1_000;
}

/**
 * The outer edge of all of an alert's zones together: a border between two of them isn't its edge. Files for close up
 * have a border between their regions each for itself, so what's left of a file is held against the others'.
 */
function edges(of: readonly (readonly [zone: number, s: Shapes])[]): Position[][] {
  const cells = new Map<Shapes, Set<number>>();
  for (const [zone, s] of of) {
    const had = cells.get(s) ?? new Set();
    cells.set(s, had);
    for (const c of s.zones.get(zone)!) had.add(c);
  }
  const left = [...cells].map(([s, c]) => [s, around(s, c)] as const);
  if (left.length === 1) return [...new Set(left[0]![1].map((l) => l >> 1))].map((l) => degreesOf(left[0]![0], l));
  const net = new Map<string, { line: Position[]; n: number }>();
  for (const [s, lines] of left)
    for (const l of lines) {
      const line = degreesOf(s, l >> 1);
      const [there, back] = [line.join(" "), [...line].reverse().join(" ")];
      const key = there < back ? there : back;
      const got = net.get(key) ?? { line, n: 0 };
      net.set(key, got);
      got.n += (key === there) === !(l & 1) ? 1 : -1;
    }
  return [...net.values()].flatMap(({ line, n }) => (n ? [line] : []));
}

/**
 * An alert becomes three things on the map: its outline as before, which only takes taps and the band of the selected one
 * (`held`), its borders (`edge`) and its wash (`wash`).
 */
const paint: Painter["paint"] = (all, plain) => {
  const alerts = all.flatMap((x) => (x.look === "area" ? [x.a] : [])).sort((a, b) => seriousness(b) - seriousness(a));
  const taken = new Set<number | string>();
  const still = new Set<string>();
  const out = alerts.map((a) => {
    still.add(a.id);
    const parts = partsOf(a);
    const of = parts && packZonesOf(a) ? parts.zones.map((zone) => [zone, shapesFor(a, zone)!] as const) : [];
    // Its wash: every cell nobody more serious has.
    const cells = new Map<Shapes, number[]>();
    for (const [zone, s] of of)
      for (const c of s.zones.get(zone)!) {
        const { ids } = s.cells[c]!;
        // For the country one may be made of several, of which a newer alert has a part: then it's washed whole.
        if (ids.every((id) => taken.has(id))) continue;
        for (const id of ids) taken.add(id);
        cells.set(s, [...(cells.get(s) ?? []), c]);
      }
    const rest = of.length ? parts!.rest : a.geometry;
    // Outlines nobody knows a zone for: another alert for the very same one gives way too.
    const pieces = polygonsOf(rest).filter((p) => {
      const key = pieceKey(p);
      return !taken.has(key) && taken.add(key);
    });
    const key = `${of.map(([zone, s]) => `${zone}/${nameOf(s)}`).join()}:${[...cells].map(([s, c]) => `${nameOf(s)}/${c.join()}`).join(";")}:${pieces.length}`;
    const last = made.get(a.id);
    const base = plain(a, "area");
    const properties = { ...base.properties!, order: seriousness(a) };
    if (last?.key === key) return last.features.map((f, i): Feature => ({ ...f, properties: { ...properties, ...LOOKS[i], id: `${KINDS[i]}${a.id}` } })).filter(hasShape);

    const held = of.length ? together([...of.map(([zone, s]) => outline(s, zone)), rest]) : a.geometry;
    const wash = together([...[...cells].map(([s, c]) => outlineOf(s, c)), { type: "MultiPolygon", coordinates: pieces } as PolygonalGeometry]);
    const lines = edges(of);
    lines.push(...ringsOf(rest));
    const edge: MultiLineString = { type: "MultiLineString", coordinates: lines };
    const features = [held, wash ?? { type: "Polygon" as const, coordinates: [] }, edge].map((geometry, i): Feature => ({ type: "Feature", geometry: geometry as Feature["geometry"], properties: { ...properties, ...LOOKS[i], id: `${KINDS[i]}${a.id}` } }));
    made.set(a.id, { key, features });
    return features.filter(hasShape);
  });
  // (Not after a call without any: that was for some of the map's alerts only.)
  if (still.size) for (const id of made.keys()) if (!still.has(id)) made.delete(id);
  return out.reverse().flat();
};
const KINDS = ["", "w:", "e:"];
const LOOKS = [{ look: "held" }, { look: "wash" }, { look: "edge" }];
const hasShape = (f: Feature) => "coordinates" in f.geometry && f.geometry.coordinates.length > 0;

async function get(file: string): Promise<void> {
  if (files.has(file) || Date.now() - (failedAt.get(file) ?? 0) < AGAIN_MS) return;
  let got = asked.get(file);
  if (!got) {
    got = (async () => {
      const res = await fetch(file, { signal: AbortSignal.timeout(30_000), priority: "low" });
      if (!res.ok) throw new Error(String(res.status));
      files.set(file, readShapes(reader(new Uint8Array(await res.arrayBuffer()))));
      for (const old of [...files.keys()].slice(0, Math.max(0, files.size - KEEP))) files.delete(old);
    })()
      .catch(() => void failedAt.set(file, Date.now()))
      .finally(() => asked.delete(file));
    asked.set(file, got);
  }
  return got;
}

type Box = [number, number, number, number];
const boxes = new WeakMap<Shapes, Map<number, Box>>();
function boxOf(s: Shapes, zone: number): Box {
  let of = boxes.get(s);
  if (!of) boxes.set(s, (of = new Map()));
  let box = of.get(zone);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of ringsOf(outline(s, zone)))
      for (const [x, y] of ring) box = [Math.min(box[0], x!), Math.min(box[1], y!), Math.max(box[2], x!), Math.max(box[3], y!)];
    of.set(zone, box);
  }
  return box;
}

function watch(map: MlMap, alerts: readonly WeatherAlert[]): () => void {
  let on = true;
  const look = async () => {
    if (map.getZoom() < CLOSE_ZOOM) return;
    const b = map.getBounds();
    const [w, s, e, n] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const wanted = new Set<string>();
    for (const a of alerts) {
      const [parts, pack] = [partsOf(a), packZonesOf(a)];
      if (!parts || !pack) continue;
      for (const zone of parts.zones) {
        const file = pack.files.get(zone)!;
        if (files.has(file) || wanted.has(file)) continue;
        const box = boxOf(pack.shapes, zone);
        if (box[0] <= e && box[2] >= w && box[1] <= n && box[3] >= s) wanted.add(file);
      }
    }
    if (!wanted.size) return;
    await Promise.all([...wanted].map(get));
    if (on && [...wanted].some((f) => files.has(f))) painted(painter);
  };
  const looks = () => void look();
  looks();
  map.on("moveend", looks);
  return () => {
    on = false;
    map.off("moveend", looks);
  };
}

/** How far the country's shapes may be off (`off` in build.py). */
const OFF_KM = 1.5;

const holds: Painter["holds"] = (alert, place) => {
  const a = alert as WeatherAlert;
  const [parts, pack] = [partsOf(a), packZonesOf(a)];
  if (!parts || !pack) return undefined;
  if (geometryContains(parts.rest, place)) return true;
  let near = false;
  for (const zone of parts.zones) {
    const s = shapesFor(a, zone)!;
    const g = outline(s, zone);
    if (!g) continue;
    if (s === pack.shapes && distanceToEdgeKm(g, place) < OFF_KM) near = true;
    else if (geometryContains(g, place)) return true;
  }
  return near ? null : false;
};

const painter: Painter = { paint, watch, holds };
painted(painter);
