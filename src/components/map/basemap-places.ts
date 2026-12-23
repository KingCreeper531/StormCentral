import type { Map as MlMap, VectorSourceSpecification } from "maplibre-gl";
import type { PathPlace } from "@/lib/storm-path";

const SIZE: Record<string, number> = { city: 0, town: 1, village: 2 };

/** The basemap's own vector tiles, by their name in the map's style. */
export function basemapSource(map: MlMap): [id: string, source: VectorSourceSpecification] | undefined {
  return Object.entries(map.getStyle()?.sources ?? {}).find((s): s is [string, VectorSourceSpecification] => s[1].type === "vector");
}

/**
 * The basemap's towns in the tiles on screen: the towns a path can name, with no data of our own. Both tile
 * schemas: Protomaps (CARTO's now: "places", kind locality, kind_detail city/town/village) and OpenMapTiles
 * (MapTiler: "place", class city/town/village).
 */
export function basemapPlaces(map: MlMap, source = basemapSource(map)?.[0]): PathPlace[] {
  if (!source || !map.getSource(source)) return [];
  const seen = new Set<string>();
  const out: PathPlace[] = [];
  const features = [
    ...map.querySourceFeatures(source, { sourceLayer: "places" }).filter((f) => f.properties?.kind === "locality").map((f) => [f, f.properties?.kind_detail] as const),
    ...map.querySourceFeatures(source, { sourceLayer: "place" }).map((f) => [f, f.properties?.class] as const),
  ];
  for (const [f, detail] of features) {
    const p = f.properties ?? {};
    const size = SIZE[String(detail)];
    const name = String(p["name:en"] || p.name_en || p["name:latin"] || p.name || "");
    if (size == null || !name || f.geometry.type !== "Point") continue;
    const [lon, lat] = f.geometry.coordinates as [number, number];
    // The same town comes from every tile it sits near.
    const key = `${name}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, size, lat, lon });
  }
  return out;
}
