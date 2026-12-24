/** Puts the hazard map together in the browser from the server's packs (lib/hazard-packs.ts), and keeps them. */
import type { WeatherAlert } from "../api/types";
import { HttpError, retryOnce } from "../api/http";
import type { LatLon } from "../geo";
import { decodePack, packsUrl, packUrl, touching, type Box, type HazardPacks, type PackRef } from "../hazard-packs";
import type { HazardsResponse } from "./hazards";

/** The packs of each source that its last list named. Their alerts stay the same objects, so the map sees what's new. */
const kept = new Map<string, Map<string, Promise<WeatherAlert[]>>>();

async function getPack(id: string, near: boolean, signal?: AbortSignal): Promise<WeatherAlert[]> {
  const bytes = await retryOnce(async () => {
    const res = await fetch(packUrl(id), { signal, priority: near ? "high" : "low" });
    if (!res.ok) throw new HttpError(`${res.status} ${res.statusText}`, res.status, packUrl(id));
    return new Uint8Array(await res.arrayBuffer());
  });
  // Taking one apart is a few milliseconds of work: a tap between two doesn't wait for them all.
  await new Promise((r) => setTimeout(r, 0));
  return decodePack(bytes);
}

/** What a phone's radar shows of a place when it opens, and somewhat more. */
const viewAt = ({ lat, lon }: LatLon): Box => [lon - 5, lat - 4, lon + 5, lat + 4];

/**
 * One source's part of the map. `server` asks our server (feeds/browser.ts). `part` gets what's near `near` as soon as
 * that is here, when there's more to come. Fails when a pack can't be had: the caller then asks for the whole.
 */
export async function hazardsFromPacks(
  source: string,
  server: (url: string) => Promise<unknown>,
  o: { near?: LatLon; part?: (data: HazardsResponse) => void; signal?: AbortSignal } = {},
): Promise<HazardsResponse> {
  const answer = (await server(packsUrl(source))) as HazardPacks | HazardsResponse;
  if (!("packs" in answer)) return answer;
  const { packs, ...rest } = answer;
  const before = kept.get(source) ?? new Map<string, Promise<WeatherAlert[]>>();
  const now = new Map<string, Promise<WeatherAlert[]>>();
  kept.set(source, now);
  const get = ({ id }: PackRef, near: boolean) => {
    let pack = now.get(id) ?? before.get(id);
    if (!pack) {
      pack = getPack(id, near, o.signal);
      pack.catch(() => now.delete(id)); // the next round asks again
    }
    now.set(id, pack);
    return pack;
  };
  const together = async (refs: PackRef[], near: boolean): Promise<HazardsResponse> => {
    const lists = refs.map((ref) => get(ref, near).then((alerts) => (ref.gone ? alerts.filter((_, i) => !ref.gone!.includes(i)) : alerts)));
    return { ...rest, alerts: (await Promise.all(lists)).flat().sort((a, b) => b.rank - a.rank), packed: true };
  };

  const near = o.near && viewAt(o.near);
  const first = near && o.part ? packs.filter((p) => touching(p.box, near)) : [];
  if (first.length && first.length < packs.length && packs.some((p) => !before.has(p.id))) o.part!({ ...(await together(first, true)), part: true });
  return together(packs, false);
}
