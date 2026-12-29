"use client";

import type { Feature, FeatureCollection } from "geojson";
import type { ExpressionSpecification } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import type { CellLevel } from "@/lib/feeds/cell-track";
import { cellSeverity, cellTrack } from "@/lib/feeds/cell-path";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { useT } from "@/lib/i18n/use-t";
import { TVS_PINK } from "@/lib/tvs-marks";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useLayerClick } from "./use-layer-click";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useLayersFaint, useLayersShown, type Strength } from "./use-layers-shown";

const SRC = "storm-cells";
const WORDS = "storm-cells-words";

/**
 * Cell colours by `cellSeverity`: TVS magenta (distinct from the red tornado
 * warning polygons it sits inside), mesocyclone orange, severe hail yellow,
 * weak signals pale grey, ordinary cells dark grey.
 */
export const CELL_COLORS: Record<CellLevel, string> = { 4: TVS_PINK, 3: "#ff9f0a", 2: "#ffd60a", 1: "#c7c7cc", 0: "#8e8e93" };
/** English labels (the translation keys): show them with `t(CELL_LEVEL_LABEL[level])`. */
export const CELL_LEVEL_LABEL: Record<CellLevel, string> = { 4: "Radar-detected rotation", 3: "Rotating storm", 2: "Severe hail likely", 1: "Hail or weak rotation", 0: "Storm cell" };

const LEVEL = ["get", "level"] as unknown as ExpressionSpecification;
const TRACK_LAYERS = ["cell-track", "cell-tick"];
const DOTS: readonly Strength[] = [["cell-dot", "circle-opacity", ["get", "shown"]], ["cell-dot", "circle-stroke-opacity", ["get", "shown"]], ["cell-label", "text-opacity", 1], ["cell-word", "text-opacity", 1]];
const IS_TRACK: ExpressionSpecification = ["==", ["get", "kind"], "track"];
const IS_CELL: ExpressionSpecification = ["==", ["get", "kind"], "cell"];
/** Ordinary cells only appear once zoomed in; anything with a signal shows at all zooms. */
const VISIBLE: ExpressionSpecification = ["any", [">=", LEVEL, 1], [">=", ["zoom"], 7]];

function cellLabel(c: StormCell, level: CellLevel): string {
  if (c.tvs) return c.tvs;
  if (level === 3) return "";
  if (c.maxHailIn != null && c.maxHailIn >= 0.75) return `${c.maxHailIn.toFixed(c.maxHailIn < 1 ? 2 : 1)}″`;
  return "";
}

/**
 * NEXRAD storm cells (SCIT): a dot per cell coloured by its strongest
 * signature, with the radar's forecast track (15–60 min) as a dashed line and
 * ticks. Tracks only show for cells with a signal, to keep busy days legible.
 *
 * `arrows`: the cells our own arrows show already (StormMarksLayer). One storm has one mark: theirs is only drawn
 * while it's selected, and can still be pressed. `triangles`: the ones with a radar-detected rotation have their
 * triangle (TvsLayer) in place of the dot, and keep only their track here.
 */
