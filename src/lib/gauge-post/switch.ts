import type { PolygonalGeometry } from "../geo";

/**
 * The river gauge as a post among the houses (/gauge): off until the owner has said yes. Off, its page and its data
 * answer "not found" and nothing links there. To turn it on for everybody: `!== "off"` here, or NEXT_PUBLIC_GAUGE_POST=on
 * when the app is built.
 */
export const GAUGE_POST_ON = process.env.NEXT_PUBLIC_GAUGE_POST === "on";

/** The page of the gauge a flood warning names, asked for by the river and the place in it. Null where it names none. */
export function gaugeHref(a: { geometry: PolygonalGeometry | null }, river: { river: string; spot: { how: string; place: string } | null } | null | undefined): string | null {
  if (!a.geometry || !river?.spot) return null;
  const all = (a.geometry.type === "Polygon" ? a.geometry.coordinates : a.geometry.coordinates.flat()).flat();
  const middle = (i: 0 | 1) => (Math.min(...all.map((p) => p[i]!)) + Math.max(...all.map((p) => p[i]!))) / 2;
  return `/gauge?${new URLSearchParams({ river: river.river, how: river.spot.how, place: river.spot.place, lat: middle(1).toFixed(2), lon: middle(0).toFixed(2) })}`;
}
