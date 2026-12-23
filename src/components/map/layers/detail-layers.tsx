"use client";

import type { AddLayerObject, GeoJSONSource, SymbolLayerSpecification } from "maplibre-gl";
import { useEffect } from "react";
import { detail } from "@/lib/detail/flags";
import { floodSource } from "@/lib/detail/flood";
import { linesOver } from "@/lib/detail/own-style";
import { area, type Kind } from "@/lib/detail/places";
import { useAppStore } from "@/store/app-store";
import { basemapSource } from "../basemap-places";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

/** Outline drawings (Lucide), for the map's own places: no plate behind them, so they can't be taken for a report or a storm. */
const GLYPH: Record<string, { d: string[]; from: number }> = {
  h: { from: 10.5, d: ["M12 7v4", "M14 21v-3a2 2 0 0 0-4 0v3", "M14 9h-4", "M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16", "M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2h2"] },
  a: { from: 10.5, d: ["M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"] },
  s: { from: 12.4, d: ["M22 10v6", "M6 12.5V16a6 3 0 0 0 12 0v-3.5", "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"] },
  m: { from: 12.4, d: ["M18 19V9a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v8a2 2 0 0 0 2 2h2", "M2 9h3a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H2", "M22 17v1a1 1 0 0 1-1 1H10v-9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v9", "M6 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0"] },
  n: { from: 12.4, d: ["M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3", "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z", "M5 18v2", "M19 18v2"] },
};
const PLACES = "detail-places";
const R = 2;

function icon(k: string, ink: string, halo: string): ImageData {
  const s = 24 * R;
  const g = Object.assign(document.createElement("canvas"), { width: s, height: s }).getContext("2d")!;
  const px = 17;
  g.scale(R, R);
  g.translate(12 - px / 2, 12 - px / 2);
  g.scale(px / 24, px / 24);
  g.lineCap = g.lineJoin = "round";
  for (const [color, w] of [[halo, 8], [ink, 2.7]] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    for (const d of GLYPH[k]!.d) g.stroke(new Path2D(d));
  }
  return g.getImageData(0, 0, s, s);
}

function shield(fill: string, edge: string): ImageData {
  const g = Object.assign(document.createElement("canvas"), { width: 40, height: 28 }).getContext("2d")!;
  g.scale(2, 2);
  g.beginPath();
  g.roundRect(0.75, 0.75, 18.5, 12.5, 3.5);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = edge;
  g.lineWidth = 1;
  g.stroke();
  return g.getImageData(0, 0, 40, 28);
}

export function DetailLayers() {
  const { map, dark, satellite, font, basemap } = useMapContext();
  const night = dark || satellite;

  // For the trial's pictures: straight to an old storm.
  useEffect(() => {
    const at = Number(localStorage.getItem("sc-archive"));
    if (at) useAppStore.getState().setArchiveAt(at);
  }, []);

  // Highway numbers' plates.
  useEffect(() => {
    if (!mapAlive(map) || !basemap.has("roadref")) return;
    const opts = { pixelRatio: 2, stretchX: [[10, 30]] as [number, number][], stretchY: [[10, 18]] as [number, number][], content: [6, 4, 34, 24] as [number, number, number, number] };
    if (!map.hasImage("own-shield-dark")) map.addImage("own-shield-dark", shield("#1b222d", "#4b5768"), opts);
    if (!map.hasImage("own-shield-light")) map.addImage("own-shield-light", shield("#ffffff", "#8d96a3"), opts);
    // Above the radar, but never on a warning's line.
    map.moveLayer("roadref", SLOTS.tropical);
  }, [map, basemap]);

  useEffect(() => {
    if (!mapAlive(map) || !detail("flood")) return;
    map.addSource("detail-flood", floodSource(satellite ? "photo" : dark ? "dark" : "light"));
    map.addLayer({ id: "detail-flood", type: "raster", source: "detail-flood", minzoom: 13, paint: { "raster-fade-duration": 0, "raster-opacity": 0.85 } }, SLOTS.tropical);
    return () => {
      if (!mapAlive(map)) return;
      map.removeLayer("detail-flood");
      map.removeSource("detail-flood");
    };
  }, [map, dark, satellite]);

  useEffect(() => {
    if (!mapAlive(map) || !detail("over")) return;
    const source = basemapSource(map)?.[0];
    if (!source) return;
    const layers = linesOver(source, map.getSource("own-detail") ? "own-detail" : source).filter((l) => !(satellite && l["source-layer"] === "buildings"));
    for (const l of layers) map.addLayer(l as unknown as AddLayerObject, SLOTS.tropical);
    return () => {
      if (mapAlive(map)) for (const l of layers) map.removeLayer(l.id as string);
    };
  }, [map, satellite]);

  useEffect(() => {
    if (!mapAlive(map) || !detail("places")) return;
    const ink = night ? "#ffffff" : "#1d2530";
    const halo = night ? "rgba(3,4,6,0.85)" : "rgba(255,255,255,0.92)";
    for (const k in GLYPH) if (!map.hasImage(`detail-${k}`)) map.addImage(`detail-${k}`, icon(k, ink, halo), { pixelRatio: R });
    map.addSource(PLACES, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Places: US government lists (HIFLD), copy by SeerAI, CC BY 4.0. People: 2020 Census" });
    const layers = Object.entries(GLYPH).map(([k, g]): SymbolLayerSpecification => ({
      id: `detail-place-${k}`,
      type: "symbol",
      source: PLACES,
      minzoom: g.from,
      filter: ["==", ["get", "k"], k],
      layout: {
        "icon-image": `detail-${k}`,
        "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.82, 15, 1],
        "icon-padding": 1,
        "text-field": ["step", ["zoom"], "", 14.2, ["get", "n"]],
        "text-font": font,
        "text-size": 11,
        "text-anchor": "top",
        "text-offset": [0, 0.85],
        "text-max-width": 9,
        "text-optional": true,
      },
      paint: { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.4 },
    }));
    for (const l of layers) map.addLayer(l, SLOTS.tropical);
    let alive = true;
    const have = new Set<string>();
    const features: GeoJSON.Feature[] = [];
    const load = async () => {
      if (map.getZoom() < 10.5) return;
      const b = map.getBounds();
      for (let la = Math.floor(b.getSouth()); la <= Math.floor(b.getNorth()); la++)
        for (let lo = Math.floor(b.getWest()); lo <= Math.floor(b.getEast()); lo++) {
          const key = `${la}_${lo}`;
          if (have.has(key)) continue;
          have.add(key);
          const a = await area(la, lo);
          if (!alive || !a || !mapAlive(map)) continue;
          for (const p of a.places) if (p.kind in GLYPH) features.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { k: p.kind satisfies Kind, n: tidy(p.name) } });
          (map.getSource(PLACES) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
        }
    };
    void load();
    map.on("moveend", load);
    return () => {
      alive = false;
      map.off("moveend", load);
      if (!mapAlive(map)) return;
      for (const l of layers) map.removeLayer(l.id);
      map.removeSource(PLACES);
      for (const k in GLYPH) if (map.hasImage(`detail-${k}`)) map.removeImage(`detail-${k}`);
    };
  }, [map, font, night]);

  return null;
}

/** The lists shout: "MOORE HS" as "Moore HS". */
const tidy = (n: string) => (n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Hs|Es|Ms|Jhs|Lp|Llc|Rv|Ii|Iii)\b/g, (x) => x.toUpperCase()) : n);
