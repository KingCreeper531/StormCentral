"use client";

import type { ExpressionSpecification } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useForecast } from "@/hooks/queries";
import type { BBox } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { around, edgesFor, NO_EDGES, reaches, type EdgeKind } from "@/lib/next-hour/edges";
import type { NextHourKind } from "@/lib/next-hour/next-hour";
import { precipKind } from "@/lib/weather/rain-outlook";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import { useGeoJsonLayers } from "./use-geojson-source";

const SRC = "next-hour";
const STRIPES = "next-hour-stripes";
/** Dots for likely, thick dashes for very likely: never solid, as an official warning's edge is. */
const EDGES = { likely: { width: 3.5, dash: [0.01, 2.1], cap: "round", glow: 0.25 }, very: { width: 4.5, dash: [2, 0.8], cap: "butt", glow: 0.55 } } as const;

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
 * of dots around "likely", thick dashes around "very likely", a glow on their inner side, and the words inside. Under every
 * warning. "Maybe" has no line: the sentence for the place says it.
 */
export function NextHourLayer({ cells, kind, view, shown }: { cells: Uint8Array; kind: NextHourKind; view: BBox | null; /** Not over a picture of the past. */ shown: boolean }) {
  const { map, dark, satellite } = useMapContext();
  const t = useT();
  const cold = precipKind(useForecast().data?.current.temp) !== "rain";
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
  const edges = useMemo(() => (shown && drawn ? edgesFor(cells, kind, drawn) : NO_EDGES), [cells, kind, drawn, shown]);
  const data = useMemo(() => {
    const words: Partial<Record<EdgeKind, string>> = cold
        ? kind === "rain" ? { likely: t("Rain or snow likely"), very: t("Rain or snow very likely") } : { likely: t("Heavy rain or snow likely"), very: t("Heavy rain or snow very likely") }
        : kind === "rain" ? { likely: t("Rain likely"), very: t("Rain very likely") } : { likely: t("Storms likely"), very: t("Storms very likely") };
    return { ...edges, features: edges.features.map((f) => ({ ...f, properties: { ...f.properties, word: words[f.properties.kind] ?? "", ink, halo } })) };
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
        const { width, dash, cap, glow } = EDGES[k];
        return [
          // To the inner side, so it's clear which one is meant.
          { id: `next-hour-glow-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": 16, "line-offset": 9, "line-blur": 9, "line-opacity": glow } },
          { id: `next-hour-halo-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "halo"] as ExpressionSpecification, "line-width": width + 2.5, "line-opacity": 0.75, ...(k === "likely" && { "line-dasharray": [0.01, (dash[1] * width) / (width + 2.5)] }) } },
          { id: `next-hour-line-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": width, "line-dasharray": [...dash] } },
        ];
      }),
      {
        id: "next-hour-words",
        type: "symbol",
        source: SRC,
        filter: ["==", ["geometry-type"], "Point"],
        layout: { "text-field": ["get", "word"], "text-font": font, "text-size": 15, "text-max-width": 7, "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": ["get", "ink"], "text-halo-color": ["get", "halo"], "text-halo-width": 2.2 },
      },
    ],
    SLOTS.streets,
  );
  return null;
}
