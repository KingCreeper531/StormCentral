import { getJson, qs } from "../api/http";
import type { LatLon } from "../geo";
import type { FoundPlace } from "./search";
import { squareOf, type NameSquare } from "./squares";

/** Our own list has answered by then, or the service that stands in for it is asked. */
const SEARCH_MS = 2_500;
/** Longer: whoever stands in for this one would be told the exact position. The place is shown without its name meanwhile. */
const NAME_MS = 20_000;

/** The half degree a place is in: enough to put the Moore next door first, and no more than that is told. */
const roughly = (v: number) => Math.round(v * 2) / 2;

export async function ownPlaces(q: string, near: LatLon | null | undefined, signal?: AbortSignal): Promise<FoundPlace[]> {
  const { places } = await getJson<{ places: FoundPlace[] }>(`/api/places?${qs({ q, near: near && `${roughly(near.lat)},${roughly(near.lon)}` })}`, { signal, timeoutMs: SEARCH_MS });
  return places;
}

/** The squares around the last few positions: a drive through one asks for it once. */
const squares = new Map<number, Promise<NameSquare>>();
const KEPT = 6;

function squareAt(id: number): Promise<NameSquare> {
  const had = squares.get(id);
  if (had) return had;
  const asked = getJson<NameSquare>(`/api/places/names?${qs({ square: id })}`, { timeoutMs: NAME_MS });
  squares.set(id, asked);
  asked.catch(() => squares.delete(id));
  if (squares.size > KEPT) squares.delete(squares.keys().next().value!);
  return asked;
}

/** Gets the code that names a position: before one is asked for, so the name comes right after it. */
export const readyToName = () => void Promise.all([import("./naming"), import("./words")]).catch(() => {});

/** What people there call this position. Worked out here: the server is only asked for the half degree around it. */
export async function ownName(p: LatLon, forReader = false): Promise<string | null> {
  const [square, { nameOf }, words] = await Promise.all([squareAt(squareOf(p.lat, p.lon)), import("./naming"), forReader ? import("./words") : null]);
  return nameOf(p, square, words?.namingWords());
}
