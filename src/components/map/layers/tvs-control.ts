import type { GeoJSONSource, LayerSpecification, Map as MlMap } from "maplibre-gl";
import type { Feature } from "geojson";
import type { LatLon } from "@/lib/geo";
import type { MapLook, MarkColors } from "@/lib/map-mark-colors";
import type { StormMark } from "@/lib/map-marks";
import { groupCount } from "@/lib/map-reports";
import type { TvsDetection } from "@/lib/tvs-marks";
import { mapAlive, SLOTS } from "../map-context";
import { ensureTvs, tvsIcon, tvsWordIcon } from "./mark-images";
import { tvsOnMap } from "./tvs-on-map";
import { TVS_SRC, tvsKind, tvsMarkLayers, tvsWordLayer, type Side } from "./tvs-style";

export interface TvsInput {
  detections: readonly TvsDetection[];
  /** Our own arrows: their storm's detection is the one on top, and its word keeps off the arrow. */
  marks: readonly StormMark[];
  place: LatLon | null;
  /** Tornado debris right there: its sign is the more serious one, and the triangle leaves it its room. */
  debris?: readonly LatLon[];
  selectedId: string | null;
  colors: MarkColors;
  look: MapLook;
}

/** Which side of its triangle a storm's arrow leaves on: the word stands on another one. */
function arrowSide(headingDeg: number): Side {
  const h = ((headingDeg % 360) + 360) % 360;
  return h > 60 && h < 120 ? "right" : h > 240 && h < 300 ? "left" : h >= 120 && h <= 240 ? "below" : "above";
}

const LAYERS: readonly [LayerSpecification, string][] = [
  // Under the reports, so it gives way to their signs.
  [tvsWordLayer(), SLOTS.cells],
  ...tvsMarkLayers().map((l): [LayerSpecification, string] => [l, SLOTS.tvs]),
];

/**
 * The rotation triangles as map layers, on top of everything the map draws and at every zoom. Which ones share a
 * triangle, and which step off the place's marker, is worked out again whenever the map comes to rest or the data
 * changes, never while it moves. React hands it the data and takes it down (tvs-layer).
 */
export class TvsControl {
  private input: TvsInput | null = null;
  private frame = 0;
  private drawn = "";

  constructor(private readonly map: MlMap) {
    map.addSource(TVS_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    for (const [layer, before] of LAYERS) map.addLayer(layer, before);
    map.on("moveend", this.schedule);
    map.on("resize", this.schedule);
    document.fonts?.addEventListener("loadingdone", this.schedule);
  }

  update(input: TvsInput) {
    this.input = input;
    // The frame that's coming draws this too: put off by every piece of new data, a busy map would never get there.
    if (!this.frame) this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    document.fonts?.removeEventListener("loadingdone", this.schedule);
    if (!mapAlive(this.map)) return;
    this.map.off("moveend", this.schedule);
    this.map.off("resize", this.schedule);
    for (const [{ id }] of LAYERS) if (this.map.getLayer(id)) this.map.removeLayer(id);
    if (this.map.getSource(TVS_SRC)) this.map.removeSource(TVS_SRC);
  }

  /** After the place's name has found its spot, which it does when the map comes to rest too. */
  private readonly schedule = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.draw);
  };

  private readonly draw = () => {
    this.frame = 0;
    const { map, input } = this;
    if (!input || !mapAlive(map)) return;
    const byId = new Map(input.detections.map((d) => [d.id, d]));
    const list = tvsOnMap(map, input);
    ensureTvs(map, list.map((s) => ({ tvs: s.tvs, count: groupCount(s.ids.length), side: s.badge })), input.look, input.colors);
    const features = list.map((s, i): Feature => {
      const at = byId.get(s.id)!;
      const arrow = input.marks.find((m) => m.cell === s.id);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [at.lon, at.lat] },
        properties: {
          kind: input.selectedId && s.ids.includes(input.selectedId) ? "selected" : "",
          ids: JSON.stringify(s.ids),
          icon: tvsIcon(s.tvs, groupCount(s.ids.length), s.badge),
          off: [Math.round(s.off.x * 2) / 2, Math.round(s.off.y * 2) / 2],
          z: list.length - i,
          // Pushed aside, it's right against the place's marker: no room for a word.
          ...(!s.off.x && !s.off.y && { more: s.ids.length > 1, word: tvsWordIcon(s.tvs), arrow: arrow ? arrowSide(arrow.headingDeg) : "" }),
        },
      };
    });
    const drawn = JSON.stringify(features);
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    (map.getSource(TVS_SRC) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
    map.setFilter("tvs-selected", tvsKind("selected"));
  };
}