export function StormCellsLayer({ cells, selectedId, onSelect, arrows, triangles = false, later = false }: { cells: readonly StormCell[]; selectedId: string | null; onSelect: (id: string) => void; arrows?: ReadonlySet<string>; triangles?: boolean; /** Over an hour that's still to come: the tracks are put away, and the dots are faint, also those an arrow stood for. */ later?: boolean }) {
  const t = useT();
  const data = useMemo<FeatureCollection>(() => {
    const features: Feature[] = [];
    for (const c of cells) {
      const level = cellSeverity(c);
      const color = CELL_COLORS[level];
      const quiet = c.id !== selectedId && !!arrows?.has(c.id);
      const track = !quiet && (level >= 1 || c.id === selectedId) ? cellTrack(c) : [];
      if (track.length) {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: [[c.lon, c.lat], ...track.map((p) => [p.lon, p.lat])] },
          properties: { kind: "track", id: c.id, level, color },
        });
        for (const p of track) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { kind: "tick", id: c.id, level, color } });
      }
      if (triangles && c.tvs) continue;
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: { kind: "cell", id: c.id, level, color, label: quiet ? "" : cellLabel(c, level), shown: quiet ? 0 : 1 },
      });
    }
    // Strongest on top.
    features.sort((a, b) => (a.properties?.level as number) - (b.properties?.level as number));
    return { type: "FeatureCollection", features };
  }, [cells, selectedId, arrows, triangles]);

  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      {
        id: "cell-track",
        type: "line",
        source: SRC,
        filter: ["all", IS_TRACK, VISIBLE],
        layout: { "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 1.5, "line-dasharray": [2, 2], "line-opacity": 0.85 },
      },
      {
        id: "cell-tick",
        type: "circle",
        source: SRC,
        filter: ["all", ["==", ["get", "kind"], "tick"], VISIBLE],
        paint: { "circle-radius": 2, "circle-color": ["get", "color"], "circle-stroke-color": "#000000", "circle-stroke-width": 0.5 },
      },
      {
        id: "cell-dot",
        type: "circle",
        source: SRC,
        filter: ["all", IS_CELL, VISIBLE],
        paint: {
          "circle-radius": ["interpolate", ["linear"], LEVEL, 0, 3.5, 4, 7],
          "circle-color": ["get", "color"],
          "circle-opacity": ["get", "shown"],
          "circle-stroke-color": "#000000",
          "circle-stroke-width": 1.25,
          "circle-stroke-opacity": ["get", "shown"],
        },
      },
      {
        id: "cell-selected",
        type: "circle",
        source: SRC,
        filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 11, "circle-opacity": 0, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
      },
      {
        id: "cell-label",
        type: "symbol",
        source: SRC,
        minzoom: 6,
        filter: ["all", IS_CELL, ["!=", ["get", "label"], ""]],
        layout: { "text-field": ["get", "label"], "text-font": font, "text-size": 10, "text-anchor": "left", "text-offset": [0.9, 0] },
        paint: { "text-color": ["get", "color"], "text-halo-color": "#000000", "text-halo-width": 1.2 },
      },
    ],
    SLOTS.cells,
  );
  // A whole word needs room: it's laid out after the towns' names, and goes where there is none left. The dot stays.
  const words = useMemo<FeatureCollection>(() => ({ type: "FeatureCollection", features: data.features.filter((f) => f.properties?.kind === "cell" && f.properties.level === 3 && f.properties.shown === 1) }), [data]);
  const rotating = t("Rotating");
  const { map, dark, satellite } = useMapContext();
  // The dot's orange can't be read on a light map: there the word is a dark one.
  const [ink, halo] = dark || satellite ? [CELL_COLORS[3], "#000000"] : ["#8a3f00", "#ffffff"];
  useGeoJsonLayers(
    WORDS,
    words,
    (font) => [
      {
        id: "cell-word",
        type: "symbol",
        source: WORDS,
        minzoom: 6,
        layout: { "text-field": rotating, "text-font": font, "text-size": 12, "text-anchor": "left", "text-offset": [0.9, 0] },
        paint: { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.4 },
      },
    ],
    SLOTS.words,
  );
  useLayersShown(TRACK_LAYERS, !later);
  useLayersFaint(DOTS, later);

  useEffect(() => {
    if (!mapAlive(map) || !map.getLayer("cell-word")) return;
    map.setLayoutProperty("cell-word", "text-field", rotating);
    map.setPaintProperty("cell-word", "text-color", ink);
    map.setPaintProperty("cell-word", "text-halo-color", halo);
  }, [map, rotating, ink, halo]);
  useEffect(() => {
    if (mapAlive(map) && map.getLayer("cell-selected")) map.setFilter("cell-selected", ["all", IS_CELL, ["==", ["get", "id"], selectedId ?? ""]]);
  }, [map, selectedId]);

  useLayerClick(["cell-dot"], (e) => {
    const id = e.features?.[0]?.properties?.id;
    if (typeof id === "string") onSelect(id);
  });
  return null;
}
