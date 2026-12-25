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

/** One wrong "no zones" would tell someone that their own warnings are for next door: it counts once it was said twice, this far apart, */
const TWICE_MS = 3 * 3_600_000;
/** and without another answer no longer than this. */
const NONE_MS = 24 * 3_600_000;
/** Where the zones are known, two wrong answers further apart than this are two mistakes, not the same thing said twice. */
const APART_MS = 2 * 86_400_000;

/** Those of these places: the ones not known yet are asked for and kept. A place without an answer is left out, one that surely has no zones is there with an empty list. */
export async function zonesFor(places: readonly SavedPlace[], store: Store, now: number): Promise<Record<string, string[]>> {
  const kept = (await store.get("zones")) ?? {};
  const none = { ...(await store.get("noZones")) };
  const old = now - ((await store.get("zonesAt")) ?? 0) > AGAIN_MS;
  const sure = (key: string) => !!none[key] && none[key].last - none[key].first >= TWICE_MS && now >= none[key].last && now - none[key].last <= NONE_MS;
  // One that surely has none is asked about each time too, so that the first right answer ends a mistake.
  const missing = places.filter((p) => old || sure(zoneKey(p)) || !kept[zoneKey(p)]?.length);
  const all = { ...kept };
  if (missing.length) {
    const found = await Promise.all(missing.map((p) => askZones(p).then((zones) => [zoneKey(p), zones] as const, () => null)));
    if (old && found.every((f) => f !== null && (f[1].length > 0 || !kept[f[0]]?.length))) await store.set("zonesAt", now);
    for (const [key, zones] of found.filter((f) => f !== null)) {
      if (zones.length) {
        all[key] = zones;
        delete none[key];
      } else {
        const before = none[key];
        const again = before && (!kept[key]?.length || now - before.last <= APART_MS);
        none[key] = { first: again ? Math.min(before.first, now) : now, last: now };
      }
    }
    const here = new Set(places.map(zoneKey));
    const ours = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => here.has(k)));
    await store.set("zones", ours(all));
    await store.set("noZones", ours(none));
  }
  for (const key of new Set([...Object.keys(all), ...Object.keys(none)])) {
    if (sure(key)) all[key] = [];
    else if (!all[key]?.length) delete all[key];
  }
  return all;
}
