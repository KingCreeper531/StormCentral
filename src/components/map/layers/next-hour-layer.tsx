"use client";

import type { ExpressionSpecification } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useForecast } from "@/hooks/queries";
import type { BBox, LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { around, edgesFor, NO_EDGES, reaches, CIRCLE_PX, type EdgeKind } from "@/lib/next-hour/edges";
import { maySnow } from "@/lib/next-hour/words";
import type { NextHourKind } from "@/lib/next-hour/next-hour";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";

const SRC = "next-hour";
const STRIPES = "next-hour-stripes";
/** Dots for likely, thick dashes for very likely: never solid, as an official warning's edge is. */
const EDGES = { likely: { width: 3.5, dash: [0.01, 2.1], cap: "round", tint: 0.16 }, very: { width: 4.5, dash: [2, 0.8], cap: "butt", tint: 0.3 } } as const;

/** Where no radar looks: a wide, faint hatching. */
function stripes(ink: string): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  for (const x of [-24, 0, 24]) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x + 24, 0);
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, 24, 24);
}

const only = (kind: EdgeKind): ExpressionSpecification => ["all", ["==", ["get", "kind"], kind], ["!=", ["geometry-type"], "Point"]];

/**
 * The chance of rain or storms within the next hour as edges over the radar, whose colours stay as they are: a line
 * of dots around "likely", thick dashes around "very likely", a tinted band on their inner side, and the words inside. Under every
 * warning. "Maybe" has no line: the sentence for the place says it.
 */
export function NextHourLayer({ cells, kind, view, shown, avoid, now }: { cells: Uint8Array; kind: NextHourKind; view: BBox | null; /** Not over a picture of the past. */ shown: boolean; /** Marks that no word should lie on. */ avoid: readonly LatLon[]; now: number }) {
  const { map, dark, satellite } = useMapContext();
  const t = useT();
  const temp = useForecast().data?.current.temp;
  const cold = maySnow(temp, now);
  // `kind` counts when it's made: its parent makes a new one for the other (key).
  // A move can go past what was drawn before it ends, and a missing line would look like "not likely".
  const [moved, setMoved] = useState<{ from: BBox | null; to: BBox } | null>(null);
  const drawn = useMemo(() => (moved && moved.from === view ? moved.to : view) && around((moved && moved.from === view ? moved.to : view)!), [moved, view]);
  useEffect(() => {
    if (!mapAlive(map) || !drawn) return;
    const onMove = () => {
      const b = map.getBounds();
      const to = { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
      if (!reaches(drawn, to)) setMoved({ from: view, to });
    };
    map.on("move", onMove);
    return () => void map.off("move", onMove);
  }, [map, drawn, view]);

  const ink = dark || satellite ? "#f4f6fb" : "#1b2230";
  const halo = dark || satellite ? "#05070c" : "#ffffff";
  const edges = useMemo(() => (shown && drawn ? edgesFor(cells, kind, drawn, map?.getContainer().clientWidth, avoid) : NO_EDGES), [map, cells, kind, drawn, shown, avoid]);
  const data = useMemo(() => {
    const words: Partial<Record<EdgeKind | "dry" | "lone", string>> = cold
        ? kind === "rain" ? { likely: t("Rain or snow likely"), very: t("Rain or snow very likely") } : { likely: t("Heavy rain or snow likely"), very: t("Heavy rain or snow very likely") }
        : kind === "rain" ? { likely: t("Rain likely"), very: t("Rain very likely") } : { likely: t("Storms likely"), very: t("Storms very likely") };
    return { ...edges, features: edges.features.map((f) => ({ ...f, properties: { ...f.properties, word: f.properties.kind === "dry" ? t("Less likely") : (words[f.properties.kind] ?? ""), ink, halo } })) };
  }, [edges, kind, cold, t, ink, halo]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const image = stripes(ink);
    if (!image) return;
    if (map.hasImage(STRIPES)) map.updateImage(STRIPES, image);
    else map.addImage(STRIPES, image, { pixelRatio: 2 });
  }, [map, ink]);

  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      { id: "next-hour-unknown", type: "fill", source: SRC, filter: only("unknown"), paint: { "fill-pattern": STRIPES } },
      ...(["likely", "very"] as const).flatMap((k) => {
        const { width, dash, cap, tint } = EDGES[k];
        return [
          // A plain band on the inner side tells which one is meant.
          { id: `next-hour-tint-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": 10, "line-offset": 7, "line-opacity": tint } },
          { id: `next-hour-halo-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "halo"] as ExpressionSpecification, "line-width": width + 3, ...(k === "likely" && { "line-dasharray": [0.01, (dash[1] * width) / (width + 3)] }) } },
          { id: `next-hour-line-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": width, "line-dasharray": [...dash] } },
        ];
      }),
      ...([[5, "halo"], [2, "ink"]] as const).map(([width, color]) => ({
        id: `next-hour-lone-${color}`,
        type: "circle" as const,
        source: SRC,
        filter: ["==", ["get", "kind"], "lone"] as ExpressionSpecification,
        paint: { "circle-radius": CIRCLE_PX / 2, "circle-color": "transparent", "circle-stroke-color": ["get", color] as ExpressionSpecification, "circle-stroke-width": width },
      })),
      {
        id: "next-hour-words",
        type: "symbol",
        source: SRC,
        filter: ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "kind"], "lone"]],
        layout: { "text-field": ["get", "word"], "text-font": font, "text-size": 15, "text-max-width": 7, "text-padding": 6, "text-variable-anchor": kind === "rain" ? ["center", "top", "bottom", "left", "right"] : ["bottom", "top", "left", "right"], "text-radial-offset": kind === "rain" ? 0.8 : 1.3 },
        paint: { "text-color": ["get", "ink"], "text-halo-color": ["get", "halo"], "text-halo-width": 2.2 },
      },
    ],
    SLOTS.streets,
  );
  return null;
}
