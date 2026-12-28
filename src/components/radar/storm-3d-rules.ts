/** When a storm in 3D gives way (storm-3d.tsx). While it stands alone the flat radar is put away: that must never be so where the storm isn't. */
import { haversineKm, type LatLon } from "@/lib/geo";
import { MAX_PITCH } from "@/lib/map/style";

/** What's going on around the storm. */
export interface Around {
  place: LatLon;
  /** The red warning that leads the page (its id). */
  red: string | null;
  archived: boolean;
}

/** A place further than this from the one before is another one, and no better fix of the same. */
const MOVED_KM = 10;

/**
 * What ends it. A red warning that comes: a scan some minutes old is no picture to take cover by, and the flat radar has
 * the newest. Whoever opens the storm after that wants it. Another place: the map goes there. The archive: it has none.
 */
export function endsBy(opened: Around, now: Around): "warning" | "place" | "archive" | null {
  if (now.red && now.red !== opened.red) return "warning";
  if (now.archived) return "archive";
  return haversineKm(opened.place, now.place) > MOVED_KM ? "place" : null;
}

/** The storm counts as in the picture with its middle on the map, this near to the map's, and not from further up than this. */
const SEEN = { km: 80, zoom: 6.8 };

interface Looking {
  project: (p: [number, number]) => { x: number; y: number };
  getContainer: () => { clientWidth: number; clientHeight: number };
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
}

export function inPicture(map: Looking, storm: LatLon): boolean {
  const { x, y } = map.project([storm.lon, storm.lat]);
  const { clientWidth, clientHeight } = map.getContainer();
  const { lat, lng } = map.getCenter();
  return x >= 0 && y >= 0 && x <= clientWidth && y <= clientHeight && map.getZoom() >= SEEN.zoom && haversineKm({ lat, lon: lng }, storm) <= SEEN.km;
}

/** The view from before, for a map that still tilts or one that's flat again. */
export const viewBack = <V extends { pitch: number; bearing: number }>(before: V, tilting: boolean): V => ({ ...before, pitch: tilting ? Math.min(before.pitch, MAX_PITCH) : 0, bearing: tilting ? before.bearing : 0 });

/** The source of the warnings on the map (map/layers/warnings-style; a test holds the two together). Its file is in Radar's start, and sharing it with this one would make that bigger. */
export const WARNINGS = "warnings";
