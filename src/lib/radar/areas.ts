/**
 * NOAA's mosaics: one picture for the lower 48, and one each for Alaska,
 * Hawaii, the Caribbean (Puerto Rico and the Virgin Islands) and Guam with the
 * Marianas. Which of them a map needs goes by the radars that reach into it,
 * not by the pictures' edges: those take in a lot of land and sea no radar
 * sees, and an empty picture there would pass for dry weather.
 */
import { haversineKm, type LatLon } from "../geo";
import { RADAR_SITES } from "./site-utils";

export const MOSAIC_AREAS = {
  conus: { name: "the lower 48", bounds: [-130, 20, -60, 55] },
  alaska: { name: "Alaska", bounds: [-176, 50, -126, 72] },
  hawaii: { name: "Hawaii", bounds: [-164, 15, -151, 26] },
  carib: { name: "Puerto Rico", bounds: [-90, 10, -60, 25] },
  guam: { name: "Guam", bounds: [140, 9, 150, 18] },
} as const satisfies Record<string, { name: string; /** What the picture covers [w, s, e, n]. */ bounds: readonly [number, number, number, number] }>;
export type MosaicAreaId = keyof typeof MOSAIC_AREAS;

/** The view of a map [w, s, e, n]. Past the date line its longitudes go on counting (170 to 190). */
export type View = readonly [number, number, number, number];

/** How far a radar sees. From there out it's blind, whatever falls. */
const REACH_KM = 460;

const BY_STATE: Record<string, MosaicAreaId> = { AK: "alaska", HI: "hawaii", PR: "carib", GU: "guam" };
const SITES = RADAR_SITES.map((s) => ({ lat: s.lat, lon: s.lon, area: BY_STATE[s.state] ?? ("conus" as const) }));

/** `lon` counted the way that lies nearest to `to`, across the date line. */
const near = (lon: number, to: number) => lon + 360 * Math.round((to - lon) / 360);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The areas with a radar that reaches into the view, the one nearest to its middle first. Empty: no radar sees any of it. */
export function areasInView([w, s, e, n]: View): MosaicAreaId[] {
  const mid = { lat: (s + n) / 2, lon: (w + e) / 2 };
  const nearest = new Map<MosaicAreaId, number>();
  for (const r of SITES) {
    const lon = near(r.lon, mid.lon);
    const edge = { lat: clamp(r.lat, s, n), lon: clamp(lon, w, e) };
    if (haversineKm(edge, { lat: r.lat, lon }) > REACH_KM) continue;
    const d = haversineKm(mid, r);
    if (d < (nearest.get(r.area) ?? Infinity)) nearest.set(r.area, d);
  }
  return [...nearest].sort((a, b) => a[1] - b[1]).map(([id]) => id);
}

/** The area whose radars see a place, at most `withinKm` away from one of them; null when none does. */
export function areaAt(p: LatLon, withinKm = REACH_KM): MosaicAreaId | null {
  let best: { area: MosaicAreaId; d: number } | null = null;
  for (const r of SITES) {
    const d = haversineKm(p, r);
    if (d <= withinKm && d < (best?.d ?? Infinity)) best = { area: r.area, d };
  }
  return best?.area ?? null;
}

/** The area a loop runs on: it stays while any of it is in view, so that a map with two of them doesn't go back and forth. */
export const areaForLoop = (current: MosaicAreaId | null, inView: readonly MosaicAreaId[]): MosaicAreaId | null => (current && inView.includes(current) ? current : (inView[0] ?? null));
