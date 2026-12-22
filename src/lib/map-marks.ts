/**
 * What the storm marks on the map are made of (components/map/layers/storm-marks-layer): plain data, so Daily and
 * Radar can both fill it in, and the geometry of the dashed arrows. Dashed means "our estimate" everywhere in the
 * app; nothing here is a warning. Pure.
 */
import { destination, haversineKm, type LatLon } from "./geo";

/** Which round sign the storm's label carries. */
export type StormMarkKind = "rotation" | "hail" | "rain" | "wind";

/** One tracked thing on the map: a storm on its way here, or a rotation passing by. */
export interface StormMark {
  id: string;
  /** The radar's storm cell it comes from: a map that shows both marks the storm once. */
  cell?: string;
  kind: StormMarkKind;
  /** Where the radar last saw it: the arrow starts there. */
  scan?: LatLon | null;
  /** Where it is by now, moved on from the scan: the dot. */
  now: LatLon;
  /** The way it moves (degrees, towards) and how fast. */
  headingDeg: number;
  speedKt: number;
  /** When it gets here, or passes closest (epoch ms): the arrow ends there. Null: it points the way, half an hour ahead. */
  at: number | null;
  /** Bold, first: "7:48 PM". */
  time: string;
  /** One or two short lines under it: "Heaviest rain and hail,", "7 mi west now". */
  lines: readonly string[];
  /** One shorter line, for small maps: "Rain, hail". */
  short: string;
}

const KT_KM_PER_MIN = 1.852 / 60;
/** The furthest ahead an arrow points, and how far when there's no time to aim at. */
const MAX_MINUTES = 60;
const DEFAULT_MINUTES = 30;
/** Shorter than this on screen, an arrow wouldn't read as one: it's drawn this long, still the way the storm moves. */
export const MIN_ARROW_PX = 24;

/** Kilometres per screen pixel at a latitude and zoom (512 px tiles, as MapLibre counts). */
export const kmPerPx = (lat: number, zoom: number) => (40_075.017 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

export interface StormArrow {
  tail: LatLon;
  dot: LatLon;
  head: LatLon;
}

/**
 * The arrow for a mark: from the scan, through where the storm is now, to where it will be at its time. It stops
 * `stopPx` short of the place, so its head never covers the marker.
 */
export function stormArrow(m: StormMark, now: number, view: { kmPerPx: number; place?: LatLon | null; stopPx?: number }): StormArrow {
  const minutes = m.at == null ? DEFAULT_MINUTES : Math.min(MAX_MINUTES, Math.max(0, (m.at - now) / 60_000));
  let km = Math.max(0, m.speedKt) * KT_KM_PER_MIN * minutes;
  const stopKm = (view.stopPx ?? 0) * view.kmPerPx;
  if (view.place && stopKm > 0) {
    // The storm's course as a line through the place's own axes: `along` it and `off` to the side.
    const d = haversineKm(m.now, view.place);
    const rel = ((bearing(m.now, view.place) - m.headingDeg) * Math.PI) / 180;
    const along = d * Math.cos(rel);
    const off = Math.abs(d * Math.sin(rel));
    if (off < stopKm && along > 0) km = Math.min(km, Math.max(0, along - Math.sqrt(stopKm ** 2 - off ** 2)));
  }
  km = Math.max(km, MIN_ARROW_PX * view.kmPerPx);
  return { tail: m.scan ?? m.now, dot: m.now, head: destination(m.now, m.headingDeg, km) };
}

function bearing(a: LatLon, b: LatLon): number {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return (Math.atan2(x, b.lat - a.lat) * 180) / Math.PI;
}

/** Longer names are cut with an ellipsis; the whole name is in the search field. */
export const MAX_PLACE_NAME = 22;

/** The name beside the place marker: the town alone ("Norman, OK" is "Norman"), cut when it's very long. */
export function placeLabel(name: string | null | undefined): string {
  const town = (name ?? "").split(",")[0]!.trim();
  return town.length > MAX_PLACE_NAME ? `${town.slice(0, MAX_PLACE_NAME - 1).trimEnd()}…` : town;
}

/**
 * Which side of the marker its name stands on: right, unless a storm comes in from the east, where its arrow would
 * end on the name.
 */
export function nameSide(place: LatLon, marks: readonly Pick<StormMark, "now">[]): "left" | "right" {
  // The nearest one decides: the others are too far off to reach the name.
  const near = marks.map((m) => ({ m, d: haversineKm(place, m.now) })).sort((a, b) => a.d - b.d)[0];
  if (!near || near.d < 0.5) return "right";
  const deg = (bearing(place, near.m.now) + 360) % 360;
  return deg > 45 && deg < 135 ? "left" : "right";
}
