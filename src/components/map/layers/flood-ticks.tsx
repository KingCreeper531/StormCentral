"use client";

import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import { useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { warningKind } from "@/lib/warning-advice";
import { useGeoJsonLayers } from "./use-geojson-source";
import { NEAR, warningFeatures } from "./warnings-style";

export const TICKS_SRC = "flood-ticks";

/** How long a tick is, how wide, and from one to the next, px. */
const [LONG, WIDE, EVERY] = [9, 3.2, 13];
/** An emergency's are longer, like its line is wider. */
const byZoom = (px: (zoom: number, more: number) => number) =>
  ["interpolate", ["linear"], ["zoom"], ...[NEAR, 8].flatMap((z) => [z, ["case", ["==", ["get", "emergency"], 1], px(z, 1.35), px(z, 1)]])] as unknown as ExpressionSpecification;
const long = (zoom: number, more: number) => LONG * (zoom < 8 ? 0.85 : 1) * more;
/** The middle of the ticks lies this far inside the outline: they begin under its line (warnings-style: `width`). */
const inside = (zoom: number, more: number) => ((more > 1 ? 3.2 : 2) + (1.6 * (zoom - 5)) / 3 + long(zoom, more)) / 2 - 0.5;

/**
 * Ticks along the inside of an outline: a line beside it, as wide as they are long, with short dashes (the map's shapes
 * all go round the same way, so "right" is inside). `edge`: how much shows around them. Both lines have the same middle:
 * the map moves the dashes at each corner by the line's offset.
 */
const ticks = (id: string, edge: number, color: ExpressionSpecification): LayerSpecification => {
  const wider = (LONG + 2 * edge) / LONG;
  // Dashes are in widths of their line.
  const [tick, step] = [(WIDE + 2 * edge) / LONG / wider, EVERY / LONG / wider];
  return {
    id,
    type: "line",
    source: TICKS_SRC,
    minzoom: NEAR,
    layout: { "line-sort-key": ["get", "order"] },
    paint: { "line-color": color, "line-width": byZoom((z, more) => long(z, more) * wider), "line-offset": byZoom(inside), "line-dasharray": [tick / 2, step - tick, tick / 2] },
  };
};
export const tickLayers = (): LayerSpecification[] => [ticks("flood-ticks-casing", 1.5, ["get", "casing"]), ticks("flood-ticks", 0, ["get", "color"])];

/** The flash flood warnings with an outline of their own, as the map's lines have them. */
export function floodFeatures(alerts: WeatherAlert[]) {
  const { features, ...all } = warningFeatures(alerts.filter((a) => !a.area && warningKind(a) === "flashFlood"));
  return { ...all, features: features.filter((f) => f.properties!.look === "storm") };
}

/** Flash flood warnings by more than their color, for people who have the color-blind safe colors on: under the warnings' own lines, so that a tornado's stays whole. Its place is after <WarningsLayer>, whose lines have to be there first. */
export function FloodTicks({ alerts }: { /** All of the map's. */ alerts: WeatherAlert[] }) {
  useGeoJsonLayers(TICKS_SRC, useMemo(() => floodFeatures(alerts), [alerts]), tickLayers, "warn-line-far");
  return null;
}
