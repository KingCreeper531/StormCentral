import "server-only";
import { haversineKm, type LatLon } from "../geo";
import { cellOf, KIND } from "../place-search/format";
import { placeData } from "./place-search";

/** A hamlet has to be a good deal nearer than a town to be named, as in place-search/naming.ts. */
const reach = (km: number, weight: number) => km * (weight < 60 ? 2.5 : weight < 80 ? 1.6 : weight < 100 ? 1.2 : 1);
/** Nobody would say of a road that it's at a town further away than this. */
const MOST_KM = 60;

/** The town a stretch of road is said to be at, "Cle Elum, WA", or null in the middle of nowhere. */
export async function townNear({ lat, lon }: LatLon): Promise<string | null> {
  const { places } = await placeData();
  let best: number | null = null;
  let least = MOST_KM;
  for (const y of [-1, 0, 1])
    for (const x of [-1, 0, 1]) {
      const cell = cellOf(Math.floor(lat) + y, Math.floor(lon) + x);
      for (let p = places.cells[cell]!; p < places.cells[cell + 1]!; p++) {
        if (places.kind[p] !== KIND.place) continue;
        const km = haversineKm({ lat, lon }, { lat: Math.floor(cell / 360) - 90 + places.lat(p) / 65_536, lon: (cell % 360) - 180 + places.lon(p) / 65_536 });
        const far = reach(km, places.weight[p]!);
        if (far < least) [best, least] = [p, far];
      }
    }
  if (best === null) return null;
  const region = places.head.regions[places.region(best)];
  return region?.short ? `${places.name(best)}, ${region.short}` : places.name(best);
}
