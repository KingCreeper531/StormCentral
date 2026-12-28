"use client";

import type { FeatureCollection } from "geojson";
import type { MapLayerMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useT } from "@/lib/i18n/use-t";
import type { TdsMark } from "@/lib/pro/nexrad/derive";
import { frameAt, syncTime } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { mapAlive, SLOTS, useMapContext } from "../map/map-context";
import { DEBRIS } from "../map/layers/tvs-on-map";
import { useGeoJsonLayers } from "../map/layers/use-geojson-source";
import { useLayerClick } from "../map/layers/use-layer-click";
import { usePro } from "./pro-context";

const SRC = "pro-tds";
const LAYER = "pro-tds-icon";
const ICON = "pro-tds-diamond";
const REACH = DEBRIS.r;

/**
 * A white diamond with a dark line, and a thin white one around that for a dark map: nothing like the pink triangle of
 * a detected rotation (map/layers/tvs-layer), which only says that the radar saw the storm turn. Drawn at 3×.
 */
function diamond(): ImageData | null {
  const ratio = 3;
  const size = 2 * REACH * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.scale(ratio, ratio);
  g.translate(REACH, REACH);
  for (const [r, color] of [[REACH, "#ffffff"], [REACH - 1.6, "#10141f"], [REACH - 5.2, "#ffffff"]] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -r);
    g.lineTo(r, 0);
    g.lineTo(0, r);
    g.lineTo(-r, 0);
    g.closePath();
    g.fill();
  }
  return g.getImageData(0, 0, size, size);
}

/**
 * Debris signatures (lib/pro/nexrad/tds.ts) of the frame on screen: a
 * diamond marked DEBRIS at each one's centroid, on top of everything, and a
 * card with its highest PTDS, area, rotation and the tilts it shows on when
 * the pointer is on it.
 */
export function TdsLayer({ frames, marks }: { frames: readonly RadarFrame[]; marks: ReadonlyMap<number, TdsMark[]> }) {
  const t = useT();
  const f = useFormat();
  const { map } = useMapContext();
  const { sync } = usePro();
  const [shown, setShown] = useState<TdsMark[]>([]);
  const [card, setCard] = useState<{ mark: TdsMark; x: number; y: number } | null>(null);

  // The marks of the frame the loop is on (stepping only re-renders when they change).
  useEffect(() => {
    const times = frames.map((x) => x.time);
    const apply = () => {
      const i = frameAt(times, syncTime(sync.getState()));
      const next = (i >= 0 && marks.get(times[i]!)) || [];
      setShown((prev) => (prev === next || (!prev.length && !next.length) ? prev : next));
    };
    apply();
    return sync.subscribe((s, prev) => {
      if (s.index !== prev.index || s.timeline !== prev.timeline) apply();
    });
  }, [frames, marks, sync]);

  useEffect(() => {
    if (!mapAlive(map) || map.hasImage(ICON)) return;
    const img = diamond();
    if (img) map.addImage(ICON, img, { pixelRatio: 3 });
  }, [map]);

  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: shown.map((m, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { i, label: t("DEBRIS") } })),
    }),
    [shown, t],
  );
  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      {
        id: LAYER,
        type: "symbol",
        source: SRC,
        layout: {
          "icon-image": ICON,
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["get", "label"],
          "text-font": font,
          "text-size": 11,
          "text-offset": [0, 1.25],
          "text-anchor": "top",
          "text-allow-overlap": true,
        },
        paint: { "text-color": "#ffffff", "text-halo-color": "#000000", "text-halo-width": 1.5 },
      },
    ],
    SLOTS.debris,
  );

  // The card: on hover, or on a tap.
  const open = useCallback(
    (e: MapLayerMouseEvent) => {
      const i = e.features?.[0]?.properties?.i;
      const mark = typeof i === "number" ? shown[i] : undefined;
      if (!map || !mark) return;
      const p = map.project([mark.lon, mark.lat]);
      setCard({ mark, x: p.x, y: p.y });
      map.getCanvas().style.cursor = "pointer";
    },
    [map, shown],
  );
  useLayerClick([LAYER], open);
  useEffect(() => {
    if (!map) return;
    const close = () => {
      setCard(null);
      map.getCanvas().style.cursor = "";
    };
    map.on("mouseenter", LAYER, open);
    map.on("mouseleave", LAYER, close);
    map.on("move", close);
    return () => {
      if (!mapAlive(map)) return;
      map.off("mouseenter", LAYER, open);
      map.off("mouseleave", LAYER, close);
      map.off("move", close);
    };
  }, [map, open]);

  if (!card) return null;
  const m = card.mark;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-52 -translate-x-1/2 rounded-[var(--radius-control)] border border-line bg-surface-1/95 p-2 text-[11px] text-ink-2 shadow-xl backdrop-blur-sm"
      style={{ left: card.x, top: card.y + 22 }}
    >
      <div className="mb-1 font-semibold text-ink">{t("Tornado debris signature")}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono tabular-nums">
        <dt className="font-sans text-ink-2">{t("Max PTDS")}</dt>
        <dd>{Math.round(m.maxPtds)} %</dd>
        <dt className="font-sans text-ink-2">{t("Area")}</dt>
        <dd>{f.units.distance === "mi" ? `${(m.areaKm2 * 0.386102).toFixed(2)}\u00a0mi²` : `${m.areaKm2.toFixed(2)}\u00a0km²`}</dd>
        <dt className="font-sans text-ink-2">NROT</dt>
        <dd>{m.nrot.toFixed(1)}</dd>
        <dt className="font-sans text-ink-2">{t("Tilts")}</dt>
        <dd>{m.tilts.map((a) => `${a.toFixed(1)}°`).join(", ")}</dd>
      </dl>
      <p className="mt-1 text-[10px] text-ink-2">{t("Debris in the air: a tornado has done damage here. It doesn't prove one is on the ground now.")}</p>
    </div>
  );
}
