import { getJson, qs } from "../api/http";
import type { LatLon } from "../geo";
import type { FoundPlace } from "./search";
import { squareAt } from "./square-at";
import { squareOf } from "./squares";

/** Our own list has answered by then, or the service that stands in for it is asked. */
const SEARCH_MS = 2_500;
/** The half degree a place is in: enough to put the Moore next door first, and no more than that is told. */
const roughly = (v: number) => Math.round(v * 2) / 2;

export async function ownPlaces(q: string, near: LatLon | null | undefined, signal?: AbortSignal): Promise<FoundPlace[]> {
  const { places } = await getJson<{ places: FoundPlace[] }>(`/api/places?${qs({ q, near: near && `${roughly(near.lat)},${roughly(near.lon)}` })}`, { signal, timeoutMs: SEARCH_MS });
  return places;
}

/** Gets the code that names a position: before one is asked for, so the name comes right after it. */
export const readyToName = () => void Promise.all([import("./naming"), import("./words")]).catch(() => {});

/** What people there call this position. Worked out here: the server is only asked for the half degree around it. */
export async function ownName(p: LatLon, forReader = false): Promise<string | null> {
  const [square, { nameOf }, words] = await Promise.all([squareAt(squareOf(p.lat, p.lon)), import("./naming"), forReader ? import("./words") : null]);
  return nameOf(p, square, words?.namingWords());
}
