import type { FilterSpecification, LineLayerSpecification, Map as MlMap } from "maplibre-gl";
import { lineTimes, WARNINGS, wider } from "../../radar/storm-3d-rules";
import { SLOTS } from "../map-context";

const OVER = "-over-storm";
const WIDTHS = ["line-width", "line-gap-width", "line-offset"] as const;
type Wide = Partial<Record<(typeof WIDTHS)[number], number>>;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The warnings' outlines once more, over the storm in 3D (the layer `storm`): it never covers an official warning. As wide
 * as they'd be seen from above, or in this low view their far edges would be thin dashes. Called whenever the map's
 * style has changed, so the copies always are what the warnings' own layers are: gone when those are, back when those
 * are, and around the warning that's open now.
 */
export function warningsOver(map: MlMap, storm: string) {
  if (!map.getLayer(storm)) return;
  const all = map.getLayersOrder();
  const own = all.filter((id) => {
    const l = map.getLayer(id);
    return l?.type === "line" && l.source === WARNINGS && !id.endsWith(OVER);
  });
  // Any missing or left over: all anew, as their order counts.
  if (!same(all.filter((id) => id.endsWith(OVER)), own.map((id) => id + OVER))) {
    withoutWarningsOver(map);
    const specs = new Map(map.getStyle().layers.map((l) => [l.id, l]));
    for (const id of own) map.addLayer({ ...(specs.get(id) as LineLayerSpecification), id: id + OVER }, SLOTS.tracks);
  }
  const times = lineTimes(map.getPitch());
  for (const id of own) {
    const filter = map.getFilter(id) as FilterSpecification | undefined;
    if (!same(map.getFilter(id + OVER), filter)) map.setFilter(id + OVER, filter);
    // All of a line grows alike, so that a double one stays two.
    for (const [k, v] of Object.entries(widths(map, id, times))) if (!same(map.getPaintProperty(id + OVER, k as "line-width"), v)) map.setPaintProperty(id + OVER, k as "line-width", v);
  }
}

const widths = (map: MlMap, id: string, times: number): Wide =>
  Object.fromEntries(WIDTHS.map((k) => [k, map.getPaintProperty(id, k)] as const).flatMap(([k, was]) => (k === "line-width" || was != null ? [[k, wider(was, times)]] : [])));

export function withoutWarningsOver(map: MlMap) {
  for (const id of map.getLayersOrder()) if (id.endsWith(OVER)) map.removeLayer(id);
}
