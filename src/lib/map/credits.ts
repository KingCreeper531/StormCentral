import type { Map as MlMap } from "maplibre-gl";

/** MapLibre's line of credits in plain words, one for each. */
export const splitCredits = (line: string): string[] => line.split(" | ").map((s) => s.trim()).filter(Boolean);

/** In a small picture a long credit takes the room of a storm: the living map's (layers/living-layer) in short. */
export const shortCredits = (credits: readonly string[]) => credits.map((c) => (c.startsWith("Living map:") ? "Living map: NOAA, NASA, Mapzen" : c));

/** Who is to be named for what is on this map now: MapLibre's own list, the same one the map shows. */
export async function creditsOnMap(map: MlMap): Promise<string[]> {
  const { AttributionControl } = await import("maplibre-gl");
  const control = new AttributionControl({ compact: false });
  const box = control.onAdd(map);
  const line = box.querySelector(".maplibregl-ctrl-attrib-inner")?.textContent ?? "";
  control.onRemove();
  return splitCredits(line);
}
