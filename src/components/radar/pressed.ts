import type { Map as MlMap } from "maplibre-gl";
import type { WeatherAlert } from "@/lib/api/types";
import { distanceToEdgeKm, geometryContains, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { mayBeWithin } from "@/lib/geo-box";
import { placeAt, type FlatCamera, type Seen, type Spot } from "@/lib/map/flat-camera";
import type { StormMark } from "@/lib/map-marks";
import type { TvsDetection } from "@/lib/tvs-marks";
import { tvsOnMap } from "../map/layers/tvs-on-map";
import { warningFeatures } from "../map/layers/warnings-style";

/** Round the earth on the equator, km. */
const AROUND_KM = 40_075;
/** A finger beside a warning's line means it: as far as on the map (layers/use-layer-click). */
const NEAR_PX = 14;
/** A rotation's triangle, from its middle. */
const TRIANGLE_PX = 16;

/**
 * The warnings a press on the picture before the map means, as the map itself would answer (layers/use-layer-click,
 * warnings-layer): all it lies in, the topmost first, or else the storm warning whose line is nearest.
 */
export function pressedWarnings(alerts: WeatherAlert[], on: Seen, at: Spot): string[] {
  const p = placeAt(on, at);
  const reach = (NEAR_PX * AROUND_KM * Math.cos((p.lat * Math.PI) / 180)) / (512 * 2 ** on.getZoom());
  const inside: { id: string; rank: number }[] = [];
  let [beside, least] = [null as string | null, reach];
  for (const { geometry, properties } of warningFeatures(alerts).features) {
    const { id, look, order: rank } = properties as { id: string; look: string; order: number };
    // An area's other parts, with names of their own (lib/zones/draw): its outline takes the taps, as on the map.
    if (look === "wash" || look === "edge") continue;
    const g = geometry as PolygonalGeometry;
    if (!mayBeWithin(g, p, reach)) continue;
    if (geometryContains(g, p)) {
      inside.unshift({ id, rank }); // drawn last lies on top
    } else if (look === "storm") {
      const km = distanceToEdgeKm(g, p);
      if (km <= least) [beside, least] = [id, km];
    }
  }
  if (inside.length) return inside.sort((a, b) => b.rank - a.rank).map((a) => a.id);
  return beside ? [beside] : [];
}

/** The storm whose rotation triangle is pressed: they lie over the warnings. */
export function pressedRotation(o: { detections: readonly TvsDetection[]; marks: readonly StormMark[]; place: LatLon }, on: MlMap | FlatCamera, at: Spot): string | null {
  let [id, least] = [null as string | null, TRIANGLE_PX];
  for (const s of tvsOnMap(on as MlMap, o)) {
    const px = Math.hypot(s.at.x + s.off.x - at.x, s.at.y + s.off.y - at.y);
    if (px <= least) [id, least] = [s.id, px];
  }
  return id;
}
