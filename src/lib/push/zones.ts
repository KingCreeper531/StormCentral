/** The county and the zones a place is in. Warnings without a shape of their own (winter, heat, wind) name those. */
import type { SavedPlace } from "../alerting/types";
import type { Store } from "./store";

const TIMEOUT_MS = 6000;
const AGAIN_MS = 30 * 86_400_000;

export const zoneKey = (p: Pick<SavedPlace, "lat" | "lon">) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;

/** Asked of the National Weather Service itself: our server isn't told where exactly. None where it has no zones, across a border: its own answer to that, not just any 404. */
async function askZones(p: SavedPlace): Promise<string[]> {
  const res = await fetch(`https://api.weather.gov/points/${zoneKey(p)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404 && /\/InvalidPoint$/.test(String(((await res.json()) as { type?: unknown } | null)?.type))) return [];
  if (!res.ok) throw new Error(`api.weather.gov answered ${res.status}`);
  const { properties: at = {} } = (await res.json()) as { properties?: Record<string, unknown> };
  const code = (key: string) => /[A-Z]{3}\d{3}$/.exec(String(at[key] ?? ""))?.[0];
  const fire = code("fireWeatherZone");
  const zones = [code("forecastZone"), code("county"), fire && `fire/${fire}`].filter((c): c is string => !!c);
  if (!zones.length) throw new Error("no zones");
  return zones;
}

/** Those of these places: the ones not known yet are asked for and kept. A place without an answer is left out. */
export async function zonesFor(places: readonly SavedPlace[], store: Store, now: number): Promise<Record<string, string[]>> {
  const kept = (await store.get("zones")) ?? {};
  const old = now - ((await store.get("zonesAt")) ?? 0) > AGAIN_MS;
  const missing = places.filter((p) => old || !kept[zoneKey(p)]);
  if (!missing.length) return kept;
  const found = await Promise.all(missing.map((p) => askZones(p).then((zones) => [zoneKey(p), zones] as const, () => null)));
  if (old && !found.includes(null)) await store.set("zonesAt", now);
  const all = { ...kept, ...Object.fromEntries(found.filter((f) => f !== null)) };
  const here = new Set(places.map(zoneKey));
  await store.set("zones", Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k))));
  return all;
}
