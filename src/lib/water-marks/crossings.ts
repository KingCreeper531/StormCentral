import type { WeatherAlert } from "../api/types";
import { type BBox, geometryContains } from "../geo";
import type { Translator } from "../i18n/core";
import { CROSSINGS_FILES, CROSSINGS_SIDE } from "./crossings-file";
import { listOnce } from "./list";

/** How often the road goes under, by the bridge inspectors' rating (scripts/make-crossings.py), the worst first. */
export const OFTEN = 1;
export const OFTEN_OR_NOT = 2;
export const SOMETIMES = 3;
/** Sometimes, and only the road up to the bridge. */
export const BESIDE = 4;

export interface Crossing {
  lon: number;
  lat: number;
  road: string;
  creek: string;
  rate: number;
}

export const CROSSINGS_ZOOM = 11;

type Row = [number, number, string, string, number];
const files = new Map<string, () => Promise<Crossing[]>>();
/** The crossings of the squares a view touches: at most 38 KB each on the line. */
export async function crossingsIn(view: BBox): Promise<Crossing[]> {
  const parts: Promise<Crossing[]>[] = [];
  const cell = (v: number) => Math.floor(v / CROSSINGS_SIDE);
  for (let x = cell(view.west); x <= cell(view.east); x++) {
    for (let y = cell(view.south); y <= cell(view.north); y++) {
      const name = CROSSINGS_FILES[`${x},${y}`];
      if (!name) continue;
      let load = files.get(name);
      if (!load) files.set(name, (load = listOnce<Row, Crossing>(`/water/crossings.${name}.json`, ([lon, lat, road, creek, rate]) => ({ lon, lat, road, creek, rate }))));
      parts.push(load());
    }
  }
  return (await Promise.all(parts)).flat();
}

export const inBox = (c: { lon: number; lat: number }, b: BBox) => c.lon >= b.west && c.lon <= b.east && c.lat >= b.south && c.lat <= b.north;

/** Whether a warning's area and a view have anything in common. */
export function touches({ geometry: g }: Pick<WeatherAlert, "geometry">, view: BBox): boolean {
  if (!g) return false;
  const rings = g.type === "Polygon" ? [g.coordinates[0]!] : g.coordinates.map((p) => p[0]!);
  const box = rings.reduce((b, r) => r.reduce((c, [lon, lat]) => ({ west: Math.min(c.west, lon!), east: Math.max(c.east, lon!), south: Math.min(c.south, lat!), north: Math.max(c.north, lat!) }), b), { west: 180, south: 90, east: -180, north: -90 });
  return box.west <= view.east && box.east >= view.west && box.south <= view.north && box.north >= view.south;
}

/** More than these in one picture say no more, and hide the map. */
export const MOST_MARKS = 60;

/** Those in view that lie in an open flood warning or watch: the worst first, then the nearest to the middle. Of two closer than `apart` (degrees of longitude, as wide as a mark is on the map) the first stays; closer in both show. */
export function inFloods(all: readonly Crossing[], floods: readonly Pick<WeatherAlert, "geometry">[], view: BBox, apart = 0): Crossing[] {
  const lon = (view.west + view.east) / 2;
  const lat = (view.south + view.north) / 2;
  const far = (c: Crossing) => (c.lon - lon) ** 2 + (c.lat - lat) ** 2;
  const high = apart * Math.cos((lat * Math.PI) / 180);
  const out: Crossing[] = [];
  const sorted = all
    .filter((c) => inBox(c, view) && floods.some((a) => geometryContains(a.geometry, c)))
    .sort((a, b) => a.rate - b.rate || far(a) - far(b));
  for (const c of sorted) {
    if (out.length === MOST_MARKS) break;
    if (!out.some((o) => Math.abs(o.lon - c.lon) < apart && Math.abs(o.lat - c.lat) < high)) out.push(c);
  }
  return out;
}

/** "Goes under water in some floods: Basse Rd at Olmos Creek", as far as the list has the names. */
export function crossingWords(c: Crossing, t: Translator): string {
  const place = c.road && c.creek ? t("{road} at {creek}", { road: c.road, creek: c.creek }) : c.road || (c.creek ? t("a road at {creek}", { creek: c.creek }) : t("this crossing"));
  if (c.rate === OFTEN) return t("Goes under water more often than every 3 years: {place}", { place });
  if (c.rate === OFTEN_OR_NOT) return t("Goes under water every few years or more often: {place}", { place });
  return c.rate === BESIDE ? t("The road beside the bridge goes under water in some floods: {place}", { place }) : t("Goes under water in some floods: {place}", { place });
}
