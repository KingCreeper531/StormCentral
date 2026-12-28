/**
 * Which GOES pictures NASA really has. GIBS gets them 30 to 50 minutes after their time, piece by piece, with holes that
 * close later or never. Asked for one it doesn't have, it answers 200 with a see-through picture, which on the map would
 * pass for a sky without clouds. Its own list of times isn't enough: it names pictures 20 minutes before they're there.
 * So each is asked for once in stamp size, the whole Earth on 32 pixels, and only those that aren't empty go on the map.
 */
import { GIBS_WMS, gibsTime, satelliteSlot, SLOT_MS, type GoesSat } from "./satellite";

/** One that isn't there yet is asked for again after this long; after an error sooner. */
export const THERE_AGAIN_MS = 3 * 60_000;
export const THERE_RETRY_MS = 30_000;
/** How many pictures further back are looked at: the newest is often 40 minutes old, with a hole before it. */
const BACK = 5;

/** What each satellite sees of the Earth, in web mercator meters. */
const DISK: Record<GoesSat, string> = { east: "-14000000,-6000000,-2000000,6000000", west: "-20037508,-6000000,-8037508,6000000" };

export function stampUrl(layer: string, slot: number): string {
  const sat = layer.startsWith("GOES-West") ? "west" : "east";
  return `${GIBS_WMS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&CRS=EPSG:3857&WIDTH=32&HEIGHT=32&BBOX=${DISK[sat]}&TIME=${gibsTime(slot)}`;
}

/** An empty stamp has 83 bytes and an all black one (written before it's made) 100; the visible channel at night has 106 and more, the others some 2,000. */
const EMPTY_BYTES = 102;
export const isPicture = (type: string | null, bytes: number) => !!type?.startsWith("image/") && bytes > EMPTY_BYTES;

/** The newest picture there is at `slot`, or null. */
export const newestAt = (have: readonly number[], slot: number) => have.findLast((h) => h <= slot) ?? null;

const slotsOf = (times: readonly number[]) => [...new Set(times.filter(Number.isFinite).map((t) => satelliteSlot(t)))].sort((a, b) => a - b);

/** The pictures to ask about for a loop's times: its own, and some before the first and the last for where those aren't there. */
export function slotsToAsk(times: readonly number[], max: number): number[] {
  const own = slotsOf(times).slice(-max);
  const out = new Set(own);
  for (const s of [own[0], own.at(-1)]) if (s !== undefined) for (let i = 1; i <= BACK; i++) out.add(s - i * SLOT_MS);
  return [...out].sort((a, b) => a - b);
}

/** The pictures for a loop's times out of those there are, oldest first, the newest `max`. */
export function picturesFor(times: readonly number[], have: readonly number[], max: number): number[] {
  const out = slotsOf(times).flatMap((s) => newestAt(have, s) ?? []);
  return [...new Set(out)].slice(-max);
}

/** A point in web mercator meters as [longitude, latitude]. */
export const lonLatOf = (x: number, y: number): [number, number] => [(x / 20037508.342789) * 180, (Math.atan(Math.sinh(y / 6378137)) * 180) / Math.PI];

/** Degrees of longitude the satellites stand over. */
const OVER: Record<GoesSat, number> = { east: -75.2, west: -137.2 };
/** Past this angle from the point under it a satellite sees nothing of use, and GIBS's picture ends. */
const SEES_DEG = 81;

/** Whether the satellite sees a place at all: Europe and most of Asia are behind the Earth for both. */
export function satelliteSees(sat: GoesSat, lon: number, lat: number): boolean {
  const r = Math.PI / 180;
  return Math.cos(lat * r) * Math.cos((lon - OVER[sat]) * r) >= Math.cos(SEES_DEG * r);
}

/** Whether it sees any of a view: zoomed out to the world, the clouds over the US stay while the middle is Africa. */
export function satelliteSeesAny(sat: GoesSat, v: { west: number; east: number; south: number; north: number }): boolean {
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return steps.some((x) => steps.some((y) => satelliteSees(sat, v.west + (v.east - v.west) * x, v.south + (v.north - v.south) * y)));
}
